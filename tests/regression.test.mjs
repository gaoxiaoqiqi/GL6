import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph, GraphEditor } from '../dist/index.js';

const data = {
  nodes: [
    { id: 'a', style: { x: 100, y: 180, size: 48, ports: [{ key: 'top', placement: 'top' }] } },
    { id: 'b', style: { x: 500, y: 180, size: 48 } },
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }],
};
test('a plain edge can acquire a port and follow later endpoint moves', async () => {
  const g = new Graph({ data });
  await g.render();
  g.updateEdgeData([{ id: 'ab', style: { sourcePort: 'top' } }]);
  await g.draw();
  assert.deepEqual(g.scene.links.get('ab').path[0], [100, 156]);
  await g.translateElementBy('a', [80, 50], false);
  assert.deepEqual(g.scene.links.get('ab').path[0], [180, 206]);
  const before = g.getElementPosition('ab');
  await g.refresh();
  assert.deepEqual(g.getElementPosition('ab'), before);
  g.destroy();
});
test('moving an unrelated obstacle updates an orthogonal route in both directions', async () => {
  const g = new Graph({
    data: {
      nodes: [...data.nodes, { id: 'obstacle', style: { x: 300, y: 60, size: [96, 80] } }],
      edges: [
        { ...data.edges[0], type: 'polyline', style: { router: { type: 'shortest-path', padding: 20 } } },
      ],
    },
  });
  await g.render();
  assert.equal(g.getElementPosition('ab')[1], 180);
  await g.translateElementTo('obstacle', [300, 180]);
  assert.ok(Math.abs(g.getElementPosition('ab')[1] - 180) > 40);
  await g.translateElementTo('obstacle', [300, 60]);
  assert.equal(g.getElementPosition('ab')[1], 180);
  g.destroy();
});
test('consumer event removal leaves history and editor bindings intact', async () => {
  const g = new Graph({ data, plugins: ['history'] });
  const editor = new GraphEditor(g);
  await g.render();
  let seen = 0;
  g.on('datachange', () => seen++);
  g.off('datachange');
  g.updateNodeData([{ id: 'a', style: { x: 230 } }]);
  assert.equal(seen, 0);
  assert.equal(await g.undo(), true);
  assert.equal(g.getElementPosition('a')[0], 100);
  g.off();
  g.emit('keydown', { originalEvent: { key: 'a', ctrlKey: true, preventDefault() {} } });
  assert.deepEqual(editor.selected(), ['a', 'b']);
  g.updateNodeData([{ id: 'b', data: { name: 'changed' } }]);
  assert.equal(await g.undo(), true);
  assert.equal(g.getNodeData('b').data, undefined);
  g.destroy();
});
test('wide ports can be picked outside a node after incremental changes', async () => {
  const g = new Graph({ data });
  await g.render();
  g.updateNodeData([{ id: 'a', style: { ports: [{ key: 'top', r: 18, placement: 'top' }] } }]);
  await g.draw();
  assert.equal(g.pick([100, 140])?.port, 'top');
  await g.refresh();
  assert.equal(g.pick([100, 140])?.port, 'top');
  g.destroy();
});
test('consumer off cannot prevent cancellation of a stale asynchronous layout', async () => {
  const g = new Graph({
    data,
    extensions: {
      layout: {
        wait: (_data, _cfg, signal) =>
          new Promise((resolve) => {
            signal.addEventListener('abort', () => resolve({ nodes: [] }), { once: true });
          }),
      },
    },
  });
  await g.render();
  g.off();
  const pending = g.layout({ type: 'wait' });
  let timer;
  const timedOut = new Promise((resolve) => {
    timer = setTimeout(() => resolve(true), 250);
  });
  try {
    g.updateNodeData([{ id: 'b', style: { y: 98 } }]);
    assert.equal(await Promise.race([pending.then(() => false), timedOut]), false);
    assert.equal(g.getElementPosition('b')[1], 98);
  } finally {
    clearTimeout(timer);
    g.destroy();
  }
});
test('seeded incremental edits agree with a fresh rebuild of geometry, hits and display attributes', async () => {
  let seed = 451429;
  const pick = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const nodes = Array.from({ length: 16 }, (_, i) => ({
    id: 'n' + i,
    type: ['rect', 'circle', 'diamond', 'hexagon'][i % 4],
    style: {
      x: 80 + (i % 4) * 160,
      y: 60 + Math.floor(i / 4) * 130,
      size: 24,
      ports: [{ key: 'top', placement: 'top' }],
    },
  }));
  const edges = Array.from({ length: 24 }, (_, i) => ({
    id: 'e' + i,
    source: 'n' + (i % 16),
    target: 'n' + ((i + 3) % 16),
    type: ['line', 'polyline', 'quadratic', 'line'][i % 4],
    style: { endArrow: true, router: i % 4 === 1 ? { type: 'shortest-path' } : undefined },
  }));
  const g = new Graph({ data: { nodes, edges } }),
    reference = new Graph();
  await g.render();
  let partial = 0;
  for (let step = 0; step < 125; step++) {
    const id = 'n' + pick(16),
      edge = 'e' + pick(24);
    switch (step % 9) {
      case 0:
        g.updateNodeData([{ id, style: { x: pick(640), y: pick(540) } }]);
        break;
      case 1:
        g.updateEdgeData([{ id: edge, style: { sourcePort: pick(2) ? 'top' : undefined } }]);
        break;
      case 2:
        g.updateNodeData([{ id, style: { size: [pick(30) + 20, pick(30) + 20], lineWidth: pick(8) } }]);
        break;
      case 3:
        g.updateEdgeData([
          { id: edge, style: { lineWidth: pick(10) + 1, stroke: '#ee9900', labelText: 'x' + step } },
        ]);
        break;
      case 4:
        g.updateNodeData([{ id, style: { zIndex: pick(12) } }]);
        break;
      case 5:
        g.updateNodeData([{ id, states: [pick(2) ? 'active' : 'selected'] }]);
        break;
      case 6:
        g.updateNodeData([{ id, style: { fill: '#546fde', opacity: 0.7 } }]);
        break;
      case 7:
        g.updateEdgeData([{ id: edge, style: { visibility: pick(2) ? 'hidden' : 'visible' } }]);
        break;
      case 8:
        g.updateNodeData([{ id, style: { x: pick(640), y: pick(540), radius: pick(15) } }]);
        break;
    }
    const version = g.scene.partialUpdates;
    await g.draw();
    if (g.scene.partialUpdates !== version) partial++;
    reference.setData(g.getData());
    await reference.draw();
    assert.deepEqual(g.getVisibleData(), reference.getVisibleData(), 'visible graph, step ' + step);
    for (const { id } of [...nodes, ...edges]) {
      if (g.getElementVisibility(id) === 'hidden') continue;
      assert.deepEqual(
        g.getElementPosition(id),
        reference.getElementPosition(id),
        id + ' position at step ' + step,
      );
      assert.deepEqual(
        g.getElementRenderBounds(id),
        reference.getElementRenderBounds(id),
        id + ' bounds at step ' + step,
      );
      assert.deepEqual(
        g.getElementRenderStyle(id),
        reference.getElementRenderStyle(id),
        id + ' style at step ' + step,
      );
    }
    for (let i = 0; i < 20; i++) {
      const p = [pick(640), pick(540)];
      assert.deepEqual(g.pick(p), reference.pick(p), 'hit at ' + p + ' at step ' + step);
    }
  }
  assert.ok(partial > 50);
  g.destroy();
  reference.destroy();
});
test('parallel merge follows visibility and reversed arrowheads without rewriting original edges', async () => {
  const items = [
    { id: 'ab', source: 'a', target: 'b', style: { endArrow: true } },
    { id: 'ba', source: 'b', target: 'a', style: { endArrow: true } },
    { id: 'ab2', source: 'a', target: 'b' },
  ];
  const g = new Graph({
    data: { nodes: data.nodes, edges: items },
    transforms: [
      { type: 'process-parallel-edges', mode: 'merge', style: (edges) => ({ lineWidth: edges.length * 2 }) },
    ],
  });
  await g.render();
  assert.equal(g.getVisibleData().edges.length, 1);
  assert.equal(g.getElementRenderStyle('ab').lineWidth, 6);
  assert.equal(g.getElementRenderStyle('ab').startArrow, true);
  assert.equal(g.getElementRenderStyle('ab').endArrow, true);
  assert.deepEqual(g.getData().edges, items);
  await g.hideElement('ba');
  assert.equal(g.getElementRenderStyle('ab').lineWidth, 4);
  assert.equal(!!g.getElementRenderStyle('ab').startArrow, false);
  await g.showElement('ba');
  g.setTransforms([{ type: 'process-parallel-edges', mode: 'bundle' }]);
  await g.draw();
  assert.equal(g.getVisibleData().edges.length, 3);
  g.destroy();
});
test('rectangular loops have orthogonal segments, and a dash offset reaches GPU instance data', async () => {
  const g = new Graph({
    data: {
      nodes: data.nodes,
      edges: [
        {
          id: 'loop',
          type: 'polyline',
          source: 'a',
          target: 'a',
          style: { lineDash: [8, 3], loopPlacement: 'top', loopDist: 44 },
        },
      ],
    },
  });
  await g.render();
  const points = g.scene.links.get('loop').path;
  assert.equal(points.length, 4);
  for (let i = 1; i < points.length; i++)
    assert.ok(points[i][0] === points[i - 1][0] || points[i][1] === points[i - 1][1]);
  const [x, y] = g.getElementPosition('loop');
  assert.equal(g.pick([x, y]).id, 'loop');
  g.updateEdgeData([{ id: 'loop', style: { lineDashOffset: -4 } }]);
  await g.draw();
  assert.equal(g.scene.edges.data[18], -4);
  assert.ok(Math.abs(g.scene.edges.data[38] - 40) < 1e-5);
  g.destroy();
});
test('label-only size lock does not lock the node body', async () => {
  const g = new Graph({
    data: { nodes: data.nodes, edges: [{ id: 'ab', source: 'a', target: 'b' }] },
    behaviors: [{ type: 'fix-element-size', node: { shape: 'label' }, edge: { shape: 'label' } }],
  });
  await g.render();
  const original = g.getElementRenderBounds('a').halfExtents;
  await g.zoomTo(2, false);
  assert.deepEqual(g.getElementRenderBounds('a').halfExtents, original);
  assert.equal(g.getElementRenderStyle('a').labelFontSize, 6);
  assert.equal(g.getElementRenderStyle('ab').labelFontSize, 6);
  g.destroy();
});
test('cubic-radial approaches each endpoint on the intervening ring, even when the root is offset', async () => {
  const center = [277, 340];
  const nodes = [
    ['root', 0, 0],
    ['inner', 80, 0],
    ['outer', 144, 108],
  ].map(([id, x, y]) => ({ id, style: { x: center[0] + x, y: center[1] + y, size: 12 } }));
  const edges = [
    ['root', 'inner'],
    ['inner', 'outer'],
    ['outer', 'inner'],
    ['inner', 'root'],
  ].map(([source, target], i) => ({ id: String(i), source, target }));
  const g = new Graph({ data: { nodes, edges }, edge: { type: 'cubic-radial', style: { center } } });
  await g.render();
  for (const [i, e] of edges.entries()) {
    const path = g.scene.links.get(e.id).path;
    assert.ok(path.length >= 8);
    const radii = path.map(([x, y]) => Math.hypot(x - center[0], y - center[1]));
    const sorted = i < 2 ? radii : radii.reverse();
    for (let j = 1; j < sorted.length; j++)
      assert.ok(sorted[j] > sorted[j - 1], 'path moves back toward root at ' + j);
    assert.ok(Math.abs(sorted[0] - (i === 0 || i === 3 ? 6 : 86)) < 1e-5);
    assert.ok(Math.abs(sorted.at(-1) - (i === 0 || i === 3 ? 74 : 174)) < 1e-5);
  }
  g.destroy();
});
test('terminal arrow size is independent of curve tessellation and constrained by whole-path length', async () => {
  const g = new Graph({
    data,
    edge: {
      type: 'cubic',
      style: {
        startArrow: true,
        endArrow: true,
        startArrowType: 'diamond',
        endArrowType: 'vee',
        startArrowSize: [51, 19],
        endArrowSize: [62, 31],
      },
    },
  });
  await g.render();
  const { path, count } = g.scene.links.get('ab');
  assert.ok(count > 8);
  assert.ok(Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1]) < 51);
  const stream = g.scene.edges.data;
  assert.equal(stream[2], 19);
  assert.equal(stream[13], 51);
  assert.equal(stream[15], 5);
  assert.equal(stream[(count - 1) * 20 + 3], 31);
  assert.equal(stream[(count - 1) * 20 + 14], 62);
  assert.equal(stream[(count - 1) * 20 + 19], 2);
  for (let i = 1; i < count - 1; i++) assert.deepEqual([stream[i * 20 + 13], stream[i * 20 + 14]], [0, 0]);
  g.setEdge({
    type: 'polyline',
    style: { startArrow: true, endArrow: true, startArrowSize: 44, endArrowSize: 22 },
  });
  await g.translateElementTo('b', [181, 180], false);
  await g.draw();
  assert.equal(g.scene.edges.data[13], 22);
  assert.equal(g.scene.edges.data[14], 11);
  g.destroy();
  assert.throws(
    () => new Graph({ strict: true, edge: { style: { endArrow: true, endArrowType: 'typo' } } }),
    /edge.style.endArrowType/,
  );
});
test('a patch that restates current values is not a change and leaves no undo step', async () => {
  const g = new Graph({
    data: {
      nodes: [
        { id: 'a', combo: 'c', states: ['selected'], style: { x: 5, y: 6, ports: [{ key: 'p' }] } },
        { id: 'b', data: { weight: 2 } },
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b', style: { controlPoints: [[1, 2]] } }],
      combos: [{ id: 'c' }],
    },
    plugins: ['history'],
  });
  await g.render();
  const history = g.getPluginInstance('history');
  let changes = 0;
  g.on('datachange', () => changes++);
  g.updateNodeData([{ id: 'a', combo: 'c', style: { x: 5, ports: [{ key: 'p' }] } }]);
  g.updateNodeData([{ id: 'b', data: { weight: 2 }, combo: undefined }]);
  g.updateEdgeData([{ id: 'ab', target: 'b', style: { controlPoints: [[1, 2]] } }]);
  await g.setElementState('a', 'selected');
  await g.setElementZIndex('a', undefined);
  await g.translateElementBy('a', [0, 0]);
  assert.equal(changes, 0);
  assert.equal(history.canUndo(), false);
  // Two patches for one record in a single call are merged before they are compared.
  g.updateNodeData([
    { id: 'a', style: { x: 9 } },
    { id: 'a', style: { x: 5 } },
  ]);
  assert.equal(changes, 0);
  g.updateData({ nodes: [{ id: 'a', style: { x: 5 } }], edges: [{ id: 'ab', style: { lineWidth: 3 } }] });
  assert.equal(changes, 1);
  assert.equal(history.getUndoStack().length, 1);
  await g.undo();
  assert.equal(g.getEdgeData('ab').style.lineWidth, undefined);
  g.destroy();
});
test('an undefined style, data or states patch keeps the stored value', () => {
  const g = new Graph({
    data: { nodes: [{ id: 'a', states: ['selected'], data: { k: 1 }, style: { x: 5, y: 6 } }] },
  });
  g.updateNodeData([{ id: 'a', style: undefined, data: undefined, states: undefined }]);
  assert.deepEqual(g.getNodeData('a'), {
    id: 'a',
    states: ['selected'],
    data: { k: 1 },
    style: { x: 5, y: 6 },
  });
  g.updateNodeData([{ id: 'a', style: undefined, type: 'rect' }]);
  assert.deepEqual(g.getNodeData('a').style, { x: 5, y: 6 });
  assert.equal(g.getNodeData('a').type, 'rect');
  assert.deepEqual(g.getElementPosition('a'), [5, 6]);
  g.destroy();
});
test('render lays out data that changed while its first layout was running', async () => {
  const g = new Graph({
    data: { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ source: 'a', target: 'b' }] },
    layout: { type: 'grid' },
  });
  const events = [];
  g.on('afterlayout', (e) => events.push(e.data.cancelled));
  g.on('afterrender', () => events.push('rendered'));
  const pending = g.render();
  g.addNodeData([{ id: 'late' }]);
  await g.setElementState('a', 'selected');
  await pending;
  assert.deepEqual(events, [true, false, 'rendered']);
  assert.equal(g.rendered, true);
  const points = g.getNodeData().map((d) => [d.style.x, d.style.y]);
  assert.equal(points.length, 4);
  assert.ok(points.flat().every(Number.isFinite));
  assert.equal(new Set(points.map(String)).size, 4);
  // An explicit stop still abandons the render.
  const stopped = g.render();
  g.stopLayout();
  await stopped;
  assert.deepEqual(events.slice(3), [true]);
  g.destroy();
});
test('seeded edits of nested combos agree with a fresh rebuild', async () => {
  let seed = 90210;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const comboIds = Array.from({ length: 7 }, (_, i) => 'c' + i),
    nodeIds = Array.from({ length: 20 }, (_, i) => 'n' + i),
    edgeIds = Array.from({ length: 36 }, (_, i) => 'e' + i);
  // c0 holds c1 and c2, c1 holds c3. c6 stays empty. Every fifth node is outside of all combos.
  const data = {
    combos: comboIds.map((id, i) => ({
      id,
      type: i % 2 ? 'rect' : 'circle',
      combo: [null, 'c0', 'c0', 'c1', null, 'c4', null][i],
      style: { x: 900 + i * 20, y: 40, padding: i * 3, labelText: i % 3 ? id : undefined },
    })),
    nodes: nodeIds.map((id, i) => ({
      id,
      type: pick(['rect', 'circle', 'hexagon']),
      combo: i % 5 ? 'c' + (i % 6) : undefined,
      style: { x: random() * 600, y: random() * 500, size: 20 + (i % 3) * 8 },
    })),
    edges: edgeIds.map((id, i) => ({
      id,
      type: pick(['line', 'quadratic', 'polyline']),
      source: i % 6 ? pick(nodeIds) : pick(comboIds),
      target: i % 7 ? pick(nodeIds) : pick(comboIds),
      style: {
        endArrow: true,
        labelText: i % 4 ? undefined : 'edge',
        router: i % 9 ? undefined : { type: 'shortest-path' },
      },
    })),
  };
  const options = {
    data,
    transforms: ['process-parallel-edges'],
    combo: { state: { selected: { lineWidth: 6, padding: 30 } } },
    node: { state: { selected: { size: 50 } } },
  };
  const g = new Graph(options),
    reference = new Graph({ ...options, data: undefined });
  await g.render();
  // Everything that reaches the GPU, and the boxes used for picking.
  const state = ({ scene }) => ({
    ...Object.fromEntries(
      ['positions', 'nodes', 'combos', 'edges'].map((name) => {
        const stream = scene[name];
        const data = Array.from(stream.data.subarray(0, stream.count * stream.width));
        // Straight edges read their ends from the position texture. The coordinates here are unused.
        if (name === 'edges')
          for (let i = 0; i < data.length; i += 20) if (data[i] >= 0) data.fill(0, i + 4, i + 8);
        return [name, data];
      }),
    ),
    bounds: scene.bounds(),
    links: [...scene.links.values()].map((e) => [
      e.id,
      e.source.id,
      e.target.id,
      e.path,
      scene.get(e.id).minX,
    ]),
    index: scene
      .query({ minX: 100, minY: 100, maxX: 400, maxY: 350 }, undefined, ['node', 'combo', 'edge'])
      .sort(),
  });
  let partial = 0;
  for (let step = 0; step < 600; step++) {
    const id = pick(nodeIds),
      combo = pick(comboIds);
    const spot = () => ({ x: Math.round(random() * 600), y: Math.round(random() * 500) });
    // Hidden and folded elements force full rebuilds. Reveal everything again now and then.
    if (step % 40 === 0) {
      g.updateNodeData(nodeIds.map((id) => ({ id, style: { visibility: 'visible' } })));
      g.updateComboData(comboIds.map((id) => ({ id, style: { collapsed: false } })));
    }
    switch (step % 12) {
      case 1:
        g.updateNodeData([{ id, style: { size: pick([12, 30, [44, 20]]) } }]);
        break;
      case 2:
        g.updateComboData([{ id: combo, style: { padding: pick([0, 12, [4, 8, 20, 30]]) } }]);
        break;
      case 3:
        g.updateComboData([{ id: combo, style: { fill: '#446688', ...spot() } }]);
        break;
      case 4:
        g.updateComboData([{ id: combo, states: pick([[], ['selected']]) }]);
        g.updateNodeData([{ id, states: pick([[], ['selected']]), style: spot() }]);
        break;
      case 5:
        if (step % 40 > 24) g.updateComboData([{ id: combo, style: { collapsed: true } }]);
        break;
      case 6:
        if (random() < 0.3) g.updateNodeData([{ id, combo: pick([...comboIds, null]) }]);
        break;
      case 7:
        if (step % 40 > 24) g.updateNodeData([{ id, style: { visibility: 'hidden' } }]);
        break;
      case 8:
        g.updateEdgeData([
          { id: pick(edgeIds), style: { lineWidth: 1 + random() * 4, controlPoints: [[9, 9]] } },
        ]);
        break;
      case 9:
        await g.translateElementBy(combo, [Math.round(random() * 60 - 30), 14], false);
        break;
      case 10:
        g.updateNodeData(nodeIds.map((id) => ({ id, style: spot() })));
        break;
      default:
        g.updateNodeData([id, pick(nodeIds)].map((id) => ({ id, style: spot() })));
    }
    const before = g.scene.partialUpdates;
    await g.draw();
    partial += g.scene.partialUpdates - before;
    reference.setData(g.getData());
    await reference.draw();
    assert.deepEqual(state(g), state(reference), 'step ' + step);
  }
  assert.ok(partial > 200, 'partial updates: ' + partial);
  g.destroy();
  reference.destroy();
});
