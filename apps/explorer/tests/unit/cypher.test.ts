import { describe, expect, it } from 'vitest';
import * as Q from '../../src/neo4j/cypher';

const known = { labels: ['Person', 'Movie', 'Odd`Label'], types: ['ACTED_IN', 'DIRECTED', 'has space'] };

describe('schema names', () => {
  it('backtick-quotes names and doubles embedded backticks', () => {
    expect(Q.quoteName('Person')).toBe('`Person`');
    expect(Q.quoteName('Odd`Label')).toBe('`Odd``Label`');
    expect(Q.quoteName('x`) DETACH DELETE n //')).toBe('`x``) DETACH DELETE n //`');
  });
  it('refuses names that are not in the discovered schema', () => {
    expect(() => Q.checkedName('Nope', known.labels)).toThrow(Q.SchemaNameError);
    expect(() => Q.quoteName('')).toThrow(Q.SchemaNameError);
  });
});

describe('query templates', () => {
  it('expand keeps user input in parameters and filters known relationships', () => {
    const q = Q.expandQuery({ direction: 'out', types: ['ACTED_IN', 'has space'], label: 'Movie' }, known);
    expect(q).toContain('MATCH (n)-[r:`ACTED_IN`|`has space`]->(m:`Movie`)');
    expect(q).toContain('elementId(n) = $id');
    expect(q).toContain('NOT elementId(r) IN $exclude');
    expect(q).toContain('LIMIT $limit');
    expect(Q.expandQuery({ direction: 'in', types: [] }, known)).toContain('MATCH (n)<-[r]-(m)');
    expect(Q.expandQuery({ direction: 'both', types: [] }, known)).toContain('MATCH (n)-[r]-(m)');
    expect(() => Q.expandQuery({ direction: 'out', types: ['FAKE'] }, known)).toThrow(Q.SchemaNameError);
  });
  it('search uses a label scan only for known labels', () => {
    expect(Q.searchQuery(null, known.labels)).toMatch(/^MATCH \(n\)\n/);
    expect(Q.searchQuery('Person', known.labels)).toMatch(/^MATCH \(n:`Person`\)/);
    expect(Q.searchQuery('Person', known.labels)).toContain('toStringOrNull(n[k])');
    expect(() => Q.searchQuery('Robot', known.labels)).toThrow();
  });
  it('path hops are clamped to a safe integer range', () => {
    expect(Q.pathsQuery(6, false)).toContain('[*..6]-(b)');
    expect(Q.pathsQuery(99, true)).toContain('[*..15]->(b)');
    expect(Q.pathsQuery(0, false)).toContain('[*..6]');
    expect(Q.pathsQuery(-3, false)).toContain('[*..1]');
    expect(Q.pathsQuery(NaN, false)).toContain('[*..6]');
  });
  it('counts query has one count-store branch per name, with names as parameters', () => {
    const q = Q.countsQuery(['Person'], ['ACTED_IN']);
    expect(q).toBe(
      "MATCH (n:`Person`) RETURN 'label' AS kind, $l0 AS name, count(n) AS count\nUNION ALL\nMATCH ()-[r:`ACTED_IN`]->() RETURN 'type' AS kind, $t0 AS name, count(r) AS count",
    );
    expect(Q.countsParams(['Person'], ['ACTED_IN'])).toEqual({ l0: 'Person', t0: 'ACTED_IN' });
  });
  it('degree query reads typed degrees with COUNT subqueries', () => {
    const q = Q.degreeQuery(['ACTED_IN']);
    expect(q).toContain('COUNT { (n)-[:`ACTED_IN`]->() }');
    expect(q).toContain('COUNT { (n)<-[:`ACTED_IN`]-() }');
    expect(q).toContain('{type: $t0');
  });
  it('escapes Lucene operators for full-text search', () => {
    expect(Q.luceneEscape('a+b (c) "d"')).toBe('a\\+b \\(c\\) \\"d\\"');
  });
  it('console helpers', () => {
    expect(Q.stripPrefix('  explain MATCH (n) RETURN n')).toBe('MATCH (n) RETURN n');
    expect(Q.isReadOnlyType('r')).toBe(true);
    for (const t of ['w', 'rw', 's']) expect(Q.isReadOnlyType(t)).toBe(false);
  });
});

describe('sampleNeighborhoodQuery', () => {
  it('quotes the label and caps neighbors per node', () => {
    const q = Q.sampleNeighborhoodQuery('Odd`Label', known.labels);
    expect(q).toContain('MATCH (n:`Odd``Label`)');
    expect(q).toContain('WITH r, m LIMIT $per');
    expect(() => Q.sampleNeighborhoodQuery('Nope', known.labels)).toThrow();
  });
});
