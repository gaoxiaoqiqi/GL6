import type { Bounds, ElementType, ID, Part, Placement, Point, Style } from '../types.js';
import { box, clamp, finite } from '../core/util.js';

export interface Shape extends Bounds {
  id: ID;
  type: ElementType;
  style: Style;
  shape: string;
  order: number;
  selected: boolean;
}
export interface Vertex extends Shape {
  type: 'node' | 'combo';
  x: number;
  y: number;
  w: number;
  h: number;
  slot: number;
  kind: number;
}
export interface Link extends Shape {
  type: 'edge';
  source: Vertex;
  target: Vertex;
  path: Point[] | null;
  offset: number;
  start: number;
  count: number;
}
export const isSimple = (shape: string) =>
  ['circle', 'rect', 'ellipse', 'diamond', 'image', 'html'].includes(shape);
export function mode(shape: string) {
  return shape === 'diamond' ? 2 : shape === 'circle' || shape === 'ellipse' || shape === 'donut' ? 0 : 1;
}
export function polygon(v: Vertex): Point[] {
  const { w, h, shape } = v;
  const n = shape === 'triangle' ? 3 : shape === 'star' ? 10 : 6;
  const points: Point[] = [];
  for (let i = 0; i < n; i++) {
    const angle = (i * 2 * Math.PI) / n - (n === 6 ? 0 : Math.PI / 2);
    const r = n === 10 && i % 2 ? 0.46 : 1;
    const [x, y] = [Math.cos(angle) * r, Math.sin(angle) * r];
    points.push([
      w * 0.5 * (n === 3 ? (x * 2) / Math.sqrt(3) : x),
      h * 0.5 * (n === 3 ? (y + 0.25) / 0.75 : n === 6 ? (y * 2) / Math.sqrt(3) : y),
    ]);
  }
  return points;
}
export function pointInPolygon(points: Point[], x: number, y: number) {
  let result = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) result = !result;
  }
  return result;
}
export const cornerRadius = (s: Style) =>
  Math.max(0, finite(Array.isArray(s.radius) ? s.radius[0] : s.radius));
export function contains(v: Vertex, x: number, y: number) {
  const u = Math.abs(x - v.x),
    t = Math.abs(y - v.y),
    w = v.w / 2,
    h = v.h / 2;
  if (u > w || t > h) return false;
  if (v.kind === 0) return (u / w) ** 2 + (t / h) ** 2 <= 1;
  if (v.kind === 2) return u / w + t / h <= 1;
  if (!isSimple(v.shape)) return pointInPolygon(polygon(v), x - v.x, y - v.y);
  const r = Math.min(cornerRadius(v.style), w, h);
  return Math.max(0, u - w + r) ** 2 + Math.max(0, t - h + r) ** 2 <= r * r;
}
export function boundary(v: Vertex, tx: number, ty: number): Point {
  const dx = tx - v.x,
    dy = ty - v.y,
    len = Math.hypot(dx, dy);
  if (len < 1e-8) return [v.x, v.y];
  const nx = dx / len,
    ny = dy / len;
  const w = v.w / 2,
    h = v.h / 2,
    a = Math.abs(nx) / w,
    b = Math.abs(ny) / h;
  let dist = 1 / Math.max(a, b);
  if (v.kind === 0) dist = 1 / Math.hypot(a, b);
  else if (v.kind === 2) dist = 1 / (a + b);
  else if (!isSimple(v.shape)) {
    const vertices = polygon(v);
    for (let i = 0; i < vertices.length; i++) {
      const [x1, y1] = vertices[i],
        [x2, y2] = vertices[(i + 1) % vertices.length];
      const ex = x2 - x1,
        ey = y2 - y1;
      const divisor = nx * ey - ny * ex;
      if (Math.abs(divisor) < 1e-10) continue;
      const t = (x1 * ey - y1 * ex) / divisor,
        k = (x1 * ny - y1 * nx) / divisor;
      if (t >= 0 && k >= -1e-6 && k <= 1 + 1e-6) {
        dist = t;
        break;
      }
    }
  } else {
    const r = Math.min(cornerRadius(v.style), w, h);
    if (r > 0 && dist * Math.abs(nx) > w - r && dist * Math.abs(ny) > h - r) {
      const t = Math.abs(nx) * (w - r) + Math.abs(ny) * (h - r);
      dist = t + Math.sqrt(Math.max(0, t * t - (w - r) ** 2 - (h - r) ** 2 + r * r));
    }
  }
  dist += (v.style.lineWidth || 0) / 2;
  return [v.x + nx * dist, v.y + ny * dist];
}
export function anchor(p: Placement | Point | undefined, w: number, h: number): Point {
  if (Array.isArray(p)) return [(p[0] - 0.5) * w, (p[1] - 0.5) * h];
  return [
    (p?.includes('left') ? -0.5 : p?.includes('right') ? 0.5 : 0) * w,
    (p?.includes('top') ? -0.5 : p?.includes('bottom') ? 0.5 : 0) * h,
  ];
}
export function portPosition(v: Vertex, key: string | undefined): Point | undefined {
  if (key === undefined) return;
  const port = v.style.ports?.find((p, i) => (p.key ?? String(i)) === key);
  if (!port) return;
  const [dx, dy] = anchor(port.placement, v.w, v.h);
  if (typeof port.placement === 'string' && port.placement !== 'center')
    return boundary(v, v.x + dx, v.y + dy);
  return [v.x + dx, v.y + dy];
}
/** Include off-body port placements and their individual radii in atlas and pick bounds. */
export function portMargin(v: Vertex) {
  const {
    style: { ports, port, portR, portLineWidth },
  } = v;
  let pad = 0;
  if (!ports || port === false) return pad;
  for (const p of ports) {
    const [x, y] = anchor(p.placement, v.w, v.h);
    const outside = Math.max(0, Math.abs(x) - v.w / 2, Math.abs(y) - v.h / 2);
    const width = finite(p.lineWidth, finite(portLineWidth, 1.5));
    pad = Math.max(
      pad,
      outside + finite(p.r, finite(portR, 4)) + width / 2 + finite(v.style.lineWidth) / 2 + 2,
    );
  }
  return Math.ceil(pad);
}
export function hitPart(parts: Part[], x: number, y: number): string | undefined {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i],
      u = x - (p.x || 0),
      v = y - (p.y || 0);
    if (p.children) {
      const child = hitPart(p.children, u, v);
      if (child) return child;
    }
    if (!p.key) continue;
    const a = (p.width ?? (p.r ?? 0) * 2) / 2,
      b = (p.height ?? (p.r ?? 0) * 2) / 2;
    if (p.type === 'circle' || p.type === 'ellipse') {
      if ((u / a) ** 2 + (v / b) ** 2 <= 1) return p.key;
    } else if (p.type === 'polygon' && p.points) {
      if (pointInPolygon(p.points, u, v)) return p.key;
    } else if (p.points && (p.type === 'line' || p.type === 'polyline')) {
      for (let k = 1; k < p.points.length; k++)
        if (segmentDistance([u, v], p.points[k - 1], p.points[k]) <= Math.max(2, (p.lineWidth || 1) / 2))
          return p.key;
    } else if (a > 0 && b > 0 && Math.abs(u) <= a && Math.abs(v) <= b) return p.key;
  }
}
export function segmentDistance(p: Point, a: Point, b: Point) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    d = x * x + y * y;
  const f = d === 0 ? 0 : clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / d, 0, 1);
  return Math.hypot(p[0] - a[0] - x * f, p[1] - a[1] - y * f);
}
/** Truncate a polyline by travelled distance, including the interpolated endpoint. */
export function trimPath(points: Point[], fraction: number): Point[] {
  if (fraction >= 1) return points;
  if (fraction <= 0) return [points[0], points[0]];
  let length = 0;
  const distances: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const dist = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    distances.push(dist);
    length += dist;
  }
  let remaining = length * fraction;
  for (let i = 1; i < points.length; i++) {
    const dist = distances[i - 1];
    if (dist >= remaining) {
      const [x, y] = points[i - 1],
        [u, v] = points[i],
        t = remaining / (dist || 1);
      const result = points.slice(0, i);
      result.push([x + (u - x) * t, y + (v - y) * t]);
      return result;
    }
    remaining -= dist;
  }
  return points;
}
export function pathAt(path: Point[], ratio = 0.5) {
  let len = 0;
  for (let i = 1; i < path.length; i++)
    len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  let remaining = len * clamp(ratio, 0, 1);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy);
    if (remaining <= length || i === path.length - 1) {
      const k = length ? remaining / length : 0;
      return { x: a[0] + dx * k, y: a[1] + dy * k, angle: Math.atan2(dy, dx) };
    }
    remaining -= length;
  }
  return { x: path[0][0], y: path[0][1], angle: 0 };
}
export function simplePath(e: Link): Point[] {
  return [boundary(e.source, e.target.x, e.target.y), boundary(e.target, e.source.x, e.source.y)];
}
export function pathBounds(link: Link) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  if (link.path) {
    for (const p of link.path) {
      left = Math.min(left, p[0]);
      top = Math.min(top, p[1]);
      right = Math.max(right, p[0]);
      bottom = Math.max(bottom, p[1]);
    }
  } else {
    left = Math.min(link.source.x, link.target.x);
    right = Math.max(link.source.x, link.target.x);
    top = Math.min(link.source.y, link.target.y);
    bottom = Math.max(link.source.y, link.target.y);
  }
  const pad = (link.style.lineWidth || 1) / 2 + finite(link.style.increasedLineWidthForHitTesting);
  link.minX = left - pad;
  link.minY = top - pad;
  link.maxX = right + pad;
  link.maxY = bottom + pad;
}
export function updateBox(node: Vertex) {
  Object.assign(node, box(node.x, node.y, node.w, node.h));
}

function curve(a: Point, c: Point, b: Point, d?: Point): Point[] {
  const points: Point[] = [a];
  const steps = clamp(
    Math.ceil(Math.sqrt(Math.hypot(c[0] - a[0], c[1] - a[1]) + Math.hypot(b[0] - c[0], b[1] - c[1])) * 1.5),
    8,
    80,
  );
  for (let i = 1; i < steps; i++) {
    const t = i / steps,
      s = 1 - t;
    if (d)
      points.push([
        s ** 3 * a[0] + 3 * t * s * s * c[0] + 3 * t * t * s * d[0] + t ** 3 * b[0],
        s ** 3 * a[1] + 3 * t * s * s * c[1] + 3 * t * t * s * d[1] + t ** 3 * b[1],
      ]);
    else
      points.push([
        s * s * a[0] + 2 * t * s * c[0] + t * t * b[0],
        s * s * a[1] + 2 * t * s * c[1] + t * t * b[1],
      ]);
  }
  points.push(b);
  return points;
}
function roundPolyline(path: Point[], radius: number) {
  if (!radius || path.length < 3) return path;
  const result = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const c = path[i];
    const towards = ([x, y]: Point): Point => {
      const t = Math.min(0.5, radius / (Math.hypot(x - c[0], y - c[1]) || 1));
      return [c[0] + t * (x - c[0]), c[1] + t * (y - c[1])];
    };
    result.push(...curve(towards(path[i - 1]), c, towards(path[i + 1])));
  }
  result.push(path[path.length - 1]);
  return result;
}
/** Route through a free horizontal or vertical lane for orthogonal links. */
function orthogonal(a: Point, b: Point, obstacles: Bounds[], padding: number): Point[] {
  const [x, y] = a,
    [X, Y] = b;
  const midX = (x + X) / 2,
    midY = (y + Y) / 2;
  const xs = [midX],
    ys = [midY];
  for (const box of obstacles) {
    xs.push(box.minX - padding, box.maxX + padding);
    ys.push(box.minY - padding, box.maxY + padding);
  }
  // RBush enumeration changes after reinsertion. Equal-cost routes must stay stable.
  const byDistance = (mid: number) => (a: number, b: number) =>
    Math.abs(a - mid) - Math.abs(b - mid) || a - b;
  xs.sort(byDistance(midX));
  ys.sort(byDistance(midY));
  const candidates: Point[][] = [];
  for (const k of xs)
    candidates.push([
      [k, y],
      [k, Y],
    ]);
  for (const k of ys)
    candidates.push([
      [x, k],
      [X, k],
    ]);
  let best = Infinity,
    chosen = candidates[0];
  for (const route of candidates) {
    const path = [a, ...route, b];
    let cost = 0;
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1],
        q = path[i];
      cost += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
      for (const r of obstacles) {
        if (
          Math.max(p[0], q[0]) > r.minX &&
          Math.min(p[0], q[0]) < r.maxX &&
          Math.max(p[1], q[1]) > r.minY &&
          Math.min(p[1], q[1]) < r.maxY
        )
          cost += 1e7;
      }
    }
    if (cost < best) {
      best = cost;
      chosen = route;
    }
    if (cost === Math.abs(x - X) + Math.abs(y - Y)) break;
  }
  return chosen;
}
export function route(e: Link, obstacles: Bounds[] = []): Point[] | null {
  const { source: u, target: v, shape, style: s } = e;
  const start = portPosition(u, s.sourcePort),
    end = portPosition(v, s.targetPort);
  if (
    !start &&
    !end &&
    u !== v &&
    shape === 'line' &&
    !e.offset &&
    !s.controlPoints?.length &&
    isSimple(u.shape) &&
    isSimple(v.shape)
  )
    return null;
  const p: Point = start || [u.x, u.y],
    q: Point = end || [v.x, v.y];
  const dx = q[0] - p[0],
    dy = q[1] - p[1],
    len = Math.hypot(dx, dy) || 1;
  let controls = s.controlPoints?.slice() || [];
  let curved = shape.startsWith('cubic') || shape === 'quadratic' || (shape === 'line' && !!e.offset);
  if (u === v) {
    const [a, b] = anchor(!s.loopPlacement || s.loopPlacement === 'center' ? 'top' : s.loopPlacement, 2, 2);
    const r = (s.loopDist ?? Math.max(36, u.w * 0.75, u.h * 0.75)) + Math.abs(e.offset);
    if (shape === 'polyline') {
      const pa = start ?? boundary(u, u.x + a * u.w + b * u.w * 0.48, u.y + b * u.h - a * u.h * 0.48);
      const pb = end ?? boundary(u, u.x + a * u.w - b * u.w * 0.48, u.y + b * u.h + a * u.h * 0.48);
      if (controls.length) return roundPolyline([pa, ...controls, pb], cornerRadius(s));
      const left: Point = [pa[0] + a * r, pa[1] + b * r];
      const right: Point = [pb[0] + a * r, pb[1] + b * r];
      const points: Point[] =
        a && b
          ? [pa, [pa[0] + a * r, pa[1]], [pa[0] + a * r, pb[1] + b * r], [pb[0], pb[1] + b * r], pb]
          : [pa, left, right, pb];
      return roundPolyline(points, cornerRadius(s));
    }
    const x = u.x + a * (r + u.w / 2),
      y = u.y + b * (r + u.h / 2);
    controls = [
      [x + b * r * 0.8, y - a * r * 0.8],
      [x - b * r * 0.8, y + a * r * 0.8],
    ];
    curved = true;
  } else if (!controls.length && shape === 'polyline' && s.router) {
    const r = typeof s.router === 'object' ? s.router : { type: 'orth' };
    controls = orthogonal(p, q, obstacles, finite(r.padding, 10));
  } else if (!controls.length && curved) {
    const offset = s.curveOffset ?? (e.offset || 24),
      fraction = s.curvePosition;
    const control = (position: number, distance: number): Point => [
      p[0] + dx * position - (dy / len) * distance,
      p[1] + dy * position + (dx / len) * distance,
    ];
    if (shape === 'cubic-horizontal')
      controls = [
        [p[0] + dx * 0.5, p[1]],
        [p[0] + dx * 0.5, q[1]],
      ];
    else if (shape === 'cubic-vertical')
      controls = [
        [p[0], p[1] + dy * 0.5],
        [q[0], p[1] + dy * 0.5],
      ];
    else if (shape === 'cubic-radial') {
      const [cx, cy] = (s.center as Point) || [0, 0];
      // Both handles lie on the ring halfway between the two radii.
      // A node at the center borrows its neighbor's direction.
      const r1 = Math.hypot(p[0] - cx, p[1] - cy);
      const r2 = Math.hypot(q[0] - cx, q[1] - cy);
      if (Math.abs(r2 - r1) > 1e-8) {
        const radius = (r1 + r2) / 2;
        const handle = ([x, y]: Point, r: number): Point => [
          cx + ((x - cx) * radius) / r,
          cy + ((y - cy) * radius) / r,
        ];
        controls = [r1 > 1e-8 ? handle(p, r1) : handle(q, r2), r2 > 1e-8 ? handle(q, r2) : handle(p, r1)];
      }
    } else if (shape === 'cubic') {
      const arr = Array.isArray(offset) ? offset : [offset, -offset],
        f = Array.isArray(fraction) ? fraction : [0.33, 0.67];
      controls = [control(f[0], arr[0]), control(f[1] ?? 0.67, arr[1] ?? 0)];
    } else controls = [control(finite(fraction, 0.5), finite(offset, 24))];
  }
  controls = controls.filter((c) => (c[0] !== p[0] || c[1] !== p[1]) && (c[0] !== q[0] || c[1] !== q[1]));
  const a = start || boundary(u, ...((controls[0] || q).slice(0, 2) as [number, number]));
  const b = end || boundary(v, ...((controls.at(-1) || p).slice(0, 2) as [number, number]));
  if (curved && controls.length) return curve(a, controls[0], b, controls[1]);
  return roundPolyline([a, ...controls, b], cornerRadius(s));
}
