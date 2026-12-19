import {
  AntVDagreLayout,
  CircularLayout,
  ConcentricLayout,
  D3ForceLayout,
  DagreLayout,
  ForceAtlas2Layout,
  ForceLayout,
  FruchtermanLayout,
  GridLayout,
  MDSLayout,
  RadialLayout,
  type GraphNode,
  type GraphEdge,
} from '@antv/layout';
import {
  compactBox,
  dendrogram,
  indented,
  mindmap,
  type HierarchyData,
  type HierarchyNode,
} from '@antv/hierarchy';
import type { ID, LayoutResult, Point } from '../types.js';
import type { LayoutJob, LayoutNode } from './job.js';
import { separate, fishbone } from './placement.js';
import { radialTree } from './radial-tree.js';
import { layoutCombos } from './compound.js';
import { fail, finite, padding } from '../core/util.js';

const algorithms: Record<string, new (options: any) => any> = {
  'antv-dagre': AntVDagreLayout,
  circular: CircularLayout,
  concentric: ConcentricLayout,
  'd3-force': D3ForceLayout,
  dagre: DagreLayout,
  'force-atlas2': ForceAtlas2Layout,
  force: ForceLayout,
  fruchterman: FruchtermanLayout,
  grid: GridLayout,
  mds: MDSLayout,
  radial: RadialLayout,
};
const trees: Record<string, (root: HierarchyData, options: any) => HierarchyNode> = {
  'compact-box': compactBox,
  dendrogram,
  indented,
  mindmap,
};
function treeLayout(job: LayoutJob): LayoutResult {
  const { nodes, edges, config } = job;
  const layout = trees[config.type];
  const map = new Map(
    nodes.map((n) => [
      n.id,
      {
        id: n.id,
        width: n.width,
        height: n.height,
        spacing: n.spacing,
        hgap: n.hgap,
        vgap: n.vgap,
        children: [] as HierarchyData[],
      },
    ]),
  );
  const parent = new Map<ID, ID>();
  const link = (a: ID, b: ID) => {
    if (!map.has(a) || !map.has(b)) return;
    if (parent.has(b)) fail('Tree layout requires a single parent for ' + b);
    parent.set(b, a);
    map.get(a)!.children.push(map.get(b)!);
  };
  if (nodes.some((n) => n.children?.length)) {
    for (const n of nodes) for (const child of n.children || []) link(n.id, child);
  } else for (const edge of edges) link(edge.source, edge.target);
  const roots = [...map.values()].filter((n) => !parent.has(n.id));
  const direction = config.direction ?? (config.type === 'compact-box' ? 'TB' : 'LR');
  const horizontal = ['LR', 'RL', 'H'].includes(direction);
  const settings = {
    ...config,
    radial: false,
    direction,
    isHorizontal: horizontal,
    getId: (n: HierarchyData) => n.id,
    getWidth: (n: HierarchyData) => n.width,
    getHeight: (n: HierarchyData) => n.height,
    getHGap: (n: HierarchyData) => n.hgap ?? finite(config.hGap, 18),
    getVGap: (n: HierarchyData) => n.vgap ?? finite(config.vGap, 18),
    getChildren: (n: HierarchyData) => n.children,
  };
  const positions: LayoutResult['nodes'] = [];
  let next = 0;
  for (const root of roots) {
    const result = layout(root, settings);
    const group: LayoutResult['nodes'] = config.radial
      ? radialTree(result, direction, config.type === 'dendrogram')
      : [];
    if (!config.radial)
      result.eachNode((node) => {
        group.push({ id: String(node.id), x: node.x + node.width / 2, y: node.y + node.height / 2 });
      });
    let min = Infinity,
      max = -Infinity;
    for (const { id, x, y } of group) {
      const cross = horizontal ? y : x;
      const node = map.get(id)!;
      const half = (horizontal ? node.height : node.width) / 2;
      min = Math.min(min, cross - half);
      max = Math.max(max, cross + half);
    }
    for (const n of group) {
      if (horizontal) n.y += next - min;
      else n.x += next - min;
      positions.push(n);
    }
    next += max - min + 120;
  }
  if (positions.length !== nodes.length) fail('Tree layout detected a cycle');
  return { nodes: positions };
}
function shift(result: LayoutResult, center: Point) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const { x, y } of result.nodes) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const dx = center[0] - (minX + maxX) / 2,
    dy = center[1] - (minY + maxY) / 2;
  for (const node of result.nodes) {
    node.x += dx;
    node.y += dy;
  }
  for (const e of result.edges || [])
    for (const p of e.controlPoints) {
      p[0] += dx;
      p[1] += dy;
    }
  return result;
}
/** Chains follow their edges from source to sink, as in G6; any other graph keeps data order. */
function chainOrder(nodes: LayoutNode[], edges: LayoutJob['edges']) {
  const next = new Map<ID, ID>(),
    incoming = new Map<ID, number>();
  for (const e of edges) {
    if (next.has(e.source)) return nodes;
    next.set(e.source, e.target);
    incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
  }
  const starts = nodes.filter((n) => !incoming.has(n.id));
  if (starts.length !== 1 || [...incoming.values()].some((v) => v > 1)) return nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const order: LayoutNode[] = [];
  for (let id: ID | undefined = starts[0].id; id != null && byId.has(id); id = next.get(id)) {
    order.push(byId.get(id)!);
    byId.delete(id);
  }
  return order.length === nodes.length ? order : nodes;
}
function gridSnake(job: LayoutJob) {
  const { nodes, edges, config } = job;
  const cols = Math.max(1, Math.floor(config.cols ?? 5));
  const rows = Math.ceil(nodes.length / cols);
  const [top, right, bottom, left] = padding(config.padding);
  // GL6 treats an explicit nodeSpacing as the gutter. Otherwise follow G6:
  // colGap and rowGap, or spread the cells over width and height.
  const gap = job.spacingSet ? nodes.reduce((a, n) => Math.max(a, n.spacing), 0) : undefined;
  const w = nodes.reduce((acc, n) => Math.max(acc, n.width), 0);
  const h = nodes.reduce((acc, n) => Math.max(acc, n.height), 0);
  const spread = (value: unknown, room: number, count: number, size: number) => {
    const sep = value ? Number(value) : (gap ?? (room - count * size) / (count - 1));
    return Number.isFinite(sep) && sep > 0 ? sep : 0;
  };
  const colGap = spread(config.colGap, finite(config.width) - left - right, cols, w);
  const rowGap = spread(config.rowGap, finite(config.height) - top - bottom, rows, h);
  const clockwise = config.clockwise !== false;
  return {
    nodes: chainOrder(nodes, edges).map((n, i) => {
      const row = Math.floor(i / cols),
        col = i % cols;
      const flip = row % 2 === (clockwise ? 1 : 0);
      return {
        id: n.id,
        x: left + (flip ? cols - 1 - col : col) * (w + colGap) + w / 2,
        y: top + row * (h + rowGap) + h / 2,
      };
    }),
  };
}
function sample(engine: any): LayoutResult {
  const result: LayoutResult = { nodes: [], edges: [] };
  engine.forEachNode((n: GraphNode) => result.nodes.push({ id: String(n.id), x: n.x, y: n.y }));
  engine.forEachEdge((e: GraphEdge) => {
    if (e.points?.length)
      result.edges!.push({ id: String(e.id), controlPoints: e.points.slice(1, -1).map((p) => [p[0], p[1]]) });
  });
  return result;
}
export async function compute(
  job: LayoutJob,
  onTick?: (result: LayoutResult) => void,
): Promise<LayoutResult> {
  if (job.config.type === 'combo-combined') return layoutCombos(job, run);
  const result = await run(job, onTick);
  // These solvers honour preventOverlap themselves, so a second pass would move nodes away from G6's result.
  const native = ['concentric', 'radial', 'grid', 'force', 'd3-force', 'force-atlas2'].includes(
    job.config.type,
  );
  if (job.config.preventOverlap && !native && !result.edges?.some((e) => e.controlPoints.length))
    separate(job, result);
  return result;
}
async function run(job: LayoutJob, onTick?: (result: LayoutResult) => void): Promise<LayoutResult> {
  const { config, nodes, edges } = job;
  const { type, width = 800, height = 600, center = [width / 2, height / 2] } = config;
  if (!nodes.length) return { nodes: [] };
  if (nodes.length === 1) return { nodes: [{ id: nodes[0].id, x: center[0], y: center[1] }] };
  if (Object.hasOwn(trees, type)) return shift(treeLayout(job), center);
  if (type === 'fishbone') return shift(fishbone(job), center);
  if (type === 'snake') return gridSnake(job);
  let seed = finite(config.seed, 42);
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  if (type === 'random')
    return {
      nodes: nodes.map((n) => ({
        id: n.id,
        x: center[0] + (random() - 0.5) * width * 0.9,
        y: center[1] + (random() - 0.5) * height * 0.9,
      })),
    };
  if (!Object.hasOwn(algorithms, type)) fail('Unknown layout: ' + type);
  const isForce = ['force', 'd3-force', 'fruchterman', 'force-atlas2'].includes(type);
  const explicit = config.iterations ?? config.maxIteration;
  const iterations = Math.max(1, Math.floor(explicit ?? 150));
  if (isForce) {
    const seen = new Set<string>();
    for (const n of nodes) {
      n.x ??= center[0] + (random() - 0.5) * width * 0.75;
      n.y ??= center[1] + (random() - 0.5) * height * 0.75;
      const key = n.x + ',' + n.y;
      if (seen.has(key)) {
        if (n.fx == null) n.x += (random() - 0.5) * Math.max(1, n.width);
        if (n.fy == null) n.y += (random() - 0.5) * Math.max(1, n.height);
      }
      seen.add(key);
    }
  }
  const settings: Record<string, any> = {
    ...config,
    animate: false,
    enableWorker: false,
    center,
    width,
    height,
    nodeSize: (node: LayoutNode) => [node.width, node.height],
    nodeSpacing: (node: LayoutNode) => node.spacing,
  };
  // Force solvers keep GL6's shorter default budget. Others, such as radial, use the solver's own default like G6.
  if (explicit != null || isForce) settings.maxIteration = iterations;
  if (!job.spacingSet) delete settings.nodeSpacing;
  // The circular solver treats any spacing function as a request to derive a
  // radius from perimeter, even when that function always returns zero.
  if (
    type === 'circular' &&
    (config.radius != null ||
      config.startRadius != null ||
      config.endRadius != null ||
      nodes.every((n) => n.spacing === 0))
  )
    settings.nodeSpacing = 0;
  if (type === 'dagre' || type === 'antv-dagre')
    settings.rankdir = config.rankdir ?? config.direction ?? 'TB';
  if (type === 'd3-force') settings.link = config.link ?? { distance: config.linkDistance ?? 80 };
  if (type === 'force-atlas2') settings.prune = config.prune ?? false;
  if (type === 'radial') settings.focusNode = config.focusNode ?? nodes[0].id;
  let previous = -Infinity;
  if (onTick && isForce)
    settings.onTick = (engine: any) => {
      const now = performance.now();
      if (now - previous >= 30) {
        previous = now;
        onTick(sample(engine));
      }
    };
  const engine = new algorithms[type](settings);
  try {
    const pending = engine.execute({ nodes, edges });
    if (type === 'd3-force') {
      engine.stop();
      // d3's end event is intentionally not emitted on a manual tick loop.
      let error: unknown;
      pending.catch((e: unknown) => {
        error = e;
      });
      await Promise.resolve();
      await Promise.resolve();
      if (error) throw error;
      for (let step = 0; step < iterations; step += 10) engine.tick(Math.min(iterations - step, 10));
    } else await pending;
    const result = sample(engine);
    if (['dagre', 'antv-dagre'].includes(type) && config.begin === undefined) shift(result, center);
    return result;
  } finally {
    engine.stop?.();
    engine.destroy();
  }
}
