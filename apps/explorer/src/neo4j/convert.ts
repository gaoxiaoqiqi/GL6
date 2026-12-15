// Converts driver values into plain JSON at the source boundary, so nothing past
// this file ever sees a neo4j Integer, temporal, spatial or graph object.
import neo4j from 'neo4j-driver';

export type Plain = null | boolean | number | string | Plain[] | { [key: string]: Plain };

export interface GNode {
  /** GL6 id: 'n:' + elementId. */
  id: string;
  eid: string;
  labels: string[];
  props: Record<string, Plain>;
}

export interface GRel {
  /** GL6 id: 'r:' + elementId. */
  id: string;
  eid: string;
  type: string;
  source: string;
  target: string;
  props: Record<string, Plain>;
}

export const nodeId = (elementId: string) => 'n:' + elementId;
export const relId = (elementId: string) => 'r:' + elementId;
export const elementIdOf = (id: string) => id.slice(2);

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const isInteger = (v: Any) => neo4j.isInt(v);
export const isNode = (v: Any) => v != null && typeof v === 'object' && neo4j.isNode(v);
export const isRelationship = (v: Any) => v != null && typeof v === 'object' && neo4j.isRelationship(v);
export const isPath = (v: Any) => v != null && typeof v === 'object' && neo4j.isPath(v);
const isPoint = (v: Any) => v != null && typeof v === 'object' && neo4j.isPoint(v);
/** Temporal and duration types all implement an ISO 8601 toString(). */
const isTemporal = (v: Any) =>
  v != null &&
  typeof v === 'object' &&
  (neo4j.isDate(v) ||
    neo4j.isDateTime(v) ||
    neo4j.isLocalDateTime(v) ||
    neo4j.isLocalTime(v) ||
    neo4j.isTime(v) ||
    neo4j.isDuration(v));

export function toPlain(v: Any): Plain {
  if (v == null) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  if (isInteger(v))
    return neo4j.integer.inSafeRange(v) ? neo4j.integer.toNumber(v) : neo4j.integer.toString(v);
  if (v instanceof Date) return v.toISOString();
  if (isTemporal(v)) return v.toString();
  if (isPoint(v)) {
    const p: Record<string, Plain> = { srid: toPlain(v.srid), x: v.x, y: v.y };
    if (v.z !== undefined) p.z = v.z;
    return p;
  }
  if (isNode(v)) return { labels: v.labels, elementId: v.elementId, properties: propsOf(v.properties) };
  if (isRelationship(v)) return { type: v.type, elementId: v.elementId, properties: propsOf(v.properties) };
  if (isPath(v)) return { length: v.length, start: v.start.elementId, end: v.end.elementId };
  if (Array.isArray(v)) return v.map(toPlain);
  if (v instanceof Uint8Array || v instanceof Int8Array) return `<${v.length} bytes>`;
  if (typeof v === 'object') {
    const out: Record<string, Plain> = {};
    for (const [k, x] of Object.entries(v)) out[k] = toPlain(x);
    return out;
  }
  return String(v);
}

function propsOf(p: Any): Record<string, Plain> {
  const out: Record<string, Plain> = {};
  for (const [k, x] of Object.entries(p ?? {})) out[k] = toPlain(x);
  return out;
}

export function toNode(n: Any): GNode {
  return { id: nodeId(n.elementId), eid: n.elementId, labels: [...n.labels], props: propsOf(n.properties) };
}

export function toRel(r: Any): GRel {
  return {
    id: relId(r.elementId),
    eid: r.elementId,
    type: r.type,
    source: nodeId(r.startNodeElementId),
    target: nodeId(r.endNodeElementId),
    props: propsOf(r.properties),
  };
}

/** Collect every node, relationship and path element found anywhere in a value. */
export function collectGraph(v: Any, nodes: Map<string, GNode>, rels: Map<string, GRel>): void {
  if (v == null || typeof v !== 'object') return;
  if (isNode(v)) {
    const n = toNode(v);
    nodes.set(n.id, n);
  } else if (isRelationship(v)) {
    const r = toRel(v);
    rels.set(r.id, r);
  } else if (isPath(v)) {
    collectGraph(v.start, nodes, rels);
    for (const s of v.segments) {
      collectGraph(s.relationship, nodes, rels);
      collectGraph(s.end, nodes, rels);
    }
  } else if (Array.isArray(v)) {
    for (const x of v) collectGraph(x, nodes, rels);
  } else if (!isInteger(v) && !isTemporal(v) && !isPoint(v)) {
    for (const x of Object.values(v)) collectGraph(x, nodes, rels);
  }
}

/** Short display text for a property value. */
export function formatValue(v: Plain): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}
