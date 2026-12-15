// Places new neighbors around the node they were expanded from, then relaxes only
// those new nodes. Every other node keeps its position, so the picture the user
// has built does not jump. This is the expandLayout helper named in the design.

export type Pos = [number, number];

export interface ExpandLayoutInput {
  anchor: Pos;
  /** Existing node positions, fixed. Used for repulsion and for edges to new nodes. */
  fixed: Map<string, Pos>;
  newIds: string[];
  /** Links touching at least one new node. */
  links: [string, string][];
  nodeSize?: number;
  iterations?: number;
}

export function expandLayout(input: ExpandLayoutInput): Map<string, Pos> {
  const { anchor, fixed, newIds, links } = input;
  const size = input.nodeSize ?? 36;
  const gap = size * 2.2;
  const out = new Map<string, Pos>();
  if (!newIds.length) return out;

  // Open the fan away from the anchor's existing neighborhood.
  const near: Pos[] = [];
  let cx = 0,
    cy = 0;
  for (const [, p] of fixed) {
    const dx = p[0] - anchor[0],
      dy = p[1] - anchor[1];
    if (dx * dx + dy * dy < (gap * 4) ** 2 && (dx || dy)) {
      near.push(p);
      cx += dx;
      cy += dy;
    }
  }
  const outward = near.length ? Math.atan2(-cy, -cx) : -Math.PI / 2;
  const n = newIds.length;
  // Fill concentric rings: each ring holds as many nodes as fit at that radius.
  let ring = 0,
    placed = 0;
  const arc = near.length
    ? Math.min(2 * Math.PI, Math.max(Math.PI / 2, (n * gap) / (gap * 2.5)))
    : 2 * Math.PI;
  while (placed < n) {
    const radius = gap * (2.5 + ring * 1.1);
    const capacity = Math.max(1, Math.floor((arc * radius) / gap));
    const count = Math.min(capacity, n - placed);
    for (let i = 0; i < count; i++) {
      const t =
        arc >= 2 * Math.PI - 1e-6 ? (i / count) * arc : count === 1 ? 0 : (i / (count - 1) - 0.5) * arc;
      const a = outward + t + (ring % 2) * (gap / radius / 2);
      out.set(newIds[placed + i], [anchor[0] + Math.cos(a) * radius, anchor[1] + Math.sin(a) * radius]);
    }
    placed += count;
    ring++;
  }

  // Relax the new nodes: springs along links, repulsion from everything nearby.
  const cell = gap * 2;
  const key = (x: number, y: number) => Math.floor(x / cell) + ':' + Math.floor(y / cell);
  const grid = new Map<string, Pos[]>();
  for (const p of fixed.values()) {
    const k = key(p[0], p[1]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k)!.push(p);
  }
  const pos = (id: string) => out.get(id) ?? fixed.get(id);
  // Rings already keep a large batch apart; relaxing thousands of nodes here would
  // cost more than a full layout, which the canvas runs for big batches anyway.
  const iterations = n > 2000 ? 0 : (input.iterations ?? 60);
  for (let it = 0; it < iterations; it++) {
    const alpha = 1 - it / iterations;
    const moving = new Map<string, Pos[]>();
    for (const id of newIds) {
      const p = out.get(id)!;
      const k = key(p[0], p[1]);
      if (!moving.has(k)) moving.set(k, []);
      moving.get(k)!.push(p);
    }
    const force = new Map<string, Pos>(newIds.map((id) => [id, [0, 0]]));
    for (const [a, b] of links) {
      const pa = pos(a),
        pb = pos(b);
      if (!pa || !pb) continue;
      const dx = pb[0] - pa[0],
        dy = pb[1] - pa[1];
      const d = Math.hypot(dx, dy) || 1;
      const k = ((d - gap * 2.5) / d) * 0.05;
      if (force.has(a)) {
        force.get(a)![0] += dx * k;
        force.get(a)![1] += dy * k;
      }
      if (force.has(b)) {
        force.get(b)![0] -= dx * k;
        force.get(b)![1] -= dy * k;
      }
    }
    for (const id of newIds) {
      const p = out.get(id)!;
      const f = force.get(id)!;
      const push = (q: Pos) => {
        const dx = p[0] - q[0],
          dy = p[1] - q[1];
        const d2 = dx * dx + dy * dy;
        if (d2 > (gap * 1.5) ** 2) return;
        const d = Math.sqrt(d2) || 0.01;
        const k = ((gap * 1.5 - d) / d) * 0.5;
        f[0] += (dx || Math.random() - 0.5) * k;
        f[1] += (dy || Math.random() - 0.5) * k;
      };
      const gx = Math.floor(p[0] / cell),
        gy = Math.floor(p[1] / cell);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const k = gx + i + ':' + (gy + j);
          for (const q of grid.get(k) ?? []) push(q);
          for (const q of moving.get(k) ?? []) if (q !== p) push(q);
        }
    }
    for (const id of newIds) {
      const p = out.get(id)!;
      const f = force.get(id)!;
      const m = Math.hypot(f[0], f[1]);
      const cap = gap * alpha;
      const s = m > cap ? cap / m : 1;
      p[0] += f[0] * s * alpha;
      p[1] += f[1] * s * alpha;
    }
  }
  return out;
}
