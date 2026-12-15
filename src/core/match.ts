import type { EdgeData, NodeLikeData, ID } from '../types.js';
import { fail } from './util.js';

export interface PatternOptions {
  directed?: boolean;
  nodeField?: string;
  edgeField?: string;
  limit?: number;
}
export interface PatternMatch {
  nodes: ID[];
  edges: ID[];
  mapping: Map<ID, ID>;
}
interface PatternGraph {
  vertices: Map<ID, NodeLikeData>;
  edges: Map<ID, EdgeData>;
}
type Pair = { id: ID; other: ID; source: ID; target: ID; edge: EdgeData };
const value = (datum: NodeLikeData | EdgeData, key?: string) =>
  key === undefined ? undefined : (datum.data?.[key] ?? datum[key]);

// Non-induced subgraph matching. Pin the most constrained variable first and
// enumerate candidate vertices from a bound neighbor rather than a Cartesian product.
export function match(snapshot: PatternGraph, pattern: PatternGraph, options: PatternOptions) {
  const { directed = false, limit = 100, nodeField, edgeField } = options;
  if (!Number.isInteger(limit) || limit < 1) fail('Pattern limit must be a positive integer');
  const ids = [...pattern.vertices.keys()];
  if (!ids.length || ids.length > snapshot.vertices.size) return [];
  const adjacency = (graph: PatternGraph) => {
    const lists = new Map<ID, Pair[]>([...graph.vertices.keys()].map((id) => [id, []]));
    for (const [id, edge] of graph.edges) {
      const { source, target } = edge;
      const record = { id, edge, source, target };
      lists.get(source)!.push({ ...record, other: target });
      if (source !== target) lists.get(target)!.push({ ...record, other: source });
    }
    return lists;
  };
  const links = adjacency(snapshot),
    constraints = adjacency(pattern);
  const byLabel = new Map<unknown, ID[]>();
  for (const [id, n] of snapshot.vertices) {
    const label = value(n, nodeField),
      set = byLabel.get(label) ?? [];
    set.push(id);
    byLabel.set(label, set);
  }
  const optionsFor = (id: ID) => byLabel.get(value(pattern.vertices.get(id)!, nodeField)) ?? [];
  const order: ID[] = [];
  const remain = new Set(ids);
  while (remain.size) {
    let selected: ID | undefined,
      best = -Infinity;
    for (const id of remain) {
      const list = constraints.get(id)!;
      const fixed = list.filter((e) => !remain.has(e.other)).length;
      const n = optionsFor(id).length;
      if (!n) return [];
      const score = fixed * (pattern.edges.size + 1) + list.length + 1 / (n + 1);
      if (score > best) {
        best = score;
        selected = id;
      }
    }
    order.push(selected!);
    remain.delete(selected!);
  }
  const assigned = new Map<ID, ID>(),
    used = new Set<ID>();
  const route = new Map<ID, ID>(),
    taken = new Set<ID>();
  const candidates = (key: ID) => {
    const adjacent = constraints.get(key)!.find((e) => assigned.has(e.other));
    if (!adjacent) return optionsFor(key);
    const bound = assigned.get(adjacent.other)!;
    return [...new Set(links.get(bound)!.map((e) => e.other))];
  };
  function attach(key: ID, node: ID) {
    if (
      used.has(node) ||
      value(snapshot.vertices.get(node)!, nodeField) !== value(pattern.vertices.get(key)!, nodeField)
    )
      return false;
    const list = links.get(node)!;
    if (list.length < constraints.get(key)!.length) return false;
    const additions = new Map<ID, ID>();
    const reserved = new Set<ID>();
    for (const c of constraints.get(key)!) {
      const target = c.other === key ? node : assigned.get(c.other);
      if (target === undefined) continue;
      const found = list.find(
        (r) =>
          r.other === target &&
          (!directed || (c.source === key) === (r.source === node)) &&
          value(r.edge, edgeField) === value(c.edge, edgeField) &&
          !taken.has(r.id) &&
          !reserved.has(r.id),
      );
      if (!found) return false;
      additions.set(c.id, found.id);
      reserved.add(found.id);
    }
    assigned.set(key, node);
    used.add(node);
    for (const [need, id] of additions) {
      route.set(need, id);
      taken.add(id);
    }
    return true;
  }
  const results: PatternMatch[] = [];
  const frames = [{ nodes: candidates(order[0]), i: 0 }];
  while (frames.length && results.length < limit) {
    const depth = frames.length - 1,
      key = order[depth],
      frame = frames[depth];
    if (assigned.has(key)) {
      used.delete(assigned.get(key)!);
      assigned.delete(key);
      for (const c of constraints.get(key)!) {
        if (!route.has(c.id)) continue;
        taken.delete(route.get(c.id)!);
        route.delete(c.id);
      }
    }
    if (frame.i === frame.nodes.length) {
      frames.pop();
      continue;
    }
    if (!attach(key, frame.nodes[frame.i++])) continue;
    if (depth + 1 === order.length) {
      results.push({
        nodes: ids.map((id) => assigned.get(id)!),
        edges: [...pattern.edges.keys()].map((id) => route.get(id)!),
        mapping: new Map(assigned),
      });
    } else frames.push({ nodes: candidates(order[depth + 1]), i: 0 });
  }
  return results;
}
