import type {
  ComboData,
  DataID,
  EdgeData,
  EdgeDirection,
  EdgeRecord,
  ElementDatum,
  ElementType,
  GraphData,
  GraphSnapshot,
  HierarchyKey,
  ID,
  NodeData,
  NodeLikeData,
  PartialGraphData,
  Style,
} from '../types.js';
import { fail, idOf } from './util.js';

function cloneOption(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneOption);
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneOption(item)]));
}
export function copyStyle(style: Style): Style {
  const result = { ...style };
  for (const key in style) if (typeof style[key] === 'object') result[key] = cloneOption(style[key]);
  return result;
}
export function copy<T extends ElementDatum | EdgeData>(record: T): T {
  const value = { ...record };
  if (record.style) value.style = copyStyle(record.style);
  if (record.data) value.data = { ...record.data };
  if (record.states) value.states = record.states.slice();
  if (Array.isArray(record.children)) (value as NodeData).children = record.children.slice();
  return value;
}
/** Structural equality for plain values, bounded in depth. Anything deeper or not plain counts as different. */
function same(a: unknown, b: unknown, depth: number): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => same(item, b[i], depth));
  }
  const proto = Object.getPrototypeOf(a);
  if (depth < 0 || proto !== Object.getPrototypeOf(b) || (proto !== Object.prototype && proto !== null))
    return false;
  // A key holding undefined reads the same as a missing key everywhere in the library.
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>;
  for (const key in x) if (!same(x[key], y[key], depth - 1)) return false;
  for (const key in y) if (!(key in x) && y[key] !== undefined) return false;
  return true;
}
const assure = (id: ID, condition: boolean, description: string) => {
  if (!condition) fail(description + ' "' + id + '"');
};
function validateForest(parent: Map<ID, ID>, key: string) {
  const done = new Set<ID>();
  for (const start of parent.keys()) {
    if (done.has(start)) continue;
    const path = new Set<ID>();
    for (
      let current: ID | undefined = start;
      current !== undefined && !done.has(current);
      current = parent.get(current)
    ) {
      assure(current, !path.has(current), 'Cycle in ' + key + ' at');
      path.add(current);
    }
    for (const id of path) done.add(id);
  }
}
function append<T>(map: Map<ID, T[]>, id: ID, item: T) {
  const bucket = map.get(id);
  if (bucket) bucket.push(item);
  else map.set(id, [item]);
}

class Index {
  nodes = new Map<ID, NodeData>();
  edges = new Map<ID, EdgeRecord>();
  combos = new Map<ID, ComboData>();
  incoming = new Map<ID, ID[]>();
  outgoing = new Map<ID, ID[]>();
  loops = new Map<ID, ID[]>();
  parents = { combo: new Map<ID, ID>(), tree: new Map<ID, ID>() };
  members = new Map<ID, ID[]>();
  constructor(data: GraphData, clone: boolean) {
    for (const [kind, items] of [
      ['node', data.nodes],
      ['combo', data.combos],
      ['edge', data.edges],
    ] as const) {
      if (items !== undefined && !Array.isArray(items)) fail('Expected an array of ' + kind + 's');
      for (const record of items || []) {
        if (!record || typeof record !== 'object') fail('Expected a ' + kind + ' record');
        const id = kind === 'edge' ? idOf(record) : record.id;
        if (typeof id !== 'string' || id.length === 0)
          fail('Missing ' + kind + ' id. Expected a non-empty string');
        if (this.get(id!)) fail('Duplicate element id "' + id + '". Parallel edges need unique ids');
        const value = clone ? copy(record) : record;
        if (kind === 'node') this.nodes.set(id!, value as NodeData);
        else if (kind === 'combo') this.combos.set(id!, value as ComboData);
        else {
          const edge = value as EdgeData;
          for (const endpoint of [edge.source, edge.target])
            assure(
              endpoint,
              this.nodes.has(endpoint) || this.combos.has(endpoint),
              'Missing endpoint for edge "' + id + '":',
            );
          this.edges.set(id!, edge.id === undefined ? { ...edge, id: id! } : (edge as EdgeRecord));
          append(this.outgoing, edge.source, id!);
          if (edge.source === edge.target) append(this.loops, edge.source, id!);
          append(this.incoming, edge.target, id!);
        }
      }
    }
    const assign = (entry: NodeLikeData) => {
      if (entry.combo == null) return;
      assure(entry.combo, this.combos.has(entry.combo), 'Unknown combo for "' + entry.id + '":');
      this.parents.combo.set(entry.id, entry.combo);
      append(this.members, entry.combo, entry.id);
    };
    for (const item of this.nodes.values()) {
      assign(item);
      if (item.children !== undefined && !Array.isArray(item.children))
        fail('Invalid children of ' + item.id);
      for (const child of item.children || []) {
        assure(child, this.nodes.has(child), 'Unknown tree child');
        assure(child, !this.parents.tree.has(child), 'Multiple tree parents or duplicate child');
        this.parents.tree.set(child, item.id);
      }
    }
    for (const item of this.combos.values()) assign(item);
    validateForest(this.parents.tree, 'tree');
    validateForest(this.parents.combo, 'combo');
  }
  get(id: ID): ElementDatum | undefined {
    return this.nodes.get(id) || this.edges.get(id) || this.combos.get(id);
  }
  type(id: ID): ElementType {
    if (this.nodes.has(id)) return 'node';
    if (this.edges.has(id)) return 'edge';
    if (this.combos.has(id)) return 'combo';
    return fail('Unknown element "' + id + '"');
  }
}

export class Model {
  index = new Index({}, false);
  version = 0;
  structural = true;
  /** Previous value of every element changed since the last scene build. */
  dirty = new Map<ID, ElementDatum>();
  get nodes() {
    return this.index.nodes;
  }
  get edges() {
    return this.index.edges;
  }
  get combos() {
    return this.index.combos;
  }
  get(id: ID) {
    return this.index.get(id) ?? fail('Unknown element "' + id + '"');
  }
  type(id: ID) {
    return this.index.type(id);
  }
  constructor(data?: GraphData) {
    if (data) this.set(data);
  }
  snapshot(clone = true): GraphSnapshot {
    return clone
      ? {
          nodes: Array.from(this.nodes.values(), copy),
          edges: Array.from(this.edges.values(), copy),
          combos: Array.from(this.combos.values(), copy),
        }
      : {
          nodes: [...this.nodes.values()],
          edges: [...this.edges.values()],
          combos: [...this.combos.values()],
        };
  }
  commit() {
    this.dirty.clear();
    this.structural = false;
  }
  private replace(data: GraphData, clone = false) {
    // Build the entire candidate before swapping it in. Invalid batches leave indexes intact.
    this.index = new Index(data, clone);
    this.structural = true;
    this.version++;
    this.dirty.clear();
  }
  set(data: GraphData) {
    this.replace(data, true);
  }
  add(data: GraphData) {
    const next = this.snapshot(false);
    for (const n of data.nodes || []) next.nodes.push(copy(n));
    for (const c of data.combos || []) next.combos.push(copy(c));
    const edges: EdgeData[] = [...next.edges, ...(data.edges || []).map(copy)];
    this.replace({ ...next, edges });
  }
  addChildren(parentId: ID, items: NodeData[]) {
    const parent = this.nodes.get(parentId) ?? fail('Unknown parent ' + parentId);
    const next = this.snapshot(false);
    next.nodes[next.nodes.indexOf(parent)] = {
      ...parent,
      children: [...(parent.children || []), ...items.map((n) => n.id)],
    };
    for (const n of items) next.nodes.push(copy(n));
    this.replace({
      ...next,
      edges: [...next.edges, ...items.map((n) => ({ source: parentId, target: n.id }))],
    });
  }
  update(changes: PartialGraphData) {
    const changed = new Map<ID, ElementDatum>();
    let structural = false;
    for (const name of ['nodes', 'edges', 'combos'] as const) {
      for (const change of changes[name] || []) {
        if (!change || typeof change !== 'object' || (name !== 'edges' && typeof change.id !== 'string'))
          fail('Missing id in ' + name + ' update');
        const id = idOf(change);
        const old = this.index[name].has(id)
          ? (changed.get(id) ?? this.index[name].get(id)!)
          : fail('Cannot update missing ' + name + ' id "' + id + '"');
        if ('combo' in change || 'children' in change || 'source' in change || 'target' in change)
          structural = true;
        const item = { ...old, ...change, id } as ElementDatum;
        // An absent patch for a merged field keeps the stored value. Spreading
        // `style: undefined` would otherwise discard the position as well.
        for (const key of ['style', 'data', 'states'] as const)
          if (change[key] === undefined && key in change) (item as Record<string, unknown>)[key] = old[key];
        if (change.style) item.style = { ...old.style, ...copyStyle(change.style) };
        if (change.data) item.data = { ...old.data, ...change.data };
        if (change.states) item.states = [...change.states];
        if (Array.isArray(change.children)) (item as NodeData).children = [...change.children];
        changed.set(id, item);
      }
    }
    // A patch that restates the current values is not a change: it must not
    // bump the version, emit datachange or leave an empty undo step.
    for (const [id, item] of changed) if (same(this.index.get(id), item, 2)) changed.delete(id);
    if (!changed.size) return;
    if (structural) {
      const pick = <T extends ElementDatum>(d: T) => (changed.get(d.id) ?? d) as T;
      this.replace({
        nodes: Array.from(this.nodes.values(), pick),
        edges: Array.from(this.edges.values(), pick),
        combos: Array.from(this.combos.values(), pick),
      });
      return;
    }
    for (const [id, entry] of changed) {
      if (!this.structural && !this.dirty.has(id)) this.dirty.set(id, this.get(id));
      if (this.nodes.has(id)) this.nodes.set(id, entry as NodeData);
      else if (this.edges.has(id)) this.edges.set(id, entry as EdgeRecord);
      else this.combos.set(id, entry);
    }
    this.version++;
  }
  remove(ids: DataID) {
    // Validate every list before computing cascades. Ignore stale IDs for idempotent
    // deletion but never detach edges on behalf of an ID from the wrong collection.
    const collect = (key: keyof DataID) => {
      const list = ids[key];
      const found = new Set<ID>();
      if (list === undefined) return found;
      if (!Array.isArray(list)) fail('Expected an array of IDs for ' + key);
      for (const id of list) {
        if (typeof id !== 'string' || !id.length) fail('Invalid ID in ' + key);
        if (this.index[key].has(id)) found.add(id);
        else if (this.index.get(id)) fail('Cannot remove ' + this.type(id) + ' "' + id + '" from ' + key);
      }
      return found;
    };
    const removeNodes = collect('nodes'),
      removeCombos = collect('combos'),
      removeEdges = collect('edges');
    if (!removeNodes.size && !removeCombos.size && !removeEdges.size) return;
    const removed = (id: string) => removeNodes.has(id) || removeCombos.has(id);
    const reparent = <T extends NodeLikeData>(item: T): T => {
      let combo = item.combo;
      while (combo && removeCombos.has(combo)) combo = this.combos.get(combo)?.combo ?? null;
      return combo === item.combo ? item : { ...item, combo };
    };
    const nodes: NodeData[] = [];
    for (const node of this.nodes.values()) {
      if (removeNodes.has(node.id)) continue;
      const n = reparent(node);
      if (n.children?.some((id) => removeNodes.has(id))) {
        const children: ID[] = [],
          todo = n.children.slice().reverse();
        while (todo.length) {
          const id = todo.pop()!;
          if (removeNodes.has(id)) {
            const next = this.nodes.get(id)?.children || [];
            for (let i = next.length - 1; i >= 0; i--) todo.push(next[i]);
          } else children.push(id);
        }
        nodes.push({ ...n, children });
      } else nodes.push(n);
    }
    this.replace({
      nodes,
      combos: [...this.combos.values()].filter((c) => !removeCombos.has(c.id)).map(reparent),
      edges: [...this.edges.values()].filter(
        (e) => !removeEdges.has(e.id) && !removed(e.source) && !removed(e.target),
      ),
    });
  }
  adjacent(id: ID, direction: EdgeDirection = 'both'): EdgeRecord[] {
    const incoming = this.index.incoming.get(id) || [],
      outgoing = this.index.outgoing.get(id) || [];
    const ids =
      direction === 'in'
        ? incoming
        : direction === 'out'
          ? outgoing
          : [...new Set([...incoming, ...outgoing])];
    return ids.map((key) => this.edges.get(key)!);
  }
  neighbors(id: ID, direction: EdgeDirection = 'both') {
    const result = new Set<ID>();
    for (const e of this.adjacent(id, direction)) result.add(e.source === id ? e.target : e.source);
    return [...result].map((k) => this.get(k) as NodeLikeData);
  }
  ancestors(id: ID, key: HierarchyKey) {
    const ancestors: NodeLikeData[] = [];
    for (let p = this.index.parents[key].get(id); p !== undefined; p = this.index.parents[key].get(p))
      ancestors.push(this.get(p));
    return ancestors;
  }
  children(id: ID) {
    const childIds = this.combos.has(id) ? this.index.members.get(id) : this.nodes.get(id)?.children;
    return (childIds || []).map((key) => this.get(key) as NodeLikeData);
  }
  descendants(id: ID) {
    const result = this.children(id);
    for (let i = 0; i < result.length; i++) {
      const entry = result[i];
      if (!this.combos.has(id) || this.combos.has(entry.id))
        for (const next of this.children(entry.id)) result.push(next);
    }
    return result;
  }
}
