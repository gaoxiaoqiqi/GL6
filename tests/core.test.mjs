import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph, idOf, treeToGraphData, register, unregister, NodeEvent } from '../dist/index.js';

const data = {
  nodes: [
    { id: 'x', style: { x: 5, y: 10 }, data: { k: 1 } },
    { id: 'y', style: { x: 20, y: 10 } },
    { id: 'z' },
  ],
  edges: [
    { source: 'x', target: 'y' },
    { id: 'rev', source: 'y', target: 'x' },
    { id: 'self', source: 'x', target: 'x' },
  ],
};
test('raw IDs, indexed queries and shallow record isolation', () => {
  const g = new Graph({ data });
  assert.equal(idOf(data.edges[0]), 'x-y');
  assert.equal(g.hasNode('x'), true);
  assert.equal(g.getElementType('rev'), 'edge');
  assert.equal(g.getEdgeData('x-y').id, 'x-y');
  assert.equal(g.getNeighborNodesData('x').length, 2);
  assert.equal(g.getRelatedEdgesData('x').length, 3);
  assert.equal(g.getRelatedEdgesData('x', 'out').length, 2);
  assert.deepEqual(
    g.getNodeData(['z', 'y']).map((n) => n.id),
    ['z', 'y'],
  );
  g.getNodeData('x').style.x = 1000;
  assert.equal(g.getNodeData('x').style.x, 5);
  g.updateNodeData([
    { id: 'x', style: { y: 12 } },
    { id: 'x', data: { other: true } },
  ]);
  assert.deepEqual(g.getNodeData('x').style, { x: 5, y: 12 });
  assert.deepEqual(g.getNodeData('x').data, { k: 1, other: true });
  g.updateEdgeData([{ id: 'rev', source: 'z' }]);
  assert.equal(g.getRelatedEdgesData('z').length, 1);
  g.removeNodeData(['x']);
  assert.equal(g.getEdgeData().length, 0);
});
test('invalid batches leave all indexes unmodified', () => {
  const g = new Graph({ data });
  const before = g.getData();
  for (const action of [
    () => g.addNodeData([{ id: 'a' }, { id: 'self' }]),
    () => g.addEdgeData([{ source: 'x', target: 'y' }]),
    () => g.updateEdgeData([{ id: 'rev', source: 'non-existent' }]),
    () => g.updateNodeData([{ id: 'x', combo: 'missing' }]),
    () =>
      g.updateNodeData([
        { id: 'x', children: ['y'] },
        { id: 'y', children: ['x'] },
      ]),
    () =>
      g.updateNodeData([
        { id: 'x', children: ['z'] },
        { id: 'y', children: ['z'] },
      ]),
    () => g.updateNodeData([{ id: 'z', style: { size: 13 } }, { id: 'missing' }]),
    () =>
      g.addComboData([
        { id: 'a', combo: 'b' },
        { id: 'b', combo: 'a' },
      ]),
    () => g.setData({ nodes: [{}] }),
  ]) {
    assert.throws(action);
    assert.deepEqual(g.getData(), before);
  }
});
test('callbacks, hierarchical queries, detached children and late tree data', async () => {
  const g = new Graph({
    data: treeToGraphData({ id: 'root', children: [{ id: 'branch', children: [{ id: 'leaf' }] }] }),
  });
  await g.render();
  assert.deepEqual(
    g.getAncestorsData('leaf', 'tree').map((n) => n.id),
    ['branch', 'root'],
  );
  assert.equal(g.getParentData('leaf', 'tree').id, 'branch');
  await g.collapseElement('branch');
  g.addChildrenData('branch', [{ id: 'late' }]);
  await g.draw();
  assert.equal(g.getElementVisibility('late'), 'hidden');
  assert.equal(g.getElementVisibility('leaf'), 'hidden');
  await g.expandElement('branch');
  assert.equal(g.getElementVisibility('leaf'), 'visible');
  g.removeNodeData((nodes) => nodes.filter((n) => n.id === 'branch').map((n) => n.id));
  assert.equal(g.getChildrenData('root').length, 2);
  g.addNodeData((prev) => [{ id: 'n' + prev.length }]);
  assert.equal(g.hasNode('n3'), true);
});
test('nested combo proxies refer to current data and preserve original ids', async () => {
  const g = new Graph({
    data: {
      nodes: [
        { id: 'x', combo: 'inner', style: { x: 10, y: 15 } },
        { id: 'y', combo: 'inner', style: { x: 45, y: 10 } },
        { id: 'z', style: { x: 300, y: 10 } },
      ],
      combos: [{ id: 'outer' }, { id: 'inner', combo: 'outer' }],
      edges: data.edges.concat({ id: 'out', source: 'x', target: 'z' }),
    },
  });
  await g.render();
  assert.equal(g.getDescendantsData('outer').length, 3);
  await g.collapseElement('outer');
  assert.equal(g.getElementVisibility('x-y'), 'hidden');
  assert.equal(g.getElementVisibility('out'), 'visible');
  assert.equal(g.getEdgeData('out').source, 'x');
  g.updateEdgeData([{ id: 'out', source: 'y' }]);
  await g.draw();
  await g.translateElementBy('outer', [5, 6]);
  await g.expandElement('outer');
  assert.equal(g.getEdgeData('out').source, 'y');
  assert.deepEqual(g.getElementPosition('x'), [15, 21]);
  g.removeComboData(['inner']);
  assert.equal(g.getParentData('x', 'combo').id, 'outer');
});
test('CSS coordinate round trip, anchored zoom, rotation and fit', async () => {
  const g = new Graph({ data, width: 900, height: 600, zoomRange: [0.2, 3] });
  await g.render();
  const p = [80, 95],
    raw = g.getCanvasByViewport(p);
  await g.zoomTo(10, false, p);
  await g.rotateBy(45, false, p);
  assert.equal(g.getZoom(), 3);
  const back = g.getViewportByCanvas(raw);
  assert.ok(Math.hypot(back[0] - p[0], back[1] - p[1]) < 1e-6);
  await g.focusElement('x');
  assert.ok(Math.hypot(...g.getViewportCenter().map((v, i) => v - [5, 10][i])) < 1e-6);
  await g.fitView();
  assert.ok(g.getZoom() <= 3);
  await g.translateBy([1, 2]);
  await g.rotateTo(0);
  await g.zoomTo(1);
  await g.translateTo([10, 15]);
  assert.deepEqual(g.getPosition(), [10, 15]);
  assert.throws(() => g.setZoomRange([1, 0]));
});
test('style precedence, visibility and state composition', async () => {
  const g = new Graph({
    data,
    node: {
      style: { fill: (d) => (d.id === 'x' ? 'red' : 'blue') },
      state: { selected: { fill: 'yellow' }, alert: { fill: 'pink' } },
    },
  });
  await g.setElementState('x', ['selected', 'alert']);
  assert.equal(g.getElementRenderStyle('x').fill, 'pink');
  assert.equal(g.getElementDataByState('node', 'selected').length, 1);
  await g.hideElement('x');
  assert.equal(g.getElementVisibility('rev'), 'hidden');
  await g.showElement('x');
  assert.equal(g.getElementVisibility('rev'), 'visible');
  assert.equal(g.getElementRenderStyle('y').fill, 'blue');
  await g.setFilter('keep', (d) => d.id !== 'y');
  await g.hideElement('y');
  await g.setFilter('keep');
  assert.equal(g.getElementVisibility('y'), 'hidden');
});
test('registration, custom drawing semantics, common event helpers', async () => {
  register('node', 'card', (d) => ({ type: 'rect', style: { size: [110, 50], labelText: d.id } }));
  const g = new Graph({ data, node: { type: 'card' } });
  let count = 0;
  g.once(NodeEvent.CLICK, () => count++);
  g.emit('node:click');
  g.emit('node:click');
  assert.equal(count, 1);
  const events = [];
  for (const name of ['beforerender', 'beforedraw', 'afterdraw', 'afterrender'])
    g.on(name, (e) => events.push(e.type));
  await g.render();
  assert.deepEqual(events, ['beforerender', 'beforedraw', 'afterdraw', 'afterrender']);
  assert.equal(g.getElementRenderStyle('x').labelText, 'x');
  assert.equal(g.getElementRenderBounds('x').halfExtents[0], 55);
  assert.equal(unregister('node', 'card'), true);
  await g.clear();
  assert.deepEqual(g.getData(), { nodes: [], edges: [], combos: [] });
  g.destroy();
  g.destroy();
  await assert.rejects(g.draw(), /destroyed/);
});
test('parallel links, self loops, direct links and spatial queries', async () => {
  const g = new Graph({
    data: {
      nodes: [
        { id: 'x', style: { x: 80, y: 120 } },
        { id: 'y', style: { x: 380, y: 120 } },
      ],
      edges: data.edges,
    },
    transforms: ['process-parallel-edges'],
  });
  await g.render();
  assert.notDeepEqual(g.getElementPosition('x-y'), g.getElementPosition('rev'));
  assert.ok(g.getElementPosition('self')[1] < 110);
  assert.equal(g.pick(g.getElementPosition('x-y')).id, 'x-y');
  assert.equal(g.pick([380, 120]).id, 'y');
  await g.translateElementTo('y', [420, 180]);
  assert.equal(g.pick([420, 180]).id, 'y');
  assert.equal(g.pick(g.getElementPosition('rev')).id, 'rev');
});
test('style input, queries, and update patches cannot mutate nested model arrays', async () => {
  const style = { size: [80, 60], ports: [{ key: 'a', placement: [0, 1] }] };
  const g = new Graph({ data: { nodes: [{ id: 'n', style }] } });
  style.size[0] = 6;
  const read = g.getNodeData('n');
  read.style.ports[0].placement[0] = 1;
  assert.deepEqual(g.getNodeData('n').style, { size: [80, 60], ports: [{ key: 'a', placement: [0, 1] }] });
  g.updateNodeData([{ id: 'n', style }]);
  style.size[0] = 55;
  assert.deepEqual(g.getNodeData('n').style.size, [6, 60]);
  const result = g.getElementRenderStyle('n');
  result.size[0] = 999;
  assert.deepEqual(g.getElementRenderStyle('n').size, [6, 60]);
  assert.throws(
    () => g.updateData({ nodes: [{ id: 'n', style: { x: 12 } }], edges: [{ id: 'n', style: { y: 42 } }] }),
    /missing/,
  );
  assert.equal(g.getNodeData('n').style.x, undefined);
});
