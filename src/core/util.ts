import type {
  Bounds,
  EdgeData,
  ElementDatum,
  ExtensionOption,
  ExtensionOptions,
  ID,
  NodeData,
  Padding,
  Point,
  RenderBounds,
  Size,
  Updater,
} from '../types.js';
export const fail = (message: string): never => {
  throw new Error('[GL6] ' + message);
};
export function resolve<T, U = T>(value: Updater<T, U>, previous: () => U): T {
  return typeof value === 'function' ? (value as (p: U) => T)(previous()) : value;
}
export function idOf(d: Partial<EdgeData> | Partial<ElementDatum>): ID {
  if (typeof d.id === 'string' && d.id.length) return d.id;
  if (d.id === undefined && typeof d.source === 'string' && typeof d.target === 'string')
    return d.source + '-' + d.target;
  return fail('An element needs a non-empty string id');
}
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const finite = (v: unknown, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
export const pair = (size: Size | undefined, defaultSize = 32): [number, number] =>
  Array.isArray(size)
    ? [finite(size[0], defaultSize), finite(size[1], defaultSize)]
    : [finite(size, defaultSize), finite(size, defaultSize)];
export function padding(p: Padding = 0): [number, number, number, number] {
  return typeof p === 'number' ? [p, p, p, p] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : p;
}
export const option = (item: ExtensionOption): ExtensionOptions =>
  typeof item === 'string' ? { type: item } : item;
export const extKey = (item: ExtensionOption) => option(item).key ?? option(item).type;
export const findOption = (items: ExtensionOption[] | undefined, type: string) => {
  for (const item of items || []) {
    const value = option(item);
    if (value.type === type && value.enable !== false) return value;
  }
};
export function extents(iter: Iterable<Bounds>): Bounds {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const b of iter) {
    minX = Math.min(minX, b.minX);
    maxX = Math.max(maxX, b.maxX);
    minY = Math.min(minY, b.minY);
    maxY = Math.max(maxY, b.maxY);
  }
  return minX === Infinity ? { minX: 0, minY: 0, maxX: 0, maxY: 0 } : { minX, minY, maxX, maxY };
}
export function renderBounds(b: Bounds): RenderBounds {
  const { minX, minY, maxX, maxY } = b;
  return {
    minX,
    minY,
    maxX,
    maxY,
    min: [minX, minY, 0],
    max: [maxX, maxY, 0],
    center: [(minX + maxX) / 2, (minY + maxY) / 2, 0],
    halfExtents: [(maxX - minX) / 2, (maxY - minY) / 2, 0],
  };
}
export const box = (x: number, y: number, w: number, h: number): Bounds => ({
  minX: x - w / 2,
  minY: y - h / 2,
  maxX: x + w / 2,
  maxY: y + h / 2,
});
export const expand = (b: Bounds, r: number): Bounds => ({
  minX: b.minX - r,
  minY: b.minY - r,
  maxX: b.maxX + r,
  maxY: b.maxY + r,
});
export const inside = (b: Bounds, x: number, y: number) =>
  x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
export const point = (p: Point) => ({ x: p[0], y: p[1] });
export const positionOf = (d: NodeData): Point => [finite(d.style?.x), finite(d.style?.y)];
export interface TreeData {
  id: ID;
  children?: TreeData[];
  [key: string]: unknown;
}
export interface TreeConversionOptions<T> {
  getChildren?: (node: T) => T[] | undefined;
  getNodeData?: (node: T, depth: number) => NodeData;
  getEdgeData?: (source: T, target: T) => EdgeData;
}
type ConvertedTree = { nodes: NodeData[]; edges: EdgeData[] };
export function treeToGraphData<T extends { id: ID; children?: T[] }>(
  root: T | T[],
  options?: TreeConversionOptions<T>,
): ConvertedTree;
export function treeToGraphData(
  root: TreeData | TreeData[],
  options?: TreeConversionOptions<TreeData>,
): ConvertedTree;
export function treeToGraphData<T extends { id: ID; children?: T[] }>(
  root: T | T[],
  options: TreeConversionOptions<T> = {},
): ConvertedTree {
  const nodes: NodeData[] = [],
    edges: EdgeData[] = [];
  const stack = (Array.isArray(root) ? root : [root])
    .slice()
    .reverse()
    .map((node) => ({ node, depth: 0 }));
  const seen = new Set<ID>();
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    if (seen.has(node.id)) fail('Duplicate or cyclic tree node ' + node.id);
    seen.add(node.id);
    const children = (options.getChildren ? options.getChildren(node) : node.children) || [];
    nodes.push({
      ...(options.getNodeData?.(node, depth) ?? node),
      depth,
      children: children.map((c) => c.id),
    } as NodeData);
    for (const child of children)
      edges.push(options.getEdgeData?.(node, child) ?? { source: node.id, target: child.id });
    for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i], depth: depth + 1 });
  }
  return { nodes, edges };
}
