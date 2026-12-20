// Every user action maps to one fixed query template. User input only travels as a
// parameter. Labels and relationship types cannot be parameters in Cypher, so they
// are checked against the discovered schema and backtick-escaped here.

export type Direction = 'out' | 'in' | 'both';

export class SchemaNameError extends Error {}

/** Backtick-quote a schema name. Doubling backticks is Cypher's own escape. */
export function quoteName(name: string): string {
  if (typeof name !== 'string' || name.length === 0) throw new SchemaNameError('Empty schema name');
  return '`' + name.replace(/`/g, '``') + '`';
}

/** Quote a name only after confirming that the schema actually contains it. */
export function checkedName(name: string, known: Iterable<string>, kind = 'name'): string {
  for (const k of known) if (k === name) return quoteName(name);
  throw new SchemaNameError(`Unknown ${kind}: ${name}`);
}

export function relPattern(direction: Direction, rel: string): string {
  if (direction === 'out') return `-[${rel}]->`;
  if (direction === 'in') return `<-[${rel}]-`;
  return `-[${rel}]-`;
}

export const SERVER_INFO = `CALL dbms.components() YIELD name, versions, edition
RETURN name, versions[0] AS version, edition`;

export const PROCEDURE_PREFIXES = `SHOW PROCEDURES YIELD name
WITH name WHERE name STARTS WITH 'gds.' OR name STARTS WITH 'apoc.'
RETURN sum(CASE WHEN name STARTS WITH 'gds.' THEN 1 ELSE 0 END) AS gds,
       sum(CASE WHEN name STARTS WITH 'apoc.' THEN 1 ELSE 0 END) AS apoc`;

export const LABELS = 'CALL db.labels() YIELD label RETURN label ORDER BY label';
export const REL_TYPES =
  'CALL db.relationshipTypes() YIELD relationshipType RETURN relationshipType ORDER BY relationshipType';
export const PROPERTY_KEYS =
  'CALL db.propertyKeys() YIELD propertyKey RETURN propertyKey ORDER BY propertyKey';
export const SCHEMA_VIS =
  'CALL db.schema.visualization() YIELD nodes, relationships RETURN nodes, relationships';
export const NODE_TYPE_PROPERTIES = `CALL db.schema.nodeTypeProperties() YIELD nodeLabels, propertyName, propertyTypes
RETURN nodeLabels, propertyName, propertyTypes`;
export const INDEXES = `SHOW INDEXES YIELD name, type, entityType, labelsOrTypes, properties, state
RETURN name, type, entityType, labelsOrTypes, properties, state`;
export const DATABASES =
  'SHOW DATABASES YIELD name, currentStatus, home RETURN DISTINCT name, currentStatus, home';

/**
 * Counts per label and type, answered from the count store: one UNION ALL branch
 * per name, because only the plain `MATCH (n:L) RETURN count(n)` shape is served
 * from the count store.
 */
export function countsQuery(labels: string[], types: string[]): string {
  const parts = [
    ...labels.map(
      (l, i) => `MATCH (n:${quoteName(l)}) RETURN 'label' AS kind, $l${i} AS name, count(n) AS count`,
    ),
    ...types.map(
      (t, i) => `MATCH ()-[r:${quoteName(t)}]->() RETURN 'type' AS kind, $t${i} AS name, count(r) AS count`,
    ),
  ];
  return parts.join('\nUNION ALL\n');
}

export function countsParams(labels: string[], types: string[]): Record<string, string> {
  const p: Record<string, string> = {};
  labels.forEach((l, i) => (p['l' + i] = l));
  types.forEach((t, i) => (p['t' + i] = t));
  return p;
}

/** A sample of one label, for the first screen and the schema panel. */
/**
 * A sample of a label with a few neighbours of each node, so the sample shows
 * how the label connects instead of a row of unconnected circles. The
 * subquery caps the neighbours of every node, which keeps a supernode cheap.
 */
export function sampleNeighborhoodQuery(label: string, labels: Iterable<string>): string {
  return `MATCH (n:${checkedName(label, labels, 'label')})
WITH n LIMIT $limit
CALL {
  WITH n
  OPTIONAL MATCH (n)-[r]-(m)
  WITH r, m LIMIT $per
  RETURN collect(r) AS rels, collect(m) AS nbrs
}
RETURN n, rels, nbrs`;
}

export const GRAPH_SIZE = `CALL { MATCH (n) RETURN count(n) AS nodes }
CALL { MATCH ()-[r]->() RETURN count(r) AS rels }
RETURN nodes, rels`;

export const ALL_NODES = `MATCH (n) RETURN n LIMIT $limit`;

export const ALL_RELS = `MATCH ()-[r]->() RETURN r LIMIT $limit`;

export function sampleQuery(label: string, labels: Iterable<string>): string {
  return `MATCH (n:${checkedName(label, labels, 'label')}) RETURN n LIMIT $limit`;
}

/**
 * Search the string form of the given keys. Uses a label scan when a label is
 * chosen and the full-text index when the database has one.
 */
export function searchQuery(label: string | null, labels: Iterable<string>): string {
  const match = label ? `MATCH (n:${checkedName(label, labels, 'label')})` : 'MATCH (n)';
  return `${match}
WITH n, [k IN $keys WHERE toLower(toStringOrNull(n[k])) CONTAINS $q] AS hits
WHERE size(hits) > 0
RETURN n, hits[0] AS matched
LIMIT $limit`;
}

export const FULLTEXT_SEARCH = `CALL db.index.fulltext.queryNodes($index, $q, {limit: $limit}) YIELD node, score
RETURN node AS n, null AS matched, score
LIMIT $limit`;

/** Lucene query syntax treats these as operators. Escape them for a literal search. */
export function luceneEscape(q: string): string {
  return q.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, (c) => '\\' + c);
}

/** Degree per relationship type and direction. COUNT { } on a typed pattern is served from the degree store. */
export function degreeQuery(types: string[]): string {
  const rows = types.map(
    (t, i) =>
      `{type: $t${i}, out: COUNT { (n)-[:${quoteName(t)}]->() }, in: COUNT { (n)<-[:${quoteName(t)}]-() }}`,
  );
  return `MATCH (n) WHERE elementId(n) = $id
RETURN COUNT { (n)--() } AS total, [${rows.join(', ')}] AS byType`;
}

/** Total degree for a batch of nodes, used for "hidden neighbors" badges. */
export const DEGREES = `UNWIND $ids AS id
MATCH (n) WHERE elementId(n) = id
RETURN id, COUNT { (n)--() } AS degree`;

export interface ExpandSpec {
  direction: Direction;
  /** Restrict to these relationship types; empty means all. */
  types: string[];
  /** Restrict the far end to this label. */
  label?: string | null;
}

/**
 * One hop from a node. Relationships already on canvas are excluded instead of
 * skipped, so "load more" returns the next slice without sorting a supernode.
 */
export function expandQuery(
  spec: ExpandSpec,
  known: { labels: Iterable<string>; types: Iterable<string> },
): string {
  const typeList = [...new Set(spec.types)];
  const typeArr = [...known.types];
  const rel = typeList.length
    ? 'r:' + typeList.map((t) => checkedName(t, typeArr, 'relationship type')).join('|')
    : 'r';
  const far = spec.label ? `m:${checkedName(spec.label, known.labels, 'label')}` : 'm';
  return `MATCH (n)${relPattern(spec.direction, rel)}(${far})
WHERE elementId(n) = $id AND NOT elementId(r) IN $exclude
RETURN r, m
LIMIT $limit`;
}

/** Close the picture: relationships between newly added nodes and nodes already on canvas. */
export const CLOSE_PICTURE = `MATCH (a)-[r]-(b)
WHERE elementId(a) IN $newIds AND elementId(b) IN $canvasIds
RETURN DISTINCT r
LIMIT $limit`;

export function pathsQuery(maxHops: number, directed: boolean): string {
  const hops = Math.max(1, Math.min(15, Math.floor(Number(maxHops) || 6)));
  const arrow = directed ? '->' : '-';
  return `MATCH (a), (b) WHERE elementId(a) = $from AND elementId(b) = $to
MATCH p = allShortestPaths((a)-[*..${hops}]${arrow}(b))
RETURN p
LIMIT $limit`;
}

export const COMMON_NEIGHBORS = `MATCH (a)-[r]-(m)
WHERE elementId(a) IN $ids AND NOT elementId(m) IN $ids
WITH m, collect(r) AS rels, count(DISTINCT a) AS shared
WHERE shared = size($ids)
RETURN m, rels
LIMIT $limit`;

export const NODES_BY_ID = 'MATCH (n) WHERE elementId(n) IN $ids RETURN n';
export const RELS_BY_ID = 'MATCH ()-[r]->() WHERE elementId(r) IN $ids RETURN r';

/** Strip a leading EXPLAIN/PROFILE so the console can add its own EXPLAIN. */
export function stripPrefix(query: string): string {
  return query.replace(/^\s*(EXPLAIN|PROFILE)\s+/i, '');
}

/** Read-only queries report 'r' as their query type from EXPLAIN. */
export function isReadOnlyType(queryType: string): boolean {
  return queryType === 'r';
}
