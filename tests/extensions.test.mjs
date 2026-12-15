import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph, register, unregister, getExtensions } from '../dist/index.js';

const data = {
  nodes: [
    { id: 'a', style: { x: 1, y: 3 } },
    { id: 'b', style: { x: 12, y: 20 } },
  ],
  edges: [{ source: 'a', target: 'b' }],
};
test('history replays atomic changes and grouped transactions, truncates redo', async () => {
  const g = new Graph({ data, plugins: [{ type: 'history', maxStackSize: 4 }] });
  await g.render();
  const hist = g.getPluginInstance('history');
  assert.equal(hist.canUndo(), false);
  await g.batch((graph) => {
    graph.updateNodeData([{ id: 'a', style: { x: 50 } }]);
    graph.addNodeData([{ id: 'c' }]);
    graph.addEdgeData([{ source: 'c', target: 'a' }]);
  });
  assert.equal(hist.getUndoStack().length, 1);
  assert.equal(g.hasEdge('c-a'), true);
  await g.undo();
  assert.equal(g.hasEdge('c-a'), false);
  assert.equal(g.getNodeData('a').style.x, 1);
  await g.redo();
  assert.equal(g.hasEdge('c-a'), true);
  assert.equal(g.getNodeData('a').style.x, 50);
  await hist.undo();
  g.removeNodeData(['a']);
  assert.equal(g.hasEdge('a-b'), false);
  assert.equal(hist.canRedo(), false);
  await g.undo();
  assert.equal(g.hasEdge('a-b'), true);
  for (let i = 0; i < 8; i++) g.updateNodeData([{ id: 'b', style: { x: i } }]);
  assert.equal(hist.getUndoStack().length, 4);
  hist.clear();
  assert.equal(await g.undo(), false);
  g.destroy();
});
test('custom plugins, behaviors, transforms, themes and keyed updates', async () => {
  const events = [];
  register('plugin', 'audit', (_g, config) => {
    events.push(config.count);
    return {
      update(cfg) {
        events.push(cfg.count);
      },
      destroy() {
        events.push('gone');
      },
    };
  });
  register('behavior', 'notify', (g) => {
    const listener = () => events.push('clicked');
    g.on('node:click', listener);
    return () => g.off('node:click', listener);
  });
  register('theme', 'forest', { node: { style: { fill: 'green' } } });
  register('transform', 'double', (data) => {
    for (const node of data.nodes) node.style.x *= 2;
    return data;
  });
  const g = new Graph({
    data,
    plugins: [{ type: 'audit', key: 'a', count: 1 }],
    behaviors: ['notify'],
    transforms: ['double'],
    theme: 'forest',
  });
  await g.render();
  assert.equal(g.getElementRenderStyle('b').fill, 'green');
  assert.equal(g.getElementPosition('b')[0], 24);
  assert.equal(g.getNodeData('b').style.x, 12);
  g.emit('node:click');
  g.updatePlugin({ key: 'a', count: 2 });
  g.setPlugins([]);
  g.setBehaviors([]);
  g.emit('node:click');
  assert.deepEqual(events, [1, 'clicked', 2, 'gone']);
  assert.throws(() => g.updatePlugin({ key: 'missing', count: 5 }), /missing/);
  for (const [kind, key] of [
    ['plugin', 'audit'],
    ['behavior', 'notify'],
    ['theme', 'forest'],
    ['transform', 'double'],
  ])
    unregister(kind, key);
  assert.equal(Object.keys(getExtensions('plugin')).length, 18);
  g.destroy();
});
test('all built-in shape types have hit regions and all path types are pickable', async () => {
  for (const type of [
    'rect',
    'circle',
    'diamond',
    'ellipse',
    'hexagon',
    'star',
    'donut',
    'triangle',
    'image',
  ]) {
    const g = new Graph({ data: { nodes: [{ id: 'z', type, style: { size: 50, x: 100, y: 100 } }] } });
    await g.render();
    assert.equal(g.pick([100, 100]).id, 'z');
    assert.equal(g.pick([130, 100]), undefined);
  }
  for (const type of [
    'line',
    'polyline',
    'quadratic',
    'cubic',
    'cubic-vertical',
    'cubic-horizontal',
    'cubic-radial',
  ]) {
    const g = new Graph({
      data: {
        nodes: [
          { id: 'n', style: { x: 100, y: 50 } },
          { id: 'm', style: { x: 700, y: 400 } },
        ],
        edges: [{ type, source: 'n', target: 'm' }],
      },
    });
    await g.render();
    assert.equal(g.pick(g.getElementPosition('n-m')).id, 'n-m');
  }
});
test('avoidance routing, fixed screen size, mapping and palette', async () => {
  const g = new Graph({
    data: {
      nodes: [
        { id: 'a', style: { x: 100, y: 300 } },
        { id: 'b', style: { x: 700, y: 300 } },
        { id: 'block', style: { x: 400, y: 300 } },
      ],
      edges: [
        {
          source: 'a',
          target: 'b',
          type: 'polyline',
          style: { router: { type: 'shortest-path', padding: 30 } },
        },
      ],
    },
    behaviors: ['fix-element-size'],
    transforms: ['map-node-size'],
    node: { palette: 'tableau' },
  });
  await g.render();
  const w = g.getElementRenderBounds('a').halfExtents[0];
  assert.ok(w > g.getElementRenderBounds('block').halfExtents[0]);
  assert.notEqual(g.getElementRenderStyle('a').fill, g.getElementRenderStyle('b').fill);
  assert.ok(Math.abs(g.getElementPosition('a-b')[1] - 300) > 20);
  await g.zoomTo(2);
  assert.equal(g.getElementRenderBounds('a').halfExtents[0], w / 2);
});
test('diagnoseOptions reports unsupported fields and strict mode rejects them before mount', async () => {
  const { diagnoseOptions, hasExtension, builtins } = await import('../dist/index.js');
  const o = {
    renderer: () => null,
    behaviors: ['drag-canvas', 'typo'],
    node: { style: { size: 42, foo: 'a' } },
    plugins: ['history', 'history'],
    data: { nodes: [{ id: 'a', type: 'unknown' }] },
  };
  assert.deepEqual(
    diagnoseOptions(o)
      .map((x) => x.path)
      .sort(),
    ['behaviors[1]', 'data.nodes[0].type', 'node.style.foo', 'plugins[1].key', 'renderer'],
  );
  assert.throws(() => new Graph({ ...o, strict: true }), /node.style.foo/);
  const g = new Graph({ strict: true, node: { type: 'rect' }, data: { nodes: [{ id: 'a' }] } });
  assert.throws(() => g.setBehaviors(['drag-node']), /behaviors/);
  assert.deepEqual(g.getBehaviors(), []);
  assert.equal(Object.values(builtins).flat().length, 107);
  for (const [category, names] of Object.entries(builtins))
    for (const name of names) assert.equal(hasExtension(category, name), true);
});
