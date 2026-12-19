import { describe, expect, it } from 'vitest';
import { DemoSource } from '../../src/neo4j/demo';

async function demo(name = 'films') {
  const s = new DemoSource(name);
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
    const next = await s.expand(
      hub.eid,
      { direction: 'out', types: ['LINKS'] },
      first.rels.map((r) => r.eid),
      100,
    );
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

describe('companies sample', () => {
  it('is large, varied and the same on every load', async () => {
    const { s, schema } = await demo('companies');
    const nodes = Object.values(schema.labelCounts);
    const total = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    expect(schema.labels).toEqual([
      'City',
      'Company',
      'Country',
      'Founder',
      'Fund',
      'Industry',
      'Investor',
      'Person',
      'Product',
    ]);
    expect(schema.types.length).toBe(14);
    expect(nodes.length).toBe(9);
    expect(schema.labelCounts.Company).toBe(600);
    expect(total(schema.typeCounts)).toBeGreaterThan(9000);
    const again = await (await demo('companies')).s.search('atlas peak', { keys: ['name'] });
    expect(again[0].node.eid).toBe((await s.search('atlas peak', { keys: ['name'] }))[0].node.eid);
  });

  it('has supernodes, parallel rounds and multi-label nodes', async () => {
    const { s } = await demo('companies');
    const fund = (await s.search('atlas peak capital', { keys: ['name'] }))[0].node;
    expect(fund.labels).toEqual(['Fund', 'Investor']);
    const d = await s.degree(fund.eid);
    expect(d.total).toBeGreaterThan(300);
    const rounds = await s.expand(fund.eid, { direction: 'out', types: ['INVESTED_IN'] }, [], 1000);
    expect(rounds.rels.length).toBeGreaterThan(rounds.nodes.length);
    const founders = await s.sample('Founder', 5);
    expect(founders[0].labels).toContain('Person');
  });

  it('connects distant parts of the graph through short paths', async () => {
    const { s } = await demo('companies');
    const [a, b] = await s.sample('Product', 2);
    const res = await s.paths(a.eid, b.eid, { maxHops: 8 });
    expect(res.paths.length).toBeGreaterThan(0);
  });

  it('samples a label with neighbors, so the sample is connected', async () => {
    const { s } = await demo('companies');
    const sub = await s.sampleNeighborhood('Company', 25, 6);
    expect(sub.nodes.filter((n) => n.labels.includes('Company')).length).toBeGreaterThanOrEqual(25);
    expect(sub.rels.length).toBeGreaterThan(25);
    const ids = new Set(sub.nodes.map((n) => n.id));
    for (const r of sub.rels) expect(ids.has(r.source) && ids.has(r.target)).toBe(true);
  });

  it('gives the whole graph within the limits', async () => {
    const { s } = await demo('companies');
    const size = await s.graphSize();
    const all = await s.wholeGraph(10000, 50000);
    expect([all.nodes.length, all.rels.length]).toEqual([size.nodes, size.rels]);
    expect((await s.wholeGraph(100, 50)).rels.length).toBe(50);
  });
});
