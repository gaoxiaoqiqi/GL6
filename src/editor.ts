import type { Graph } from './graph.js';
import type { ComboData, DataID, GraphEventData, GraphSnapshot, ID, Point } from './types.js';
import { extents } from './core/util.js';

export interface EditorOptions {
  keyboard?: boolean;
  step?: number;
  state?: string;
}
export type Alignment = 'left' | 'right' | 'top' | 'bottom' | 'center-x' | 'center-y';
/** Optional graph-scoped editing commands. The clipboard never leaves this instance. */
export class GraphEditor {
  private snapshot?: GraphSnapshot;
  private serial = 0;
  private pasteCount = 0;
  private state: string;
  constructor(
    private graph: Graph,
    private options: EditorOptions = {},
  ) {
    this.state = options.state ?? 'selected';
    if (options.keyboard !== false) graph.onInternal('keydown', this.key);
    graph.onInternal('beforedestroy', this.destroy);
  }
  private next(prefix: string) {
    let id: string;
    do {
      id = prefix + '-' + ++this.serial;
    } while (this.graph.model.index.get(id));
    return id;
  }
  selected() {
    const ids: ID[] = [];
    for (const type of ['node', 'edge', 'combo'] as const) {
      for (const d of this.graph.getElementDataByState(type, this.state)) ids.push(d.id);
    }
    return ids;
  }
  async select(ids: ID[]) {
    const set = new Set(ids),
      changes: Record<ID, string[]> = Object.create(null);
    const current = this.selected();
    for (const id of new Set([...current, ...ids])) {
      const states = this.graph.model.get(id).states || [];
      if (set.has(id) === states.includes(this.state)) continue;
      changes[id] = set.has(id) ? [...states, this.state] : states.filter((s) => s !== this.state);
    }
    if (Object.keys(changes).length) await this.graph.setElementState(changes, false);
    this.graph.emit('selectionchange', { data: { ids: [...set], state: this.state } });
  }
  selectAll() {
    this.graph.scene.sync();
    return this.select(
      [...this.graph.scene.vertices.values()].filter((v) => v.type === 'node').map((v) => v.id),
    );
  }
  private vertices(ids: ID[]) {
    const selected = new Set(ids);
    return ids.filter(
      (id) =>
        !this.graph.hasEdge(id) &&
        this.graph.getElementVisibility(id) === 'visible' &&
        !this.graph.getAncestorsData(id, 'combo').some((d) => selected.has(d.id)),
    );
  }
  async move(delta: Point, ids = this.selected()) {
    const list = this.vertices(ids);
    if (list.length)
      await this.graph.translateElementBy(Object.fromEntries(list.map((id) => [id, delta])), false);
  }
  async align(mode: Alignment, ids = this.selected()) {
    const list = this.vertices(ids).map((id) => ({ id, b: this.graph.getElementRenderBounds(id) }));
    if (list.length < 2) return;
    const overall = extents(list.map((item) => item.b));
    const positions: Record<ID, Point> = Object.create(null);
    for (const { id, b } of list) {
      const [x, y] = b.center,
        [w, h] = b.halfExtents;
      if (mode === 'left') positions[id] = [overall.minX + w, y];
      if (mode === 'right') positions[id] = [overall.maxX - w, y];
      if (mode === 'top') positions[id] = [x, overall.minY + h];
      if (mode === 'bottom') positions[id] = [x, overall.maxY - h];
      if (mode === 'center-x') positions[id] = [(overall.minX + overall.maxX) / 2, y];
      if (mode === 'center-y') positions[id] = [x, (overall.minY + overall.maxY) / 2];
    }
    await this.graph.translateElementTo(positions, false);
  }
  async distribute(axis: 'x' | 'y', ids = this.selected()) {
    const index = axis === 'x' ? 0 : 1;
    const list = this.vertices(ids)
      .map((id) => ({ id, p: this.graph.getElementPosition(id) }))
      .sort((a, b) => a.p[index] - b.p[index]);
    if (list.length < 3) return;
    const start = list[0].p[index],
      step = (list.at(-1)!.p[index] - start) / (list.length - 1);
    for (let i = 1; i < list.length - 1; i++) list[i].p[index] = start + i * step;
    await this.graph.translateElementTo(Object.fromEntries(list.map((item) => [item.id, item.p])), false);
  }
  async delete(ids = this.selected()) {
    const remove: Required<DataID> = { nodes: [], edges: [], combos: [] };
    for (const id of ids) {
      if (this.graph.hasNode(id)) remove.nodes.push(id);
      else if (this.graph.hasEdge(id)) remove.edges.push(id);
      else if (this.graph.hasCombo(id)) remove.combos.push(id);
    }
    if (!ids.length) return;
    this.graph.removeData(remove);
    await this.graph.draw();
    this.graph.emit('selectionchange', { data: { ids: this.selected(), state: this.state } });
  }
  async group(ids = this.selected(), options: Partial<ComboData> = {}) {
    const members = this.vertices(ids);
    if (!members.length) return;
    const parents = new Set(members.map((id) => this.graph.model.get(id).combo as ID | null | undefined));
    const parent = parents.size === 1 ? [...parents][0] : undefined;
    const id = options.id ?? this.next('group');
    await this.graph.batch(async (graph) => {
      graph.addComboData([{ combo: parent, ...options, id }]);
      graph.updateData({
        nodes: members.filter((k) => graph.hasNode(k)).map((key) => ({ id: key, combo: id })),
        combos: members.filter((k) => graph.hasCombo(k)).map((key) => ({ id: key, combo: id })),
      });
      await this.select([id]);
    });
    return id;
  }
  async ungroup(ids = this.selected()) {
    const groups = ids.filter((k) => this.graph.hasCombo(k));
    if (!groups.length) return;
    const members = groups
      .flatMap((id) => this.graph.getChildrenData(id).map((d) => d.id))
      .filter((k) => !groups.includes(k));
    await this.graph.batch(async (graph) => {
      graph.removeComboData(groups);
      await this.select(members);
    });
  }
  copy(ids = this.selected()) {
    const set = new Set(ids);
    for (const id of ids)
      if (this.graph.hasCombo(id)) for (const d of this.graph.getDescendantsData(id)) set.add(d.id);
    const data = this.graph.getData();
    this.snapshot = {
      nodes: data.nodes.filter((n) => set.has(n.id)),
      combos: data.combos.filter((c) => set.has(c.id)),
      edges: data.edges.filter((e) => set.has(e.source) && set.has(e.target)),
    };
    this.pasteCount = 0;
    return this.snapshot.nodes.length + this.snapshot.combos.length;
  }
  async paste(offset?: Point) {
    const clip = this.snapshot;
    if (!clip || (!clip.nodes.length && !clip.combos.length)) return [];
    const delta = 24 * ++this.pasteCount;
    const [dx, dy] = offset ?? [delta, delta];
    const ids = new Map<ID, ID>();
    for (const item of [...clip.nodes, ...clip.combos]) ids.set(item.id, this.next(item.id));
    const parent = (id: ID | null | undefined) =>
      id ? (ids.get(id) ?? (this.graph.hasCombo(id) ? id : null)) : null;
    const base = (d: ComboData) => ({
      ...d,
      id: ids.get(d.id)!,
      combo: parent(d.combo),
      states: d.states?.filter((s) => s !== this.state),
      style: { ...d.style, x: (d.style?.x ?? 0) + dx, y: (d.style?.y ?? 0) + dy },
    });
    const nodes = clip.nodes.map((n) => ({
      ...base(n),
      children: n.children?.filter((id) => ids.has(id)).map((id) => ids.get(id)!),
    }));
    const combos = clip.combos.map(base);
    const edges = clip.edges.map((e) => ({
      ...e,
      id: this.next(e.id),
      source: ids.get(e.source)!,
      target: ids.get(e.target)!,
      states: e.states?.filter((s) => s !== this.state),
      style: { ...e.style, controlPoints: e.style?.controlPoints?.map(([x, y]): Point => [x + dx, y + dy]) },
    }));
    const selected = [...clip.nodes, ...clip.combos]
      .filter((n) => !n.combo || !ids.has(n.combo))
      .map((n) => ids.get(n.id)!);
    await this.graph.batch(async (g) => {
      g.addData({ nodes, combos, edges });
      await this.select(selected);
    });
    return selected;
  }
  async duplicate(ids = this.selected(), offset?: Point) {
    this.copy(ids);
    return this.paste(offset);
  }
  private key = (input: GraphEventData) => {
    const e = input.originalEvent as KeyboardEvent;
    if (!e || e.isComposing || e.defaultPrevented) return;
    const control = e.metaKey || e.ctrlKey,
      key = e.key.toLowerCase(),
      step = (this.options.step ?? 1) * (e.shiftKey ? 10 : 1);
    const arrows: Record<string, Point> = {
      arrowleft: [-step, 0],
      arrowright: [step, 0],
      arrowup: [0, -step],
      arrowdown: [0, step],
    };
    if (control && key === 'a') void this.selectAll();
    else if (control && key === 'c') this.copy();
    else if (control && key === 'v') void this.paste();
    else if (control && key === 'd') void this.duplicate();
    else if (control && key === 'g') void (e.shiftKey ? this.ungroup() : this.group());
    else if (key === 'backspace' || key === 'delete') void this.delete();
    else if (key === 'escape') void this.select([]);
    else if (Object.hasOwn(arrows, key)) void this.move(arrows[key]);
    else return;
    e.preventDefault();
  };
  destroy = () => {
    this.graph.off('keydown', this.key).off('beforedestroy', this.destroy);
    this.snapshot = undefined;
  };
}
