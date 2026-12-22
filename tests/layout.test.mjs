import { Graph, treeToGraphData, register, unregister } from '../dist/index.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const tree = treeToGraphData({
  id: 'a',
  children: [{ id: 'b', children: [{ id: 'c' }, { id: 'd' }] }, { id: 'e' }],
});
const layouts =
  'grid circular concentric force d3-force radial dagre antv-dagre fruchterman mds compact-box indented mindmap dendrogram snake fishbone random force-atlas2 combo-combined'.split(
    ' ',
  );
for (const type of layouts)
  test('layout ' + type + ' computes finite, nontrivial coordinates', async () => {
    const g = new Graph({ data: tree, layout: { type, iterations: 12 } });
    await g.render();
    const positions = g.getNodeData().map((n) => g.getElementPosition(n.id));
    assert.equal(positions.length, 5);
    assert.ok(positions.flat().every(Number.isFinite));
    assert.equal(new Set(positions.map((p) => p.join(','))).size, positions.length);
    g.destroy();
  });
test('async cancellation and version guards never resurrect stale geometry', async () => {
  let release;
  register('layout', 'late', () => new Promise((resolve) => (release = resolve)));
  const graph = new Graph({ data: tree });
  const running = graph.layout({ type: 'late' });
  graph.updateNodeData([{ id: 'a', style: { x: 45 } }]);
  release({ nodes: [{ id: 'a', x: 100, y: 100 }] });
  await running;
  assert.equal(graph.getNodeData('a').style.x, 45);
  const rerun = graph.layout({ type: 'late' });
  graph.stopLayout();
  await rerun;
  graph.destroy();
  unregister('layout', 'late');
});
test('layout pipeline and filter preserve unrelated positions', async () => {
  const graph = new Graph({ data: tree });
  await graph.layout({ type: 'random', seed: 1 });
  const first = graph.getElementPosition('a');
  await graph.layout([
    { type: 'grid', nodeFilter: (n) => n.id !== 'a' },
    { type: 'circular', nodeFilter: (n) => n.id !== 'a' },
  ]);
  assert.deepEqual(graph.getElementPosition('a'), first);
});
test('dagre respects node sizes, rank direction and polyline controls', async () => {
  const g = new Graph({
    data: tree,
    node: { type: 'rect', style: { size: [120, 40] } },
    edge: { type: 'polyline' },
    layout: { type: 'dagre', rankdir: 'LR', ranksep: 35 },
  });
  await g.render();
  assert.ok(g.getElementPosition('b')[0] - g.getElementPosition('a')[0] >= 155);
  assert.ok(g.getEdgeData()[0].style.controlPoints.length > 0);
  await g.layout({ type: 'grid' });
  assert.equal(g.getEdgeData()[0].style.controlPoints, undefined);
});
test('tree collapse relayout preserves the anchor and lazy children', async () => {
  const g = new Graph({ data: tree, layout: { type: 'compact-box', direction: 'LR' } });
  await g.render();
  const before = g.getViewportByCanvas(g.getElementPosition('b'));
  await g.collapseElement('b');
  assert.deepEqual(g.getViewportByCanvas(g.getElementPosition('b')), before);
  g.addChildrenData('b', [{ id: 'new' }]);
  await g.draw();
  assert.equal(g.getElementVisibility('new'), 'hidden');
  await g.expandElement('b');
  assert.equal(g.getElementVisibility('new'), 'visible');
  assert.ok(g.getElementPosition('new')[0] > g.getElementPosition('b')[0]);
});
test('preventOverlap separates symmetric MDS projections and deep fishbone branches', async () => {
  const nodes = Array.from({ length: 63 }, (_, i) => ({
    id: String(i),
    children: [i * 2 + 1, i * 2 + 2].filter((n) => n < 63).map(String),
  }));
  const edges = nodes.flatMap((n) => n.children.map((target) => ({ source: n.id, target })));
  const g = new Graph({ data: { nodes, edges }, node: { style: { size: 16 } } });
  for (const type of ['mds', 'fishbone']) {
    await g.layout({ type, preventOverlap: true });
    const p = nodes.map((n) => g.getElementPosition(n.id));
    for (let i = 0; i < p.length; i++)
      for (let j = 0; j < i; j++) {
        assert.ok(
          Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) >= 16 - 1e-5,
          type + ' overlap ' + i + ' ' + j,
        );
      }
  }
});
test('force layouts separate identical starting coordinates reproducibly', async () => {
  const data = { ...tree, nodes: tree.nodes.map((d) => ({ ...d, style: { x: 0, y: 0 } })) };
  for (const type of ['d3-force', 'force', 'force-atlas2', 'fruchterman']) {
    const g = new Graph({ data, layout: { type, iterations: 30, preventOverlap: true, seed: 25 } });
    await g.render();
    assert.equal(
      new Set(g.getNodeData().map((n) => g.getElementPosition(n.id).join(','))).size,
      data.nodes.length,
    );
    g.destroy();
  }
});
const encloses = (outer, inner) =>
  outer.minX <= inner.minX &&
  outer.maxX >= inner.maxX &&
  outer.minY <= inner.minY &&
  outer.maxY >= inner.maxY;
const apart = (a, b, gap = 0) =>
  a.maxX + gap <= b.minX || b.maxX + gap <= a.minX || a.maxY + gap <= b.minY || b.maxY + gap <= a.minY;

test('combo layout repositions interleaved nodes with or without initial coordinates', async () => {
  let previous;
  for (const preset of [true, false]) {
    const combos = Array.from({ length: 7 }, (_, i) => ({ id: i ? 'group' + i : 'root' }));
    const nodes = Array.from({ length: 127 }, (_, i) => ({
      id: 'item' + i,
      combo: combos[i % combos.length].id,
      style: {
        size: [48 + (i % 5) * 12, 20 + (i % 3) * 8],
        ...(preset ? { x: (i % 13) * 142, y: Math.floor(i / 13) * 110 } : {}),
      },
    }));
    const edges = nodes.slice(1).map((n, i) => ({ source: nodes[i].id, target: n.id }));
    const g = new Graph({ data: { nodes, combos, edges }, node: { type: 'rect' } });
    try {
      await g.layout({ type: 'combo-combined', center: [80, 120], comboSpacing: 32 });
      const coords = nodes.map((n) => g.getElementPosition(n.id));
      assert.ok(coords.flat().every(Number.isFinite));
      assert.equal(new Set(coords.map((p) => p.join(','))).size, nodes.length);
      if (previous) assert.deepEqual(coords, previous);
      previous = coords;
      const groups = combos.map((group) => g.getElementRenderBounds(group.id));
      for (let i = 0; i < groups.length; i++)
        for (let j = 0; j < i; j++) assert.ok(apart(groups[i], groups[j], 31.99));
      for (const node of nodes) {
        const bounds = g.getElementRenderBounds(node.id);
        assert.ok(encloses(g.getElementRenderBounds(node.combo), bounds));
      }
      for (const axis of ['X', 'Y']) {
        const lo = Math.min(...groups.map((b) => b['min' + axis]));
        const hi = Math.max(...groups.map((b) => b['max' + axis]));
        assert.ok(Math.abs((lo + hi) / 2 - (axis === 'X' ? 80 : 120)) < 0.001);
      }
    } finally {
      g.destroy();
    }
  }
});

test('combo inner and outer layouts use hierarchy and projected edges, preserving collapse offsets', async () => {
  const data = {
    combos: [
      { id: 'root', style: { padding: [32, 46, 11, 9] } },
      { id: 'inner', combo: 'root', type: 'circle' },
      { id: 'other' },
      { id: 'empty', style: { size: [90, 40] } },
    ],
    nodes: [
      { id: 'a', combo: 'inner' },
      { id: 'b', combo: 'inner' },
      { id: 'c', combo: 'root' },
      { id: 'd', combo: 'other' },
      { id: 'free' },
    ],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'a', target: 'd' },
      { source: 'c', target: 'd' },
      { source: 'd', target: 'free' },
      { source: 'a', target: 'root' },
    ],
  };
  const cfg = {
    type: 'combo-combined',
    innerLayout: { type: 'grid', cols: 1 },
    outerLayout: { type: 'dagre', rankdir: 'LR', ranksep: 72 },
  };
  const graph = new Graph({ data });
  try {
    await graph.layout(cfg);
    const bounds = (id) => graph.getElementRenderBounds(id);
    const pos = (id) => graph.getElementPosition(id);
    const delta = (a, b) => pos(a).map((v, i) => v - pos(b)[i]);
    assert.equal(pos('a')[0], pos('b')[0]);
    assert.ok(pos('a')[1] < pos('b')[1]);
    assert.ok(encloses(bounds('root'), bounds('inner')));
    assert.ok(encloses(bounds('inner'), bounds('a')));
    assert.ok(apart(bounds('inner'), bounds('c')));
    assert.ok(bounds('root').maxX < bounds('other').minX);
    assert.ok(bounds('other').maxX < bounds('free').minX);
    assert.ok(apart(bounds('empty'), bounds('root')));
    const relative = delta('b', 'a');
    await graph.collapseElement('root', false);
    await graph.layout({ ...cfg, center: [124, 180] });
    assert.equal(graph.getElementVisibility('a'), 'hidden');
    const center = pos('root');
    await graph.expandElement('root', false);
    assert.deepEqual(delta('b', 'a'), relative);
    assert.ok(Math.hypot(...delta('root', 'a')) > 0);
    assert.ok(Math.hypot(...pos('root').map((v, i) => v - center[i])) < 0.001);
    assert.equal(graph.getEdgeData()[1].source, 'a');
    await assert.rejects(
      () => graph.layout({ type: 'combo-combined', innerLayout: 'combo-combined' }),
      /sublayout/,
    );
    assert.equal(graph.getParentData('inner', 'combo').id, 'root');
  } finally {
    graph.destroy();
  }
});
test('a collapsed parent carries nested empty combos through a layout', async () => {
  const g = new Graph({
    data: {
      combos: [{ id: 'parent' }, { id: 'empty', combo: 'parent', style: { x: 120, y: 70 } }],
      nodes: [{ id: 'item', combo: 'parent', style: { x: 40, y: 20 } }],
    },
  });
  try {
    await g.collapseElement('parent', false);
    await g.layout({ type: 'combo-combined', center: [321, 432] });
    await g.expandElement('parent', false);
    assert.deepEqual(g.getElementPosition('parent'), [321, 432]);
    const [x, y] = g.getElementPosition('empty'),
      [u, v] = g.getElementPosition('item');
    assert.deepEqual([x - u, y - v], [80, 50]);
  } finally {
    g.destroy();
  }
});
test('fixed-seed mixed nested layouts keep siblings separate and all visible children inside their groups', async () => {
  let seed = 321;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const int = (size) => Math.floor(size * rand());
  let count = 0;
  for (let run = 0; run < 30; run++) {
    const combos = [];
    for (let i = 0; i < 9; i++)
      combos.push({
        id: 'g' + i,
        type: rand() < 0.2 ? 'circle' : 'rect',
        combo: i && rand() < 0.5 ? 'g' + int(i) : undefined,
        style: { padding: [20 + int(32), 12 + int(22), 12, 20], collapsed: rand() < 0.1 },
      });
    const nodes = Array.from({ length: 25 }, (_, i) => ({
      id: 'u' + i,
      style: { size: [20 + int(64), 10 + int(36)] },
      combo: rand() > 0.2 ? 'g' + int(9) : undefined,
    }));
    const edges = Array.from({ length: 30 }, (_, i) => ({
      id: 'e' + i,
      source: 'u' + int(25),
      target: 'u' + int(25),
    }));
    const g = new Graph({ data: { nodes, combos, edges } });
    const opts = {
      type: 'combo-combined',
      innerLayout: run % 2 ? 'grid' : 'snake',
      outerLayout: run % 3 === 0 ? 'dagre' : 'circular',
    };
    await g.layout(opts);
    const seen = new Map();
    for (const n of [...combos, ...nodes]) {
      if (g.getElementVisibility(n.id) === 'hidden') continue;
      const b = g.getElementRenderBounds(n.id);
      const groups = seen.get(n.combo) ?? [];
      for (const sibling of groups) {
        count++;
        assert.ok(apart(b, sibling), JSON.stringify({ run, id: n.id, b, sibling }));
      }
      groups.push(b);
      seen.set(n.combo, groups);
      if (n.combo) {
        const parent = g.getElementRenderBounds(n.combo);
        assert.ok(
          parent.minX <= b.minX && parent.maxX >= b.maxX && parent.minY <= b.minY && parent.maxY >= b.maxY,
        );
      }
    }
    g.destroy();
  }

  assert.equal(count, 1963);
});

test('an explicit circular radius wins over automatic spacing and small items can leave a large obstacle', async () => {
  const g = new Graph({ data: { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] } });
  try {
    await g.layout({ type: 'circular', radius: 135, center: [84, 155], nodeSpacing: 45 });
    for (const { id } of g.getNodeData()) {
      const [x, y] = g.getElementPosition(id);
      assert.ok(Math.abs(Math.hypot(x - 84, y - 155) - 135) < 0.001);
    }
    g.setData({
      nodes: [
        { id: 'big', type: 'rect', style: { size: [1024, 768] } },
        { id: 'small', style: { size: 8 } },
      ],
    });
    await g.layout({ type: 'random', width: 2, height: 2, seed: 1234, preventOverlap: true });
    assert.ok(apart(g.getElementRenderBounds('big'), g.getElementRenderBounds('small')));
  } finally {
    g.destroy();
  }
});
function measureRings(graph, nodes, gap) {
  const points = nodes.map(({ id }) => graph.getElementPosition(id));
  const sizes = nodes.map(({ id }) => {
    const size = graph.getElementRenderStyle(id).size;
    return Array.isArray(size) ? size : [size, size];
  });
  for (const [i, [x, y]] of points.entries()) {
    assert.ok([x, y].every(Number.isFinite));
    for (let j = 0; j < i; j++) {
      const dx = Math.abs(x - points[j][0]) - (sizes[i][0] + sizes[j][0]) / 2;
      const dy = Math.abs(y - points[j][1]) - (sizes[i][1] + sizes[j][1]) / 2;
      assert.ok(Math.max(dx, dy) >= gap - 1e-6, 'Overlap between ' + nodes[i].id + ' and ' + nodes[j].id);
    }
  }
  return points.map(([x, y]) => Math.hypot(x - points[0][0], y - points[0][1]));
}
for (const type of ['compact-box', 'dendrogram']) {
  test(
    'radial ' + type + ' keeps the first rank outside the root and preserves equal radii in every direction',
    async () => {
      let next = 0;
      const branch = (depth = 0) => ({
        id: String(next++),
        children: depth < 3 ? Array.from({ length: depth === 0 ? 4 : 2 }, () => branch(depth + 1)) : [],
      });
      const data = treeToGraphData(branch());
      const g = new Graph({
        data,
        node: { style: { size: (d) => (d.depth ? (d.children.length ? 16 : 10) : 28) } },
      });
      for (const direction of ['LR', 'RL', 'TB', 'BT', 'H', 'V']) {
        for (const fixedRoot of [true, false]) {
          await g.layout({
            type,
            direction,
            fixedRoot,
            radial: true,
            hGap: 31,
            vGap: 24,
            rankSep: 115,
            nodeSpacing: 9,
          });
          const levels = new Map();
          const radii = measureRings(g, data.nodes, 9);
          for (const [i, { depth }] of data.nodes.entries()) {
            if (levels.has(depth)) assert.ok(Math.abs(radii[i] - levels.get(depth)) < 1e-6);
            levels.set(depth, radii[i]);
          }
          assert.equal(levels.size, 4);
          for (let d = 1; d <= 3; d++) assert.ok(levels.get(d) - levels.get(d - 1) > 20);
        }
      }
      g.destroy();
    },
  );
  test('radial ' + type + ' handles mixed card sizes, crowded arcs, chains and multiple roots', async () => {
    const data = treeToGraphData({
      id: 'root',
      children: [
        { id: 'branch', children: [{ id: 'chain', children: [{ id: 'tip' }] }] },
        ...Array.from({ length: 58 }, (_, i) => ({ id: 'leaf-' + i })),
      ],
    });
    data.nodes.push({ id: 'root-2', children: ['only'] }, { id: 'only' }, { id: 'standalone' });
    const g = new Graph({
      data,
      node: { type: 'rect', style: { size: (d) => (d.id.startsWith('leaf') ? [28, 12] : [176, 49]) } },
    });
    for (const direction of ['LR', 'TB', 'H']) {
      await g.layout({
        type,
        direction,
        radial: true,
        hGap: 3,
        vGap: 2,
        nodeSep: 3,
        rankSep: 8,
        nodeSpacing: 14,
        preventOverlap: true,
      });
      const radii = measureRings(g, data.nodes, 14);
      if (type === 'dendrogram') {
        const leaves = data.nodes.filter((n) => n.id.startsWith('leaf') || n.id === 'tip');
        for (const leaf of leaves)
          assert.ok(Math.abs(radii[data.nodes.indexOf(leaf)] - radii[data.nodes.indexOf(leaves[0])]) < 1e-5);
      }
    }
    g.destroy();
  });
}
test('filtered layout stages preserve separate routes, and later edits own their control points', async () => {
  const graph = new Graph({
    data: {
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      edges: [
        { id: 'one', source: 'a', target: 'b' },
        { id: 'two', source: 'c', target: 'd' },
      ],
    },
    edge: { type: 'polyline' },
  });
  await graph.layout([
    { type: 'dagre', nodeFilter: (n) => ['a', 'b'].includes(n.id), center: [150, 150] },
    { type: 'dagre', nodeFilter: (n) => ['c', 'd'].includes(n.id), center: [550, 150] },
  ]);
  for (const edge of graph.getEdgeData()) assert.ok(edge.style?.controlPoints?.length > 0);
  await graph.layout({ type: 'grid', nodeFilter: (n) => n.id === 'd' });
  assert.ok(graph.getEdgeData('one').style.controlPoints.length > 0);
  assert.equal(graph.getEdgeData('two').style.controlPoints, undefined);
  const controlPoints = [
    [34, 56],
    [78, 90],
  ];
  graph.updateEdgeData([{ id: 'one', style: { controlPoints } }]);
  await graph.layout({ type: 'grid' });
  assert.deepEqual(graph.getEdgeData('one').style.controlPoints, controlPoints);
  graph.destroy();
});

test('G6 parity: solver defaults, snake chains and fishbone direction', async () => {
  const ring = { nodes: Array.from({ length: 8 }, (_, i) => ({ id: 'r' + i })), edges: [] };
  const g = new Graph({ width: 400, height: 300, data: ring, node: { style: { size: 20 } } });
  // Without nodeSpacing the circle fills the canvas like G6, rather than being sized from the node perimeter.
  await g.layout({ type: 'circular' });
  const [x, y] = g.getElementPosition('r0');
  assert.ok(Math.abs(Math.hypot(x - 200, y - 150) - 150) < 1e-6);
  g.destroy();

  // Snake walks the chain from its source, not the data order, and honours colGap, rowGap and clockwise.
  const order = ['c', 'a', 'd', 'b', 'e'];
  const chain = {
    nodes: order.map((id) => ({ id })),
    edges: ['a', 'b', 'c', 'd', 'e'].slice(1).map((id, i) => ({ source: 'abcde'[i], target: id })),
  };
  const s = new Graph({ width: 400, height: 300, data: chain, node: { style: { size: 20 } } });
  await s.layout({ type: 'snake', cols: 2, colGap: 30, rowGap: 40 });
  const p = (id) => s.getElementPosition(id).map((v) => Math.round(v));
  assert.deepEqual(
    [p('a'), p('b'), p('c'), p('d'), p('e')],
    [
      [10, 10],
      [60, 10],
      [60, 70],
      [10, 70],
      [10, 130],
    ],
  );
  await s.layout({ type: 'snake', cols: 2, colGap: 30, rowGap: 40, clockwise: false });
  assert.deepEqual(p('a'), [60, 10]);
  s.destroy();

  // RL, the default, puts the fish head on the right; LR on the left.
  const f = new Graph({ data: tree, node: { style: { size: 16 } } });
  for (const [direction, right] of [
    [undefined, true],
    ['RL', true],
    ['LR', false],
  ]) {
    await f.layout({ type: 'fishbone', direction });
    const xs = f.getNodeData().map((n) => f.getElementPosition(n.id)[0]);
    const head = f.getElementPosition('a')[0];
    assert.equal(head === Math.max(...xs), right, String(direction));
    assert.equal(head === Math.min(...xs), !right, String(direction));
  }
  f.destroy();
});
test('G6 callbacks and expressions can read node data', async () => {
  const data = {
    nodes: Array.from({ length: 6 }, (_, i) => ({ id: 'n' + i, data: { weight: i } })),
    edges: [],
  };
  const seen = [];
  const g = new Graph({ data });
  await g.layout({
    type: 'force',
    iterations: 5,
    nodeStrength: (d) => (seen.push(d.data?.weight), 100),
  });
  assert.ok(seen.includes(5));
  g.destroy();
});
test('mds, radial, fruchterman and force-atlas2 return exactly the positions of @antv/layout', async () => {
  const stock = await import('@antv/layout');
  let seed = 11;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  // Three components, one of them a single node, and a pinned node.
  const nodes = Array.from({ length: 48 }, (_, i) => ({
    id: 'n' + i,
    style: { x: random() * 640, y: random() * 480, size: 12 + (i % 5) * 6 },
  }));
  Object.assign(nodes[20].style, { fx: 300, fy: 200 });
  const edges = [];
  for (let i = 1; i < 47; i++)
    if (i !== 30) edges.push({ id: 'e' + i, source: 'n' + Math.floor(random() * i), target: 'n' + i });
  for (let i = 0; i < 20; i++)
    edges.push({
      id: 'x' + i,
      source: 'n' + Math.floor(random() * 30),
      target: 'n' + Math.floor(random() * 30),
    });
  const size = { width: 640, height: 480, center: [320, 240] };
  const cases = [
    ['mds', 'MDSLayout', { linkDistance: 70 }],
    ['radial', 'RadialLayout', { preventOverlap: true, nodeSpacing: 6, focusNode: 'n2' }],
    ['radial', 'RadialLayout', { preventOverlap: true, strictRadial: false, unitRadius: 60 }],
    ['fruchterman', 'FruchtermanLayout', { iterations: 40, gravity: 4 }],
    ['force-atlas2', 'ForceAtlas2Layout', { iterations: 40, preventOverlap: true }],
    ['force-atlas2', 'ForceAtlas2Layout', { iterations: 40, prune: true }],
  ];
  for (const [type, name, options] of cases) {
    const graph = new Graph({ data: structuredClone({ nodes, edges }), ...size });
    await graph.layout({ type, ...size, ...options });
    const { iterations, nodeSpacing, ...rest } = options;
    const engine = new stock[name]({
      ...size,
      ...rest,
      nodeSize: (node) => node.size,
      ...(nodeSpacing == null ? {} : { nodeSpacing }),
      ...(iterations ? { maxIteration: iterations } : {}),
      ...(type === 'force-atlas2' ? { prune: options.prune ?? false } : {}),
    });
    await engine.execute({
      nodes: nodes.map(({ id, style: { size, ...style } }) => ({ id, ...style, size: [size, size] })),
      edges: edges.filter((e) => e.source !== e.target),
    });
    const expected = [];
    engine.forEachNode((node) => expected.push([node.id, node.x, node.y]));
    assert.equal(expected.length, nodes.length);
    for (const [id, x, y] of expected)
      assert.deepEqual(graph.getElementPosition(id), [x, y], type + ' ' + JSON.stringify(options) + ' ' + id);
    engine.destroy();
    graph.destroy();
  }
});
async function source(file) {
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    entryPoints: ['src/layout/' + file],
    bundle: true,
    format: 'esm',
    write: false,
    outfile: file + '.mjs',
    external: ['@antv/layout'],
  });
  const stock = JSON.stringify(import.meta.resolve('@antv/layout'));
  const text = outputFiles[0].text.replaceAll('"@antv/layout"', stock);
  return import('data:text/javascript;base64,' + Buffer.from(text).toString('base64'));
}
test('dagre returns exactly the positions and bends of @antv/layout', async () => {
  const { DagreLayout } = await import('@antv/layout');
  const { Dagre } = await source('dagre.ts');
  let seed = 77;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const pick = (list) => list[Math.floor(random() * list.length)];
  let fast = 0;
  const rounds = Number(process.env.DAGRE_ROUNDS || 150);
  for (let round = 0; round < rounds; round++) {
    // Ids that look like numbers are listed first and by value, which decides ties.
    const count = 1 + Math.floor(random() * pick([4, 15, 50]));
    const style = pick(['name', 'number', 'mixed']);
    const nodes = Array.from({ length: count }, (_, i) => {
      const numeric = style === 'number' || (style === 'mixed' && random() < 0.5);
      return {
        id: numeric ? String((i * 37) % 101) + (i > 100 ? '0' + i : '') : pick(['n', '0', 'Z', '-']) + i,
        size: [10 + Math.floor(random() * 60), 8 + random() * 40],
      };
    });
    const edges = [];
    for (let i = Math.floor(random() * count * pick([1, 2, 3])); i > 0; i--) {
      const a = Math.floor(random() * count),
        b = pick([Math.floor(random() * count), Math.min(count - 1, a + 1), 0]);
      if (a !== b)
        edges.push({
          id: 'e' + i,
          source: nodes[a].id,
          target: nodes[b].id,
          data: { weight: pick([1, 1, 2, 0.3, 1.7]), minlen: pick([1, 1, 2, 3]) },
        });
    }
    const options = {
      rankdir: pick(['TB', 'BT', 'LR', 'RL', 'tb', 'lr']),
      nodesep: pick([50, 24, 7.3]),
      ranksep: pick([50, 90, 33.3]),
      nodeSize: (node) => node.size,
      ...pick([{}, { edgesep: 3, marginx: 11, marginy: 5 }, { align: pick(['UL', 'UR', 'DL', 'DR']) }]),
      ...pick([
        {},
        { edgeWeight: (e) => e.data.weight },
        { edgeWeight: (e) => e.data.weight, edgeMinLen: (e) => e.data.minlen },
        { edgeLabelSize: [30.5, 14], edgeLabelPos: pick(['l', 'c', 'r']), edgeLabelOffset: pick([10, 0, 3]) },
      ]),
    };
    const run = async (Layout) => {
      const engine = new Layout(options);
      const { compute } = engine;
      if (compute)
        engine.compute = function () {
          const done = compute.call(this);
          if (done) fast++;
          return done;
        };
      const result = [];
      try {
        await engine.execute(structuredClone({ nodes, edges }));
        engine.forEachNode((n) => result.push([n.id, n.x, n.y]));
        engine.forEachEdge((e) => result.push([e.id, e.points.map((p) => [p[0], p[1]])]));
      } catch (error) {
        return error.message;
      }
      engine.destroy();
      return result;
    };
    const [actual, expected] = [await run(Dagre), await run(DagreLayout)];
    // Rounding of fractional weights makes the original fail now and then.
    if (typeof expected === 'string' && /reading 'v'/.test(expected)) assert.equal(typeof actual, 'object');
    else assert.deepEqual(actual, expected, 'round ' + round + ' ' + JSON.stringify(options));
  }
  assert.equal(fast, rounds, 'every round takes the fast path');
});
test('the radial kernel returns the same bits with and without WebAssembly', async () => {
  const { attraction } = await source('simd.ts');
  for (const n of [2, 7, 64, 101]) {
    const [a, b] = [attraction(n, true), attraction(n, false)];
    assert.notEqual(a.pull.toString(), b.pull.toString(), 'WebAssembly is in use');
    let seed = n;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < n; i++) {
      a.xs[i] = b.xs[i] = random() < 0.1 ? 5 : random() * 900 - 300;
      a.ys[i] = b.ys[i] = random() < 0.1 ? 5 : random() * 900 - 300;
      for (let j = 0; j < n; j++) {
        const k = i * a.stride + j;
        a.wanted[k] = b.wanted[k] = random() * 400;
        a.weights[k] = b.weights[k] = i === j ? 0 : random() * 1e-3;
      }
    }
    for (let i = 0; i < n; i++) {
      a.pull(i);
      b.pull(i);
      assert.deepEqual([...a.sums], [...b.sums]);
    }
  }
});
