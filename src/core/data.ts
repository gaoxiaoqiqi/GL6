import { Emitter } from './events.js';
import { Model, copy } from './model.js';
import { fail, idOf, resolve } from './util.js';
import type {
  ComboData,
  DataID,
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
  Updater,
} from '../types.js';

function read<T extends ElementDatum>(map: Map<ID, T>, id?: ID | ID[]) {
  const single = (key: ID) => copy(map.get(key) ?? fail('Unknown id "' + key + '"'));
  if (id === undefined) return Array.from(map.values(), copy);
  return Array.isArray(id) ? id.map(single) : single(id);
}
export class DataController extends Emitter {
  /** @internal */
  readonly model: Model;
  destroyed = false;
  constructor(data?: GraphData) {
    super();
    this.model = new Model(data);
  }
  protected check() {
    if (this.destroyed) fail('Graph has been destroyed');
  }
  protected mutate(kind: string, change: () => void, detail: unknown) {
    this.check();
    this.emit('beforedatachange', { data: { kind, detail } });
    const previous = this.model.index;
    const version = this.model.version;
    change();
    if (version === this.model.version) return;
    if (previous !== this.model.index) {
      const old = previous,
        now = this.model.index;
      for (const [event, from, to] of [
        ['create', now, old],
        ['destroy', old, now],
      ] as const) {
        const before = 'beforeelement' + event,
          after = 'afterelement' + event;
        if (!this.hasListener(before) && !this.hasListener(after)) continue;
        for (const list of [from.nodes, from.edges, from.combos]) {
          for (const [id, item] of list)
            if (!to.get(id)) {
              const payload = {
                data: copy(item),
                target: { id, type: from.type(id) },
                targetType: from.type(id),
              };
              this.emit(before, payload);
              this.emit(after, payload);
            }
        }
      }
    }
    if (
      kind === 'update' &&
      (this.hasListener('beforeelementupdate') || this.hasListener('afterelementupdate'))
    ) {
      for (const key of ['nodes', 'edges', 'combos'] as const) {
        for (const item of (detail as PartialGraphData)[key] ?? []) {
          const id = idOf(item);
          const record = this.model.index[key].get(id);
          if (!record) continue;
          const type = this.model.type(id);
          const payload = { data: copy(record), target: { id, type }, targetType: type };
          this.emit('beforeelementupdate', payload);
          this.emit('afterelementupdate', payload);
        }
      }
    }
    this.emit('datachange', { data: { kind, detail, version: this.model.version } });
  }
  getData() {
    return this.model.snapshot();
  }
  hasNode(id: ID) {
    return this.model.nodes.has(id);
  }
  hasEdge(id: ID) {
    return this.model.edges.has(id);
  }
  hasCombo(id: ID) {
    return this.model.combos.has(id);
  }
  getElementType(id: ID) {
    return this.model.type(id);
  }
  getElementData(id: ID): ElementDatum;
  getElementData(ids: ID[]): ElementDatum[];
  getElementData(id: ID | ID[]): ElementDatum | ElementDatum[] {
    return Array.isArray(id) ? id.map((key) => copy(this.model.get(key))) : copy(this.model.get(id));
  }
  getNodeData(): NodeData[];
  getNodeData(id: ID): NodeData;
  getNodeData(ids: ID[]): NodeData[];
  getNodeData(id?: ID | ID[]) {
    return read(this.model.nodes, id);
  }
  getEdgeData(): EdgeRecord[];
  getEdgeData(id: ID): EdgeRecord;
  getEdgeData(ids: ID[]): EdgeRecord[];
  getEdgeData(id?: ID | ID[]) {
    return read(this.model.edges, id);
  }
  getComboData(): ComboData[];
  getComboData(id: ID): ComboData;
  getComboData(ids: ID[]): ComboData[];
  getComboData(id?: ID | ID[]) {
    return read(this.model.combos, id);
  }
  setData(data: Updater<GraphData, GraphSnapshot>) {
    const value = resolve(data, () => this.getData());
    this.mutate('set', () => this.model.set(value), value);
  }
  addData(data: Updater<GraphData, GraphSnapshot>) {
    const value = resolve(data, () => this.getData());
    this.mutate('add', () => this.model.add(value), value);
  }
  addNodeData(data: Updater<NodeData[]>) {
    this.addData({ nodes: resolve(data, () => this.getNodeData()) });
  }
  addEdgeData(data: Updater<NonNullable<GraphData['edges']>, EdgeRecord[]>) {
    this.addData({ edges: resolve(data, () => this.getEdgeData()) });
  }
  addComboData(data: Updater<ComboData[]>) {
    this.addData({ combos: resolve(data, () => this.getComboData()) });
  }
  addChildrenData(parentId: ID, children: NodeData[]) {
    this.mutate('children', () => this.model.addChildren(parentId, children), { parentId, children });
  }
  updateData(data: Updater<PartialGraphData, GraphSnapshot>) {
    const value = resolve(data, () => this.getData());
    this.mutate('update', () => this.model.update(value), value);
  }
  updateNodeData(data: Updater<NodeData[]>) {
    this.updateData({ nodes: resolve(data, () => this.getNodeData()) });
  }
  updateEdgeData(data: Updater<NonNullable<PartialGraphData['edges']>, EdgeRecord[]>) {
    this.updateData({ edges: resolve(data, () => this.getEdgeData()) });
  }
  updateComboData(data: Updater<ComboData[]>) {
    this.updateData({ combos: resolve(data, () => this.getComboData()) });
  }
  removeData(ids: Updater<DataID, GraphSnapshot>) {
    const value = resolve(ids, () => this.getData());
    this.mutate('remove', () => this.model.remove(value), value);
  }
  removeNodeData(ids: Updater<ID[], NodeData[]>) {
    this.removeData({ nodes: resolve(ids, () => this.getNodeData()) });
  }
  removeEdgeData(ids: Updater<ID[], EdgeRecord[]>) {
    this.removeData({ edges: resolve(ids, () => this.getEdgeData()) });
  }
  removeComboData(ids: Updater<ID[], ComboData[]>) {
    this.removeData({ combos: resolve(ids, () => this.getComboData()) });
  }
  getRelatedEdgesData(id: ID, direction: EdgeDirection = 'both') {
    return this.model.adjacent(id, direction).map(copy);
  }
  getNeighborNodesData(id: ID, direction: EdgeDirection = 'both') {
    return this.model.neighbors(id, direction).map(copy);
  }
  getAncestorsData(id: ID, key: HierarchyKey = 'tree') {
    return this.model.ancestors(id, key).map(copy);
  }
  getParentData(id: ID, key: HierarchyKey = 'tree'): NodeLikeData | undefined {
    const parent = this.model.index.parents[key].get(id);
    return parent === undefined ? undefined : copy(this.model.get(parent));
  }
  getChildrenData(id: ID) {
    return this.model.children(id).map(copy);
  }
  getDescendantsData(id: ID) {
    return this.model.descendants(id).map(copy);
  }
  protected statesOf(d: ElementDatum) {
    return d.states;
  }
  getElementDataByState(kind: 'node', state: string): NodeData[];
  getElementDataByState(kind: 'edge', state: string): EdgeRecord[];
  getElementDataByState(kind: 'combo', state: string): ComboData[];
  getElementDataByState(kind: ElementType, state: string): ElementDatum[];
  getElementDataByState(kind: ElementType, state: string): ElementDatum[] {
    const items =
      kind === 'node' ? this.model.nodes : kind === 'combo' ? this.model.combos : this.model.edges;
    return [...items.values()].filter((d) => this.statesOf(d)?.includes(state)).map(copy);
  }
}
