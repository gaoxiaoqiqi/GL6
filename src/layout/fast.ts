import { attraction } from './simd.js';
import { ForceAtlas2Layout, FruchtermanLayout, MDSLayout, RadialLayout } from '@antv/layout';

// Drop-in replacements for the hot loops of four @antv/layout 2.1.1 solvers.
// Each one repeats the solver's arithmetic in the same order on flat typed
// arrays, so positions stay bit-for-bit those of @antv/layout (and of G6), which
// tests/layout.test.mjs checks. Anything these loops do not cover, such as
// radial sortBy or 3D fruchterman, is handed back to the original solver.

/** Hop counts between every pair of nodes, row by row. Unreachable pairs are Infinity. */
function hops(model: any, n: number) {
  const index = new Map<unknown, number>();
  let next = 0;
  model.forEachNode((node: any) => index.set(node.id, next++));
  const adjacent: number[][] = Array.from({ length: n }, () => []);
  model.forEachEdge((edge: any) => {
    const s = index.get(edge.source),
      t = index.get(edge.target);
    if (s == null || t == null) return;
    adjacent[s].push(t);
    adjacent[t].push(s);
  });
  const distances = new Float64Array(n * n).fill(Infinity);
  const queue = new Int32Array(n);
  for (let source = 0; source < n; source++) {
    const row = source * n;
    distances[row + source] = 0;
    queue[0] = source;
    for (let head = 0, tail = 1; head < tail; head++) {
      const u = queue[head],
        d = distances[row + u] + 1;
      for (const v of adjacent[u])
        if (distances[row + v] === Infinity) {
          distances[row + v] = d;
          queue[tail++] = v;
        }
    }
  }
  return distances;
}

function hypotenuse(a: number, b: number) {
  if (Math.abs(a) > Math.abs(b)) {
    const r = b / a;
    return Math.abs(a) * Math.sqrt(1 + r * r);
  }
  if (b !== 0) {
    const r = a / b;
    return Math.abs(b) * Math.sqrt(1 + r * r);
  }
  return 0;
}

/**
 * Apply the Householder reflection held in row k to every later row, from column k on.
 * Four rows share a pass so that their sums do not wait on one another. Each sum
 * still adds its terms in column order, which keeps the result unchanged.
 */
function reflect(m: Float64Array, n: number, k: number) {
  const kn = k * n,
    pivot = m[kn + k];
  let j = k + 1;
  for (; j + 3 < n; j += 4) {
    const a = j * n,
      b = a + n,
      c = b + n,
      d = c + n;
    let ta = 0,
      tb = 0,
      tc = 0,
      td = 0;
    for (let i = k; i < n; i++) {
      const v = m[kn + i];
      ta += v * m[a + i];
      tb += v * m[b + i];
      tc += v * m[c + i];
      td += v * m[d + i];
    }
    ta = -ta / pivot;
    tb = -tb / pivot;
    tc = -tc / pivot;
    td = -td / pivot;
    for (let i = k; i < n; i++) {
      const v = m[kn + i];
      m[a + i] += ta * v;
      m[b + i] += tb * v;
      m[c + i] += tc * v;
      m[d + i] += td * v;
    }
  }
  for (; j < n; j++) {
    const jn = j * n;
    let t = 0;
    for (let i = k; i < n; i++) t += m[kn + i] * m[jn + i];
    t = -t / pivot;
    for (let i = k; i < n; i++) m[jn + i] += t * m[kn + i];
  }
}

/**
 * Apply the reflection held in e to the block from (k, k) on, from the other side.
 * Each work[i] still sums over the rows in ascending order. Four rows share a pass to spare
 * loading and storing the sum for every row.
 */
function combine(a: Float64Array, n: number, k: number, e: Float64Array, work: Float64Array) {
  work.fill(0, k, n);
  let j = k;
  for (; j + 3 < n; j += 4) {
    const p = j * n,
      q = p + n,
      r = q + n,
      s = r + n;
    const ep = e[j],
      eq = e[j + 1],
      er = e[j + 2],
      es = e[j + 3];
    for (let i = k; i < n; i++)
      work[i] = work[i] + ep * a[p + i] + eq * a[q + i] + er * a[r + i] + es * a[s + i];
  }
  for (; j < n; j++) {
    const jn = j * n,
      ej = e[j];
    for (let i = k; i < n; i++) work[i] += ej * a[jn + i];
  }
  for (let j = k; j < n; j++) {
    const jn = j * n,
      t = -e[j] / e[k];
    for (let i = k; i < n; i++) a[jn + i] += t * work[i];
  }
}

/**
 * Classical multidimensional scaling of an n by n distance matrix into the plane.
 * This is the singular value decomposition that @antv/layout takes from ml-matrix,
 * for a square matrix and without the right singular vectors, which MDS never reads.
 * Returns x and y interleaved.
 */
function scale(distances: Float64Array, n: number) {
  const rows = new Float64Array(n),
    columns = new Float64Array(n);
  let total = 0;
  // `a` holds the transpose of the centred matrix, as ml-matrix decomposes it.
  const a = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const d = distances[i * n + j];
      const value = -0.5 * d * d;
      a[j * n + i] = value;
      rows[i] += value;
      columns[j] += value;
      total += value;
    }
  total /= n * n;
  for (let i = 0; i < n; i++) {
    rows[i] /= n;
    columns[i] /= n;
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) a[j * n + i] = a[j * n + i] + total - rows[j] - columns[i];

  const s = new Float64Array(n),
    e = new Float64Array(n),
    work = new Float64Array(n);
  const u = new Float64Array(n * n);
  const nct = n - 1,
    nrt = Math.max(0, n - 2);
  for (let k = 0; k < nct; k++) {
    const kn = k * n;
    s[k] = 0;
    for (let i = k; i < n; i++) s[k] = hypotenuse(s[k], a[kn + i]);
    if (s[k] !== 0) {
      if (a[kn + k] < 0) s[k] = -s[k];
      for (let i = k; i < n; i++) a[kn + i] /= s[k];
      a[kn + k] += 1;
    }
    s[k] = -s[k];
    if (s[k] !== 0) reflect(a, n, k);
    for (let j = k + 1; j < n; j++) e[j] = a[j * n + k];
    for (let i = k; i < n; i++) u[kn + i] = a[kn + i];
    if (k < nrt) {
      e[k] = 0;
      for (let i = k + 1; i < n; i++) e[k] = hypotenuse(e[k], e[i]);
      if (e[k] !== 0) {
        if (e[k + 1] < 0) e[k] = 0 - e[k];
        for (let i = k + 1; i < n; i++) e[i] /= e[k];
        e[k + 1] += 1;
      }
      e[k] = -e[k];
      if (e[k] !== 0) {
        combine(a, n, k + 1, e, work);
      }
    }
  }
  let p = n;
  s[nct] = a[nct * n + nct];
  if (nrt + 1 < p) e[nrt] = a[(p - 1) * n + nrt];
  e[p - 1] = 0;
  u[nct * n + nct] = 1;
  for (let k = nct - 1; k >= 0; k--) {
    const kn = k * n;
    if (s[k] !== 0) {
      reflect(u, n, k);
      for (let i = k; i < n; i++) u[kn + i] = -u[kn + i];
      u[kn + k] = 1 + u[kn + k];
      for (let i = 0; i < k - 1; i++) u[kn + i] = 0;
    } else {
      for (let i = 0; i < n; i++) u[kn + i] = 0;
      u[kn + k] = 1;
    }
  }
  const rotate = (x: number, y: number, cs: number, sn: number) => {
    const xn = x * n,
      yn = y * n;
    for (let i = 0; i < n; i++) {
      const t = cs * u[xn + i] + sn * u[yn + i];
      u[yn + i] = -sn * u[xn + i] + cs * u[yn + i];
      u[xn + i] = t;
    }
  };
  const pp = p - 1;
  const eps = Number.EPSILON;
  while (p > 0) {
    let k: number, kase: number;
    for (k = p - 2; k >= -1; k--) {
      if (k === -1) break;
      const alpha = Number.MIN_VALUE + eps * Math.abs(s[k] + Math.abs(s[k + 1]));
      if (Math.abs(e[k]) <= alpha || Number.isNaN(e[k])) {
        e[k] = 0;
        break;
      }
    }
    if (k === p - 2) kase = 4;
    else {
      let ks: number;
      for (ks = p - 1; ks >= k; ks--) {
        if (ks === k) break;
        const t = (ks !== p ? Math.abs(e[ks]) : 0) + (ks !== k + 1 ? Math.abs(e[ks - 1]) : 0);
        if (Math.abs(s[ks]) <= eps * t) {
          s[ks] = 0;
          break;
        }
      }
      if (ks === k) kase = 3;
      else if (ks === p - 1) kase = 1;
      else {
        kase = 2;
        k = ks;
      }
    }
    k++;
    if (kase === 1) {
      let f = e[p - 2];
      e[p - 2] = 0;
      for (let j = p - 2; j >= k; j--) {
        const t = hypotenuse(s[j], f);
        const cs = s[j] / t,
          sn = f / t;
        s[j] = t;
        if (j !== k) {
          f = -sn * e[j - 1];
          e[j - 1] = cs * e[j - 1];
        }
      }
    } else if (kase === 2) {
      let f = e[k - 1];
      e[k - 1] = 0;
      for (let j = k; j < p; j++) {
        const t = hypotenuse(s[j], f);
        const cs = s[j] / t,
          sn = f / t;
        s[j] = t;
        f = -sn * e[j];
        e[j] = cs * e[j];
        rotate(j, k - 1, cs, sn);
      }
    } else if (kase === 3) {
      const scale = Math.max(
        Math.abs(s[p - 1]),
        Math.abs(s[p - 2]),
        Math.abs(e[p - 2]),
        Math.abs(s[k]),
        Math.abs(e[k]),
      );
      const sp = s[p - 1] / scale,
        spm1 = s[p - 2] / scale,
        epm1 = e[p - 2] / scale,
        sk = s[k] / scale,
        ek = e[k] / scale;
      const b = ((spm1 + sp) * (spm1 - sp) + epm1 * epm1) / 2;
      const c = sp * epm1 * (sp * epm1);
      let shift = 0;
      if (b !== 0 || c !== 0) {
        shift = b < 0 ? 0 - Math.sqrt(b * b + c) : Math.sqrt(b * b + c);
        shift = c / (b + shift);
      }
      let f = (sk + sp) * (sk - sp) + shift;
      let g = sk * ek;
      for (let j = k; j < p - 1; j++) {
        let t = hypotenuse(f, g);
        if (t === 0) t = Number.MIN_VALUE;
        let cs = f / t,
          sn = g / t;
        if (j !== k) e[j - 1] = t;
        f = cs * s[j] + sn * e[j];
        e[j] = cs * e[j] - sn * s[j];
        g = sn * s[j + 1];
        s[j + 1] = cs * s[j + 1];
        t = hypotenuse(f, g);
        if (t === 0) t = Number.MIN_VALUE;
        cs = f / t;
        sn = g / t;
        s[j] = t;
        f = cs * e[j] + sn * s[j + 1];
        s[j + 1] = -sn * e[j] + cs * s[j + 1];
        g = sn * e[j + 1];
        e[j + 1] = cs * e[j + 1];
        if (j < n - 1) rotate(j, j + 1, cs, sn);
      }
      e[p - 2] = f;
    } else {
      if (s[k] <= 0) s[k] = s[k] < 0 ? -s[k] : 0;
      while (k < pp) {
        if (s[k] >= s[k + 1]) break;
        const t = s[k];
        s[k] = s[k + 1];
        s[k + 1] = t;
        if (k < n - 1) {
          const kn = k * n;
          for (let i = 0; i < n; i++) {
            const v = u[kn + n + i];
            u[kn + n + i] = u[kn + i];
            u[kn + i] = v;
          }
        }
        k++;
      }
      p--;
    }
  }
  const x = Math.sqrt(s[0]),
    y = Math.sqrt(s[1]);
  const points = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    points[i * 2] = u[i] * x;
    points[i * 2 + 1] = u[n + i] * y;
  }
  return points;
}

/** The solver's own viewport, or nothing where it would fall back to the window size. */
function viewport(options: any) {
  const { width, height, center } = options;
  return width == null || height == null || !Array.isArray(center) ? undefined : { width, height, center };
}

export class MDS extends MDSLayout {
  protected override async layout() {
    const model = this.model as any;
    const options = this.options as any;
    const n: number = model.nodeCount();
    const view = viewport(options);
    if (n < 2 || !view) return super.layout();
    const { linkDistance = 50 } = options;
    const distances = hops(model, n);
    let max = -Infinity;
    for (const d of distances) if (d !== Infinity && max < d) max = d;
    for (let i = 0; i < distances.length; i++)
      distances[i] = (distances[i] === Infinity ? max : distances[i]) * linkDistance;
    const points = scale(distances, n);
    const nodes = model.nodes();
    for (let i = 0; i < n; i++) {
      nodes[i].x = points[i * 2] + view.center[0];
      nodes[i].y = points[i * 2 + 1] + view.center[1];
    }
  }
}

/** The size triple of @antv/layout: a number repeats, and missing entries copy the first. */
function triple(size: any): [number, number, number] {
  if (!size) return [0, 0, 0];
  if (typeof size === 'number') return [size, size, size];
  if (Array.isArray(size) && size.length === 0) return [0, 0, 0];
  const [x, y = x, z = x] = size;
  return [x, y, z];
}

export class Radial extends RadialLayout {
  protected override async layout() {
    const model = this.model as any;
    const options = this.options as any;
    const n: number = model.nodeCount();
    const view = viewport(options);
    const spacing = options.nodeSpacing;
    // Sorted rings and size expressions stay with the original solver.
    const sized =
      !options.preventOverlap ||
      (typeof options.nodeSize === 'function' &&
        (spacing == null || typeof spacing === 'number' || typeof spacing === 'function'));
    if (n < 2 || !view || options.sortBy || !sized) return super.layout();
    const { width, height, center } = view;
    const {
      linkDistance = 50,
      maxIteration = 1000,
      maxPreventOverlapIteration = 200,
      unitRadius: fixedUnit,
    } = options;
    const nodes: any[] = model.nodes();
    const focusNode = (options.focusNode && model.node(options.focusNode)) || model.firstNode();
    const focus: number = model.nodeIndexOf(focusNode.id);
    const distances = hops(model, n);
    const at = (i: number, j: number) => distances[i * n + j];
    const put = (i: number, j: number, value: number) => (distances[i * n + j] = value);

    // Components that the focus cannot reach are placed one ring beyond the farthest reachable node.
    let farthest = 0;
    for (let i = 0; i < n; i++) if (at(focus, i) !== Infinity) farthest = Math.max(farthest, at(focus, i));
    const step = farthest + 1;
    for (let i = 0; i < n; i++)
      if (at(focus, i) === Infinity) {
        put(focus, i, step);
        put(i, focus, step);
        for (let j = 0; j < n; j++)
          if (at(i, j) !== Infinity && at(focus, j) === Infinity) {
            put(focus, j, step + at(i, j));
            put(j, focus, step + at(i, j));
          }
      }
    for (let i = 0; i < n; i++) {
      if (i === focus) continue;
      for (let j = 0; j < n; j++)
        if (at(i, j) === Infinity) put(i, j, Math.abs(at(focus, i) - at(focus, j)) || 1);
    }

    const semiWidth = (width - center[0] > center[0] ? center[0] : width - center[0]) || width / 2;
    const semiHeight = (height - center[1] > center[1] ? center[1] : height - center[1]) || height / 2;
    let rings = -Infinity;
    for (let i = 0; i < n; i++) rings = Math.max(rings, at(focus, i));
    const unitRadius = fixedUnit ?? Math.min(semiWidth, semiHeight) / rings;
    const radii = new Float64Array(n);
    for (let i = 0; i < n; i++) radii[i] = at(focus, i) * unitRadius;

    const ideal = new Float64Array(n * n);
    const { xs, ys, wanted, weights, sums, stride, pull } = attraction(n);
    const baseLink = (linkDistance + unitRadius) / 2;
    for (let i = 0; i < n; i++) {
      const ringScale = radii[i] / unitRadius || 1;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const d = radii[i] === radii[j] ? (at(i, j) * linkDistance) / ringScale : at(i, j) * baseLink;
        ideal[i * n + j] = d;
        if (d !== 0) weights[i * stride + j] = 1 / (d * d);
      }
    }

    const points = scale(ideal, n);
    for (let i = 0; i < n; i++) {
      xs[i] = points[i * 2] - points[focus * 2];
      ys[i] = points[i * 2 + 1] - points[focus * 2 + 1];
    }
    // The weights never change, so each row adds up to the same total in every step.
    // The solver reads the ideal distances by column. Store them by row instead.
    const totals = new Float64Array(n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if (i !== j) totals[i] += weights[i * stride + j];
        wanted[i * stride + j] = ideal[j * n + i];
      }
    for (let step = 0; step <= maxIteration; step++) {
      const param = step / maxIteration;
      const vparam = 1 - param;
      for (let i = 0; i < n; i++) {
        if (i === focus) continue;
        const vx = xs[i],
          vy = ys[i];
        const origin = Math.sqrt(vx * vx + vy * vy);
        const reciprocal = origin === 0 ? 0 : 1 / origin;
        pull(i);
        let xm = sums[0],
          ym = sums[1];
        let denominator = totals[i];
        const ring = radii[i] === 0 ? 0 : 1 / radii[i];
        denominator *= vparam;
        denominator += param * ring * ring;
        xm *= vparam;
        xm += param * ring * vx * reciprocal;
        ym *= vparam;
        ym += param * ring * vy * reciprocal;
        xs[i] = xm / denominator;
        ys[i] = ym / denominator;
      }
    }
    for (let i = 0; i < n; i++) {
      xs[i] += center[0];
      ys[i] += center[1];
    }

    if (options.preventOverlap) {
      const sizes = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const original = nodes[i]._original;
        const size = triple(options.nodeSize(original));
        const gap = triple(typeof spacing === 'function' ? spacing(original) : spacing);
        sizes[i] = Math.max(size[0] + gap[0], size[1] + gap[1], size[2] + gap[2]);
      }
      // Only nodes on the same ring repel each other, so each node needs just its ring's later members.
      const ringOf = new Map<number, number[]>();
      const members: number[][] = [],
        position = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        let ring = ringOf.get(radii[i]);
        if (!ring) ringOf.set(radii[i], (ring = []));
        position[i] = ring.length;
        ring.push(i);
        members.push(ring);
      }
      const k = n / 4.5;
      const strict = Boolean(options.strictRadial);
      const limit = (width / 10) * (100 / 800);
      const fx = xs[focus],
        fy = ys[focus];
      const dx = new Float64Array(n),
        dy = new Float64Array(n);
      for (let iteration = 0; iteration < maxPreventOverlapIteration; iteration++) {
        dx.fill(0);
        dy.fill(0);
        for (let i = 0; i < n; i++) {
          const ring = members[i];
          for (let m = position[i] + 1; m < ring.length; m++) {
            const j = ring[m];
            let vx = xs[i] - xs[j],
              vy = ys[i] - ys[j];
            let length = Math.sqrt(vx * vx + vy * vy);
            if (length === 0) {
              length = 1;
              vx = -0.01;
              vy = -0.01;
            }
            if (length < sizes[j] / 2 + sizes[i] / 2) {
              const common = (k * k) / length;
              const mx = (vx / length) * common,
                my = (vy / length) * common;
              dx[i] += mx;
              dy[i] += my;
              dx[j] -= mx;
              dy[j] -= my;
            }
          }
        }
        let total = 0,
          moved = 0;
        for (let i = 0; i < n; i++) {
          // An untouched node stays put, and so does the focus.
          if (i === focus || (dx[i] === 0 && dy[i] === 0)) continue;
          if (strict) {
            const vx = xs[i] - fx,
              vy = ys[i] - fy;
            const length = Math.sqrt(vx * vx + vy * vy);
            let px = vy / length,
              py = -vx / length;
            const pushed = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]);
            let alpha = Math.acos((px * dx[i] + py * dy[i]) / pushed);
            if (alpha > Math.PI / 2) {
              alpha -= Math.PI / 2;
              px *= -1;
              py *= -1;
            }
            const along = Math.cos(alpha) * pushed;
            dx[i] = px * along;
            dy[i] = py * along;
          }
          const length = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]);
          if (!(length > 0)) continue;
          const travel = Math.min(limit, length);
          xs[i] += (dx[i] / length) * travel;
          ys[i] += (dy[i] / length) * travel;
          if (strict) {
            let vx = xs[i] - fx,
              vy = ys[i] - fy;
            const fromFocus = Math.sqrt(vx * vx + vy * vy);
            vx = (vx / fromFocus) * radii[i];
            vy = (vy / fromFocus) * radii[i];
            xs[i] = fx + vx;
            ys[i] = fy + vy;
          }
          total += travel;
          moved++;
        }
        if ((moved > 0 ? total / moved : 0) < k * 2e-3) break;
      }
    }
    for (let i = 0; i < n; i++) {
      nodes[i].x = xs[i];
      nodes[i].y = ys[i];
    }
  }
}

/** Replace one method of a solver's simulation, keeping the original for the cases the fast loop skips. */
function swap(layout: any, method: string, fast: (this: any, original: () => void, ...args: any[]) => void) {
  const simulation = typeof layout.setSimulation === 'function' ? layout.setSimulation() : undefined;
  const original = simulation?.[method];
  if (typeof original !== 'function' || original.fast) return;
  const replacement = function (this: any, ...args: any[]) {
    return fast.call(this, () => original.apply(this, args), ...args);
  };
  replacement.fast = true;
  simulation[method] = replacement;
}

function repel(this: any, original: () => void) {
  const { model, options, displacements, k2 } = this;
  if (options.dimensions === 3) return original();
  const nodes: any[] = model.nodes();
  const n = nodes.length;
  const x = new Float64Array(n),
    y = new Float64Array(n),
    dx = new Float64Array(n),
    dy = new Float64Array(n);
  const fixed = new Uint8Array(n);
  const moves: { x: number; y: number }[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const node = nodes[i];
    x[i] = node.x;
    y[i] = node.y;
    fixed[i] = node.fx != null && node.fy != null ? 1 : 0;
    const move = (moves[i] = displacements.get(node.id));
    dx[i] = move.x;
    dy[i] = move.y;
  }
  for (let i = 0; i < n; i++) {
    const xi = x[i],
      yi = y[i],
      pinned = fixed[i];
    let mx = dx[i],
      my = dy[i];
    for (let j = i + 1; j < n; j++) {
      let vx = xi - x[j],
        vy = yi - y[j];
      let square = vx * vx + vy * vy;
      if (square === 0) {
        square = 1;
        vx = 0.01;
        vy = 0.01;
      }
      const common = k2 / square;
      const px = vx * common,
        py = vy * common;
      if (!pinned && !fixed[j]) {
        mx += px;
        my += py;
        dx[j] -= px;
        dy[j] -= py;
      } else if (pinned && !fixed[j]) {
        dx[j] -= px * 2;
        dy[j] -= py * 2;
      } else if (!pinned && fixed[j]) {
        mx += px * 2;
        my += py * 2;
      }
    }
    dx[i] = mx;
    dy[i] = my;
  }
  for (let i = 0; i < n; i++) {
    moves[i].x = dx[i];
    moves[i].y = dy[i];
  }
}

export class Fruchterman extends FruchtermanLayout {
  protected override layout() {
    swap(this, 'calculateRepulsive', repel);
    return super.layout();
  }
}

function repelWithGravity(this: any, _original: () => void, _iteration: number, overlapStrength: number) {
  const { model, options, forces, sizes } = this;
  const { preventOverlap, kr, kg, center, prune } = options;
  const nodes: any[] = model.nodes();
  const n = nodes.length;
  const x = new Float64Array(n),
    y = new Float64Array(n),
    fx = new Float64Array(n),
    fy = new Float64Array(n),
    size = new Float64Array(n),
    degree = new Float64Array(n);
  const totals: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const { id } = nodes[i];
    x[i] = nodes[i].x;
    y[i] = nodes[i].y;
    degree[i] = model.degree(id);
    if (preventOverlap) size[i] = sizes[id];
    const force = (totals[i] = forces[id]);
    fx[i] = force[0];
    fy[i] = force[1];
  }
  for (let i = 0; i < n; i++) {
    const xi = x[i],
      yi = y[i],
      leaf = degree[i] <= 1;
    const touching = overlapStrength * (degree[i] + 1),
      apart = kr * (degree[i] + 1);
    let sx = fx[i],
      sy = fy[i];
    for (let j = i + 1; j < n; j++) {
      if (prune && (leaf || degree[j] <= 1)) continue;
      const vx = x[j] - xi,
        vy = y[j] - yi;
      let distance = Math.hypot(vx, vy);
      distance = distance < 1e-4 ? 1e-4 : distance;
      const nx = vx / distance,
        ny = vy / distance;
      let strength: number;
      if (preventOverlap) {
        const overlap = distance - size[i] - size[j];
        if (overlap < 0) strength = touching * (degree[j] + 1);
        else if (overlap === 0) strength = 0;
        else strength = (apart * (degree[j] + 1)) / overlap;
      } else strength = (apart * (degree[j] + 1)) / distance;
      sx -= strength * nx;
      sy -= strength * ny;
      fx[j] += strength * nx;
      fy[j] += strength * ny;
    }
    const gx = xi - center[0],
      gy = yi - center[1];
    let distance = Math.hypot(gx, gy);
    distance = distance < 1e-4 ? 1e-4 : distance;
    const gravity = kg * (degree[i] + 1);
    fx[i] = sx - gravity * (gx / distance);
    fy[i] = sy - gravity * (gy / distance);
  }
  for (let i = 0; i < n; i++) {
    totals[i][0] = fx[i];
    totals[i][1] = fy[i];
  }
}

export class ForceAtlas2 extends ForceAtlas2Layout {
  protected override layout(options: any) {
    swap(this, 'calculateRepulsiveGravity', repelWithGravity);
    return super.layout(options);
  }
}
