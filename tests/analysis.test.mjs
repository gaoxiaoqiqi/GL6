import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph, GraphAnalyzer } from '../dist/index.js';
const data = {
  nodes: ['a', 'b', 'c', 'z'].map((id) => ({ id })),
  edges: [
    { id: 'slow', source: 'a', target: 'b', data: { cost: 3 } },
    { id: 'fast', source: 'a', target: 'b', data: { cost: 1 } },
    { id: 'loop', source: 'a', target: 'a', data: { cost: 0 } },
    { id: 'direct', source: 'a', target: 'c', data: { cost: 9 } },
    { id: 'tail', source: 'b', target: 'c', data: { cost: 2 } },
  ],
};
test('weighted paths, direction, self-loops, disconnection and validation', () => {
  const a = new GraphAnalyzer(data);
  assert.deepEqual(a.shortestPath('a', 'c', { weight: 'cost' }), {
    distance: 3,
    nodes: ['a', 'b', 'c'],
    edges: ['fast', 'tail'],
  });
  assert.deepEqual(a.shortestPath('c', 'a'), { distance: 1, nodes: ['c', 'a'], edges: ['direct'] });
  assert.equal(a.shortestPath('c', 'a', { directed: true }), null);
  assert.deepEqual(a.shortestPath('a', 'a'), { distance: 0, nodes: ['a'], edges: [] });
  assert.equal(a.shortestPath('a', 'z'), null);
  assert.throws(() => a.shortestPath('a', 'b', { weight: () => -1 }), /non-negative/);
});
test('hop depth, induced edges and PageRank with a dangling node', () => {
  const a = new GraphAnalyzer(data);
  assert.deepEqual(a.neighborhood('b', 1, 'out').nodes, ['b', 'c']);
  assert.deepEqual(a.neighborhood('b', 1, 'in').edges.sort(), ['fast', 'loop', 'slow']);
  assert.deepEqual(a.components(), [['a', 'b', 'c'], ['z']]);
  const scores = a.pageRank();
  assert.ok(Math.abs([...scores.values()].reduce((a, b) => a + b) - 1) < 1e-9);
  assert.ok(scores.get('c') > scores.get('z'));
});
test('visible snapshots use expanded or collapsed endpoints without changing source data', async () => {
  const graph = new Graph({
    data: {
      ...data,
      nodes: data.nodes.map((n) => (n.id === 'a' ? { ...n, combo: 'group' } : n)),
      combos: [{ id: 'group' }],
    },
  });
  await graph.render();
  await graph.collapseElement('group');
  await graph.hideElement('b');
  const visible = graph.getVisibleData();
  assert.deepEqual(
    visible.edges.map((d) => d.id),
    ['direct'],
  );
  assert.deepEqual(new GraphAnalyzer(visible).shortestPath('group', 'c').nodes, ['group', 'c']);
  assert.equal(graph.getEdgeData('direct').source, 'a');
});
test('seeded weighted paths match a Floyd–Warshall reference on cyclic multigraphs', () => {
  let seed = 114;
  const rnd = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  for (let r = 0; r < 12; r++) {
    const n = 13;
    const nodes = Array.from({ length: n }, (_, i) => ({ id: String(i) }));
    const edges = Array.from({ length: 42 }, (_, i) => ({
      id: 'e' + i,
      source: String(rnd(n)),
      target: String(rnd(n)),
      data: { w: rnd(10) },
    }));
    const a = new GraphAnalyzer({ nodes, edges });
    const d = nodes.map((_, i) => nodes.map((_, j) => (i === j ? 0 : Infinity)));
    for (const e of edges) d[e.source][e.target] = Math.min(d[e.source][e.target], e.data.w);
    for (let k = 0; k < n; k++)
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        assert.equal(
          a.shortestPath(String(i), String(j), { directed: true, weight: 'w' })?.distance ?? Infinity,
          d[i][j],
        );
  }
});
test('seeded clustering separates two connected cliques and an isolate, honoring weights and self-loops', () => {
  const nodes = Array.from('abcdefghi', (id) => ({ id }));
  const edges = [];
  for (const names of ['abcd', 'efgh'])
    for (const a of names)
      for (const b of names) if (a < b) edges.push({ source: a, target: b, data: { cost: 10 } });
  edges.push(
    { source: 'd', target: 'e', data: { cost: 0.1 } },
    { source: 'i', target: 'i', data: { cost: 1 } },
    { source: 'i', target: 'a', data: { cost: 0 } },
  );
  const a = new GraphAnalyzer({ nodes, edges }),
    config = { weight: 'cost', seed: 42 };
  for (const name of ['louvain', 'labelPropagation']) {
    const groups = a[name](config);
    assert.deepEqual(groups, [['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h'], ['i']]);
    assert.deepEqual(a[name](config), groups);
    assert.throws(() => a[name]({ weight: () => -1 }), /weight/);
    assert.throws(() => a[name]({ iterations: 0 }), /parameters/);
    assert.deepEqual(new GraphAnalyzer({})[name](), []);
  }
  assert.equal(a.louvain({ ...config, resolution: 100 }).length, 9);
  assert.throws(() => a.louvain({ resolution: -1 }), /resolution/);
});
test('matching uses edge types, direction, distinct parallel edges and self loops', () => {
  const model = new GraphAnalyzer({
    nodes: [
      { id: 'a', data: { kind: 'red' } },
      { id: 'b', data: { kind: 'blue' } },
      { id: 'c', data: { kind: 'red' } },
    ],
    edges: [
      { id: 'ab1', source: 'a', target: 'b', data: { rel: 1 } },
      { id: 'ab2', source: 'a', target: 'b', data: { rel: 1 } },
      { id: 'cb', source: 'c', target: 'b', data: { rel: 1 } },
      { id: 'ba', source: 'b', target: 'a', data: { rel: 2 } },
      { id: 'self', source: 'b', target: 'b', data: { rel: 0 } },
    ],
  });
  const pattern = {
    nodes: [
      { id: 'x', data: { kind: 'red' } },
      { id: 'y', data: { kind: 'blue' } },
    ],
    edges: [
      { id: 'one', source: 'x', target: 'y', data: { rel: 1 } },
      { id: 'two', source: 'x', target: 'y', data: { rel: 1 } },
      { id: 'reverse', source: 'y', target: 'x', data: { rel: 2 } },
      { id: 'loop', source: 'y', target: 'y', data: { rel: 0 } },
    ],
  };
  const options = { directed: true, nodeField: 'kind', edgeField: 'rel' };
  const hits = model.matchPattern(pattern, options);
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].nodes, ['a', 'b']);
  assert.equal(hits[0].mapping.get('x'), 'a');
  assert.deepEqual(hits[0].edges, ['ab1', 'ab2', 'ba', 'self']);
  const reversed = { nodes: pattern.nodes, edges: [{ source: 'y', target: 'x', data: { rel: 1 } }] };
  assert.equal(model.matchPattern(reversed, options).length, 0);
  assert.equal(model.matchPattern(reversed, { ...options, directed: false }).length, 2);
  assert.equal(model.matchPattern(reversed, { ...options, directed: false, limit: 1 }).length, 1);
  assert.throws(() => model.matchPattern(pattern, { limit: 0 }), /limit/);
});
test('triangle pattern assignments match exhaustive enumeration in directed and undirected random graphs', () => {
  let seed = 149;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const ids = Array.from('abcdefgh');
  const pattern = {
    nodes: Array.from('xyz', (id) => ({ id })),
    edges: [
      { source: 'x', target: 'y' },
      { source: 'y', target: 'z' },
      { source: 'z', target: 'x' },
    ],
  };
  for (let run = 0; run < 8; run++) {
    const edges = [];
    for (const source of ids)
      for (const target of ids) if (source !== target && random() < 0.27) edges.push({ source, target });
    const graph = new GraphAnalyzer({ nodes: ids.map((id) => ({ id })), edges });
    const lookup = new Set(edges.map((e) => e.source + e.target));
    for (const directed of [true, false]) {
      const link = (a, b) => lookup.has(a + b) || (!directed && lookup.has(b + a));
      const expected = [];
      for (const a of ids)
        for (const b of ids)
          for (const c of ids) if (link(a, b) && link(b, c) && link(c, a)) expected.push(a + b + c);
      assert.deepEqual(
        graph
          .matchPattern(pattern, { directed, limit: 1000 })
          .map((r) => r.nodes.join(''))
          .sort(),
        expected,
      );
    }
  }
});
