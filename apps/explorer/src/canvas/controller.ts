// Binds the store to a GL6 Graph. The store is the source of truth: each sync diffs
// the store against what GL6 holds and writes the difference as one batch. Styles
// are mapping functions over node data, so a rule change is one refresh().
import { Graph, type IPointerEvent } from '@gaoxiaoqiqi/gl6';
import type { ExplorerStore } from '../store/store';
import { PALETTE } from '../store/store';
import { expandLayout, type Pos } from './expandLayout';

export interface CanvasHandlers {
  onExpand(id: string): void;
  onContextMenu(id: string | null, type: 'node' | 'edge' | 'canvas', x: number, y: number): void;
}

export type LayoutName =
  'force' | 'force-atlas2' | 'd3-force' | 'dagre' | 'radial' | 'concentric' | 'circular' | 'grid';

const BASE_SIZE = 36;

export function webgl2Available(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

type NodeDatum = { id: string; data?: Record<string, unknown> };

export class CanvasController {
  readonly graph: Graph;
  private nodesOn = new Set<string>();
  private relsOn = new Set<string>();
  private styleVersion = -1;
  private focusSeq = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private unsubscribe: () => void;
  private destroyed = false;
  private scoreRange: [number, number] = [0, 1];
  private looseAdded = 0;
  private allPreset = false;
  private filtering = false;
  private applied = new Map<string, string>();
  /** A batch of this many unanchored nodes triggers a full layout. */
  autoLayoutThreshold = 20;
  /** Turned off by the timing page, which measures layout separately. */
  autoLayout = true;
  /** Time the last sync took to write data and draw, before any camera animation. */
  lastSyncMs = 0;

  constructor(
    container: HTMLElement,
    private store: ExplorerStore,
    private handlers: CanvasHandlers,
    minimapContainer?: HTMLElement,
  ) {
    const s = store;
    const nodeOf = (d: NodeDatum) => s.nodes.get(d.id);
    this.graph = new Graph({
      container,
      autoResize: true,
      background: '#f6f7f9',
      zoomRange: [0.02, 6],
      node: {
        type: 'circle',
        style: {
          size: (d: NodeDatum) => this.sizeOf(d.id),
          fill: (d: NodeDatum) => this.colorOf(d.id),
          stroke: (d: NodeDatum) => (s.pinned.has(d.id) ? '#1f2937' : '#ffffff'),
          lineWidth: (d: NodeDatum) => (s.pinned.has(d.id) ? 3 : 1.5),
          labelText: (d: NodeDatum) => {
            const n = nodeOf(d);
            return n ? s.caption(n) : d.id;
          },
          labelPlacement: 'bottom',
          labelFontSize: 11,
          labelMaxWidth: 140,
          labelFill: '#1f2937',
          labelBackground: true,
          labelBackgroundFill: 'rgba(246,247,249,0.85)',
          labelPadding: [1, 3],
          iconText: (d: NodeDatum) => {
            const n = nodeOf(d);
            return n ? s.primaryLabel(n).slice(0, 2) : '';
          },
          iconFill: '#ffffff',
          iconFontSize: 11,
          badges: (d: NodeDatum) => {
            const hidden = s.hiddenNeighbors(d.id);
            return hidden > 0
              ? [
                  {
                    text: hidden > 999 ? '999+' : '+' + hidden,
                    placement: 'right-top',
                    backgroundFill: '#334155',
                    fill: '#fff',
                    fontSize: 9,
                  },
                ]
              : [];
          },
        },
        state: {
          selected: {
            stroke: '#2563eb',
            lineWidth: 4,
            halo: true,
            haloStroke: '#2563eb',
            haloLineWidth: 10,
            haloStrokeOpacity: 0.25,
          },
          highlight: {
            stroke: '#f59e0b',
            lineWidth: 4,
            halo: true,
            haloStroke: '#f59e0b',
            haloLineWidth: 12,
            haloStrokeOpacity: 0.3,
          },
          dim: { opacity: 0.25 },
          active: { halo: true, haloStroke: '#94a3b8', haloLineWidth: 8, haloStrokeOpacity: 0.35 },
          inactive: { opacity: 0.35 },
        },
      },
      edge: {
        type: 'line',
        style: {
          stroke: '#a5abb6',
          lineWidth: 1.5,
          endArrow: true,
          endArrowSize: 7,
          labelText: (d: NodeDatum) => (d.data?.type as string) ?? '',
          labelFontSize: 9,
          labelFill: '#475569',
          labelAutoRotate: true,
          labelBackground: true,
          labelBackgroundFill: 'rgba(246,247,249,0.85)',
        },
        state: {
          selected: { stroke: '#2563eb', lineWidth: 3 },
          highlight: { stroke: '#f59e0b', lineWidth: 3.5 },
          dim: { opacity: 0.15 },
          active: { stroke: '#64748b', lineWidth: 2 },
          inactive: { opacity: 0.25 },
        },
      },
      transforms: [{ type: 'process-parallel-edges', distance: 18 }],
      behaviors: [
        'drag-canvas',
        'zoom-canvas',
        'drag-element',
        { type: 'hover-activate', degree: 1, inactiveState: 'inactive' },
        'auto-adapt-label',
      ],
      plugins: [
        {
          type: 'minimap',
          key: 'minimap',
          size: [168, 108],
          position: 'right-bottom',
          ...(minimapContainer ? { container: minimapContainer } : {}),
        },
      ],
    });
    this.bindEvents();
    this.unsubscribe = store.subscribe(() => this.schedule());
    this.schedule();
  }

  private bindEvents() {
    const g = this.graph;
    const additive = (e: IPointerEvent) =>
      !!(e.originalEvent?.shiftKey || e.originalEvent?.metaKey || e.originalEvent?.ctrlKey);
    g.on('node:click', (e: IPointerEvent) => this.store.select([e.target.id], additive(e)));
    g.on('edge:click', (e: IPointerEvent) => this.store.select([e.target.id], additive(e)));
    g.on('canvas:click', () => this.store.select([]));
    g.on('node:dblclick', (e: IPointerEvent) => this.handlers.onExpand(e.target.id));
    g.on('node:contextmenu', (e: IPointerEvent) =>
      this.handlers.onContextMenu(e.target.id, 'node', e.client.x, e.client.y),
    );
    g.on('edge:contextmenu', (e: IPointerEvent) =>
      this.handlers.onContextMenu(e.target.id, 'edge', e.client.x, e.client.y),
    );
    g.on('canvas:contextmenu', (e: IPointerEvent) =>
      this.handlers.onContextMenu(null, 'canvas', e.client.x, e.client.y),
    );
  }

  private sizeOf(id: string): number {
    const scores = this.store.analysis?.scores;
    if (!scores) return BASE_SIZE;
    const v = scores.get(id);
    if (v == null) return BASE_SIZE * 0.7;
    const [lo, hi] = this.scoreRange;
    const t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    return 22 + Math.sqrt(t) * 50;
  }

  private colorOf(id: string): string {
    const groups = this.store.analysis?.groups;
    if (groups) {
      const g = groups.get(id);
      return g == null ? '#cbd5e1' : PALETTE[g % PALETTE.length];
    }
    const n = this.store.nodes.get(id);
    return n ? this.store.styleOf(n).color : '#a5abb6';
  }

  /** Serialize every GL6 call, so a draw never races a running layout. */
  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(() => (this.destroyed ? (undefined as T) : fn()));
    this.queue = next.catch((e) => console.error('[explorer] canvas', e));
    return next;
  }

  private scheduled = false;
  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    this.enqueue(async () => {
      this.scheduled = false;
      await this.sync();
    });
  }

  private positionOf(id: string): Pos | null {
    try {
      const p = this.graph.getElementPosition(id) as unknown as number[];
      return [p[0], p[1]];
    } catch {
      const d = this.graph.getNodeData(id) as { style?: { x?: number; y?: number } };
      return d?.style?.x != null ? [d.style.x, d.style.y ?? 0] : null;
    }
  }

  private async sync() {
    const started = performance.now();
    const s = this.store;
    const g = this.graph;
    const removeNodes = [...this.nodesOn].filter((id) => !s.nodes.has(id));
    const removeRels = [...this.relsOn].filter((id) => !s.rels.has(id));
    const addNodes = [...s.nodes.keys()].filter((id) => !this.nodesOn.has(id));
    const addRels = [...s.rels.keys()].filter((id) => !this.relsOn.has(id));
    const wasEmpty = this.nodesOn.size === 0;
    let topology = false;

    if (removeNodes.length || removeRels.length) {
      g.removeData({ nodes: removeNodes, edges: removeRels.filter((id) => g.hasEdge(id)) });
      removeNodes.forEach((id) => this.nodesOn.delete(id));
      removeRels.forEach((id) => this.relsOn.delete(id));
      topology = true;
    }

    let placed = new Map<string, Pos>();
    if (addNodes.length) {
      placed = this.placeNew(addNodes);
      g.addData({
        nodes: addNodes.map((id) => {
          const n = s.nodes.get(id)!;
          const p = placed.get(id) ?? [0, 0];
          return { id, data: { labels: n.labels, label: s.primaryLabel(n) }, style: { x: p[0], y: p[1] } };
        }),
      });
      addNodes.forEach((id) => this.nodesOn.add(id));
      topology = true;
    }
    if (addRels.length) {
      g.addData({
        edges: addRels.map((id) => {
          const r = s.rels.get(id)!;
          return { id, source: r.source, target: r.target, data: { type: r.type } };
        }),
      });
      addRels.forEach((id) => this.relsOn.add(id));
      topology = true;
    }

    if (s.styleVersion !== this.styleVersion || topology) {
      this.styleVersion = s.styleVersion;
      const scores = s.analysis?.scores;
      if (scores?.size) {
        const vals = [...scores.values()];
        this.scoreRange = [Math.min(...vals), Math.max(...vals)];
      }
      // A filter forces a full scene rebuild in GL6, so only keep one while something is hidden.
      const hiding = s.hiddenLabels.size > 0 || s.hiddenTypes.size > 0;
      if (hiding) await g.setFilter('visibility', (d: { id: string }) => s.isVisible(d.id));
      else if (this.filtering) await g.setFilter('visibility');
      this.filtering = hiding;
      if (!topology) await g.refresh();
    }
    if (topology) {
      if (!g.rendered) await g.render();
      else await g.draw();
    }
    await this.syncStates();
    this.lastSyncMs = performance.now() - started;

    if (addNodes.length && this.allPreset) {
      // A saved view brings its own positions: no layout, just fit.
      await g.fitView({ padding: this.padding() });
    } else if (
      this.autoLayout &&
      addNodes.length > 1 &&
      (wasEmpty || this.looseAdded >= this.autoLayoutThreshold)
    ) {
      // A large batch with no anchor, such as a Cypher result, gets a full layout.
      await this.layoutNow('force');
      await g.fitView({ padding: this.padding() }, { duration: 250 });
    } else if (addNodes.length && wasEmpty) {
      await this.centerOn(addNodes, 200);
    } else if (addNodes.length) {
      // Keep new neighbors in sight without zooming in on a small picture.
      await g.fitView({ padding: this.padding(), when: 'overflow' }, { duration: 250 });
    }

    const f = s.focusRequest;
    if (f && f.seq !== this.focusSeq) {
      this.focusSeq = f.seq;
      const ids = f.ids.filter((id) => this.nodesOn.has(id) || this.relsOn.has(id));
      if (ids.length) await this.centerOn(ids, 300);
    }
  }

  /** Screen space covered by floating panels: top, right, bottom, left, in CSS pixels. */
  insets: [number, number, number, number] = [0, 0, 0, 0];

  setInsets(insets: [number, number, number, number]) {
    this.insets = insets;
  }

  private padding(): [number, number, number, number] {
    const [t, r, b, l] = this.insets;
    return [t + 24, r + 24, b + 24, l + 24];
  }

  /** Center these elements in the part of the canvas no panel covers, keeping the zoom. */
  private async centerOn(ids: string[], duration: number) {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const id of ids) {
      let p: Pos | null = null;
      if (this.nodesOn.has(id)) p = this.positionOf(id);
      else if (this.relsOn.has(id)) {
        const r = this.store.rels.get(id);
        const a = r && this.positionOf(r.source),
          b = r && this.positionOf(r.target);
        if (a && b) p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      }
      if (!p) continue;
      minX = Math.min(minX, p[0]);
      maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    if (!Number.isFinite(minX)) return;
    const [t, r, b, l] = this.insets;
    const zoom = this.graph.getZoom();
    const center: Pos = [(minX + maxX) / 2 - (l - r) / 2 / zoom, (minY + maxY) / 2 - (t - b) / 2 / zoom];
    await this.graph.setViewport({ center }, { duration });
  }

  /** Seed positions: around the anchor for expands, otherwise near the view center. */
  private placeNew(ids: string[]): Map<string, Pos> {
    const s = this.store;
    const out = new Map<string, Pos>();
    const byAnchor = new Map<string, string[]>();
    const loose: string[] = [];
    let preset = 0;
    for (const id of ids) {
      const a = s.placement.get(id);
      s.placement.delete(id);
      const given = s.presetPositions.get(id);
      s.presetPositions.delete(id);
      if (given) {
        out.set(id, given);
        preset++;
      } else if (a && this.nodesOn.has(a)) {
        if (!byAnchor.has(a)) byAnchor.set(a, []);
        byAnchor.get(a)!.push(id);
      } else loose.push(id);
    }
    let fixed: Map<string, Pos> | null = null;
    const fixedPositions = () => {
      if (fixed) return fixed;
      fixed = new Map();
      for (const id of this.nodesOn) {
        const p = this.positionOf(id);
        if (p) fixed.set(id, p);
      }
      return fixed;
    };
    for (const [anchor, newIds] of byAnchor) {
      const f = fixedPositions();
      const set = new Set(newIds);
      const links: [string, string][] = [];
      for (const r of s.rels.values())
        if (set.has(r.source) || set.has(r.target)) links.push([r.source, r.target]);
      const pos = expandLayout({
        anchor: f.get(anchor) ?? [0, 0],
        fixed: f,
        newIds,
        links,
        nodeSize: BASE_SIZE,
      });
      for (const [id, p] of pos) {
        out.set(id, p);
        f.set(id, p);
      }
    }
    this.looseAdded = loose.length;
    this.allPreset = preset === ids.length;
    if (loose.length) {
      let center: Pos = [0, 0];
      try {
        const c = this.graph.getViewportCenter() as unknown as number[];
        const [t, r, b, l] = this.insets;
        const zoom = this.graph.getZoom();
        // The middle of the uncovered area, not of the whole canvas.
        center = [c[0] + (l - r) / 2 / zoom, c[1] + (t - b) / 2 / zoom];
      } catch {
        /* not rendered yet */
      }
      const f = this.nodesOn.size ? fixedPositions() : new Map<string, Pos>();
      const set = new Set(loose);
      const links: [string, string][] = [];
      for (const r of s.rels.values())
        if (set.has(r.source) || set.has(r.target)) links.push([r.source, r.target]);
      const pos = expandLayout({
        anchor: center,
        fixed: f,
        newIds: loose,
        links,
        nodeSize: BASE_SIZE,
        iterations: 30,
      });
      // With nothing to anchor to, a lone node sits right at the center.
      if (loose.length === 1 && !f.size) pos.set(loose[0], center);
      pos.forEach((p, id) => out.set(id, p));
    }
    return out;
  }

  /** Send only the element states that changed since the last sync. */
  private async syncStates() {
    const s = this.store;
    const sel = new Set(s.selection);
    const hl = s.analysis?.highlight;
    const next = new Map<string, string>();
    const want = (id: string) => {
      const list: string[] = [];
      if (hl) list.push(hl.has(id) ? 'highlight' : 'dim');
      if (sel.has(id)) list.push('selected');
      return list.join(',');
    };
    if (hl) for (const id of [...this.nodesOn, ...this.relsOn]) next.set(id, want(id));
    else for (const id of sel) if (this.nodesOn.has(id) || this.relsOn.has(id)) next.set(id, want(id));
    const changes: Record<string, string[]> = {};
    let any = false;
    for (const [id, v] of next) {
      if (this.applied.get(id) !== v) {
        changes[id] = v ? v.split(',') : [];
        any = true;
      }
    }
    for (const id of this.applied.keys()) {
      if (!next.has(id) && (this.nodesOn.has(id) || this.relsOn.has(id))) {
        changes[id] = [];
        any = true;
      }
    }
    this.applied = next;
    if (any) await this.graph.setElementState(changes, false);
  }

  /** Run a full layout. Pinned nodes keep their place through fx and fy. */
  async runLayout(name: LayoutName, fit = true) {
    return this.enqueue(async () => {
      await this.layoutNow(name);
      if (fit) await this.graph.fitView({ padding: this.padding() }, { duration: 300 });
    });
  }

  private async layoutNow(name: LayoutName) {
    {
      const g = this.graph;
      if (!this.nodesOn.size) return;
      const pinned = [...this.store.pinned].filter((id) => this.nodesOn.has(id));
      const pinUpdates = pinned.map((id) => {
        const p = this.positionOf(id) ?? [0, 0];
        return { id, style: { fx: p[0], fy: p[1] } };
      });
      if (pinUpdates.length) g.updateNodeData(pinUpdates);
      const focus = this.store.selection.find((id) => this.nodesOn.has(id)) ?? [...this.nodesOn][0];
      const configs: Record<LayoutName, Record<string, unknown>> = {
        force: {
          type: 'force',
          iterations: 300,
          linkDistance: 110,
          nodeSpacing: 18,
          preventOverlap: true,
          seed: 7,
        },
        'd3-force': { type: 'd3-force', iterations: 300, link: { distance: 110 }, seed: 7 },
        'force-atlas2': { type: 'force-atlas2', iterations: 300, preventOverlap: true, kr: 20 },
        dagre: { type: 'dagre', rankdir: 'LR', nodesep: 24, ranksep: 90 },
        radial: {
          type: 'radial',
          focusNode: focus,
          unitRadius: 140,
          preventOverlap: true,
          nodeSize: BASE_SIZE,
          nodeSpacing: 12,
        },
        concentric: { type: 'concentric', nodeSize: BASE_SIZE, nodeSpacing: 14, preventOverlap: true },
        circular: { type: 'circular' },
        grid: { type: 'grid', nodeSize: BASE_SIZE, nodeSpacing: 30, preventOverlap: true },
      };
      const cfg = configs[name];
      try {
        await g.layout(cfg as never);
      } finally {
        if (pinUpdates.length)
          g.updateNodeData(pinned.map((id) => ({ id, style: { fx: undefined, fy: undefined } })));
      }
    }
  }

  async fit() {
    return this.enqueue(() => this.graph.fitView({ padding: this.padding() }, { duration: 250 }));
  }

  async zoom(by: number) {
    return this.enqueue(() => this.graph.zoomBy(by, { duration: 150 }));
  }

  async exportPNG(): Promise<string> {
    return this.enqueue(() =>
      this.graph.toDataURL({ mode: 'overall', pixelRatio: 2, padding: 24, type: 'image/png' }),
    );
  }

  positions(): Record<string, Pos> {
    const out: Record<string, Pos> = {};
    for (const id of this.nodesOn) {
      const p = this.positionOf(id);
      if (p) out[id] = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
    }
    return out;
  }

  /** Wait until every queued canvas operation has finished. Used by tests. */
  idle() {
    return this.queue.then(() => undefined);
  }

  destroy() {
    this.destroyed = true;
    this.unsubscribe();
    this.graph.destroy();
  }
}
