import type { Bounds, ID, LayoutResult, Point } from '../types.js';
import type { LayoutJob } from './job.js';
import { box, fail, finite } from '../core/util.js';
import RBush from 'rbush';

/** Resolve coincident projections while preserving every collision-free point.
 * An outward square spiral bounds the number of probes even on symmetric graphs. */
export function separate(job: LayoutJob, result: LayoutResult) {
  const index = new RBush<Bounds>();
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const byId = new Map(job.nodes.map((n) => [n.id, n]));
  const fixed = (id: ID) => byId.get(id)?.fx != null && byId.get(id)?.fy != null;
  const ordered = result.nodes.slice().sort((a, b) => Number(fixed(b.id)) - Number(fixed(a.id)));
  for (const p of ordered) {
    const n = byId.get(p.id);
    if (!n || n.isCombo) continue;
    const dx = Math.max(n.width + n.spacing, 1),
      dy = Math.max(n.height + n.spacing, 1);
    const w = dx - 0.001,
      h = dy - 0.001;
    let shape = box(p.x, p.y, w, h);
    if (index.collides(shape) && !fixed(p.id)) {
      const candidate = (u: number, v: number) => {
        const occupied = box(p.x + dx * u, p.y + dy * v, w, h);
        if (index.collides(occupied)) return false;
        p.x += u * dx;
        p.y += v * dy;
        shape = occupied;
        return true;
      };
      for (let r = 1; r <= Math.min(32, ordered.length); r++) {
        let free = false;
        for (let j = 0; j <= r && !free; j++) {
          free = candidate(r, j) || candidate(-r, j) || candidate(j, r) || candidate(j, -r);
          if (j && !free)
            free = candidate(r, -j) || candidate(-r, -j) || candidate(-j, r) || candidate(-j, -r);
        }
        if (free) break;
      }
      if (index.collides(shape)) {
        // A very small vertex can start deep inside a much larger card. The
        // nearest outside face guarantees progress without unbounded probing.
        const choices: Point[] = [
          [minX - dx / 2, p.y],
          [maxX + dx / 2, p.y],
          [p.x, minY - dy / 2],
          [p.x, maxY + dy / 2],
        ];
        const distance = ([x, y]: Point) => Math.abs(x - p.x) + Math.abs(y - p.y);
        [p.x, p.y] = choices.sort((a, b) => distance(a) - distance(b))[0];
        shape = box(p.x, p.y, w, h);
      }
    }
    minX = Math.min(minX, shape.minX);
    minY = Math.min(minY, shape.minY);
    maxX = Math.max(maxX, shape.maxX);
    maxY = Math.max(maxY, shape.maxY);
    index.insert(shape);
  }
}

/** A central spine with alternating category bones. Traverse each branch iteratively
 * so that deeper descendants and multiple roots keep distinct, stable rows. */
export function fishbone(job: LayoutJob): LayoutResult {
  const { config, nodes, edges } = job;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<ID, ID[]>(),
    parents = new Set<ID>();
  const incoming = new Map(edges.map((e) => [e.target, e]));
  const link = (source: ID, target: ID) => {
    if (!byId.has(source) || !byId.has(target)) return;
    if (parents.has(target)) fail('Fishbone layout needs a single parent for ' + target);
    parents.add(target);
    const list = children.get(source) || [];
    list.push(target);
    children.set(source, list);
  };
  if (nodes.some((n) => n.children?.length)) {
    for (const n of nodes) for (const id of n.children || []) link(n.id, id);
  } else for (const edge of edges) link(edge.source, edge.target);
  const maxW = nodes.reduce((v, n) => Math.max(v, n.width), 0),
    maxH = nodes.reduce((v, n) => Math.max(v, n.height), 0);
  const pad = Math.max(2, finite(config.itemGap, 14));
  const rowHeight = maxH + pad;
  // As in G6: RL, the default, puts the head on the right; LR puts it on the left.
  const sign = config.direction === 'LR' ? -1 : 1;
  const indent = finite(config.itemHStep, 22);
  const output: LayoutResult['nodes'] = [],
    paths: NonNullable<LayoutResult['edges']> = [];
  const add = (id: ID, x: number, y: number, control?: Point) => {
    output.push({ id, x: x * sign, y });
    const edge = incoming.get(id);
    if (edge && control) paths.push({ id: edge.id, controlPoints: [[control[0] * sign, control[1]]] });
  };
  let y0 = 0;
  for (const root of nodes.filter((n) => !parents.has(n.id))) {
    const categories = children.get(root.id) || [];
    let extent = 0,
      cursor = 0;
    add(root.id, 0, y0);
    for (const [i, id] of categories.entries()) {
      const side = i % 2 === 0 ? -1 : 1;
      const branch: [ID, number][] = [];
      const stack: [ID, number][] = [[id, 0]];
      let depth = 0;
      while (stack.length) {
        const [node, d] = stack.pop()!;
        depth = Math.max(depth, d);
        if (d) branch.push([node, d]);
        const next = children.get(node) || [];
        for (let j = next.length - 1; j >= 0; j--) stack.push([next[j], d + 1]);
      }
      const height = Math.max(finite(config.categoryDistance, 200), (branch.length + 1) * rowHeight);
      const slope = Math.min(height, Math.max(100, maxW * 0.8));
      const spine = cursor - maxW * 0.75 - pad;
      add(id, spine - slope, y0 + side * height, [spine, y0]);
      for (const [k, [item, d]] of branch.entries()) {
        const f = 1 - (k + 1) / (branch.length + 1);
        const meet = spine - slope * f,
          y = y0 + side * height * f;
        add(item, meet - maxW * 0.65 - indent * d, y, [meet, y]);
      }
      extent = Math.max(extent, height);
      cursor -= Math.max(finite(config.categoryGap, 180), slope + maxW * 1.45 + indent * depth + pad);
    }
    // Upper bound for the next tree's height also accounts for asymmetric forests.
    y0 += extent + Math.max(finite(config.categoryDistance, 200), nodes.length * rowHeight) + rowHeight;
  }
  if (output.length !== nodes.length) fail('Fishbone layout detected a cycle');
  return { nodes: output, edges: paths };
}
