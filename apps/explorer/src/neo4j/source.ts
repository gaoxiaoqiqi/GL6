// The only code that knows Cypher and the driver. Every query runs in a read
// transaction with a timeout, a row limit and a cancel handle.
import neo4j, { type Driver, type Session } from 'neo4j-driver';
import * as Q from './cypher';
import { collectGraph, toNode, toPlain, toRel, type GNode, type GRel, type Plain } from './convert';

export interface ConnectOptions {
  uri: string;
  user: string;
  password: string;
  database?: string;
}

export interface Limits {
  search: number;
  expand: number;
  rows: number;
  timeoutMs: number;
  sample: number;
  pathHops: number;
}

export const DEFAULT_LIMITS: Limits = {
  search: 25,
  expand: 100,
  rows: 5000,
  timeoutMs: 5000,
  sample: 25,
  pathHops: 6,
};

export interface SchemaPattern {
  source: string;
  type: string;
  target: string;
}

export interface IndexInfo {
  name: string;
  type: string;
  entityType: string;
  labelsOrTypes: string[];
  properties: string[];
  state: string;
}

export interface Schema {
  labels: string[];
  types: string[];
  propertyKeys: string[];
  labelCounts: Record<string, number>;
  typeCounts: Record<string, number>;
  patterns: SchemaPattern[];
  indexes: IndexInfo[];
  server: { version: string; edition: string; gds: boolean; apoc: boolean };
  databases: string[];
  database: string;
}

export interface DegreeSummary {
  total: number;
  byType: { type: string; out: number; in: number }[];
}

export interface SearchHit {
  node: GNode;
  matched: string | null;
}

export interface Subgraph {
  nodes: GNode[];
  rels: GRel[];
}

export interface PathResult extends Subgraph {
  paths: { nodes: string[]; rels: string[] }[];
}

export interface CypherResult extends Subgraph {
  columns: string[];
  rows: Record<string, Plain>[];
  truncated: boolean;
  ms: number;
}

export class ConnectionError extends Error {}
export class CancelledError extends Error {
  constructor() {
    super('Cancelled');
  }
}
export class ReadOnlyError extends Error {}

/** A page served over HTTPS can only open an encrypted Bolt connection, except to localhost. */
export function checkMixedContent(uri: string, pageProtocol = globalThis.location?.protocol): string | null {
  if (pageProtocol !== 'https:') return null;
  let url: URL;
  try {
    url = new URL(uri.replace(/^(neo4j|bolt)(\+s|\+ssc)?:/, 'http:'));
  } catch {
    return null;
  }
  const secure = /^(neo4j|bolt)\+(s|ssc):/.test(uri);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return secure || local ? null : 'insecure';
}

const num = (v: unknown) =>
  typeof toPlain(v) === 'number' ? (toPlain(v) as number) : Number(toPlain(v)) || 0;

export class Neo4jSource {
  private driver: Driver | null = null;
  database = 'neo4j';
  limits: Limits = { ...DEFAULT_LIMITS };
  schema: Schema | null = null;
  private nodeProps: Map<string, { name: string; types: string[] }[]> | null = null;
  private running = new Map<string, { cancel: () => void }>();

  get connected() {
    return this.driver != null;
  }

  async connect(opts: ConnectOptions): Promise<Schema> {
    await this.close();
    const driver = neo4j.driver(opts.uri, neo4j.auth.basic(opts.user, opts.password), {
      userAgent: 'gl6-neo4j-explorer/0.1',
      connectionTimeout: 10000,
      disableLosslessIntegers: false,
    });
    try {
      await driver.verifyConnectivity({ database: opts.database || undefined });
    } catch (e) {
      await driver.close().catch(() => {});
      throw new ConnectionError((e as Error).message);
    }
    this.driver = driver;
    this.database = opts.database || (await this.homeDatabase()) || 'neo4j';
    this.nodeProps = null;
    this.schema = await this.loadSchema();
    return this.schema;
  }

  async close() {
    for (const r of this.running.values()) r.cancel();
    this.running.clear();
    const d = this.driver;
    this.driver = null;
    this.schema = null;
    if (d) await d.close().catch(() => {});
  }

  private async homeDatabase(): Promise<string | null> {
    try {
      const rows = await this.read(
        'SHOW DATABASES YIELD name, home WHERE home RETURN name',
        {},
        { database: 'system' },
      );
      return (rows[0]?.get('name') as string) ?? null;
    } catch {
      return null;
    }
  }

  private session(database = this.database): Session {
    if (!this.driver) throw new ConnectionError('Not connected');
    return this.driver.session({ defaultAccessMode: neo4j.session.READ, database });
  }

  /**
   * Run one parameterized read. A `channel` names a slot: a new request on the same
   * channel cancels the previous one, which is how typing in search stays cheap.
   */
  async read(
    query: string,
    params: Record<string, unknown> = {},
    opts: { channel?: string; database?: string; timeoutMs?: number } = {},
  ) {
    const session = this.session(opts.database);
    let cancelled = false;
    const handle = {
      cancel: () => {
        cancelled = true;
        session.close().catch(() => {});
      },
    };
    if (opts.channel) {
      this.running.get(opts.channel)?.cancel();
      this.running.set(opts.channel, handle);
    }
    try {
      const result = await session.executeRead((tx) => tx.run(query, params), {
        timeout: opts.timeoutMs ?? this.limits.timeoutMs,
      });
      if (cancelled) throw new CancelledError();
      return result.records;
    } catch (e) {
      if (cancelled) throw new CancelledError();
      throw e;
    } finally {
      if (opts.channel && this.running.get(opts.channel) === handle) this.running.delete(opts.channel);
      await session.close().catch(() => {});
    }
  }

  cancel(channel: string) {
    this.running.get(channel)?.cancel();
  }

  private async loadSchema(): Promise<Schema> {
    const [labels, types, keys] = await Promise.all([
      this.read(Q.LABELS).then((r) => r.map((x) => x.get('label') as string)),
      this.read(Q.REL_TYPES).then((r) => r.map((x) => x.get('relationshipType') as string)),
      this.read(Q.PROPERTY_KEYS).then((r) => r.map((x) => x.get('propertyKey') as string)),
    ]);
    const labelCounts: Record<string, number> = {};
    const typeCounts: Record<string, number> = {};
    // Chunk the UNION so a schema with hundreds of labels stays a reasonable query.
    const chunk = 100;
    const all = [...labels.map((l) => ['label', l]), ...types.map((t) => ['type', t])];
    for (let i = 0; i < all.length; i += chunk) {
      const part = all.slice(i, i + chunk);
      const ls = part.filter((p) => p[0] === 'label').map((p) => p[1]);
      const ts = part.filter((p) => p[0] === 'type').map((p) => p[1]);
      const rows = await this.read(Q.countsQuery(ls, ts), Q.countsParams(ls, ts));
      for (const r of rows)
        (r.get('kind') === 'label' ? labelCounts : typeCounts)[r.get('name')] = num(r.get('count'));
    }
    const patterns: SchemaPattern[] = [];
    try {
      const vis = await this.read(Q.SCHEMA_VIS);
      const byId = new Map<string, string>();
      for (const rec of vis) {
        for (const n of rec.get('nodes')) byId.set(n.elementId, n.labels[0] ?? toPlain(n.properties?.name));
        for (const r of rec.get('relationships'))
          patterns.push({
            source: byId.get(r.startNodeElementId) ?? '',
            type: r.type,
            target: byId.get(r.endNodeElementId) ?? '',
          });
      }
    } catch {
      /* Older servers or restricted users: the schema graph is optional. */
    }
    let indexes: IndexInfo[] = [];
    try {
      indexes = (await this.read(Q.INDEXES)).map((r) => toPlain(r.toObject()) as unknown as IndexInfo);
    } catch {
      /* SHOW INDEXES needs a privilege some users lack. */
    }
    const server = { version: '', edition: '', gds: false, apoc: false };
    try {
      const comp = (await this.read(Q.SERVER_INFO))[0];
      server.version = comp?.get('version') ?? '';
      server.edition = comp?.get('edition') ?? '';
    } catch {
      /* ignore */
    }
    try {
      const procs = (await this.read(Q.PROCEDURE_PREFIXES))[0];
      server.gds = num(procs?.get('gds')) > 0;
      server.apoc = num(procs?.get('apoc')) > 0;
    } catch {
      /* ignore */
    }
    let databases: string[] = [];
    try {
      databases = (await this.read(Q.DATABASES, {}, { database: 'system' }))
        .filter((r) => r.get('currentStatus') === 'online')
        .map((r) => r.get('name') as string)
        .filter((n) => n !== 'system');
    } catch {
      databases = [this.database];
    }
    return {
      labels,
      types,
      propertyKeys: keys,
      labelCounts,
      typeCounts,
      patterns,
      indexes,
      server,
      databases: [...new Set(databases)],
      database: this.database,
    };
  }

  /** Property names and types per label. Sampled by the server, so loaded lazily and cached. */
  async propertiesOf(label: string): Promise<{ name: string; types: string[] }[]> {
    if (!this.nodeProps) {
      const map = new Map<string, { name: string; types: string[] }[]>();
      const rows = await this.read(
        Q.NODE_TYPE_PROPERTIES,
        {},
        { timeoutMs: Math.max(this.limits.timeoutMs, 15000) },
      );
      for (const r of rows) {
        const name = r.get('propertyName') as string | null;
        if (!name) continue;
        for (const l of (r.get('nodeLabels') as string[]) ?? []) {
          if (!map.has(l)) map.set(l, []);
          map.get(l)!.push({ name, types: (r.get('propertyTypes') as string[]) ?? [] });
        }
      }
      this.nodeProps = map;
    }
    return this.nodeProps.get(label) ?? [];
  }

  private fulltextIndex(): string | null {
    const ix = this.schema?.indexes.find(
      (i) => i.type === 'FULLTEXT' && i.entityType === 'NODE' && i.state === 'ONLINE',
    );
    return ix?.name ?? null;
  }

  async search(
    q: string,
    opts: { label?: string | null; keys: string[]; limit?: number },
  ): Promise<SearchHit[]> {
    const schema = this.requireSchema();
    const limit = neo4j.int(opts.limit ?? this.limits.search);
    const text = q.trim();
    if (!text) return [];
    const index = opts.label ? null : this.fulltextIndex();
    let rows;
    if (index) {
      rows = await this.read(
        Q.FULLTEXT_SEARCH,
        { index, q: Q.luceneEscape(text) + '*', limit },
        { channel: 'search' },
      );
    } else {
      rows = await this.read(
        Q.searchQuery(opts.label ?? null, schema.labels),
        { q: text.toLowerCase(), keys: opts.keys, limit },
        { channel: 'search' },
      );
    }
    return rows.map((r) => ({
      node: toNode(r.get('n')),
      matched: (r.get('matched') as string | null) ?? null,
    }));
  }

  async sample(label: string, limit = this.limits.sample): Promise<GNode[]> {
    const rows = await this.read(Q.sampleQuery(label, this.requireSchema().labels), {
      limit: neo4j.int(limit),
    });
    return rows.map((r) => toNode(r.get('n')));
  }

  /** A sample of a label plus up to `per` neighbours of each sampled node. */
  async sampleNeighborhood(label: string, limit = this.limits.sample, per = 6): Promise<Subgraph> {
    const rows = await this.read(Q.sampleNeighborhoodQuery(label, this.requireSchema().labels), {
      limit: neo4j.int(limit),
      per: neo4j.int(per),
    });
    const nodes = new Map<string, GNode>();
    const rels = new Map<string, GRel>();
    for (const r of rows) {
      const n = toNode(r.get('n'));
      nodes.set(n.id, n);
      for (const m of r.get('nbrs') as unknown[]) {
        const g = toNode(m as never);
        if (!nodes.has(g.id)) nodes.set(g.id, g);
      }
      for (const x of r.get('rels') as unknown[]) {
        const g = toRel(x as never);
        rels.set(g.id, g);
      }
    }
    return { nodes: [...nodes.values()], rels: [...rels.values()] };
  }

  /** How many nodes and relationships the database holds. */
  async graphSize(): Promise<{ nodes: number; rels: number }> {
    const row = (await this.read(Q.GRAPH_SIZE, {}, { timeoutMs: 30000 }))[0];
    return { nodes: num(row?.get('nodes')), rels: num(row?.get('rels')) };
  }

  /** Every node and relationship, up to the limits given. */
  async wholeGraph(maxNodes: number, maxRels: number): Promise<Subgraph> {
    const opts = { channel: 'whole', timeoutMs: 60000 };
    const nodes = (await this.read(Q.ALL_NODES, { limit: neo4j.int(maxNodes) }, opts)).map((r) =>
      toNode(r.get('n')),
    );
    const rels = (await this.read(Q.ALL_RELS, { limit: neo4j.int(maxRels) }, opts)).map((r) =>
      toRel(r.get('r')),
    );
    return { nodes, rels };
  }

  async degree(elementId: string): Promise<DegreeSummary> {
    const types = this.requireSchema().types;
    const params: Record<string, unknown> = { id: elementId };
    types.forEach((t, i) => (params['t' + i] = t));
    const row = (await this.read(Q.degreeQuery(types), params))[0];
    if (!row) return { total: 0, byType: [] };
    const byType = (row.get('byType') as { type: string; out: unknown; in: unknown }[])
      .map((x) => ({ type: x.type, out: num(x.out), in: num(x.in) }))
      .filter((x) => x.out + x.in > 0)
      .sort((a, b) => b.out + b.in - (a.out + a.in));
    return { total: num(row.get('total')), byType };
  }

  async degrees(elementIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    for (let i = 0; i < elementIds.length; i += 1000) {
      const rows = await this.read(Q.DEGREES, { ids: elementIds.slice(i, i + 1000) });
      for (const r of rows) out.set(r.get('id'), num(r.get('degree')));
    }
    return out;
  }

  async expand(
    elementId: string,
    spec: Q.ExpandSpec,
    exclude: string[],
    limit = this.limits.expand,
  ): Promise<Subgraph> {
    const schema = this.requireSchema();
    const rows = await this.read(Q.expandQuery(spec, schema), {
      id: elementId,
      exclude,
      limit: neo4j.int(limit),
    });
    const nodes = new Map<string, GNode>();
    const rels = new Map<string, GRel>();
    for (const r of rows) {
      const m = toNode(r.get('m'));
      nodes.set(m.id, m);
      const rel = toRel(r.get('r'));
      rels.set(rel.id, rel);
    }
    return { nodes: [...nodes.values()], rels: [...rels.values()] };
  }

  /** Relationships between new nodes and the canvas, so triangles appear without another step. */
  async closePicture(newIds: string[], canvasIds: string[]): Promise<GRel[]> {
    if (!newIds.length || !canvasIds.length) return [];
    const rows = await this.read(Q.CLOSE_PICTURE, { newIds, canvasIds, limit: neo4j.int(this.limits.rows) });
    return rows.map((r) => toRel(r.get('r')));
  }

  async paths(
    from: string,
    to: string,
    opts: { maxHops?: number; directed?: boolean; limit?: number } = {},
  ): Promise<PathResult> {
    const rows = await this.read(Q.pathsQuery(opts.maxHops ?? this.limits.pathHops, !!opts.directed), {
      from,
      to,
      limit: neo4j.int(opts.limit ?? this.limits.search),
    });
    const nodes = new Map<string, GNode>();
    const rels = new Map<string, GRel>();
    const paths: PathResult['paths'] = [];
    for (const r of rows) {
      const p = r.get('p');
      const pn = new Map<string, GNode>();
      const pr = new Map<string, GRel>();
      collectGraph(p, pn, pr);
      pn.forEach((v, k) => nodes.set(k, v));
      pr.forEach((v, k) => rels.set(k, v));
      const seq = [toNode(p.start).id, ...p.segments.map((s: { end: unknown }) => toNode(s.end).id)];
      paths.push({
        nodes: seq,
        rels: p.segments.map((s: { relationship: unknown }) => toRel(s.relationship).id),
      });
    }
    return { nodes: [...nodes.values()], rels: [...rels.values()], paths };
  }

  async commonNeighbors(elementIds: string[], limit = this.limits.expand): Promise<Subgraph> {
    const rows = await this.read(Q.COMMON_NEIGHBORS, { ids: elementIds, limit: neo4j.int(limit) });
    const nodes: GNode[] = [];
    const rels = new Map<string, GRel>();
    for (const r of rows) {
      nodes.push(toNode(r.get('m')));
      for (const x of r.get('rels')) {
        const rel = toRel(x);
        rels.set(rel.id, rel);
      }
    }
    return { nodes, rels: [...rels.values()] };
  }

  async fetchByIds(nodeEids: string[], relEids: string[]): Promise<Subgraph> {
    const nodes: GNode[] = [];
    const rels: GRel[] = [];
    for (let i = 0; i < nodeEids.length; i += 1000)
      for (const r of await this.read(Q.NODES_BY_ID, { ids: nodeEids.slice(i, i + 1000) }))
        nodes.push(toNode(r.get('n')));
    for (let i = 0; i < relEids.length; i += 1000)
      for (const r of await this.read(Q.RELS_BY_ID, { ids: relEids.slice(i, i + 1000) }))
        rels.push(toRel(r.get('r')));
    return { nodes, rels };
  }

  /**
   * Run user Cypher. EXPLAIN first: anything whose plan is not read-only is refused
   * before it runs, and the read transaction is a second guard at the server.
   */
  async runCypher(query: string, params: Record<string, unknown> = {}): Promise<CypherResult> {
    const body = Q.stripPrefix(query).trim().replace(/;\s*$/, '');
    if (!body) throw new Error('Empty query');
    const session = this.session();
    try {
      const plan = await session.run('EXPLAIN ' + body, params);
      if (!Q.isReadOnlyType(plan.summary.queryType)) throw new ReadOnlyError(plan.summary.queryType);
    } finally {
      await session.close().catch(() => {});
    }
    const started = performance.now();
    const rowsLimit = this.limits.rows;
    const s2 = this.session();
    const nodes = new Map<string, GNode>();
    const rels = new Map<string, GRel>();
    const rows: Record<string, Plain>[] = [];
    let columns: string[] = [];
    let truncated = false;
    try {
      await s2.executeRead(
        (tx) =>
          new Promise<void>((resolve, reject) => {
            const result = tx.run(body, params);
            result.subscribe({
              onKeys: (keys) => (columns = keys as string[]),
              onNext: (rec) => {
                if (rows.length >= rowsLimit) {
                  // Stop reading here. Committing discards the rest on the server.
                  truncated = true;
                  resolve();
                  return;
                }
                const obj = rec.toObject();
                collectGraph(obj, nodes, rels);
                rows.push(toPlain(obj) as Record<string, Plain>);
              },
              onCompleted: () => resolve(),
              onError: reject,
            });
          }),
        { timeout: this.limits.timeoutMs },
      );
    } finally {
      await s2.close().catch(() => {});
    }
    return {
      columns,
      rows,
      truncated,
      nodes: [...nodes.values()],
      rels: [...rels.values()],
      ms: performance.now() - started,
    };
  }

  private requireSchema(): Schema {
    if (!this.schema) throw new ConnectionError('Not connected');
    return this.schema;
  }
}
