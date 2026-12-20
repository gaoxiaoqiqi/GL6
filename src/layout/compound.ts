import type { ID, LayoutConfig, LayoutResult, Point } from '../types.js';
import type { LayoutJob, LayoutNode } from './job.js';
import { box, extents, fail, finite } from '../core/util.js';
import { separate } from './placement.js';

type Group = ID | null;
type Solver = (job: LayoutJob) => Promise<LayoutResult>;

// Use a local viewport for each group. Giving each inner grid the full canvas
// would leave large empty cells and make neighboring groups intersect.
function localConfig(config: LayoutConfig, nodes: LayoutNode[], root: boolean) {
  const raw = root ? config.outerLayout : config.innerLayout;
  const stage = (typeof raw === 'string' ? { type: raw } : raw) ?? { type: root ? 'circular' : 'grid' };
  if (stage.type === 'combo-combined') fail('A combo sublayout cannot itself be combo-combined');
  const n = nodes.length;
  const cols = Math.max(
    1,
    Math.floor(stage.cols ?? (stage.rows ? Math.ceil(n / stage.rows) : Math.ceil(Math.sqrt(n)))),
  );
  const rows = Math.ceil(n / cols);
  let w = 1,
    h = 1,
    diagonal = 1;
  for (const child of nodes) {
    const gap = Math.max(0, finite(child.spacing));
    w = Math.max(w, child.width + gap);
    h = Math.max(h, child.height + gap);
    diagonal = Math.max(diagonal, Math.hypot(child.width, child.height) + gap);
  }
  const result: LayoutConfig = {
    seed: config.seed,
    iterations: config.iterations,
    preventOverlap: config.preventOverlap ?? true,
    width: cols * w,
    height: rows * h,
    ...stage,
    center: [0, 0],
  };
  if (stage.type === 'grid' || stage.type === 'snake') result.cols = cols;
  if (stage.type === 'circular' && n > 1 && stage.startRadius == null && stage.endRadius == null)
    result.radius ??= diagonal / (2 * Math.sin(Math.PI / n));
  return result;
}

/** Place siblings together, measuring each compound before placing its parent.
 * The root uses null so arbitrary business IDs (including "root") stay valid.
 * Only final absolute positions cross the Worker boundary. */
export async function layoutCombos(job: LayoutJob, solve: Solver): Promise<LayoutResult> {
  const { config } = job;
  const byId = new Map(job.nodes.map((n) => [n.id, { ...n }]));
  const children = new Map<Group, LayoutNode[]>([[null, []]]);
  for (const node of byId.values()) {
    const parent = node.parentId ?? null;
    const group = children.get(parent) ?? [];
    group.push(node);
    children.set(parent, group);
  }
  const depth = new Map<ID, number>();
  const order: Group[] = [null];
  for (const parent of order) {
    const level = parent === null ? 0 : depth.get(parent)! + 1;
    for (const node of children.get(parent)!) {
      depth.set(node.id, level);
      if (children.has(node.id)) order.push(node.id);
    }
  }
  if (depth.size !== byId.size) fail('Cannot resolve combo parents for layout');

  // An edge between nested groups affects the first common parent's
  // sublayout. Internal edges must not pull entire groups together.
  const links = new Map<Group, LayoutJob['edges']>();
  for (const edge of job.edges) {
    let a = byId.get(edge.source)!;
    let b = byId.get(edge.target)!;
    while (a.parentId !== b.parentId) {
      const da = depth.get(a.id)!;
      const db = depth.get(b.id)!;
      if (da >= db) a = byId.get(a.parentId!)!;
      if (db >= da) b = byId.get(b.parentId!)!;
    }
    if (a.id === b.id) continue;
    const parent = a.parentId ?? null;
    const edges = links.get(parent) ?? [];
    edges.push({ ...edge, source: a.id, target: b.id });
    links.set(parent, edges);
  }

  const offsets = new Map<ID, Point>();
  for (let i = order.length - 1; i >= 0; i--) {
    const parent = order[i];
    const siblings = children.get(parent)!;
    if (!siblings.length) continue;
    const nodes = siblings.map((node) => ({
      ...node,
      isCombo: false,
      parentId: undefined,
      children: undefined,
    }));
    const stage = localConfig(config, nodes, parent === null);
    if (typeof stage.nodeSpacing === 'number') for (const n of nodes) n.spacing = stage.nodeSpacing;
    const local = { nodes, config: stage, edges: links.get(parent) ?? [] };
    const result = await solve(local);
    if (stage.preventOverlap) separate(local, result);
    const bounds = extents(
      result.nodes.map(({ id, x, y }) => {
        const n = byId.get(id)!;
        return box(x, y, n.width, n.height);
      }),
    );
    let cx = (bounds.minX + bounds.maxX) / 2;
    let cy = (bounds.minY + bounds.maxY) / 2;
    if (parent !== null) {
      const group = byId.get(parent)!;
      const [t, r, b, l] = group.insets ?? [0, 0, 0, 0];
      cx += (r - l) / 2;
      cy += (b - t) / 2;
      const pad = Math.max(0, finite(config.comboPadding));
      let w = bounds.maxX - bounds.minX + Math.max(l + r, pad * 2);
      let h = bounds.maxY - bounds.minY + Math.max(t + b, pad * 2);
      if (group.roundCombo) w = h = Math.hypot(w, h);
      group.width = w;
      group.height = h;
      group.size = [w, h];
    }
    for (const p of result.nodes) offsets.set(p.id, [p.x - cx, p.y - cy]);
  }
  const center = config.center ?? [(config.width ?? 800) / 2, (config.height ?? 600) / 2];
  const absolute = new Map<Group, Point>([[null, center]]);
  const output: LayoutResult['nodes'] = [];
  for (const parent of order) {
    const [x, y] = absolute.get(parent)!;
    for (const node of children.get(parent)!) {
      const [dx, dy] = offsets.get(node.id) ?? fail('No position for combo member ' + node.id);
      absolute.set(node.id, [x + dx, y + dy]);
      output.push({ id: node.id, x: x + dx, y: y + dy });
    }
  }
  return { nodes: output };
}
