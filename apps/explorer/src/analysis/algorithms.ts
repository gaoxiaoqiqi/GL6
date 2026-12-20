// On-canvas analysis. Community detection, components and PageRank come from
// gl6/analysis. Degree, betweenness and closeness are not in GL6 0.1.0 yet, so
// they live here until GL6 grows them (see "Gaps in GL6" in the design).
import { GraphAnalyzer } from '@gaoxiaoqiqi/gl6/analysis';

export interface AnalysisInput {
  nodes: string[];
  edges: { id: string; source: string; target: string; weight?: number }[];
}

export type Algorithm =
  'degree' | 'pagerank' | 'betweenness' | 'closeness' | 'louvain' | 'labelPropagation' | 'components';

export interface AnalysisOutput {
  scores?: [string, number][];
  groups?: string[][];
}

function adjacency(input: AnalysisInput): Map<string, string[]> {
  const adj = new Map<string, string[]>(input.nodes.map((id) => [id, []]));
  for (const e of input.edges) {
    if (e.source === e.target || !adj.has(e.source) || !adj.has(e.target)) continue;
    adj.get(e.source)!.push(e.target);
    adj.get(e.target)!.push(e.source);
  }
  return adj;
}

export function degree(input: AnalysisInput): Map<string, number> {
  const out = new Map<string, number>(input.nodes.map((id) => [id, 0]));
  for (const e of input.edges) {
    if (out.has(e.source)) out.set(e.source, out.get(e.source)! + 1);
    if (out.has(e.target) && e.target !== e.source) out.set(e.target, out.get(e.target)! + 1);
  }
  return out;
}

/**
 * Brandes' algorithm on the undirected, unweighted simple graph. Parallel
 * relationships count once. Scores are normalized to [0, 1].
 */
export function betweenness(input: AnalysisInput, signal?: { cancelled: boolean }): Map<string, number> {
  const adj = adjacency(input);
  for (const [k, v] of adj) adj.set(k, [...new Set(v)]);
  const ids = input.nodes;
  const cb = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const s of ids) {
    if (signal?.cancelled) throw new Error('cancelled');
    const stack: string[] = [];
    const pred = new Map<string, string[]>();
    const sigma = new Map<string, number>([[s, 1]]);
    const dist = new Map<string, number>([[s, 0]]);
    const queue = [s];
    for (let qi = 0; qi < queue.length; qi++) {
      const v = queue[qi];
      stack.push(v);
      for (const w of adj.get(v)!) {
        if (!dist.has(w)) {
          dist.set(w, dist.get(v)! + 1);
          queue.push(w);
        }
        if (dist.get(w) === dist.get(v)! + 1) {
          sigma.set(w, (sigma.get(w) ?? 0) + sigma.get(v)!);
          if (!pred.has(w)) pred.set(w, []);
          pred.get(w)!.push(v);
        }
      }
    }
    const delta = new Map<string, number>();
    while (stack.length) {
      const w = stack.pop()!;
      for (const v of pred.get(w) ?? []) {
        const d = (sigma.get(v)! / sigma.get(w)!) * (1 + (delta.get(w) ?? 0));
        delta.set(v, (delta.get(v) ?? 0) + d);
      }
      if (w !== s) cb.set(w, cb.get(w)! + (delta.get(w) ?? 0));
    }
  }
  const n = ids.length;
  // Undirected: each pair counted twice above. Normalize by (n-1)(n-2)/2 pairs.
  const norm = n > 2 ? ((n - 1) * (n - 2)) / 2 : 1;
  for (const [k, v] of cb) cb.set(k, v / 2 / norm);
  return cb;
}

/** Wasserman-Faust closeness, which stays meaningful on disconnected graphs. */
export function closeness(input: AnalysisInput, signal?: { cancelled: boolean }): Map<string, number> {
  const adj = adjacency(input);
  const n = input.nodes.length;
  const out = new Map<string, number>();
  for (const s of input.nodes) {
    if (signal?.cancelled) throw new Error('cancelled');
    const dist = new Map<string, number>([[s, 0]]);
    const queue = [s];
    let total = 0;
    for (let qi = 0; qi < queue.length; qi++) {
      const v = queue[qi];
      for (const w of adj.get(v)!) {
        if (dist.has(w)) continue;
        dist.set(w, dist.get(v)! + 1);
        total += dist.get(w)!;
        queue.push(w);
      }
    }
    const reached = dist.size - 1;
    out.set(s, total > 0 && n > 1 ? (reached / (n - 1)) * (reached / total) : 0);
  }
  return out;
}

export function run(
  algorithm: Algorithm,
  input: AnalysisInput,
  signal?: { cancelled: boolean },
): AnalysisOutput {
  const data = {
    nodes: input.nodes.map((id) => ({ id })),
    edges: input.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      data: { weight: e.weight ?? 1 },
    })),
  };
  switch (algorithm) {
    case 'degree':
      return { scores: [...degree(input)] };
    case 'betweenness':
      return { scores: [...betweenness(input, signal)] };
    case 'closeness':
      return { scores: [...closeness(input, signal)] };
    case 'pagerank':
      return { scores: [...new GraphAnalyzer(data).pageRank({ damping: 0.85, iterations: 100 })] };
    case 'louvain':
      return { groups: new GraphAnalyzer(data).louvain({ seed: 42 }) };
    case 'labelPropagation':
      return { groups: new GraphAnalyzer(data).labelPropagation({ seed: 42 }) };
    case 'components':
      return { groups: new GraphAnalyzer(data).components() };
  }
}
