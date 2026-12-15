import type { EdgeData, ID } from '../types.js';
import { fail } from './util.js';

export interface CommunityOptions {
  weight?: string | ((edge: EdgeData) => number);
  iterations?: number;
  seed?: number;
}
export interface LouvainOptions extends CommunityOptions {
  resolution?: number;
}
type Network = Map<number, number>[];
const add = (row: Map<number, number>, key: number, count: number) =>
  row.set(key, (row.get(key) ?? 0) + count);
function neighbors(ids: ID[], edges: Iterable<EdgeData>, options: CommunityOptions) {
  const index = new Map(ids.map((id, i) => [id, i]));
  const rows: Network = ids.map(() => new Map());
  for (const e of edges) {
    const w = options.weight;
    const value = w === undefined ? 1 : typeof w === 'function' ? w(e) : (e.data?.[w] ?? 1);
    if (!Number.isFinite(value) || value < 0)
      fail('Community weights must be non-negative and finite: ' + e.id);
    if (!value) continue;
    const a = index.get(e.source)!,
      b = index.get(e.target)!;
    add(rows[a], b, value);
    add(rows[b], a, value);
  }
  return rows;
}

function orderFor({ iterations = 50, seed = 42 }: CommunityOptions) {
  if (!(Number.isInteger(iterations) && iterations > 0 && Number.isFinite(seed)))
    fail('Invalid community parameters');
  return (n: number) => {
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const j = Math.floor((seed / 4294967296) * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  };
}
function buckets(labels: number[]) {
  const map = new Map<number, number[]>();
  for (const [i, value] of labels.entries()) {
    const group = map.get(value) ?? [];
    group.push(i);
    map.set(value, group);
  }
  return [...map.values()];
}
export function propagate(ids: ID[], edges: Iterable<EdgeData>, options: CommunityOptions) {
  const rows = neighbors(ids, edges, options);
  const shuffle = orderFor(options);
  const labels = ids.map((_, i) => i);
  for (let k = 0; k < (options.iterations ?? 50); k++) {
    let changes = 0;
    for (const i of shuffle(ids.length)) {
      const votes = new Map<number, number>();
      for (const [other, w] of rows[i]) add(votes, labels[other], w);
      let winner = labels[i],
        best = votes.get(winner) ?? 0;
      for (const [label, total] of votes) {
        if (total > best) {
          winner = label;
          best = total;
        }
      }
      if (winner !== labels[i]) {
        labels[i] = winner;
        changes++;
      }
    }
    if (!changes) break;
  }
  return buckets(labels).map((group) => group.map((i) => ids[i]));
}

// Undirected weighted Louvain. Every internal edge contributes twice on the
// diagonal of a contracted vertex, preserving total degree across all levels.
export function detectLouvain(ids: ID[], edges: Iterable<EdgeData>, options: LouvainOptions) {
  const resolution = options.resolution ?? 1;
  if (!(typeof resolution === 'number' && Number.isFinite(resolution) && resolution > 0))
    fail('Louvain resolution must be positive');
  const shuffle = orderFor(options);
  let rows = neighbors(ids, edges, options);
  let members = ids.map((_, i) => [i]);
  while (rows.length > 1) {
    const labels = rows.map((_, i) => i);
    const degree = rows.map((row) => {
      let value = 0;
      for (const count of row.values()) value += count;
      return value;
    });
    const totals = degree.slice();
    const volume = degree.reduce((s, n) => s + n, 0);
    if (!volume) break;
    for (let k = 0; k < (options.iterations ?? 50); k++) {
      let changes = 0;
      for (const i of shuffle(rows.length)) {
        if (!degree[i]) continue;
        const current = labels[i],
          weights = new Map<number, number>();
        for (const [other, w] of rows[i]) if (other !== i) add(weights, labels[other], w);
        totals[current] -= degree[i];
        const gain = (c: number) => (weights.get(c) ?? 0) - resolution * (degree[i] / volume) * totals[c];
        let next = current,
          best = gain(current);
        for (const group of weights.keys()) {
          const score = gain(group);
          if (score > best + Number.EPSILON * degree[i] * 8) {
            next = group;
            best = score;
          }
        }
        labels[i] = next;
        totals[next] += degree[i];
        if (next !== current) changes++;
      }
      if (!changes) break;
    }
    const parts = buckets(labels);
    if (parts.length === rows.length) break;
    const owner = new Int32Array(rows.length);
    parts.forEach((group, id) => {
      for (const i of group) owner[i] = id;
    });
    const contracted: Network = parts.map(() => new Map());
    rows.forEach((row, i) => {
      for (const [j, w] of row) add(contracted[owner[i]], owner[j], w);
    });
    members = parts.map((group) => group.flatMap((i) => members[i]));
    rows = contracted;
  }
  return members.map((group) => group.sort((a, b) => a - b).map((i) => ids[i]));
}
