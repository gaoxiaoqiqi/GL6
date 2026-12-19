// The explorer store holds the working subgraph keyed by GL6 id, plus selection,
// style rules, expansion provenance and history. Panels write intents here, the
// Neo4j source fills it, and the canvas reads it. It never talks to Neo4j itself.
import type { GNode, GRel, Plain } from '../neo4j/convert';
import type { Subgraph } from '../neo4j/source';

export interface LabelStyle {
  color: string;
  caption: string;
}

export interface TableRow {
  /** Canvas elements this row refers to; clicking the row selects them. */
  ids: string[];
  cells: string[];
  /** Elements to add to the canvas when the row is activated. */
  add?: Subgraph;
}

export interface Table {
  title: string;
  scope?: string;
  columns: string[];
  rows: TableRow[];
  note?: string;
}

export interface AnalysisView {
  title: string;
  /** Plain words that say what the result was computed over. Always shown. */
  scope: string;
  scores?: Map<string, number>;
  groups?: Map<string, number>;
  highlight?: Set<string>;
}

interface Step {
  label: string;
  addNodes: GNode[];
  addRels: GRel[];
  removeNodes: GNode[];
  removeRels: GRel[];
  expBefore: Map<string, ReadonlySet<string>>;
  expAfter: Map<string, ReadonlySet<string>>;
}

export interface StatusLine {
  busy: boolean;
  message: string;
  error?: boolean;
}

export const PALETTE = [
  '#4C8EDA',
  '#F79767',
  '#57C7E3',
  '#F16667',
  '#D9C8AE',
  '#8DCC93',
  '#ECB5C9',
  '#C990C0',
  '#FFC454',
  '#DA7194',
  '#569480',
  '#848484',
  '#A5ABB6',
  '#6DCE9E',
  '#FF928C',
  '#6F8FE0',
];

const CAPTION_KEYS = ['name', 'title', 'label', 'displayName', 'username', 'code', 'id', 'key'];

export function guessCaption(props: Record<string, Plain>, known: string[] = []): string {
  const keys = new Set([...known, ...Object.keys(props)]);
  for (const k of CAPTION_KEYS) if (keys.has(k)) return k;
  for (const k of Object.keys(props)) if (typeof props[k] === 'string') return k;
  return known[0] ?? '';
}

export class ExplorerStore {
  nodes = new Map<string, GNode>();
  rels = new Map<string, GRel>();
  /** Which nodes each expand brought in, by anchor node, for collapse. */
  expansions = new Map<string, ReadonlySet<string>>();
  /** New nodes waiting for a position near this anchor. Consumed by the canvas. */
  placement = new Map<string, string>();
  /** Exact positions for nodes about to be added, such as from a saved view. Consumed by the canvas. */
  presetPositions = new Map<string, [number, number]>();
  pinned = new Set<string>();
  selection: string[] = [];
  /** Total degree in the database, for the hidden-neighbor badge. */
  degrees = new Map<string, number>();
  styles: Record<string, LabelStyle> = {};
  hiddenLabels = new Set<string>();
  hiddenTypes = new Set<string>();
  analysis: AnalysisView | null = null;
  table: Table | null = null;
  status: StatusLine = { busy: false, message: '' };
  /** Bumped when only styles change, so the canvas can refresh without diffing. */
  styleVersion = 0;
  focusRequest: { ids: string[]; seq: number } | null = null;
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];
  private listeners = new Set<() => void>();
  version = 0;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;

  emit() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  // ---- styles ---------------------------------------------------------------

  ensureStyles(labels: string[], captionFor?: (label: string) => string) {
    let i = Object.keys(this.styles).length;
    for (const l of labels) {
      if (this.styles[l]) continue;
      this.styles[l] = { color: PALETTE[i++ % PALETTE.length], caption: captionFor?.(l) ?? '' };
    }
  }

  primaryLabel(n: GNode): string {
    return n.labels.find((l) => this.styles[l]) ?? n.labels[0] ?? '';
  }

  styleOf(n: GNode): LabelStyle {
    const label = this.primaryLabel(n);
    if (!this.styles[label]) {
      this.ensureStyles([label]);
    }
    const s = this.styles[label];
    if (!s.caption) s.caption = guessCaption(n.props);
    return s;
  }

  caption(n: GNode): string {
    const s = this.styleOf(n);
    const v = n.props[s.caption];
    if (v == null) return this.primaryLabel(n);
    return typeof v === 'string' ? v : JSON.stringify(v);
  }

  setStyle(label: string, patch: Partial<LabelStyle>) {
    this.styles[label] = { ...this.styles[label], ...patch };
    this.styleVersion++;
    this.emit();
  }

  toggleLabel(label: string) {
    if (!this.hiddenLabels.delete(label)) this.hiddenLabels.add(label);
    this.styleVersion++;
    this.emit();
  }

  toggleType(type: string) {
    if (!this.hiddenTypes.delete(type)) this.hiddenTypes.add(type);
    this.styleVersion++;
    this.emit();
  }

  isVisible(id: string): boolean {
    const n = this.nodes.get(id);
    if (n) return !n.labels.some((l) => this.hiddenLabels.has(l));
    const r = this.rels.get(id);
    if (r) return !this.hiddenTypes.has(r.type) && this.isVisible(r.source) && this.isVisible(r.target);
    return false;
  }

  /** Neighbors the database has that the canvas does not show. */
  hiddenNeighbors(id: string): number {
    const total = this.degrees.get(id);
    if (total == null) return 0;
    return Math.max(0, total - this.shownDegree(id));
  }

  private shown = { version: -1, map: new Map<string, number>() };

  /** Relationships on canvas per node, cached per store version. */
  shownDegree(id: string): number {
    if (this.shown.version !== this.version) {
      const map = new Map<string, number>();
      for (const r of this.rels.values()) {
        map.set(r.source, (map.get(r.source) ?? 0) + 1);
        if (r.target !== r.source) map.set(r.target, (map.get(r.target) ?? 0) + 1);
      }
      this.shown = { version: this.version, map };
    }
    return this.shown.map.get(id) ?? 0;
  }

  // ---- subgraph edits, each one undo step ---------------------------------------

  /** Add nodes and relationships. Relationships are kept only when both ends are present. */
  add(sub: Subgraph, opts: { anchor?: string; label?: string } = {}): { nodes: string[]; rels: string[] } {
    const addNodes = sub.nodes.filter(
      (n, i, a) => !this.nodes.has(n.id) && a.findIndex((x) => x.id === n.id) === i,
    );
    const ids = new Set([...this.nodes.keys(), ...addNodes.map((n) => n.id)]);
    const addRels = sub.rels.filter(
      (r, i, a) =>
        !this.rels.has(r.id) &&
        ids.has(r.source) &&
        ids.has(r.target) &&
        a.findIndex((x) => x.id === r.id) === i,
    );
    if (!addNodes.length && !addRels.length) return { nodes: [], rels: [] };
    const expBefore = new Map(this.expansions);
    const expAfter = new Map(this.expansions);
    if (opts.anchor && addNodes.length) {
      expAfter.set(
        opts.anchor,
        new Set([...(this.expansions.get(opts.anchor) ?? []), ...addNodes.map((n) => n.id)]),
      );
      for (const n of addNodes) this.placement.set(n.id, opts.anchor);
    }
    this.commit({
      label: opts.label ?? 'add',
      addNodes,
      addRels,
      removeNodes: [],
      removeRels: [],
      expBefore,
      expAfter,
    });
    return { nodes: addNodes.map((n) => n.id), rels: addRels.map((r) => r.id) };
  }

  /** Remove nodes (with their relationships) and relationships. */
  remove(ids: string[], label = 'remove') {
    const nodeIds = new Set(ids.filter((id) => this.nodes.has(id)));
    const relIds = new Set(ids.filter((id) => this.rels.has(id)));
    for (const r of this.rels.values()) if (nodeIds.has(r.source) || nodeIds.has(r.target)) relIds.add(r.id);
    if (!nodeIds.size && !relIds.size) return;
    const expBefore = new Map(this.expansions);
    const expAfter = new Map(this.expansions);
    for (const id of nodeIds) expAfter.delete(id);
    this.commit({
      label,
      addNodes: [],
      addRels: [],
      removeNodes: [...nodeIds].map((id) => this.nodes.get(id)!),
      removeRels: [...relIds].map((id) => this.rels.get(id)!),
      expBefore,
      expAfter,
    });
  }

  /**
   * Nodes that collapsing this anchor would remove: those its expands brought in,
   * not pinned, and not linked to anything outside the collapsing set.
   */
  collapsible(anchor: string): string[] {
    const removable = new Set(
      [...(this.expansions.get(anchor) ?? [])].filter((id) => this.nodes.has(id) && !this.pinned.has(id)),
    );
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of this.rels.values()) {
        for (const [a, b] of [
          [r.source, r.target],
          [r.target, r.source],
        ]) {
          if (removable.has(a) && b !== anchor && !removable.has(b)) {
            removable.delete(a);
            changed = true;
          }
        }
      }
    }
    return [...removable];
  }

  collapse(anchor: string) {
    const ids = this.collapsible(anchor);
    const expBefore = new Map(this.expansions);
    const relIds = new Set<string>();
    const set = new Set(ids);
    for (const r of this.rels.values()) if (set.has(r.source) || set.has(r.target)) relIds.add(r.id);
    const expAfter = new Map(this.expansions);
    expAfter.delete(anchor);
    for (const id of ids) expAfter.delete(id);
    this.commit({
      label: 'collapse',
      addNodes: [],
      addRels: [],
      removeNodes: ids.map((id) => this.nodes.get(id)!),
      removeRels: [...relIds].map((id) => this.rels.get(id)!),
      expBefore,
      expAfter,
    });
  }

  clear() {
    if (!this.nodes.size) return;
    this.remove([...this.nodes.keys()], 'clear');
  }

  private apply(step: Step, forward: boolean) {
    const [addN, addR, remN, remR] = forward
      ? [step.addNodes, step.addRels, step.removeNodes, step.removeRels]
      : [step.removeNodes, step.removeRels, step.addNodes, step.addRels];
    for (const r of remR) this.rels.delete(r.id);
    for (const n of remN) {
      this.nodes.delete(n.id);
      this.pinned.delete(n.id);
      this.placement.delete(n.id);
    }
    for (const n of addN) this.nodes.set(n.id, n);
    for (const r of addR) this.rels.set(r.id, r);
    this.expansions = new Map(forward ? step.expAfter : step.expBefore);
    this.selection = this.selection.filter((id) => this.nodes.has(id) || this.rels.has(id));
  }

  private commit(step: Step) {
    this.apply(step, true);
    this.undoStack.push(step);
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    this.emit();
  }

  canUndo() {
    return this.undoStack.length > 0;
  }
  canRedo() {
    return this.redoStack.length > 0;
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.apply(s, false);
    this.redoStack.push(s);
    this.emit();
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.apply(s, true);
    this.undoStack.push(s);
    this.emit();
  }

  // ---- selection, focus, results ------------------------------------------------

  select(ids: string[], additive = false) {
    const next = additive ? [...this.selection] : [];
    for (const id of ids) {
      const i = next.indexOf(id);
      if (additive && i >= 0) next.splice(i, 1);
      else if (i < 0) next.push(id);
    }
    this.selection = next.filter((id) => this.nodes.has(id) || this.rels.has(id));
    this.emit();
  }

  focus(ids: string[]) {
    this.focusRequest = { ids, seq: (this.focusRequest?.seq ?? 0) + 1 };
    this.emit();
  }

  togglePin(ids: string[]) {
    const pin = ids.some((id) => !this.pinned.has(id));
    for (const id of ids) {
      if (!this.nodes.has(id)) continue;
      if (pin) this.pinned.add(id);
      else this.pinned.delete(id);
    }
    this.styleVersion++;
    this.emit();
  }

  setAnalysis(view: AnalysisView | null) {
    this.analysis = view;
    this.styleVersion++;
    this.emit();
  }

  setTable(table: Table | null) {
    this.table = table;
    this.emit();
  }

  setStatus(status: Partial<StatusLine>) {
    this.status = { busy: false, message: '', error: false, ...status };
    this.emit();
  }

  setDegrees(map: Map<string, number>) {
    for (const [k, v] of map) this.degrees.set(k, v);
    this.styleVersion++;
    this.emit();
  }

  reset() {
    this.nodes.clear();
    this.rels.clear();
    this.expansions.clear();
    this.placement.clear();
    this.presetPositions.clear();
    this.pinned.clear();
    this.degrees.clear();
    this.selection = [];
    this.styles = {};
    this.hiddenLabels.clear();
    this.hiddenTypes.clear();
    this.analysis = null;
    this.table = null;
    this.undoStack = [];
    this.redoStack = [];
    this.styleVersion++;
    this.emit();
  }

  /** The working subgraph as plain GL6-ready data, for analysis and export. */
  snapshot(visibleOnly = true) {
    const nodes = [...this.nodes.values()].filter((n) => !visibleOnly || this.isVisible(n.id));
    const rels = [...this.rels.values()].filter((r) => !visibleOnly || this.isVisible(r.id));
    return { nodes, rels };
  }
}

export const store = new ExplorerStore();
