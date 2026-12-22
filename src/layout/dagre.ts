import { DagreLayout } from '@antv/layout';

// A flat rewrite of dagre 0.8.5 (MIT, Copyright (c) 2012-2014 Chris Pettitt) as bundled in
// @antv/layout 2.1.1, for plain graphs with the default ranker. The original keeps every node, edge
// and dummy in string-keyed objects and spends nearly all of its time there. This version numbers
// them and repeats each decision and each sum in the same order, so coordinates stay bit-for-bit
// those of dagre, which tests/layout.test.mjs checks. Clusters, other rankers, self loops and
// unusual options are handed back to the original.

interface Settings {
  nodesep: number;
  edgesep: number;
  ranksep: number;
  marginx: number;
  marginy: number;
  rankdir: string;
  align?: string;
}
interface Input {
  /** Number of nodes, in the order in which an object with their ids as keys lists them. */
  n: number;
  /** How many of them have ids that look like array indices. These come first, in ascending order. */
  numeric: number;
  width: Float64Array;
  height: Float64Array;
  edges: DagreEdge[];
}
interface DagreEdge {
  source: number;
  target: number;
  width: number;
  height: number;
  labelpos: string;
  labeloffset: number;
  minlen: number;
  weight: number;
  reversed: boolean;
  /** Rank of the label, half way between both ends. */
  labelRank?: number;
  label?: { x: number; y: number };
  first: number;
  count: number;
  points: [number, number][];
}

/** Lists of numbers per node, stored back to back in the order they were added. */
class Buckets {
  start: Int32Array;
  items: Int32Array;
  constructor(count: number, owners: Int32Array | number[], size = owners.length) {
    this.start = new Int32Array(count + 1);
    this.items = new Int32Array(size);
    for (let i = 0; i < size; i++) this.start[owners[i] + 1]++;
    for (let i = 0; i < count; i++) this.start[i + 1] += this.start[i];
    const next = this.start.slice(0, count);
    for (let i = 0; i < size; i++) this.items[next[owners[i]]++] = i;
  }
}

/** Reverse the edges that close a cycle in a depth-first search. They move behind all others. */
function breakCycles(n: number, edges: DagreEdge[]) {
  const out = new Buckets(
    n,
    edges.map((e) => e.source),
  );
  const state = new Uint8Array(n),
    next = out.start.slice(0, n);
  const back: DagreEdge[] = [];
  const stack: number[] = [];
  for (let root = 0; root < n; root++) {
    if (state[root]) continue;
    state[root] = 1;
    stack.push(root);
    while (stack.length) {
      const v = stack[stack.length - 1];
      if (next[v] === out.start[v + 1]) {
        state[v] = 2;
        stack.pop();
        continue;
      }
      const e = edges[out.items[next[v]++]];
      if (state[e.target] === 1) back.push(e);
      else if (!state[e.target]) {
        state[e.target] = 1;
        stack.push(e.target);
      }
    }
  }
  if (!back.length) return edges;
  for (const e of back) {
    e.reversed = true;
    [e.source, e.target] = [e.target, e.source];
  }
  return [...edges.filter((e) => !e.reversed), ...back];
}

/** Assign ranks with the network simplex method. */
function rankNodes(n: number, numeric: number, edges: DagreEdge[]) {
  // A root above everything keeps the graph connected. Parallel edges are merged.
  const root = n,
    count = n + 1;
  const tails: number[] = [],
    heads: number[] = [],
    weights: number[] = [],
    lengths: number[] = [];
  const known = new Map<number, number>();
  for (const e of edges) {
    const key = e.source * count + e.target;
    const same = known.get(key);
    if (same === undefined) {
      known.set(key, tails.length);
      tails.push(e.source);
      heads.push(e.target);
      weights.push(e.weight);
      lengths.push(Math.max(1, e.minlen));
    } else {
      weights[same] += e.weight;
      lengths[same] = Math.max(lengths[same], e.minlen);
    }
  }
  for (let v = 0; v < n; v++) {
    tails.push(root);
    heads.push(v);
    weights.push(0);
    lengths.push(1);
  }
  const m = tails.length;
  const tail = Int32Array.from(tails),
    head = Int32Array.from(heads),
    weight = Float64Array.from(weights),
    minlen = Float64Array.from(lengths);
  const incoming = new Buckets(count, head),
    outgoing = new Buckets(count, tail);
  // Every edge of a node: first the incoming ones, then the outgoing ones.
  const start = new Int32Array(count + 1),
    touching = new Int32Array(m * 2);
  let filled = 0;
  for (let v = 0; v < count; v++) {
    for (let i = incoming.start[v]; i < incoming.start[v + 1]; i++) touching[filled++] = incoming.items[i];
    for (let i = outgoing.start[v]; i < outgoing.start[v + 1]; i++) touching[filled++] = outgoing.items[i];
    start[v + 1] = filled;
  }

  // Longest path to a sink. Walk the nodes backwards from the sinks.
  const rank = new Float64Array(count);
  const open = new Int32Array(count);
  const queue: number[] = [];
  for (let v = 0; v < count; v++) {
    open[v] = outgoing.start[v + 1] - outgoing.start[v];
    if (!open[v]) queue.push(v);
    else rank[v] = Infinity;
  }
  for (let at = 0; at < queue.length; at++) {
    const w = queue[at];
    for (let i = incoming.start[w]; i < incoming.start[w + 1]; i++) {
      const e = incoming.items[i],
        v = tail[e];
      rank[v] = Math.min(rank[v], rank[w] - minlen[e]);
      if (!--open[v]) queue.push(v);
    }
  }
  const slack = (e: number) => rank[head[e]] - rank[tail[e]] - minlen[e];

  // Grow a spanning tree of edges without slack.
  const inside = new Uint8Array(count),
    inTree = new Uint8Array(m);
  const treeNodes = [0],
    treeEdges: number[] = [];
  inside[0] = 1;
  const next = new Int32Array(count),
    stack: number[] = [];
  const grow = (from: number) => {
    stack.push(from);
    next[from] = start[from];
    while (stack.length) {
      const v = stack[stack.length - 1];
      if (next[v] === start[v + 1]) {
        stack.pop();
        continue;
      }
      const e = touching[next[v]++];
      const w = tail[e] === v ? head[e] : tail[e];
      if (inside[w] || slack(e)) continue;
      inside[w] = 1;
      inTree[e] = 1;
      treeNodes.push(w);
      treeEdges.push(e);
      next[w] = start[w];
      stack.push(w);
    }
  };
  // The original lists tree nodes as object keys: index-like ids ascending, then the rest as added.
  const listed = () => [
    ...treeNodes.filter((v) => v < numeric).sort((a, b) => a - b),
    ...treeNodes.filter((v) => v >= numeric),
  ];
  for (;;) {
    for (const v of listed()) grow(v);
    if (treeNodes.length >= count) break;
    let best = -1,
      least = Infinity;
    for (let e = 0; e < m; e++)
      if (inside[tail[e]] !== inside[head[e]]) {
        const value = slack(e);
        if (best < 0 || value < least) {
          best = e;
          least = value;
        }
      }
    const delta = inside[tail[best]] ? least : -least;
    for (const v of treeNodes) rank[v] += delta;
  }

  // Exchange tree edges with a negative cut value until none is left.
  const adjacent: number[][] = Array.from({ length: count }, () => []);
  for (const e of treeEdges) {
    adjacent[tail[e]].push(e);
    adjacent[head[e]].push(e);
  }
  const above = new Int32Array(count),
    enter = new Int32Array(count),
    leave = new Int32Array(count),
    walk = new Int32Array(count),
    pending = new Int32Array(count);
  const cut = new Float64Array(m);
  const number = () => {
    // Preorder numbers. A subtree is the range from enter to leave.
    let size = 0,
      top = 0;
    above[0] = -1;
    pending[top++] = 0;
    while (top) {
      const v = pending[--top];
      enter[v] = size;
      walk[size++] = v;
      leave[v] = size;
      for (const e of adjacent[v])
        if (e !== above[v]) {
          const w = tail[e] === v ? head[e] : tail[e];
          above[w] = e;
          pending[top++] = w;
        }
    }
    for (let i = size - 1; i > 0; i--) {
      const v = walk[i],
        e = above[v];
      const parent = tail[e] === v ? head[e] : tail[e];
      if (leave[v] > leave[parent]) leave[parent] = leave[v];
    }
    for (let i = size - 1; i > 0; i--) {
      const child = walk[i],
        up = above[child];
      const childIsTail = tail[up] === child;
      let value = weight[up];
      for (let k = start[child]; k < start[child + 1]; k++) {
        const e = touching[k];
        if (e === up) continue;
        const pointsToHead = (tail[e] === child) === childIsTail;
        value += pointsToHead ? weight[e] : -weight[e];
        if (inTree[e]) value += pointsToHead ? -cut[e] : cut[e];
      }
      cut[up] = value;
    }
  };
  number();
  for (;;) {
    const position = treeEdges.findIndex((e) => cut[e] < 0);
    if (position < 0) break;
    const old = treeEdges[position];
    const flip = above[head[old]] === old;
    const below = flip ? head[old] : tail[old];
    const low = enter[below],
      high = leave[below];
    let best = -1,
      least = Infinity;
    for (let e = 0; e < m; e++) {
      const a = enter[tail[e]],
        b = enter[head[e]];
      if ((a >= low && a < high) !== flip || (b >= low && b < high) === flip) continue;
      const value = slack(e);
      if (best < 0 || value < least) {
        best = e;
        least = value;
      }
    }
    // Fractional weights can leave a tiny negative rest. The original fails here. Keep the ranks.
    if (best < 0) break;
    treeEdges.splice(position, 1);
    treeEdges.push(best);
    inTree[old] = 0;
    inTree[best] = 1;
    for (const v of [tail[old], head[old]]) adjacent[v].splice(adjacent[v].indexOf(old), 1);
    adjacent[tail[best]].push(best);
    adjacent[head[best]].push(best);
    number();
    for (let i = 1; i < count; i++) {
      const v = walk[i],
        e = above[v];
      rank[v] = tail[e] === v ? rank[head[e]] - minlen[e] : rank[tail[e]] + minlen[e];
    }
  }
  let min = Infinity;
  for (let v = 0; v < n; v++) min = Math.min(min, rank[v]);
  for (let v = 0; v < n; v++) rank[v] -= min;
  return rank;
}

function layout(input: Input, settings: Settings) {
  const { n } = input;
  const { nodesep, edgesep, marginx, marginy, rankdir, align } = settings;
  const ranksep = settings.ranksep / 2;
  const vertical = rankdir === 'TB' || rankdir === 'BT';
  const direction = rankdir.toLowerCase();
  const sideways = direction === 'lr' || direction === 'rl';
  let { edges } = input;
  for (const e of edges) {
    e.minlen *= 2;
    if (e.labelpos !== 'c') {
      if (vertical) e.width += e.labeloffset;
      else e.height += e.labeloffset;
    }
  }
  edges = breakCycles(n, edges);
  const nodeRank = rankNodes(n, input.numeric, edges);

  // Split edges into segments of one rank each, with a dummy node between two of them.
  let total = n;
  for (const e of edges) {
    const from = nodeRank[e.source],
      to = nodeRank[e.target];
    if (e.width && e.height) e.labelRank = (to - from) / 2 + from;
    e.first = total;
    e.count = to - from - 1;
    total += e.count;
  }
  const rank = new Int32Array(total),
    width = new Float64Array(total),
    height = new Float64Array(total);
  const labels: (string | undefined)[] = new Array(total);
  rank.set(nodeRank.subarray(0, n));
  width.set(input.width);
  height.set(input.height);
  const segments = total - n + edges.length;
  const from = new Int32Array(segments),
    to = new Int32Array(segments),
    weight = new Float64Array(segments);
  let filled = 0;
  for (const e of edges) {
    let v = e.source;
    for (let i = 0; i < e.count; i++) {
      const dummy = e.first + i;
      rank[dummy] = rank[e.source] + 1 + i;
      if (rank[dummy] === e.labelRank) {
        width[dummy] = e.width;
        height[dummy] = e.height;
        labels[dummy] = e.labelpos;
      }
      from[filled] = v;
      to[filled] = dummy;
      weight[filled++] = e.weight;
      v = dummy;
    }
    from[filled] = v;
    to[filled] = e.target;
    weight[filled++] = e.weight;
  }
  const incoming = new Buckets(total, to),
    outgoing = new Buckets(total, from);
  let ranks = 0;
  for (let v = 0; v < total; v++) ranks = Math.max(ranks, rank[v] + 1);
  const byRank = new Buckets(ranks, rank);
  const { layers, order } = orderNodes(total, ranks, byRank, incoming, outgoing, from, to, weight);

  if (sideways)
    for (let v = 0; v < total; v++) {
      const w = width[v];
      width[v] = height[v];
      height[v] = w;
    }
  const y = new Float64Array(total);
  let top = 0;
  for (const layer of layers) {
    let tallest = -Infinity;
    for (const v of layer) tallest = Math.max(tallest, height[v]);
    for (const v of layer) y[v] = top + tallest / 2;
    top += tallest + ranksep;
  }
  const x = alignNodes({
    n,
    layers,
    order,
    incoming,
    outgoing,
    from,
    to,
    width,
    labels,
    nodesep,
    edgesep,
    align,
  });

  // Read the bends from the dummies and turn everything into the requested direction.
  const nodeX = x.slice(0, n),
    nodeY = y.slice(0, n);
  const flipped = direction === 'bt' || direction === 'rl';
  const place = (px: number, py: number): [number, number] => {
    if (flipped) py = -py;
    return sideways ? [py, px] : [px, py];
  };
  let minX = Infinity,
    maxX = 0,
    minY = Infinity,
    maxY = 0;
  const cover = (px: number, py: number, w: number, h: number) => {
    minX = Math.min(minX, px - w / 2);
    maxX = Math.max(maxX, px + w / 2);
    minY = Math.min(minY, py - h / 2);
    maxY = Math.max(maxY, py + h / 2);
  };
  for (let v = 0; v < n; v++) {
    [nodeX[v], nodeY[v]] = place(nodeX[v], nodeY[v]);
    cover(nodeX[v], nodeY[v], input.width[v], input.height[v]);
  }
  for (const e of edges) {
    let label: number | undefined;
    for (let i = 0; i < e.count; i++) {
      const v = e.first + i;
      e.points.push(place(x[v], y[v]));
      if (labels[v] !== undefined) label = v;
    }
    if (label === undefined) continue;
    // Labels take part in the bounds of the drawing.
    let w = width[label],
      lx = x[label];
    const h = height[label];
    if (e.labelpos !== 'c') w -= e.labeloffset;
    if (e.labelpos === 'l') lx -= w / 2 + e.labeloffset;
    else if (e.labelpos === 'r') lx += w / 2 + e.labeloffset;
    const [px, py] = place(lx, y[label]);
    if (sideways) cover(px, py, h, w);
    else cover(px, py, w, h);
  }
  minX -= marginx;
  minY -= marginy;
  for (let v = 0; v < n; v++) {
    nodeX[v] -= minX;
    nodeY[v] -= minY;
  }
  const border = (v: number, [px, py]: [number, number]): [number, number] => {
    const dx = px - nodeX[v],
      dy = py - nodeY[v];
    let w = input.width[v] / 2,
      h = input.height[v] / 2;
    if (!dx && !dy) throw new Error('Not possible to find intersection inside of the rectangle');
    if (Math.abs(dy) * w > Math.abs(dx) * h) {
      if (dy < 0) h = -h;
      return [nodeX[v] + (h * dx) / dy, nodeY[v] + h];
    }
    if (dx < 0) w = -w;
    return [nodeX[v] + w, nodeY[v] + (w * dy) / dx];
  };
  for (const e of edges) {
    for (const p of e.points) {
      p[0] -= minX;
      p[1] -= minY;
    }
    const first = border(e.source, e.points[0]),
      last = border(e.target, e.points[e.points.length - 1]);
    e.points.unshift(first);
    e.points.push(last);
    if (e.reversed) e.points.reverse();
  }
  return { x: nodeX, y: nodeY };
}

/** Order the nodes of each rank to reduce crossings. Sweep up and down until nothing improves. */
function orderNodes(
  total: number,
  ranks: number,
  byRank: Buckets,
  incoming: Buckets,
  outgoing: Buckets,
  from: Int32Array,
  to: Int32Array,
  weight: Float64Array,
) {
  const order = new Int32Array(total);
  const layers: Int32Array[] = [];
  for (let r = 0; r < ranks; r++) layers.push(new Int32Array(byRank.start[r + 1] - byRank.start[r]));
  const seen = new Uint8Array(total),
    size = new Int32Array(ranks);
  const rankOf = new Int32Array(total);
  for (let r = 0; r < ranks; r++)
    for (let i = byRank.start[r]; i < byRank.start[r + 1]; i++) rankOf[byRank.items[i]] = r;
  const stack: number[] = [];
  for (const start of byRank.items) {
    stack.push(start);
    while (stack.length) {
      const v = stack.pop()!;
      if (seen[v]) continue;
      seen[v] = 1;
      order[v] = size[rankOf[v]]++;
      layers[rankOf[v]][order[v]] = v;
      for (let i = outgoing.start[v + 1] - 1; i >= outgoing.start[v]; i--) stack.push(to[outgoing.items[i]]);
    }
  }

  const center = new Float64Array(total);
  const sweep = (r: number, edges: Buckets, ends: Int32Array, right: boolean) => {
    const begin = byRank.start[r],
      count = byRank.start[r + 1] - begin;
    const sortable: number[] = [],
      loose: number[] = [];
    for (let i = 0; i < count; i++) {
      const v = byRank.items[begin + i];
      if (edges.start[v] === edges.start[v + 1]) {
        loose.push(i);
        continue;
      }
      let sum = 0,
        all = 0;
      for (let k = edges.start[v]; k < edges.start[v + 1]; k++) {
        const e = edges.items[k];
        sum += weight[e] * order[ends[e]];
        all += weight[e];
      }
      center[i] = sum / all;
      sortable.push(i);
    }
    sortable.sort((a, b) => center[a] - center[b] || (right ? b - a : a - b));
    // Nodes without neighbors in the fixed rank stay close to where they were listed.
    let at = 0,
      used = 0;
    const fill = () => {
      while (used < loose.length && loose[used] <= at) order[byRank.items[begin + loose[used++]]] = at++;
    };
    fill();
    for (const i of sortable) {
      order[byRank.items[begin + i]] = at++;
      fill();
    }
  };
  const read = () => {
    for (let v = 0; v < total; v++) layers[rankOf[v]][order[v]] = v;
  };

  let widest = 1;
  for (const layer of layers) widest = Math.max(widest, layer.length);
  const tree = new Float64Array(4 * widest);
  const crossings = () => {
    let sum = 0;
    for (let r = 1; r < ranks; r++) {
      let first = 1;
      while (first < layers[r].length) first <<= 1;
      tree.fill(0, 0, 2 * first - 1);
      first--;
      let count = 0;
      for (const v of layers[r - 1]) {
        const begin = outgoing.start[v],
          end = outgoing.start[v + 1];
        let list: ArrayLike<number> = outgoing.items,
          i = begin,
          stop = end;
        if (end - begin > 1) {
          list = outgoing.items.slice(begin, end).sort((a, b) => order[to[a]] - order[to[b]]);
          i = 0;
          stop = list.length;
        }
        for (; i < stop; i++) {
          const w = weight[list[i]];
          let index = order[to[list[i]]] + first,
            passed = 0;
          tree[index] += w;
          while (index > 0) {
            if (index % 2) passed += tree[index + 1];
            index = (index - 1) >> 1;
            tree[index] += w;
          }
          count += w * passed;
        }
      }
      sum += count;
    }
    return sum;
  };

  let fewest = Infinity;
  const best = order.slice();
  for (let i = 0, idle = 0; idle < 4; i++, idle++) {
    const right = i % 4 >= 2;
    if (i % 2) for (let r = 1; r < ranks; r++) sweep(r, incoming, from, right);
    else for (let r = ranks - 2; r >= 0; r--) sweep(r, outgoing, to, right);
    read();
    const count = crossings();
    if (count < fewest) {
      idle = 0;
      fewest = count;
      best.set(order);
    }
  }
  order.set(best);
  read();
  return { layers, order };
}

interface Alignment {
  n: number;
  layers: Int32Array[];
  order: Int32Array;
  incoming: Buckets;
  outgoing: Buckets;
  from: Int32Array;
  to: Int32Array;
  width: Float64Array;
  labels: (string | undefined)[];
  nodesep: number;
  edgesep: number;
  align?: string;
}
/** Horizontal coordinates after Brandes and Köpf: the median of four extreme alignments. */
function alignNodes(input: Alignment) {
  const { n, layers, order, incoming, outgoing, from, to, width, labels, nodesep, edgesep, align } = input;
  const total = order.length;
  const isDummy = (v: number) => v >= n;
  // Segments that cross a long edge must not be made straight.
  const conflict = new Uint8Array(from.length);
  for (let r = 1; r < layers.length; r++) {
    const layer = layers[r],
      before = layers[r - 1].length;
    let left = 0,
      scanned = 0;
    for (let i = 0; i < layer.length; i++) {
      const v = layer[i];
      let inner = -1;
      if (isDummy(v) && isDummy(from[incoming.items[incoming.start[v]]]))
        inner = from[incoming.items[incoming.start[v]]];
      if (inner < 0 && i < layer.length - 1) continue;
      const right = inner < 0 ? before : order[inner];
      for (; scanned <= i; scanned++) {
        const s = layer[scanned];
        for (let k = incoming.start[s]; k < incoming.start[s + 1]; k++) {
          const e = incoming.items[k],
            u = from[e];
          if ((order[u] < left || right < order[u]) && !(isDummy(u) && isDummy(s))) conflict[e] = 1;
        }
      }
      left = right;
    }
  }
  const sorted = (edges: Buckets, ends: Int32Array) => {
    const items = edges.items.slice();
    for (let v = 0; v < total; v++)
      if (edges.start[v + 1] - edges.start[v] > 1)
        items.subarray(edges.start[v], edges.start[v + 1]).sort((a, b) => order[ends[a]] - order[ends[b]]);
    return items;
  };
  const upper = sorted(incoming, from),
    lower = sorted(outgoing, to);

  const separation = (v: number, u: number, reverse: boolean) => {
    let sum = 0;
    sum += width[v] / 2;
    let side = labels[v];
    let delta = side === 'l' ? -width[v] / 2 : side === 'r' ? width[v] / 2 : 0;
    if (delta) sum += reverse ? delta : -delta;
    sum += (isDummy(v) ? edgesep : nodesep) / 2;
    sum += (isDummy(u) ? edgesep : nodesep) / 2;
    sum += width[u] / 2;
    side = labels[u];
    delta = side === 'l' ? width[u] / 2 : side === 'r' ? -width[u] / 2 : 0;
    if (delta) sum += reverse ? delta : -delta;
    return Math.max(sum, 0);
  };

  const root = new Int32Array(total),
    link = new Int32Array(total),
    blocked = new Int32Array(total);
  const compact = (down: boolean, reverse: boolean) => {
    const edges = down ? outgoing : incoming,
      items = down ? lower : upper,
      ends = down ? to : from;
    for (let v = 0; v < total; v++) root[v] = link[v] = v;
    // Join each node with the median of its neighbors, unless that crosses an earlier one.
    for (let l = 0; l < layers.length; l++) {
      const r = down ? layers.length - 1 - l : l;
      const layer = layers[r];
      const last = r + (down ? 1 : -1);
      const mirror = reverse && layers[last] ? layers[last].length - 1 : 0;
      let previous = -1;
      for (let i = 0; i < layer.length; i++) {
        const v = layer[reverse ? layer.length - 1 - i : i];
        const begin = edges.start[v],
          size = edges.start[v + 1] - begin;
        if (!size) continue;
        const middle = (size - 1) / 2;
        for (let k = Math.floor(middle); k <= Math.ceil(middle); k++) {
          const e = items[begin + (reverse ? size - 1 - k : k)],
            w = ends[e];
          const position = reverse ? mirror - order[w] : order[w];
          if (link[v] === v && previous < position && !conflict[e]) {
            link[w] = v;
            link[v] = root[v] = root[w];
            previous = position;
          }
        }
      }
    }
    // Neighbors within a rank keep their blocks apart.
    const left: number[] = [],
      right: number[] = [],
      gap: number[] = [];
    for (const layer of layers)
      for (let i = 1; i < layer.length; i++) {
        const u = layer[reverse ? layer.length - i : i - 1],
          v = layer[reverse ? layer.length - 1 - i : i];
        left.push(root[u]);
        right.push(root[v]);
        gap.push(separation(v, u, reverse));
      }
    const after = new Buckets(total, left);
    const xs = new Float64Array(total);
    blocked.fill(0);
    for (const v of right) blocked[v]++;
    // Pack to the left, then close gaps by moving blocks to the right.
    const queue: number[] = [];
    for (let v = 0; v < total; v++) if (root[v] === v && !blocked[v]) queue.push(v);
    for (let at = 0; at < queue.length; at++) {
      const v = queue[at];
      for (let k = after.start[v]; k < after.start[v + 1]; k++) {
        const e = after.items[k],
          w = right[e];
        xs[w] = Math.max(xs[w], xs[v] + gap[e]);
        if (!--blocked[w]) queue.push(w);
      }
    }
    for (let at = queue.length - 1; at >= 0; at--) {
      const v = queue[at];
      let min = Infinity;
      for (let k = after.start[v]; k < after.start[v + 1]; k++)
        min = Math.min(min, xs[right[after.items[k]]] - gap[after.items[k]]);
      if (min !== Infinity) xs[v] = Math.max(xs[v], min);
    }
    for (let v = 0; v < total; v++) xs[v] = xs[root[v]];
    if (reverse) for (let v = 0; v < total; v++) xs[v] = -xs[v];
    return xs;
  };
  const all = [compact(false, false), compact(false, true), compact(true, false), compact(true, true)];

  // Line all four up with the narrowest one.
  let narrowest = 0,
    least = Infinity;
  const lows: number[] = [],
    highs: number[] = [];
  all.forEach((xs, i) => {
    let low = Infinity,
      high = -Infinity,
      min = Infinity,
      max = -Infinity;
    for (let v = 0; v < total; v++) {
      min = Math.min(min, xs[v] - width[v] / 2);
      max = Math.max(max, xs[v] + width[v] / 2);
      low = Math.min(low, xs[v]);
      high = Math.max(high, xs[v]);
    }
    lows.push(low);
    highs.push(high);
    if (max - min < least) {
      least = max - min;
      narrowest = i;
    }
  });
  all.forEach((xs, i) => {
    if (i === narrowest) return;
    const delta = i % 2 ? highs[narrowest] - highs[i] : lows[narrowest] - lows[i];
    if (delta) for (let v = 0; v < total; v++) xs[v] += delta;
  });
  if (align) return all[['ul', 'ur', 'dl', 'dr'].indexOf(align.toLowerCase())];
  const result = new Float64Array(total),
    four = new Float64Array(4);
  for (let v = 0; v < total; v++) {
    for (let i = 0; i < 4; i++) four[i] = all[i][v];
    four.sort();
    result[v] = (four[1] + four[2]) / 2;
  }
  return result;
}

const numbers = ['nodesep', 'edgesep', 'ranksep', 'marginx', 'marginy'] as const;
export class Dagre extends DagreLayout {
  protected override async layout() {
    const result = this.compute();
    if (!result) return super.layout();
  }
  /** Lay the graph out, or return false before changing anything if the original has to do it. */
  private compute() {
    const model = this.model as any;
    const nodes: any[] = model.nodes();
    const options = this.options as any;
    const { nodeSize, edgeLabelSize, edgeLabelOffset, edgeLabelPos, edgeMinLen, edgeWeight } = options;
    const { rankdir, align, ranker } = options;
    // GL6 always passes a size function. Expressions and other forms are left to the original.
    const plain = (value: unknown) =>
      value == null || typeof value === 'number' || typeof value === 'function';
    if (
      !options.directed ||
      !options.multigraph ||
      options.compound ||
      nodes.some((node) => node.parentId != null) ||
      (options.acyclicer != null && options.acyclicer !== 'dfs') ||
      (ranker != null && ranker !== 'network-simplex') ||
      typeof rankdir !== 'string' ||
      !/^(tb|bt|lr|rl)$/i.test(rankdir) ||
      (align != null && !/^[ud][lr]$/i.test(align)) ||
      numbers.some((key) => !Number.isFinite(options[key])) ||
      typeof nodeSize !== 'function' ||
      !(Array.isArray(edgeLabelSize) && edgeLabelSize.length >= 2) ||
      ![edgeLabelOffset, edgeMinLen, edgeWeight].every(plain) ||
      !(typeof edgeLabelPos === 'string' || typeof edgeLabelPos === 'function')
    )
      return false;
    const byId: Record<string, any> = {};
    for (const node of nodes) byId[String(node.id)] = node;
    const ids = Object.keys(byId);
    const n = ids.length;
    if (n !== nodes.length) return false;
    const numeric = ids.filter((id) => String(Number(id) >>> 0) === id && id !== '4294967295').length;
    const index = new Map(ids.map((id, i) => [id, i]));
    const width = new Float64Array(n),
      height = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const size = nodeSize(byId[ids[i]]._original);
      if (!Array.isArray(size) || !Number.isFinite(size[0]) || !Number.isFinite(size[1])) return false;
      [width[i], height[i]] = size;
    }
    const value = (option: any, raw: unknown, fallback: number) =>
      typeof option === 'function' ? option(raw) : (option ?? fallback);
    const edges: DagreEdge[] = [];
    const originals: any[] = [];
    let valid = true;
    model.forEachEdge((edge: any) => {
      const raw = edge._original;
      const e: DagreEdge = {
        source: index.get(String(edge.source)) ?? -1,
        target: index.get(String(edge.target)) ?? -1,
        width: edgeLabelSize[0],
        height: edgeLabelSize[1],
        labelpos: typeof edgeLabelPos === 'function' ? edgeLabelPos(raw) : edgeLabelPos,
        labeloffset: value(edgeLabelOffset, raw, 10),
        minlen: value(edgeMinLen, raw, 1),
        weight: value(edgeWeight, raw, 1),
        reversed: false,
        first: 0,
        count: 0,
        points: [],
      };
      if (
        e.source < 0 ||
        e.target < 0 ||
        e.source === e.target ||
        !['l', 'c', 'r'].includes(e.labelpos) ||
        ![e.width, e.height, e.labeloffset].every(Number.isFinite) ||
        !(Number.isInteger(e.minlen) && e.minlen >= 1) ||
        !(Number.isFinite(e.weight) && e.weight > 0)
      )
        valid = false;
      edges.push(e);
      originals.push(edge);
    });
    if (!valid || !n) return false;
    const settings = Object.fromEntries(numbers.map((key) => [key, options[key]])) as unknown as Settings;
    const { x, y } = layout(
      { n, numeric, width, height, edges: edges.slice() },
      { ...settings, rankdir, align: align ?? undefined },
    );
    for (let i = 0; i < n; i++) {
      const node = byId[ids[i]];
      node.x = x[i];
      node.y = y[i];
      node.size = [width[i], height[i]];
    }
    edges.forEach((e, i) => (originals[i].points = e.points));
    return true;
  }
}
