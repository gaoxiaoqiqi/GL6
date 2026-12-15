import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph } from '../dist/index.js';

function example(options = {}) {
  return new Graph({
    data: {
      nodes: [{ id: 'x', combo: 'group', style: { x: 10, size: [18, 26] } }, { id: 'y' }, { id: 'xy' }],
      combos: [{ id: 'group' }],
      edges: [
        { source: 'x', target: 'y' },
        { id: 'link', source: 'group', target: 'y' },
      ],
    },
    ...options,
  });
}

test('malformed removals cannot detach a live node or drop unrelated edges', async () => {
  const graph = example({ plugins: ['history'] });
  await graph.render();
  const initial = graph.getData();
  const events = [];
  graph.on('datachange', (e) => events.push(e.data.kind));
  for (const act of [
    () => graph.removeNodeData('xy'),
    () => graph.removeComboData(['x']),
    () => graph.removeNodeData(['group']),
    () => graph.removeEdgeData(['x']),
    () => graph.removeData({ nodes: ['x'], edges: ['link'], combos: ['group', 'y'] }),
    () => graph.removeData({ nodes: ['x'], combos: [undefined] }),
  ]) {
    assert.throws(act, /\[GL6\]/);
    assert.deepEqual(graph.getData(), initial);
  }
  graph.removeData({ nodes: [], combos: ['missing'], edges: ['stale'] });
  assert.deepEqual(events, []);
  assert.equal(graph.getPluginInstance('history').canUndo(), false);
  graph.removeData({ nodes: ['stale', 'xy', 'xy'], combos: ['group'] });
  assert.deepEqual(events, ['remove']);
  assert.equal(graph.hasNode('xy'), false);
  assert.equal(graph.hasEdge('x-y'), true);
  assert.equal(graph.hasEdge('link'), false);
  assert.equal(graph.getParentData('x', 'combo'), undefined);
  await graph.undo();
  assert.deepEqual(graph.getData(), initial);
  graph.destroy();
});

test('lifecycle events expose snapshots, tolerate absent lists, and preserve derived edge IDs', async () => {
  const graph = example({ plugins: ['history'] });
  await graph.render();
  const ids = [];
  graph.on('afterelementcreate', (e) => {
    e.data.id = 'changed';
    e.data.style.x = 0;
  });
  graph.on('afterelementupdate', (e) => {
    ids.push(e.target.id);
    if (e.data.style?.size) e.data.style.size[1] = 400;
    e.data.id = 'changed';
    if (e.target.type === 'edge') e.data.source = 'missing';
  });
  graph.on('afterelementdestroy', (e) => {
    e.data.id = 'changed';
  });
  graph.addNodeData([{ id: 'fresh', style: { x: 10 } }]);
  assert.equal(graph.getNodeData('fresh').id, 'fresh');
  assert.equal(graph.getNodeData('fresh').style.x, 10);
  graph.updateData({ nodes: [{ id: 'x', style: { x: 20 } }], edges: undefined });
  graph.updateData({ nodes: undefined, edges: [{ source: 'x', target: 'y', style: { lineWidth: 2 } }] });
  assert.deepEqual(ids, ['x', 'x-y']);
  assert.deepEqual(graph.getNodeData('x').style.size, [18, 26]);
  assert.equal(graph.getNodeData('x').id, 'x');
  assert.equal(graph.getEdgeData('x-y').source, 'x');
  graph.removeNodeData(['x']);
  await graph.undo();
  assert.equal(graph.hasNode('x'), true);
  assert.equal(graph.hasEdge('x-y'), true);
  graph.destroy();
});

test('history filters and inspected commands cannot mutate live data, undo or redo', async () => {
  const graph = example({
    plugins: [
      {
        type: 'history',
        beforeAddCommand(command) {
          command.before.nodes[0].style.x = -1;
          command.after.edges[0].source = 'missing';
        },
      },
    ],
  });
  await graph.render();
  const history = graph.getPluginInstance('history');
  const initial = graph.getData();
  graph.updateNodeData([{ id: 'x', style: { x: 60 } }]);
  const undo = history.getUndoStack()[0];
  undo.before.nodes[0].style.size[1] = 0;
  undo.after.nodes[0].id = 'leaked';
  assert.equal(graph.getNodeData('x').id, 'x');
  assert.equal(graph.getEdgeData('x-y').source, 'x');
  const updated = graph.getData();
  await history.undo();
  assert.deepEqual(graph.getData(), initial);
  const redo = history.getRedoStack()[0];
  redo.after.nodes[0].style.size[1] = 10;
  redo.before.nodes.length = 0;
  await history.redo();
  assert.deepEqual(graph.getData(), updated);
  await history.undo();
  assert.deepEqual(graph.getData(), initial);
  graph.destroy();
});
test('moving both endpoints carries routed bends, including hidden Combo members and self-loops', async () => {
  const graph = new Graph({
    plugins: ['history'],
    data: {
      nodes: [
        { id: 'a', combo: 'inside', style: { x: 0, y: 0 } },
        { id: 'b', combo: 'inside', style: { x: 100, y: 0 } },
        { id: 'c', style: { x: 200, y: 0 } },
      ],
      combos: [{ id: 'inside', combo: 'outer' }, { id: 'outer' }],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          type: 'polyline',
          style: {
            controlPoints: [
              [10, 30],
              [90, 30, 5],
            ],
          },
        },
        { id: 'bc', source: 'b', target: 'c', type: 'polyline', style: { controlPoints: [[150, 60]] } },
        {
          id: 'aa',
          source: 'a',
          target: 'a',
          type: 'polyline',
          style: {
            controlPoints: [
              [-10, -30],
              [10, -30],
            ],
          },
        },
      ],
    },
  });
  await graph.render();
  const bends = (id) => graph.getEdgeData(id).style.controlPoints;
  await graph.collapseElement('inside');
  const initial = graph.getData();
  await graph.translateElementBy('outer', [5, -3]);
  assert.deepEqual(bends('ab'), [
    [15, 27],
    [95, 27, 5],
  ]);
  assert.deepEqual(bends('aa'), [
    [-5, -33],
    [15, -33],
  ]);
  assert.deepEqual(bends('bc'), [[150, 60]]);
  await graph.undo();
  assert.deepEqual(graph.getData(), initial);
  await graph.expandElement('inside');
  await graph.translateElementTo({ a: [17, 18], b: [117, 18] });
  assert.deepEqual(bends('ab'), [
    [27, 48],
    [107, 48, 5],
  ]);
  await graph.translateElementBy('a', [3, 9]);
  assert.deepEqual(bends('ab'), [
    [27, 48],
    [107, 48, 5],
  ]);
  assert.deepEqual(bends('aa'), [
    [10, -3],
    [30, -3],
  ]);
  await graph.translateElementBy({ b: [37, 18], c: [38, 18] });
  assert.deepEqual(bends('bc'), [[150, 60]]);
  graph.destroy();
});

test('translating a route retains layout ownership while user bends remain manual', async () => {
  const graph = new Graph({
    data: {
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b', type: 'polyline' },
        { id: 'bc', source: 'b', target: 'c', type: 'polyline' },
      ],
    },
  });
  await graph.layout({ type: 'dagre', controlPoints: true });
  const bends = (id) => graph.getEdgeData(id).style?.controlPoints;
  const before = bends('ab');
  assert.ok(before?.length);
  graph.updateEdgeData([{ id: 'bc', style: { controlPoints: [[50, 50]] } }]);
  await graph.translateElementBy({ a: [9, 10], b: [9, 10], c: [9, 10] });
  assert.deepEqual(
    bends('ab'),
    before.map(([x, y]) => [x + 9, y + 10]),
  );
  await graph.layout({ type: 'grid' });
  assert.equal(bends('ab'), undefined);
  assert.deepEqual(bends('bc'), [[59, 60]]);
  graph.destroy();
});
test('a viewport snapshot restores its world center across sizes, rotation and zoom limits', async () => {
  const graph = example({ width: 720, height: 450, zoomRange: [0.2, 6] });
  await graph.render();
  await graph.zoomTo(3.5, false, [131, 72]);
  await graph.rotateBy(63, false, [480, 175]);
  await graph.translateBy([-220.5, 79.2]);
  const saved = JSON.parse(JSON.stringify(graph.getViewport()));
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' ≠ ' + expected);
  const original = graph.getViewportByCanvas([75, 135]);
  await graph.fitView();
  graph.resize(560, 720);
  await graph.setViewport(saved);
  const restored = graph.getViewportByCanvas([75, 135]);
  near(restored[0] - 280, original[0] - 360);
  near(restored[1] - 360, original[1] - 225);
  await graph.setViewport({ zoom: 100 });
  near(graph.getZoom(), 6);
  near(graph.getRotation(), 63);
  graph.getViewportCenter().forEach((p, i) => near(p, saved.center[i]));
  for (const invalid of [{ center: [1, NaN] }, { zoom: 0 }, { zoom: Infinity }, { rotation: NaN }]) {
    assert.throws(() => graph.setViewport(invalid), /Invalid viewport/);
    near(graph.getZoom(), 6);
  }
  await graph.setViewport({ center: [10, 50], zoom: 1, rotation: 0 });
  assert.deepEqual(graph.getViewportCenter(), [10, 50]);
  graph.destroy();
});
