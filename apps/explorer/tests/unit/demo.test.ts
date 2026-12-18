import { describe, expect, it } from 'vitest';
import { DemoSource } from '../../src/neo4j/demo';

async function demo() {
  const s = new DemoSource();
  const schema = await s.connect();
  return { s, schema };
}

describe('DemoSource', () => {
  it('reports a schema like a real database', async () => {
    const { schema } = await demo();
    expect(schema.labelCounts).toEqual({ Person: 8, Film: 5, Station: 1, Stop: 450 });
    expect(schema.typeCounts.LINKS).toBe(450);
    expect(schema.patterns).toContainEqual({ source: 'Person', type: 'ACTED_IN', target: 'Film' });
  });

  it('answers search, degree, expand and paths with Cypher semantics', async () => {
    const { s } = await demo();
    const [hana] = await s.search('hana', { keys: ['name', 'title'] });
    expect(hana.node.props.name).toBe('Hana Sato');
    const ada = (await s.search('ada', { keys: ['name'] }))[0].node;
    const paths = await s.paths(ada.eid, hana.node.eid);
    expect(paths.paths.map((p) => p.rels.length)).toEqual([4, 4]);
    const hub = (await s.sample('Station'))[0];
    expect((await s.degree(hub.eid)).total).toBe(450);
    const first = await s.expand(hub.eid, { direction: 'out', types: ['LINKS'] }, [], 100);
    expect(first.nodes.length).toBe(100);
    const next = await s.expand(hub.eid, { direction: 'out', types: ['LINKS'] }, first.rels.map((r) => r.eid), 100);
    expect(new Set([...first.nodes, ...next.nodes].map((n) => n.id)).size).toBe(200);
    expect((await s.expand(hub.eid, { direction: 'in', types: [] }, [], 100)).nodes.length).toBe(0);
  });

  it('finds common neighbors and refuses Cypher', async () => {
    const { s } = await demo();
    const ada = (await s.search('ada', { keys: ['name'] }))[0].node;
    const ben = (await s.search('ben okafor', { keys: ['name'] }))[0].node;
    const common = await s.commonNeighbors([ada.eid, ben.eid]);
    expect(common.nodes.map((n) => n.props.title)).toEqual(['Northern Lights']);
    await expect(s.runCypher()).rejects.toThrow(/real Neo4j/);
  });
});
