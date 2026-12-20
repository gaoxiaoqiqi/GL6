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

/** Port of G6 5.1.1's fishbone layout (packages/g6/src/layouts/fishbone.ts).
 * Ribs (depth 1) slant off a horizontal spine through the root, alternating below and
 * above it; odd depths slant parallel to the rib, even depths run horizontally. RL, the
 * default, puts the head on the right; LR on the left. Coordinates are absolute, as in
 * G6: the root sits at y = height / 2, and RL mirrors x across the canvas width.
 * G6 lays out only the first root; GL6 stacks any further trees below it. */
export function fishbone(job: LayoutJob): LayoutResult {
  const { config, nodes, edges } = job;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<ID, ID[]>(),
    parent = new Map<ID, ID>();
  const incoming = new Map<ID, ID>();
  for (const e of edges) if (!incoming.has(e.target)) incoming.set(e.target, e.id);
  const link = (source: ID, target: ID) => {
    if (!byId.has(source) || !byId.has(target)) return;
    if (parent.has(target)) fail('Fishbone layout needs a single parent for ' + target);
    parent.set(target, source);
    const list = children.get(source) || [];
    list.push(target);
    children.set(source, list);
  };
  if (nodes.some((n) => n.children?.length)) {
    for (const n of nodes) for (const id of n.children || []) link(n.id, id);
  } else for (const edge of edges) link(edge.source, edge.target);
  const kids = (id: ID) => children.get(id) || [];
  const depth = new Map<ID, number>();
  const roots = nodes.filter((n) => !parent.has(n.id)).map((n) => n.id);
  for (const root of roots) {
    const stack: [ID, number][] = [[root, 0]];
    while (stack.length) {
      const [id, d] = stack.pop()!;
      depth.set(id, d);
      for (const c of kids(id)) stack.push([c, d + 1]);
    }
  }
  if (depth.size !== nodes.length) fail('Fishbone layout detected a cycle');

  const size = (id: ID) => byId.get(id)!.size;
  const positive = (v: unknown) => (typeof v === 'number' && v ? v : undefined);
  const vGap = positive(config.vGap) ?? Math.max(...nodes.map((n) => n.height));
  const hGap = positive(config.hGap) ?? Math.max(...nodes.map((n) => n.width));
  const ribSep: (id: ID) => number =
    typeof config.getRibSep === 'function'
      ? (id) => {
          const n = byId.get(id)!;
          return config.getRibSep({ id, data: n.data ?? {}, children: kids(id), depth: depth.get(id) });
        }
      : () => 60;
  const height = finite(config.height, 600),
    width = finite(config.width, 800);
  const even = (id: ID) => depth.get(id)! % 2 === 0;
  const parentOf = (id: ID) => parent.get(id)!;
  const descendants = (id: ID) => {
    const out: ID[] = [];
    const stack = kids(id).slice().reverse();
    while (stack.length) {
      const c = stack.pop()!;
      out.push(c);
      for (let i = kids(c).length - 1; i >= 0; i--) stack.push(kids(c)[i]);
    }
    return out;
  };

  const output: LayoutResult['nodes'] = [],
    paths: NonNullable<LayoutResult['edges']> = [];
  let top = -Infinity;
  for (const root of roots) {
    let ribX = size(root)[0] + ribSep(root);
    const offsets = new Map<ID, number>();
    // Mirrors G6, which counts a node's children and recurses into its grandchildren.
    const horizontalOffset = (id: ID): number => {
      let v = offsets.get(id);
      if (v !== undefined) return v;
      v = hGap * (kids(id).length + 1);
      for (const c of kids(id)) for (const g of kids(c)) v += horizontalOffset(g);
      offsets.set(id, v);
      return v;
    };
    // Not memoised: a rib's auxiliary point follows ribX as later ribs are placed.
    const auxiliary = (id: ID): number => {
      if (depth.get(id) === 1) return ribX;
      const p = parentOf(id);
      if (even(id)) return auxiliary(p) + ((Y(id) - Y(parentOf(p))) * hGap) / vGap;
      const siblings = kids(p);
      let sum = 0;
      for (let i = siblings.indexOf(id); i < siblings.length; i++) sum += horizontalOffset(siblings[i]);
      return X(p) - sum - size(p)[0] / 2;
    };
    const xs = new Map<ID, number>(),
      ys = new Map<ID, number>();
    const X = (id: ID): number => {
      let v = xs.get(id);
      if (v !== undefined) return v;
      if (id === root) v = size(id)[0] / 2;
      else if (even(id)) v = auxiliary(id) + horizontalOffset(id) + size(id)[0] / 2;
      else v = auxiliary(id) + ((Y(id) - Y(parentOf(id))) * hGap) / vGap;
      xs.set(id, v);
      return v;
    };
    const parentY = (id: ID) => Y(parentOf(id));
    const below = (id: ID) => (even(id) ? parentY(id) : Y(id));
    const Y = (id: ID): number => {
      let v = ys.get(id);
      if (v !== undefined) return v;
      if (id === root) v = height / 2;
      else if (!even(id)) {
        const list = kids(id);
        if (!list.length) v = parentY(id) + vGap;
        else {
          const last = list[list.length - 1];
          if (!kids(last).length) v = Y(last) + vGap;
          else {
            const all = descendants(id);
            v = below(all[all.length - 1]) + vGap;
          }
        }
      } else {
        const siblings = kids(parentOf(id));
        const index = siblings.indexOf(id);
        if (index === 0) v = parentY(parentOf(id)) + vGap;
        else {
          const prev = siblings[index - 1];
          if (!kids(prev).length) v = Y(prev) + vGap;
          else v = Math.max(...descendants(prev).map(below)) + vGap;
        }
      }
      ys.set(id, v);
      return v;
    };

    const placed: { id: ID; x: number; y: number }[] = [],
      routed: { id: ID; node: ID; point: Point }[] = [];
    let tmpRibX = 0;
    // Post-order, children first, as in G6: placing a rib moves ribX for the next one.
    const stack: [ID, boolean][] = [[root, false]];
    while (stack.length) {
      const [id, done] = stack.pop()!;
      if (!done) {
        stack.push([id, true]);
        for (let i = kids(id).length - 1; i >= 0; i--) stack.push([kids(id)[i], false]);
        continue;
      }
      const y = Y(id),
        x = X(id);
      placed.push({ id, x, y });
      if (id === root) continue;
      const edge = incoming.get(id);
      if (edge !== undefined)
        routed.push({ id: edge, node: id, point: [auxiliary(id), even(id) ? y : parentY(id)] });
      tmpRibX = Math.max(tmpRibX, x + ribSep(id));
      if (depth.get(id) === 1) ribX = tmpRibX;
    }

    // Odd-indexed ribs and their branches go above the spine.
    const flipped = new Set<ID>();
    for (const [i, rib] of kids(root).entries())
      if (i % 2) for (const id of [rib, ...descendants(rib)]) flipped.add(id);
    const rootY = height / 2;
    let minY = Infinity;
    for (const p of placed) {
      if (flipped.has(p.id)) p.y = 2 * rootY - p.y;
      minY = Math.min(minY, p.y);
    }
    for (const r of routed) if (flipped.has(r.node)) r.point[1] = 2 * rootY - r.point[1];
    // Further trees are stacked below the previous one.
    const dy = top === -Infinity ? 0 : top + vGap * 2 - minY;
    const mirror = config.direction !== 'LR';
    const fx = (x: number) => (mirror ? width - x : x);
    for (const p of placed) {
      output.push({ id: p.id, x: fx(p.x), y: p.y + dy });
      top = Math.max(top, p.y + dy);
    }
    for (const r of routed) paths.push({ id: r.id, controlPoints: [[fx(r.point[0]), r.point[1] + dy]] });
  }
  return { nodes: output, edges: paths };
}
