import { fail, idOf } from './core/util.js';
import type { ID, GraphData, EdgeData, EdgeDirection, NodeLikeData } from './types.js';
import { propagate, detectLouvain, type CommunityOptions, type LouvainOptions } from './core/communities.js';
import { match, type PatternOptions, type PatternMatch } from './core/match.js';
export type { CommunityOptions, LouvainOptions, PatternOptions, PatternMatch };

interface Arc {
  node: ID;
  id: ID;
  edge: EdgeData;
}
interface Entry {
  id: ID;
  cost: number;
}
class Queue {
  private heap: Entry[] = [];
  push(value: Entry) {
    let child = this.heap.length;
    this.heap.push(value);
    while (child > 0) {
      const parent = (child - 1) >>> 1;
      if (this.heap[parent].cost <= value.cost) break;
      this.heap[child] = this.heap[parent];
      child = parent;
    }
    this.heap[child] = value;
  }
  pop() {
    const first = this.heap[0],
      last = this.heap.pop();
    if (last && this.heap.length) {
      let k = 0;
      while (k * 2 + 1 < this.heap.length) {
        let next = k * 2 + 1;
        if (next + 1 < this.heap.length && this.heap[next + 1].cost < this.heap[next].cost) next++;
        if (this.heap[next].cost >= last.cost) break;
        this.heap[k] = this.heap[next];
        k = next;
      }
      this.heap[k] = last;
    }
    return first;
  }
}
export interface PathOptions {
  directed?: boolean;
  /** Non-negative distance, defaults to one per edge. A string reads edge.data[field]. */
  weight?: string | ((edge: EdgeData) => number);
}
export interface PathResult {
  nodes: ID[];
  edges: ID[];
  distance: number;
}
export interface Neighborhood {
  nodes: ID[];
  edges: ID[];
  depth: Map<ID, number>;
}
export interface PageRankOptions {
  damping?: number;
  tolerance?: number;
  iterations?: number;
}

/** Snapshot-based local analytics. Create a new instance after editing topology. */
export class GraphAnalyzer {
  private vertices = new Map<ID, NodeLikeData>();
  private incoming = new Map<ID, Arc[]>();
  private outgoing = new Map<ID, Arc[]>();
  private edges = new Map<ID, EdgeData>();
  constructor(data: GraphData) {
    for (const type of ['nodes', 'combos'] as const)
      for (const vertex of data[type] || []) {
        const { id } = vertex;
        if (!id || this.incoming.has(id)) fail('Invalid or duplicate vertex ' + id);
        this.vertices.set(id, { ...vertex, data: vertex.data ? { ...vertex.data } : undefined });
        this.incoming.set(id, []);
        this.outgoing.set(id, []);
      }
    for (const raw of data.edges || []) {
      const id = idOf(raw),
        { source, target } = raw;
      if (this.edges.has(id) || this.incoming.has(id)) fail('Duplicate edge ' + id);
      const from = this.outgoing.get(source) ?? fail('Missing endpoint ' + source);
      const to = this.incoming.get(target) ?? fail('Missing endpoint ' + target);
      const edge = { ...raw, id, data: raw.data ? { ...raw.data } : undefined };
      this.edges.set(id, edge);
      from.push({ id, node: target, edge });
      to.push({ id, node: source, edge });
    }
  }
  private verify(id: ID) {
    if (!this.incoming.has(id)) fail('Unknown vertex ' + id);
  }
  private *adjacent(id: ID, direction: EdgeDirection) {
    if (direction !== 'in') yield* this.outgoing.get(id)!;
    if (direction !== 'out') yield* this.incoming.get(id)!;
  }
  /** Dijkstra's algorithm returns the exact edge IDs, including parallel edges. */
  shortestPath(from: ID, to: ID, options: PathOptions = {}): PathResult | null {
    this.verify(from);
    this.verify(to);
    const weights = new Map<ID, number>(),
      weight = options.weight;
    if (weight !== undefined)
      for (const [id, edge] of this.edges) {
        const n = typeof weight === 'function' ? weight(edge) : (edge.data?.[weight] ?? 1);
        if (!Number.isFinite(n) || n < 0) fail('Expected a finite non-negative weight at edge ' + id);
        weights.set(id, n);
      }
    const dist = new Map<ID, number>([[from, 0]]);
    const previous = new Map<ID, [ID, ID]>();
    const queue = new Queue();
    queue.push({ id: from, cost: 0 });
    for (let current = queue.pop(); current; current = queue.pop()) {
      const { id, cost } = current;
      if (cost !== dist.get(id)) continue;
      if (id === to) {
        const nodes = [to],
          edges: ID[] = [];
        let n = to;
        while (n !== from) {
          const [parent, edge] = previous.get(n)!;
          nodes.push(parent);
          edges.push(edge);
          n = parent;
        }
        return { nodes: nodes.reverse(), edges: edges.reverse(), distance: cost };
      }
      for (const arc of this.adjacent(id, options.directed ? 'out' : 'both')) {
        const total = cost + (weights.get(arc.id) ?? 1);
        if (total >= (dist.get(arc.node) ?? Infinity)) continue;
        dist.set(arc.node, total);
        previous.set(arc.node, [id, arc.id]);
        queue.push({ id: arc.node, cost: total });
      }
    }
    return null;
  }
  /** All vertices reachable within the given hop count, plus their induced edges. */
  neighborhood(from: ID, hops = 1, direction: EdgeDirection = 'both'): Neighborhood {
    this.verify(from);
    if (!Number.isInteger(hops) || hops < 0) fail('hops must be a non-negative integer');
    const nodes = [from],
      edges: ID[] = [],
      depth = new Map([[from, 0]]);
    for (let i = 0; i < nodes.length; i++) {
      const id = nodes[i],
        level = depth.get(id)!;
      if (level >= hops) continue;
      for (const arc of this.adjacent(id, direction)) {
        if (depth.has(arc.node)) continue;
        depth.set(arc.node, level + 1);
        nodes.push(arc.node);
      }
    }
    for (const id of nodes)
      for (const arc of this.outgoing.get(id)!) if (depth.has(arc.node)) edges.push(arc.id);
    return { nodes, edges, depth };
  }
  /** Weakly connected components, including isolated vertices. */
  components() {
    const groups: ID[][] = [],
      seen = new Set<ID>();
    for (const start of this.incoming.keys()) {
      if (seen.has(start)) continue;
      const group = [start];
      seen.add(start);
      for (let i = 0; i < group.length; i++)
        for (const arc of this.adjacent(group[i], 'both')) {
          if (!seen.has(arc.node)) {
            seen.add(arc.node);
            group.push(arc.node);
          }
        }
      groups.push(group);
    }
    return groups;
  }
  /** Return undirected communities using asynchronous, seeded label propagation. */
  labelPropagation(options: CommunityOptions = {}): ID[][] {
    return propagate([...this.vertices.keys()], this.edges.values(), options);
  }
  /** Weighted Louvain clustering, ignoring edge direction and preserving self loops. */
  louvain(options: LouvainOptions = {}): ID[][] {
    return detectLouvain([...this.vertices.keys()], this.edges.values(), options);
  }
  /** Match distinct vertices and edges of a non-induced pattern with optional field equality. */
  matchPattern(data: GraphData, options: PatternOptions = {}): PatternMatch[] {
    const pattern = new GraphAnalyzer(data);
    return match(
      { vertices: this.vertices, edges: this.edges },
      { vertices: pattern.vertices, edges: pattern.edges },
      options,
    );
  }
  /** Directed, unweighted PageRank with uniform redistribution at dangling vertices. */
  pageRank({ damping = 0.85, tolerance = 1e-7, iterations = 100 }: PageRankOptions = {}) {
    if (!(damping >= 0 && damping < 1 && tolerance >= 0 && iterations >= 1 && Number.isInteger(iterations)))
      fail('Invalid PageRank parameters');
    const size = this.incoming.size;
    let rank = new Map<ID, number>();
    if (!size) return rank;
    for (const id of this.outgoing.keys()) rank.set(id, 1 / size);
    for (let i = 0; i < iterations; i++) {
      let dangling = 0;
      for (const [id, arcs] of this.outgoing) if (!arcs.length) dangling += rank.get(id)!;
      const base = (1 - damping + damping * dangling) / size;
      const next = new Map<ID, number>();
      let delta = 0;
      for (const [id, arcs] of this.incoming) {
        let sum = base;
        for (const arc of arcs) sum += (damping * rank.get(arc.node)!) / this.outgoing.get(arc.node)!.length;
        next.set(id, sum);
        delta += Math.abs(sum - rank.get(id)!);
      }
      rank = next;
      if (delta < tolerance) break;
    }
    return rank;
  }
}
