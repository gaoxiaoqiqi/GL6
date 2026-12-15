import type { HierarchyNode } from '@antv/hierarchy';
import { finite } from '../core/util.js';
import type { LayoutResult } from '../types.js';

interface Sector {
  first: number;
  last: number;
  height: number;
}
interface Ring {
  radius: number;
  extent: number;
  members: { id: string; angle: number }[];
}

/**
 * Project an immutable Cartesian hierarchy. In-place projection changes the
 * origin while walking descendants and can put an entire rank inside its parent.
 * Use leaf order to keep branch sectors disjoint even for two-sided trees.
 */
export function radialTree(root: HierarchyNode, direction: string, dendrogram: boolean) {
  const horizontal = ['LR', 'RL', 'H'].includes(direction);
  const main = (n: HierarchyNode) => (horizontal ? n.x + n.width / 2 : n.y + n.height / 2);
  const cross = (n: HierarchyNode) => (horizontal ? n.y + n.height / 2 : n.x + n.width / 2);
  const turn = 2 * Math.PI;
  const offset =
    direction === 'RL' ? Math.PI : direction === 'BT' ? -Math.PI / 2 : horizontal ? 0 : Math.PI / 2;
  const order: HierarchyNode[] = [];
  const stack = [root];
  const leaves: HierarchyNode[] = [];
  while (stack.length) {
    const node = stack.pop()!;
    order.push(node);
    if (!node.children.length) leaves.push(node);
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  // Reserve a gap at the seam. A two-sided tree may assign the same
  // transverse coordinate to opposite branches, so fall back to equal arcs.
  const sorted = leaves.every((leaf, i) => !i || cross(leaf) - cross(leaves[i - 1]) > 1e-6);
  const span = cross(leaves[leaves.length - 1]) - cross(leaves[0]);
  const seam = leaves.length > 1 && sorted ? span / (leaves.length - 1) : 1;
  const sectors = new Map<HierarchyNode, Sector>();
  for (const [i, leaf] of leaves.entries()) {
    const fraction = sorted
      ? (cross(leaf) - cross(leaves[0]) + seam / 2) / (span + seam)
      : (i + 0.5) / leaves.length;
    const angle = (fraction - 0.5) * turn;
    sectors.set(leaf, { first: angle, last: angle, height: 0 });
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const node = order[i],
      children = node.children;
    if (!children.length) continue;
    const first = sectors.get(children[0])!.first;
    const last = sectors.get(children[children.length - 1])!.last;
    const height = 1 + children.reduce((max, n) => Math.max(max, sectors.get(n)!.height), 0);
    sectors.set(node, { first, last, height });
  }
  const rings: Ring[] = [];
  for (const node of order) {
    const { first, last, height } = sectors.get(node)!;
    const level = dendrogram ? sectors.get(root)!.height - height : node.depth;
    const ring = (rings[level] ??= { radius: 0, extent: 0, members: [] });
    const { width, height: h, spacing } = node.data;
    const gap = Math.max(0, finite(spacing));
    ring.extent = Math.max(ring.extent, Math.hypot(finite(width) + gap, finite(h) + gap) / 2);
    ring.radius = Math.max(ring.radius, Math.abs(main(node) - main(root)));
    ring.members.push({ id: String(node.id), angle: (first + last) / 2 });
  }
  const result: LayoutResult['nodes'] = [];
  let outer = 0;
  for (const ring of rings) {
    const { extent, members } = ring;
    let radius = result.length ? Math.max(outer + extent, ring.radius) : 0;
    if (members.length > 1) {
      // Same-rank members are in depth-first order. Limit by the shortest
      // chord, including the closing pair at the angular seam.
      let last = members[members.length - 1].angle - turn;
      for (const { angle } of members) {
        radius = Math.max(radius, extent / Math.sin((angle - last) / 2));
        last = angle;
      }
    }
    for (const { id, angle } of members)
      result.push({ id, x: radius * Math.cos(angle + offset), y: radius * Math.sin(angle + offset) });
    outer = radius + extent;
  }
  return result;
}
