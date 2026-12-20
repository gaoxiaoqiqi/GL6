import type { Graph } from '../graph.js';
import type { ID, LayoutConfig, Point } from '../types.js';
import { finite, padding, pair } from '../core/util.js';

export interface LayoutNode {
  id: ID;
  x?: number;
  y?: number;
  parentId?: ID | null;
  isCombo?: boolean;
  insets?: [number, number, number, number];
  roundCombo?: boolean;
  children?: ID[];
  width: number;
  height: number;
  size: [number, number];
  spacing: number;
  hgap?: number;
  vgap?: number;
  fx?: number;
  fy?: number;
  /** The node's own data, so that G6 callbacks and expressions such as 'node.data.cluster' can read it. */
  data?: Record<string, unknown>;
}
export interface LayoutJob {
  nodes: LayoutNode[];
  edges: { id: ID; source: ID; target: ID; weight?: number }[];
  config: LayoutConfig;
  spacingSet?: boolean;
}
export function prepareJob(graph: Graph, options: LayoutConfig): LayoutJob {
  const [w, h] = graph.getSize();
  const {
    width = w,
    height = h,
    nodeFilter,
    nodeSize,
    nodeSpacing,
    getWidth,
    getHeight,
    getHGap,
    getVGap,
    onTick: _tick,
    ...rest
  } = options;
  const center: Point = options.center ?? [width / 2, height / 2];
  const config = { ...rest, width, height, center };
  const nodes: LayoutNode[] = [],
    edges: LayoutJob['edges'] = [];
  const ids = new Set<string>();
  const compound = options.type === 'combo-combined';
  for (const v of graph.scene.vertices.values()) {
    const isCombo = v.type === 'combo';
    if (isCombo && !compound && !v.style.collapsed) continue;
    const raw = graph.model.get(v.id);
    if (!isCombo && nodeFilter && !nodeFilter(raw)) continue;
    const size = isCombo ? undefined : typeof nodeSize === 'function' ? nodeSize(raw) : nodeSize;
    const [a, b] = size ? pair(size) : [v.w, v.h];
    const width = !isCombo && typeof getWidth === 'function' ? getWidth(raw) : a;
    const height = !isCombo && typeof getHeight === 'function' ? getHeight(raw) : b;
    const node: LayoutNode = {
      id: v.id,
      x: isCombo ? v.x : v.style.x,
      y: isCombo ? v.y : v.style.y,
      size: [width, height],
      width,
      height,
      isCombo,
      parentId: compound ? graph.model.index.parents.combo.get(v.id) : undefined,
      children: Array.isArray(raw.children) ? raw.children : undefined,
      spacing: isCombo
        ? finite(options.comboSpacing, Math.max(24, finite(nodeSpacing)))
        : typeof nodeSpacing === 'function'
          ? nodeSpacing(raw)
          : finite(nodeSpacing, 10),
      hgap: !isCombo && typeof getHGap === 'function' ? getHGap(raw) : undefined,
      vgap: !isCombo && typeof getVGap === 'function' ? getVGap(raw) : undefined,
      data: raw.data,
    };
    if (compound && isCombo) {
      node.insets = padding(v.style.padding);
      node.roundCombo = v.kind === 0;
    }
    if (typeof raw.style?.fx === 'number') node.fx = raw.style.fx;
    if (typeof raw.style?.fy === 'number') node.fy = raw.style.fy;
    nodes.push(node);
    ids.add(v.id);
  }
  for (const e of graph.scene.links.values()) {
    const a = e.source.id,
      b = e.target.id;
    if (a !== b && ids.has(a) && ids.has(b))
      edges.push({ id: e.id, source: a, target: b, weight: finite(graph.model.get(e.id).data?.weight, 1) });
  }
  return { nodes, edges, config, spacingSet: nodeSpacing != null };
}
