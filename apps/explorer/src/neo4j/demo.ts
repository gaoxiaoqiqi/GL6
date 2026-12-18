// An in-memory stand-in for Neo4j, so the explorer can be tried without a
// database: in a hosted preview, or offline. It holds the same invented film
// graph as tests/fixtures/sample.cypher and answers the source's methods with
// the same semantics as the Cypher templates. The Cypher console needs a real
// database and is refused here.
import {
  Neo4jSource,
  type ConnectOptions,
  type DegreeSummary,
  type Schema,
  type SearchHit,
  type Subgraph,
  type PathResult,
  type CypherResult,
} from './source';
import type { ExpandSpec } from './cypher';
import { nodeId, relId, type GNode, type GRel, type Plain } from './convert';

interface DNode {
  eid: string;
  labels: string[];
  props: Record<string, Plain>;
}
interface DRel {
  eid: string;
  type: string;
  start: string;
  end: string;
  props: Record<string, Plain>;
}

export class DemoUnsupportedError extends Error {}

function build() {
  const nodes = new Map<string, DNode>();
  const rels = new Map<string, DRel>();
  let seq = 0;
  const node = (labels: string[], props: Record<string, Plain>) => {
    const eid = 'demo:n' + seq++;
    nodes.set(eid, { eid, labels, props });
    return eid;
  };
  const rel = (type: string, start: string, end: string, props: Record<string, Plain> = {}) => {
    const eid = 'demo:r' + seq++;
    rels.set(eid, { eid, type, start, end, props });
  };
  const people: Record<string, string> = {};
  for (const [name, born] of [
    ['Ada Lindqvist', 1971],
    ['Ben Okafor', 1980],
    ['Cleo Marchetti', 1985],
    ['Dev Raman', 1968],
    ['Eli Brandt', 1990],
    ['Fay Moreau', 1977],
    ['Gus Halloran', 1962],
    ['Hana Sato', 1993],
  ] as const)
    people[name] = node(['Person'], { name, born });
  const films: Record<string, string> = {};
  for (const [title, released, premiered] of [
    ['Northern Lights', 2001, '2001-03-09'],
    ['Paper Moon Harbor', 2005, '2005-10-21'],
    ['Glass Orchard', 2010, '2010-06-04'],
    ['Signal Fire', 2015, '2015-11-13'],
    ['Quiet Machines', 2020, '2020-02-28'],
  ] as const)
    films[title] = node(['Film'], { title, released, premiered, location: { srid: 4326, x: 18, y: 59.3 } });
  for (const [p, f, role] of [
    ['Ada Lindqvist', 'Northern Lights', 'Ingrid'],
    ['Ben Okafor', 'Northern Lights', 'Tomas'],
    ['Ben Okafor', 'Paper Moon Harbor', 'Captain'],
    ['Hana Sato', 'Paper Moon Harbor', 'Mika'],
    ['Cleo Marchetti', 'Glass Orchard', 'Lucia'],
    ['Eli Brandt', 'Glass Orchard', 'Jonas'],
    ['Eli Brandt', 'Signal Fire', 'Operator'],
    ['Fay Moreau', 'Signal Fire', 'Anne'],
    ['Fay Moreau', 'Quiet Machines', 'Engineer'],
    ['Cleo Marchetti', 'Quiet Machines', 'Voice'],
  ])
    rel('ACTED_IN', people[p], films[f], { roles: [role] });
  for (const [p, f] of [
    ['Dev Raman', 'Northern Lights'],
    ['Dev Raman', 'Glass Orchard'],
    ['Gus Halloran', 'Paper Moon Harbor'],
    ['Gus Halloran', 'Signal Fire'],
    ['Gus Halloran', 'Quiet Machines'],
  ])
    rel('DIRECTED', people[p], films[f]);
  rel('FOLLOWS', people['Ada Lindqvist'], people['Dev Raman'], { since: 2019 });
  rel('FOLLOWS', people['Hana Sato'], people['Eli Brandt'], { since: 2021 });
  const hub = node(['Station'], { name: 'Central Station' });
  for (let i = 1; i <= 450; i++)
    rel('LINKS', hub, node(['Stop'], { name: 'Stop ' + i, idx: i }), { weight: i % 7 });
  return { nodes, rels };
}

const text = (v: Plain) => (v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export class DemoSource extends Neo4jSource {
  private g = build();
  private adj = new Map<string, DRel[]>();
  private live = false;

  constructor() {
    super();
    for (const r of this.g.rels.values()) {
      for (const end of new Set([r.start, r.end])) {
        if (!this.adj.has(end)) this.adj.set(end, []);
        this.adj.get(end)!.push(r);
      }
    }
  }

  override get connected() {
    return this.live;
  }

  override async connect(_opts?: ConnectOptions): Promise<Schema> {
    const labelCounts: Record<string, number> = {};
    const typeCounts: Record<string, number> = {};
    const keys = new Set<string>();
    for (const n of this.g.nodes.values()) {
      for (const l of n.labels) labelCounts[l] = (labelCounts[l] ?? 0) + 1;
      Object.keys(n.props).forEach((k) => keys.add(k));
    }
    const patterns = new Map<string, { source: string; type: string; target: string }>();
    for (const r of this.g.rels.values()) {
      typeCounts[r.type] = (typeCounts[r.type] ?? 0) + 1;
      const p = {
        source: this.g.nodes.get(r.start)!.labels[0],
        type: r.type,
        target: this.g.nodes.get(r.end)!.labels[0],
      };
      patterns.set(p.source + p.type + p.target, p);
    }
    this.database = 'sample';
    this.live = true;
    this.schema = {
      labels: Object.keys(labelCounts).sort(),
      types: Object.keys(typeCounts).sort(),
      propertyKeys: [...keys].sort(),
      labelCounts,
      typeCounts,
      patterns: [...patterns.values()],
      indexes: [],
      server: { version: 'sample data', edition: 'in-browser', gds: false, apoc: false },
      databases: ['sample'],
      database: 'sample',
    };
    return this.schema;
  }

  override async close() {
    this.live = false;
    this.schema = null;
  }

  private toNode(n: DNode): GNode {
    return { id: nodeId(n.eid), eid: n.eid, labels: [...n.labels], props: { ...n.props } };
  }
  private toRel(r: DRel): GRel {
    return {
      id: relId(r.eid),
      eid: r.eid,
      type: r.type,
      source: nodeId(r.start),
      target: nodeId(r.end),
      props: { ...r.props },
    };
  }

  override async propertiesOf(label: string) {
    const keys = new Set<string>();
    for (const n of this.g.nodes.values())
      if (n.labels.includes(label)) Object.keys(n.props).forEach((k) => keys.add(k));
    return [...keys].map((name) => ({ name, types: [] }));
  }

  override async search(
    q: string,
    opts: { label?: string | null; keys: string[]; limit?: number },
  ): Promise<SearchHit[]> {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const out: SearchHit[] = [];
    const limit = opts.limit ?? this.limits.search;
    for (const n of this.g.nodes.values()) {
      if (opts.label && !n.labels.includes(opts.label)) continue;
      const hit = opts.keys.find(
        (k) => n.props[k] != null && text(n.props[k]).toLowerCase().includes(needle),
      );
      if (hit) out.push({ node: this.toNode(n), matched: hit });
      if (out.length >= limit) break;
    }
    return out;
  }

  override async sample(label: string, limit = this.limits.sample): Promise<GNode[]> {
    return [...this.g.nodes.values()]
      .filter((n) => n.labels.includes(label))
      .slice(0, limit)
      .map((n) => this.toNode(n));
  }

  override async degree(elementId: string): Promise<DegreeSummary> {
    const by = new Map<string, { type: string; out: number; in: number }>();
    const list = this.adj.get(elementId) ?? [];
    for (const r of list) {
      const row = by.get(r.type) ?? { type: r.type, out: 0, in: 0 };
      if (r.start === elementId) row.out++;
      if (r.end === elementId) row.in++;
      by.set(r.type, row);
    }
    return { total: list.length, byType: [...by.values()].sort((a, b) => b.out + b.in - (a.out + a.in)) };
  }

  override async degrees(elementIds: string[]) {
    return new Map(elementIds.map((id) => [id, this.adj.get(id)?.length ?? 0]));
  }

  override async expand(
    elementId: string,
    spec: ExpandSpec,
    exclude: string[],
    limit = this.limits.expand,
  ): Promise<Subgraph> {
    const skip = new Set(exclude);
    const nodes = new Map<string, GNode>();
    const rels: GRel[] = [];
    for (const r of this.adj.get(elementId) ?? []) {
      if (rels.length >= limit) break;
      if (skip.has(r.eid) || (spec.types.length && !spec.types.includes(r.type))) continue;
      if (spec.direction === 'out' && r.start !== elementId) continue;
      if (spec.direction === 'in' && r.end !== elementId) continue;
      const far = this.g.nodes.get(r.start === elementId ? r.end : r.start)!;
      if (spec.label && !far.labels.includes(spec.label)) continue;
      nodes.set(far.eid, this.toNode(far));
      rels.push(this.toRel(r));
    }
    return { nodes: [...nodes.values()], rels };
  }

  override async closePicture(newIds: string[], canvasIds: string[]): Promise<GRel[]> {
    const canvas = new Set(canvasIds);
    const out = new Map<string, GRel>();
    for (const id of newIds)
      for (const r of this.adj.get(id) ?? [])
        if (canvas.has(r.start === id ? r.end : r.start)) out.set(r.eid, this.toRel(r));
    return [...out.values()];
  }

  /** All shortest paths by breadth-first search, like allShortestPaths(). */
  override async paths(
    from: string,
    to: string,
    opts: { maxHops?: number; directed?: boolean; limit?: number } = {},
  ): Promise<PathResult> {
    const maxHops = opts.maxHops ?? this.limits.pathHops;
    const limit = opts.limit ?? this.limits.search;
    const pred = new Map<string, { node: string; rel: DRel }[]>();
    const dist = new Map<string, number>([[from, 0]]);
    let frontier = [from];
    for (let d = 1; d <= maxHops && frontier.length && !dist.has(to); d++) {
      const next: string[] = [];
      for (const v of frontier)
        for (const r of this.adj.get(v) ?? []) {
          if (opts.directed && r.start !== v) continue;
          const w = r.start === v ? r.end : r.start;
          if (dist.has(w) && dist.get(w)! < d) continue;
          if (!dist.has(w)) {
            dist.set(w, d);
            next.push(w);
          }
          if (!pred.has(w)) pred.set(w, []);
          pred.get(w)!.push({ node: v, rel: r });
        }
      frontier = next;
    }
    const found: { nodes: string[]; rels: DRel[] }[] = [];
    const walk = (v: string, nodes: string[], rels: DRel[]) => {
      if (found.length >= limit) return;
      if (v === from) return void found.push({ nodes: [from, ...nodes], rels: [...rels] });
      for (const p of pred.get(v) ?? []) walk(p.node, [v, ...nodes], [p.rel, ...rels]);
    };
    if (dist.has(to) && from !== to) walk(to, [], []);
    const nodes = new Map<string, GNode>();
    const rels = new Map<string, GRel>();
    for (const p of found) {
      p.nodes.forEach((e) => nodes.set(e, this.toNode(this.g.nodes.get(e)!)));
      p.rels.forEach((r) => rels.set(r.eid, this.toRel(r)));
    }
    return {
      nodes: [...nodes.values()],
      rels: [...rels.values()],
      paths: found.map((p) => ({ nodes: p.nodes.map(nodeId), rels: p.rels.map((r) => relId(r.eid)) })),
    };
  }

  override async commonNeighbors(elementIds: string[], limit = this.limits.expand): Promise<Subgraph> {
    const picked = new Set(elementIds);
    const seen = new Map<string, { from: Set<string>; rels: DRel[] }>();
    for (const a of elementIds)
      for (const r of this.adj.get(a) ?? []) {
        const m = r.start === a ? r.end : r.start;
        if (picked.has(m)) continue;
        const e = seen.get(m) ?? { from: new Set(), rels: [] };
        e.from.add(a);
        e.rels.push(r);
        seen.set(m, e);
      }
    const hits = [...seen].filter(([, e]) => e.from.size === elementIds.length).slice(0, limit);
    return {
      nodes: hits.map(([m]) => this.toNode(this.g.nodes.get(m)!)),
      rels: hits.flatMap(([, e]) => e.rels.map((r) => this.toRel(r))),
    };
  }

  override async fetchByIds(nodeEids: string[], relEids: string[]): Promise<Subgraph> {
    return {
      nodes: nodeEids.flatMap((e) => (this.g.nodes.has(e) ? [this.toNode(this.g.nodes.get(e)!)] : [])),
      rels: relEids.flatMap((e) => (this.g.rels.has(e) ? [this.toRel(this.g.rels.get(e)!)] : [])),
    };
  }

  override async runCypher(): Promise<CypherResult> {
    throw new DemoUnsupportedError(
      'The Cypher console needs a real Neo4j database. Sample data supports everything else.',
    );
  }

  override cancel() {}
}
