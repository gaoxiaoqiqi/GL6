// User intents. Each function reads from Neo4j through the source, then writes
// one change to the store. Panels call these; they never call the source directly.
import {
  Neo4jSource,
  CancelledError,
  ReadOnlyError,
  type ConnectOptions,
  type Subgraph,
  type DegreeSummary,
  type Schema,
} from './neo4j/source';
import { DemoSource, DemoUnsupportedError } from './neo4j/demo';
import { elementIdOf, formatValue, type GNode } from './neo4j/convert';
import type { ExpandSpec } from './neo4j/cypher';
import { store, type LabelStyle } from './store/store';
import { analyze } from './analysis/client';
import type { Algorithm } from './analysis/algorithms';
import type { CanvasController } from './canvas/controller';
import { t, fmt } from './strings';

export let source: Neo4jSource = new Neo4jSource();
export const MAX_CANVAS_NODES = 10000;

let canvas: CanvasController | null = null;
export function attachCanvas(c: CanvasController | null) {
  canvas = c;
}
export function getCanvas() {
  return canvas;
}

const degreeCache = new Map<string, DegreeSummary>();

function errorText(e: unknown): string {
  if (e instanceof ReadOnlyError) return t.errors.readOnly;
  if (e instanceof DemoUnsupportedError) return e.message;
  const err = e as { code?: string; message?: string };
  if (
    err?.code === 'Neo.ClientError.Transaction.TransactionTimedOutClientConfiguration' ||
    /timed? ?out/i.test(err?.message ?? '')
  )
    return fmt(t.errors.timeout, { ms: source.limits.timeoutMs });
  return err?.message ?? String(e);
}

/** Run an action with a status line and uniform error handling. */
async function task<T>(message: string, fn: () => Promise<T>): Promise<T | undefined> {
  store.setStatus({ busy: true, message });
  try {
    const out = await fn();
    if (store.status.busy && store.status.message === message) store.setStatus({});
    return out;
  } catch (e) {
    if (e instanceof CancelledError) return undefined;
    if (!(e instanceof ReadOnlyError) && !(e instanceof DemoUnsupportedError)) console.error('[explorer]', e);
    store.setStatus({ message: errorText(e), error: true });
    return undefined;
  }
}

// ---- connection ------------------------------------------------------------------

const RECENT_KEY = 'gl6-explorer.recent';

export function recentConnections(): { uri: string; user: string; database: string }[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function remember(opts: ConnectOptions) {
  // Only the address, user and database are kept. Passwords stay in memory.
  const entry = { uri: opts.uri, user: opts.user, database: opts.database ?? '' };
  const list = [
    entry,
    ...recentConnections().filter((r) => r.uri !== entry.uri || r.user !== entry.user),
  ].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* storage may be disabled */
  }
}

let lastConnect: ConnectOptions | null = null;

async function useSource(next: Neo4jSource) {
  if (next === source) return;
  await source.close();
  next.limits = source.limits;
  source = next;
}

export async function connect(opts: ConnectOptions) {
  store.reset();
  degreeCache.clear();
  if (source instanceof DemoSource) await useSource(new Neo4jSource());
  const schema = await source.connect(opts);
  lastConnect = { ...opts, database: schema.database };
  remember(opts);
  afterConnect(schema);
  store.setStatus({
    message: fmt(t.status.connected, { version: schema.server.version, db: schema.database }),
  });
  return schema;
}

/** Explore the built-in sample graph in memory, with no database. */
export async function connectDemo(sample?: string) {
  store.reset();
  degreeCache.clear();
  await useSource(new DemoSource(sample));
  lastConnect = null;
  const schema = await source.connect({ uri: '', user: '', password: '' });
  afterConnect(schema);
  store.setStatus({ message: t.demo.connected });
  return schema;
}

function afterConnect(schema: Schema) {
  store.ensureStyles(
    [...schema.labels].sort((a, b) => (schema.labelCounts[b] ?? 0) - (schema.labelCounts[a] ?? 0)),
  );
}

export async function switchDatabase(database: string) {
  if (source instanceof DemoSource) return task(t.status.connecting, () => connectDemo(database));
  if (!lastConnect) return;
  return task(t.status.connecting, () => connect({ ...lastConnect!, database }));
}

export async function disconnect() {
  await useSource(new Neo4jSource());
  lastConnect = null;
  store.reset();
}

// ---- adding to the canvas ---------------------------------------------------------

function capCheck(sub: Subgraph): Subgraph {
  const room = MAX_CANVAS_NODES - store.nodes.size;
  const fresh = sub.nodes.filter((n) => !store.nodes.has(n.id));
  if (fresh.length <= room) return sub;
  store.setStatus({ message: fmt(t.status.capReached, { cap: MAX_CANVAS_NODES }), error: true });
  const keep = new Set(fresh.slice(0, Math.max(0, room)).map((n) => n.id));
  return { nodes: sub.nodes.filter((n) => store.nodes.has(n.id) || keep.has(n.id)), rels: sub.rels };
}

/** After nodes arrive: load relationships to the rest of the canvas and their degrees. */
async function afterAdd(newIds: string[]) {
  if (!newIds.length) return;
  const newE = newIds.map(elementIdOf);
  const canvasE = [...store.nodes.keys()].map(elementIdOf);
  try {
    const [rels, degrees] = await Promise.all([source.closePicture(newE, canvasE), source.degrees(newE)]);
    if (rels.length) store.add({ nodes: [], rels }, { label: 'close' });
    store.setDegrees(new Map([...degrees].map(([eid, d]) => ['n:' + eid, d])));
  } catch (e) {
    console.warn('[explorer] closing the picture failed', e);
  }
}

export async function addToCanvas(
  sub: Subgraph,
  opts: { anchor?: string; focus?: boolean; label?: string } = {},
) {
  const added = store.add(capCheck(sub), { anchor: opts.anchor, label: opts.label });
  if (opts.focus !== false) {
    const ids = added.nodes.length ? added.nodes : sub.nodes.map((n) => n.id);
    if (ids.length) store.focus(ids.length === 1 ? ids : opts.anchor ? [opts.anchor, ...ids] : ids);
  }
  await afterAdd(added.nodes);
  return added;
}

export async function addNode(node: GNode, opts: { focus?: boolean } = {}) {
  await addToCanvas({ nodes: [node], rels: [] }, { focus: opts.focus, label: 'add' });
  store.select([node.id]);
}

export async function loadSample(label: string) {
  return task(fmt(t.status.sampling, { label }), async () => {
    const sub = await source.sampleNeighborhood(label);
    await addToCanvas(sub, { label: 'sample' });
  });
}

export const MAX_WHOLE_RELS = 50000;

/** Replace the canvas with the whole graph, when it fits under the canvas cap. */
export async function loadWholeGraph() {
  return task(t.status.loadingWhole, async () => {
    const size = await source.graphSize();
    if (size.nodes > MAX_CANVAS_NODES) {
      store.setStatus({
        message: fmt(t.status.wholeTooBig, {
          nodes: size.nodes.toLocaleString(),
          cap: MAX_CANVAS_NODES.toLocaleString(),
        }),
        error: true,
      });
      return;
    }
    const sub = await source.wholeGraph(MAX_CANVAS_NODES, MAX_WHOLE_RELS);
    store.clear();
    store.add(sub, { label: 'whole' });
    const degrees = await source.degrees(sub.nodes.map((n) => n.eid));
    store.setDegrees(new Map([...degrees].map(([eid, d]) => ['n:' + eid, d])));
    store.setStatus({
      message:
        size.rels > sub.rels.length
          ? fmt(t.status.wholeRelsCut, {
              nodes: sub.nodes.length.toLocaleString(),
              rels: sub.rels.length.toLocaleString(),
              total: size.rels.toLocaleString(),
            })
          : fmt(t.status.wholeLoaded, {
              nodes: sub.nodes.length.toLocaleString(),
              rels: sub.rels.length.toLocaleString(),
            }),
    });
  });
}

// ---- search ---------------------------------------------------------------------

export async function search(q: string, opts: { label?: string | null; property?: string | null }) {
  const schema = source.schema;
  if (!schema) return [];
  const keys = opts.property ? [opts.property] : schema.propertyKeys.slice(0, 64);
  try {
    return await source.search(q, { label: opts.label ?? null, keys });
  } catch (e) {
    if (e instanceof CancelledError) return null;
    store.setStatus({ message: errorText(e), error: true });
    return [];
  }
}

/** Load every match of a label and property filter, up to the row limit. */
export async function loadMatches(q: string, opts: { label: string; property?: string | null }) {
  return task(t.status.loading, async () => {
    const schema = source.schema!;
    const keys = opts.property ? [opts.property] : schema.propertyKeys.slice(0, 64);
    const hits = q.trim()
      ? await source.search(q, { label: opts.label, keys, limit: source.limits.rows })
      : (await source.sample(opts.label, source.limits.rows)).map((node) => ({ node, matched: null }));
    await addToCanvas({ nodes: hits.map((h) => h.node), rels: [] }, { label: 'filter' });
    store.setStatus({ message: fmt(t.status.loaded, { n: hits.length }) });
  });
}

// ---- expand and collapse -------------------------------------------------------------

export async function degreeOf(id: string, refresh = false): Promise<DegreeSummary> {
  if (!refresh && degreeCache.has(id)) return degreeCache.get(id)!;
  const d = await source.degree(elementIdOf(id));
  degreeCache.set(id, d);
  store.setDegrees(new Map([[id, d.total]]));
  return d;
}

function knownRelsOf(id: string): string[] {
  const out: string[] = [];
  for (const r of store.rels.values()) if (r.source === id || r.target === id) out.push(r.eid);
  return out;
}

/**
 * Expand one hop. A plain double-click only expands in full when the hidden
 * neighbors fit the limit; a larger node gets its degree summary instead.
 */
export async function expand(id: string, spec?: Partial<ExpandSpec>) {
  if (!store.nodes.has(id)) return;
  return task(t.status.expanding, async () => {
    const limit = source.limits.expand;
    if (!spec) {
      const d = await degreeOf(id);
      const hidden = d.total - store.shownDegree(id);
      if (hidden <= 0) {
        store.setStatus({ message: t.status.nothingHidden });
        return;
      }
      if (hidden > limit) {
        store.select([id]);
        store.setStatus({
          message: fmt(t.status.supernode, { n: d.total.toLocaleString(), limit }),
          error: false,
        });
        return;
      }
    }
    const full: ExpandSpec = {
      direction: spec?.direction ?? 'both',
      types: spec?.types ?? [],
      label: spec?.label ?? null,
    };
    const sub = await source.expand(elementIdOf(id), full, knownRelsOf(id), limit);
    const added = await addToCanvas(sub, { anchor: id, focus: false, label: 'expand' });
    store.setStatus({ message: fmt(t.status.expanded, { n: added.nodes.length, r: added.rels.length }) });
  });
}

export function collapse(id: string) {
  const ids = store.collapsible(id);
  store.collapse(id);
  store.setStatus({ message: fmt(t.status.collapsed, { n: ids.length }) });
}

export function removeFromCanvas(ids: string[]) {
  store.remove(ids, 'hide');
}

// ---- relationship analysis ---------------------------------------------------------

function scopeCanvas(nodes: number, algorithm: string) {
  return fmt(t.analysis.scopeCanvas, { algorithm, n: nodes.toLocaleString() });
}

export async function findPaths(
  from: string,
  to: string,
  opts: { maxHops?: number; directed?: boolean } = {},
) {
  return task(t.status.paths, async () => {
    const res = await source.paths(elementIdOf(from), elementIdOf(to), opts);
    if (!res.paths.length) {
      store.setStatus({ message: fmt(t.status.noPath, { hops: opts.maxHops ?? source.limits.pathHops }) });
      store.setTable({ title: t.analysis.paths, columns: [], rows: [], note: t.status.noPathShort });
      return;
    }
    await addToCanvas({ nodes: res.nodes, rels: res.rels }, { focus: false, label: 'paths' });
    const hl = new Set<string>(res.paths.flatMap((p) => [...p.nodes, ...p.rels]));
    store.setAnalysis({
      title: t.analysis.paths,
      scope: fmt(t.analysis.scopePaths, { n: res.paths.length, hops: res.paths[0].rels.length }),
      highlight: hl,
    });
    store.setTable({
      title: t.analysis.paths,
      scope: t.analysis.scopeDatabase,
      columns: ['#', t.table.length, t.table.path],
      rows: res.paths.map((p, i) => ({
        ids: [...p.nodes, ...p.rels],
        cells: [String(i + 1), String(p.rels.length), p.nodes.map((id) => captionOf(id)).join(' → ')],
      })),
    });
    store.focus([...hl].filter((id) => id.startsWith('n:')));
  });
}

export async function commonNeighbors(ids: string[]) {
  return task(t.status.common, async () => {
    const res = await source.commonNeighbors(ids.map(elementIdOf));
    await addToCanvas(res, { focus: false, label: 'common' });
    const hl = new Set<string>([...ids, ...res.nodes.map((n) => n.id), ...res.rels.map((r) => r.id)]);
    store.setAnalysis({
      title: t.analysis.common,
      scope: fmt(t.analysis.scopeCommon, { n: res.nodes.length, k: ids.length }),
      highlight: hl,
    });
    store.setTable({
      title: t.analysis.common,
      scope: t.analysis.scopeDatabase,
      columns: [t.table.node, t.table.labels],
      rows: res.nodes.map((n) => ({ ids: [n.id], cells: [store.caption(n), n.labels.join(', ')] })),
      note: res.nodes.length ? undefined : t.status.noneFound,
    });
  });
}

const ALGO_NAMES: Record<Algorithm, string> = {
  degree: 'Degree',
  pagerank: 'PageRank',
  betweenness: 'Betweenness',
  closeness: 'Closeness',
  louvain: 'Louvain',
  labelPropagation: 'Label propagation',
  components: 'Connected components',
};

export async function runAnalysis(algorithm: Algorithm) {
  const snap = store.snapshot(true);
  if (!snap.nodes.length) {
    store.setStatus({ message: t.status.emptyCanvas, error: true });
    return;
  }
  return task(fmt(t.status.analyzing, { algorithm: ALGO_NAMES[algorithm] }), async () => {
    const out = await analyze(algorithm, {
      nodes: snap.nodes.map((n) => n.id),
      edges: snap.rels.map((r) => ({ id: r.id, source: r.source, target: r.target })),
    });
    const scope = scopeCanvas(snap.nodes.length, ALGO_NAMES[algorithm]);
    if (out.scores) {
      const scores = new Map(out.scores);
      const ranked = [...scores].sort((a, b) => b[1] - a[1]);
      store.setAnalysis({ title: ALGO_NAMES[algorithm], scope, scores });
      store.setTable({
        title: ALGO_NAMES[algorithm],
        scope,
        columns: ['#', t.table.node, t.table.labels, t.table.score],
        rows: ranked.slice(0, 500).map(([id, v], i) => ({
          ids: [id],
          cells: [String(i + 1), captionOf(id), store.nodes.get(id)?.labels.join(', ') ?? '', formatScore(v)],
        })),
      });
    } else if (out.groups) {
      const groups = new Map<string, number>();
      const sorted = [...out.groups].sort((a, b) => b.length - a.length);
      sorted.forEach((g, i) => g.forEach((id) => groups.set(id, i)));
      store.setAnalysis({ title: ALGO_NAMES[algorithm], scope, groups });
      store.setTable({
        title: ALGO_NAMES[algorithm],
        scope,
        columns: [t.table.group, t.table.size, t.table.members],
        rows: sorted.slice(0, 500).map((g, i) => ({
          ids: g,
          cells: [
            String(i + 1),
            String(g.length),
            g.slice(0, 8).map(captionOf).join(', ') + (g.length > 8 ? ', …' : ''),
          ],
        })),
      });
    }
    store.setStatus({ message: fmt(t.status.analyzed, { ms: Math.round(out.ms) }) });
  });
}

export function clearAnalysis() {
  store.setAnalysis(null);
}

function formatScore(v: number) {
  return Number.isInteger(v) ? String(v) : v.toPrecision(4);
}

export function captionOf(id: string): string {
  const n = store.nodes.get(id);
  return n ? store.caption(n) : id;
}

// ---- Cypher console --------------------------------------------------------------------

export async function runCypher(query: string, addResults = true) {
  return task(t.status.running, async () => {
    const res = await source.runCypher(query);
    let note = fmt(t.cypher.summary, { rows: res.rows.length, ms: Math.round(res.ms) });
    if (res.truncated) note += ' ' + fmt(t.cypher.truncated, { limit: source.limits.rows });
    if (addResults && (res.nodes.length || res.rels.length)) {
      // Relationships whose endpoints were not returned bring their endpoints along.
      const missing = new Set<string>();
      const have = new Set(res.nodes.map((n) => n.id));
      for (const r of res.rels)
        for (const end of [r.source, r.target])
          if (!have.has(end) && !store.nodes.has(end)) missing.add(elementIdOf(end));
      const extra = missing.size ? await source.fetchByIds([...missing], []) : { nodes: [], rels: [] };
      const added = await addToCanvas(
        { nodes: [...res.nodes, ...extra.nodes], rels: res.rels },
        { label: 'cypher' },
      );
      note += ' ' + fmt(t.cypher.added, { n: added.nodes.length, r: added.rels.length });
    }
    store.setTable({
      title: t.cypher.title,
      scope: t.analysis.scopeDatabase,
      columns: res.columns,
      rows: res.rows.map((row) => ({ ids: idsInRow(row), cells: res.columns.map((c) => short(row[c])) })),
      note,
    });
    return true;
  });
}

function idsInRow(row: Record<string, unknown>): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (typeof o.elementId === 'string') out.push((Array.isArray(o.labels) ? 'n:' : 'r:') + o.elementId);
    else if (Array.isArray(v)) v.forEach(walk);
    else Object.values(o).forEach(walk);
  };
  walk(row);
  return out.filter((id) => store.nodes.has(id) || store.rels.has(id));
}

function short(v: unknown): string {
  if (v && typeof v === 'object' && 'elementId' in (v as object)) {
    const o = v as { labels?: string[]; type?: string; properties: Record<string, unknown> };
    const props = Object.entries(o.properties ?? {})
      .slice(0, 3)
      .map(([k, x]) => `${k}: ${formatValue(x as never)}`)
      .join(', ');
    return (
      (o.labels ? '(:' + o.labels.join(':') : '[:' + o.type) +
      (props ? ' {' + props + '}' : '') +
      (o.labels ? ')' : ']')
    );
  }
  const s = formatValue(v as never);
  return s.length > 200 ? s.slice(0, 200) + '…' : s;
}

// ---- keep and share --------------------------------------------------------------------

export interface SavedView {
  format: 'gl6-neo4j-explorer-view';
  version: 1;
  database: string;
  savedAt: string;
  nodes: string[];
  rels: string[];
  positions: Record<string, [number, number]>;
  pinned: string[];
  styles: Record<string, LabelStyle>;
  hiddenLabels: string[];
  hiddenTypes: string[];
}

export function saveView(): SavedView {
  return {
    format: 'gl6-neo4j-explorer-view',
    version: 1,
    database: source.database,
    savedAt: new Date().toISOString(),
    nodes: [...store.nodes.values()].map((n) => n.eid),
    rels: [...store.rels.values()].map((r) => r.eid),
    positions: Object.fromEntries(
      Object.entries(canvas?.positions() ?? {}).map(([id, p]) => [elementIdOf(id), p]),
    ),
    pinned: [...store.pinned].map(elementIdOf),
    styles: store.styles,
    hiddenLabels: [...store.hiddenLabels],
    hiddenTypes: [...store.hiddenTypes],
  };
}

export async function loadView(view: SavedView) {
  if (view?.format !== 'gl6-neo4j-explorer-view') throw new Error(t.errors.badView);
  return task(t.status.loading, async () => {
    store.clear();
    const sub = await source.fetchByIds(view.nodes, view.rels);
    for (const [label, style] of Object.entries(view.styles ?? {})) store.styles[label] = style;
    view.hiddenLabels?.forEach((l) => store.hiddenLabels.add(l));
    view.hiddenTypes?.forEach((l) => store.hiddenTypes.add(l));
    for (const [e, p] of Object.entries(view.positions ?? {})) store.presetPositions.set('n:' + e, p);
    store.add(capCheck(sub), { label: 'view' });
    store.togglePin((view.pinned ?? []).map((e) => 'n:' + e).filter((id) => store.nodes.has(id)));
    await canvas?.idle();
    const missing = view.nodes.length - sub.nodes.length;
    store.setStatus({
      message:
        fmt(t.status.viewLoaded, { n: sub.nodes.length, r: sub.rels.length }) +
        (missing ? ' ' + fmt(t.status.viewMissing, { n: missing }) : ''),
    });
    const degrees = await source.degrees(sub.nodes.map((n) => n.eid));
    store.setDegrees(new Map([...degrees].map(([eid, d]) => ['n:' + eid, d])));
  });
}

export function download(name: string, content: string | Blob, type = 'application/json') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function csvCell(v: unknown): string {
  const s = typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function subgraphCSV(): { nodes: string; rels: string } {
  const snap = store.snapshot(false);
  const nkeys = [...new Set(snap.nodes.flatMap((n) => Object.keys(n.props)))];
  const rkeys = [...new Set(snap.rels.flatMap((r) => Object.keys(r.props)))];
  const nodes = [
    ['elementId', 'labels', ...nkeys].map(csvCell).join(','),
    ...snap.nodes.map((n) =>
      [n.eid, n.labels.join(';'), ...nkeys.map((k) => n.props[k])].map(csvCell).join(','),
    ),
  ].join('\n');
  const rels = [
    ['elementId', 'type', 'start', 'end', ...rkeys].map(csvCell).join(','),
    ...snap.rels.map((r) =>
      [r.eid, r.type, elementIdOf(r.source), elementIdOf(r.target), ...rkeys.map((k) => r.props[k])]
        .map(csvCell)
        .join(','),
    ),
  ].join('\n');
  return { nodes, rels };
}

export function subgraphJSON(): string {
  const snap = store.snapshot(false);
  return JSON.stringify(
    {
      nodes: snap.nodes.map((n) => ({ elementId: n.eid, labels: n.labels, properties: n.props })),
      relationships: snap.rels.map((r) => ({
        elementId: r.eid,
        type: r.type,
        start: elementIdOf(r.source),
        end: elementIdOf(r.target),
        properties: r.props,
      })),
    },
    null,
    2,
  );
}
