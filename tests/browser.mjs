import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { launch, gpuInfo } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
const directory = '.temp/tests-' + (process.env.BROWSER || 'chrome');
await mkdir(directory, { recursive: true });
const browser = await launch();
const server = await serve();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const dpr = Number(process.env.DPR || 1);
const wait = (page, event) => page.waitForFunction(event, undefined, { timeout: 5000 });
async function graph(page, options) {
  await page.evaluate(async (options) => {
    window.g = new GL6.Graph({ container: 'graph', animation: false, ...options });
    await g.render();
    await g.whenReady();
  }, options);
}
/** Number of clearly different color channels in two screenshots. */
function differs(a, b) {
  const [x, y] = [a, b].map((file) => PNG.sync.read(file).data);
  assert.equal(x.length, y.length);
  return x.reduce((sum, v, i) => sum + (Math.abs(v - y[i]) > 24), 0);
}
const click = (page, x, y) => page.mouse.click(40 + x, 30 + y);
async function drag(page, x, y, a, b) {
  await page.mouse.move(x + 40, y + 30);
  await page.mouse.down();
  await page.mouse.move(a + 40, b + 30, { steps: 10 });
  await page.mouse.up();
}
const nodes = [
  { id: 'a', style: { x: 120, y: 130, fill: '#ee3322', size: 44, labelText: '甲' } },
  { id: 'b', style: { x: 360, y: 130, fill: '#3377ee', size: 40 } },
  { id: 'c', style: { x: 500, y: 400 } },
];
const data = { nodes, edges: [{ id: 'ab', source: 'a', target: 'b', style: { endArrow: true } }] };
test('WebGL2 readback, text, primary hit, export formats, incremental upload', async (page) => {
  await graph(page, { data });
  const out = await page.evaluate(async () => {
    const stats = g.getStats(),
      canvas = g.getCanvas();
    const image = new Image();
    image.src = await g.toDataURL({ pixelRatio: 2 });
    await image.decode();
    const out = document.createElement('canvas');
    out.width = image.width;
    out.height = image.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const rgba = Array.from(ctx.getImageData(240, 260, 1, 1).data);
    g.updateNodeData([{ id: 'b', style: { fill: 'purple' } }]);
    await g.draw();
    const partial = g.getStats();
    const url = await g.toDataURL({ mode: 'overall', type: 'image/jpeg', quality: 0.8 });
    return {
      stats,
      partial,
      rgba,
      webgl: !!canvas.getContext('webgl2'),
      width: image.width,
      jpeg: url.substring(0, 20),
      hit: g.pick([240, 130]),
      client: g.getClientByCanvas([120, 130]),
    };
  });
  assert.ok(out.webgl);
  assert.equal(out.width, 1600);
  assert.deepEqual(out.rgba, [238, 51, 34, 255]);
  assert.equal(out.stats.labels, 1);
  assert.equal(out.stats.fullBuilds, out.partial.fullBuilds);
  assert.equal(out.partial.uploadedBytes, 64);
  assert.ok(out.jpeg.startsWith('data:image/jpeg'));
  assert.equal(out.hit.id, 'ab');
  assert.deepEqual(out.client, [160, 160]);
});
test('selection, neighbor activation, drag and canvas zoom', async (page) => {
  await graph(page, {
    data,
    behaviors: [
      'click-select',
      'drag-element',
      'drag-canvas',
      'zoom-canvas',
      { type: 'hover-activate', degree: 1, inactiveState: 'inactive' },
    ],
  });
  await click(page, 120, 130);
  assert.deepEqual(await page.evaluate(() => g.getElementState('b')), ['active']);
  await page.mouse.move(60, 50);
  assert.deepEqual(await page.evaluate(() => g.getElementState('a')), ['selected']);
  await drag(page, 120, 130, 170, 180);
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [170, 180]);
  await drag(page, 30, 30, 70, 70);
  assert.deepEqual(await page.evaluate(() => g.getPosition()), [40, 40]);
  await page.mouse.wheel(0, -100);
  await wait(page, () => g.getZoom() > 1);
  assert.deepEqual(await page.evaluate(() => g.getCanvasByViewport([70, 70]).map(Math.round)), [30, 30]);
});
test('box and lasso selection with distinct modifiers', async (page) => {
  await graph(page, { data, behaviors: ['brush-select', 'lasso-select'] });
  await page.keyboard.down('Shift');
  await drag(page, 50, 50, 395, 160);
  await page.keyboard.up('Shift');
  assert.deepEqual(await page.evaluate(() => g.getElementDataByState('node', 'selected').map((n) => n.id)), [
    'a',
    'b',
  ]);
  await page.keyboard.down('Alt');
  await page.mouse.move(500, 370);
  await page.mouse.down();
  for (const [x, y] of [
    [615, 370],
    [615, 510],
    [490, 505],
    [500, 370],
  ])
    await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  assert.deepEqual(await page.evaluate(() => g.getElementDataByState('node', 'selected').map((n) => n.id)), [
    'c',
  ]);
});
test('ports, create-edge, snapping, escaped gesture', async (page) => {
  const list = nodes.map((n) => ({
    ...n,
    type: 'rect',
    style: {
      ...n.style,
      size: [100, 60],
      ports: [
        { key: 'out', placement: 'right' },
        { key: 'in', placement: 'left' },
      ],
    },
  }));
  await graph(page, {
    data: { nodes: list },
    behaviors: ['create-edge', 'drag-element'],
    plugins: ['snapline'],
  });
  await drag(page, 170, 130, 310, 130);
  const edges = await page.evaluate(() => g.getEdgeData());
  assert.equal(edges.length, 1);
  assert.equal(edges[0].style.sourcePort, 'out');
  assert.equal(edges[0].style.targetPort, 'in');
  await drag(page, 500, 400, 480, 132);
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('c')), [480, 130]);
  await page.mouse.move(160, 160);
  await page.mouse.down();
  await page.mouse.move(200, 300);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [120, 130]);
});
test('20 mount, resize, reuse and destroy cycles', async (page) => {
  assert.equal(
    await page.evaluate(async (data) => {
      for (let i = 0; i < 20; i++) {
        const graph = new GL6.Graph({ container: 'graph', data, autoResize: true });
        await graph.render();
        graph.resize(640, 400);
        await graph.clear();
        graph.setData(data);
        await graph.render();
        graph.destroy();
      }
      return document.querySelectorAll('.gl6-root').length;
    }, data),
    0,
  );
});
test('WebGL context loss and recovery retain viewport and states', async (page) => {
  await graph(page, { data });
  const supported = await page.evaluate(async () => {
    await g.setElementState('b', 'selected');
    await g.zoomTo(1.25);
    const ext = g.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
    if (!ext) return false;
    g.on('contextlost', () => {
      setTimeout(() => ext.restoreContext(), 100);
    });
    g.on('contextrestored', () => (window.restored = true));
    ext.loseContext();
    return true;
  });
  if (!supported) throw Error('WEBGL_lose_context unavailable');
  await wait(page, () => window.restored);
  assert.deepEqual(
    await page.evaluate(() => [
      g.getZoom(),
      g.getElementState('b'),
      g.pick(g.getViewportByCanvas([360, 130])).id,
    ]),
    [1.25, ['selected'], 'b'],
  );
});

test('all layout workers, cancellation and main-thread fallback', async (page) => {
  await graph(page, { data: { nodes, edges: [...data.edges, { source: 'a', target: 'c' }] } });
  const results = await page.evaluate(async () => {
    const outputs = [];
    const types =
      'grid circular concentric force d3-force radial dagre antv-dagre fruchterman mds compact-box indented mindmap dendrogram snake fishbone random force-atlas2 combo-combined'.split(
        ' ',
      );
    let workers = 0,
      ticks = 0;
    g.on('beforestagelayout', (e) => {
      if (e.data.worker) workers++;
    });
    for (const type of types) {
      await g.layout({
        type,
        iterations: 8,
        onTick() {
          ticks++;
        },
      });
      outputs.push(g.getNodeData().every((d) => Number.isFinite(d.style.x) && Number.isFinite(d.style.y)));
    }
    const old = g.getElementPosition('a');
    const job = g.layout({ type: 'force', iterations: 100000 });
    g.stopLayout();
    await job;
    const preserved = JSON.stringify(old) === JSON.stringify(g.getElementPosition('a'));
    await g.layout({ type: 'circular', enableWorker: false });
    // G6 callbacks cannot be cloned into a worker, so such stages run on the main thread.
    let callback = 0;
    await g.layout({ type: 'mindmap', direction: 'H', getSide: () => (callback++, 'left') });
    const left = g.getElementPosition('b')[0] < g.getElementPosition('a')[0];
    return { outputs, workers, preserved, ticks, callback, left };
  });
  assert.ok(results.callback > 0);
  assert.ok(results.left);
  assert.equal(results.workers, 20);
  assert.ok(results.ticks > 0);
  assert.equal(results.outputs.length, 19);
  assert.ok(results.outputs.every(Boolean));
  assert.equal(results.preserved, true);
});

test('layout Worker measures visible combo bounds with nested groups and missing positions', async (page) => {
  const grouped = {
    combos: [{ id: 'root' }, { id: 'a', combo: 'root' }, { id: 'b', combo: 'root' }, { id: 'outer' }],
    nodes: Array.from({ length: 18 }, (_, i) => ({
      id: 'item' + i,
      combo: ['a', 'b', 'outer'][i % 3],
      style: { size: [80 + i, 30] },
    })),
    edges: [
      { source: 'item0', target: 'item2' },
      { source: 'item2', target: 'item3' },
    ],
  };
  await graph(page, { data: grouped, node: { type: 'rect' } });
  const result = await page.evaluate(async () => {
    const layout = { type: 'combo-combined', innerLayout: { type: 'grid', cols: 2 } };
    let workers = 0;
    g.on('beforestagelayout', (e) => {
      if (e.data.worker) workers++;
    });
    await g.layout(layout);
    const positions = () => g.getNodeData().map((n) => g.getElementPosition(n.id));
    const original = positions();
    const groups = ['root', 'a', 'b', 'outer'].map((id) => g.getElementRenderBounds(id));
    await g.collapseElement('root', false);
    await g.layout(layout);
    const folded = g.getStats().nodes;
    await g.expandElement('root', false);
    await g.layout({ ...layout, enableWorker: false });
    await g.fitView();
    const hit = g.pick(g.getViewportByCanvas(g.getElementPosition('item0')));
    return { workers, folded, groups, original, after: positions(), hit: hit?.id };
  });
  const [parent, a, b, other] = result.groups;
  assert.ok(parent.minX < a.minX && parent.maxX > b.maxX);
  assert.ok(a.maxX < b.minX || a.maxY < b.minY);
  assert.ok(
    parent.maxX < other.minX ||
      parent.minX > other.maxX ||
      parent.maxY < other.minY ||
      parent.minY > other.maxY,
  );
  assert.equal(result.workers, 2);
  assert.equal(result.folded, 6);
  assert.equal(result.hit, 'item0');
  assert.deepEqual(result.after, result.original);
});

test('brush filtering includes Combo and enclosed edges, scroll axis and alignment hints', async (page) => {
  await graph(page, {
    data: {
      nodes: [
        { id: 'a', combo: 'ab', style: { x: 120, y: 130 } },
        { id: 'b', combo: 'ab', style: { x: 300, y: 130 } },
        nodes[2],
      ],
      combos: [{ id: 'ab' }],
      edges: [
        { id: 'line', source: 'a', target: 'b' },
        { id: 'other', source: 'b', target: 'c' },
      ],
    },
    behaviors: [
      { type: 'brush-select', trigger: 'drag', enableElements: ['combo', 'edge'] },
      { type: 'scroll-canvas', direction: 'y' },
    ],
  });
  await drag(page, 34, 52, 390, 207);
  assert.deepEqual(
    await page.evaluate(() =>
      ['a', 'b', 'ab', 'line', 'other'].map((id) => g.getElementState(id).includes('selected')),
    ),
    [false, false, true, true, false],
  );
  const moved = await page.evaluate(() => {
    const canvas = g.getCanvas(),
      p = g.getPosition();
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: 165,
        clientY: 115,
        deltaX: 30,
        deltaY: 80,
      }),
    );
    return g.getPosition().map((n, i) => n - p[i]);
  });
  assert.deepEqual(moved, [0, -80]);
  await page.evaluate(async () => {
    await g.translateTo([0, 0], false);
    g.setBehaviors(['drag-element']);
    g.setPlugins([{ type: 'snapline', key: 'guides', autoSnap: false, tolerance: 10 }]);
    await g.draw();
  });
  await drag(page, 120, 130, 296, 240);
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [296, 240]);
  await page.evaluate(() => g.updatePlugin({ key: 'guides', autoSnap: true }));
  await drag(page, 296, 240, 294, 180);
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [300, 180]);
});

test('plugin lifecycle, legend, timebar and independent filters', async (page) => {
  const config = {
    data: {
      nodes: nodes.map((n, i) => ({ ...n, data: { category: i === 0 ? 'red' : 'blue', time: i + 1 } })),
      edges: data.edges,
    },
    plugins: [
      'tooltip',
      'contextmenu',
      'legend',
      'minimap',
      'toolbar',
      'timebar',
      'fullscreen',
      'grid-line',
      'background',
      'watermark',
      'title',
    ],
  };
  await graph(page, config);
  await page.mouse.move(160, 160);
  assert.equal(await page.locator('.gl6-tooltip').innerText(), '甲');
  await page.mouse.click(160, 160, { button: 'right' });
  assert.equal(await page.locator('.gl6-contextmenu button').count(), 2);
  await page.mouse.click(260, 310);
  await page.locator('.gl6-toolbar [data-action="zoom-in"]').click();
  assert.equal(await page.evaluate(() => g.getZoom()), 1.2);
  await page.locator('.gl6-legend button').first().click();
  assert.equal(await page.evaluate(() => g.getElementVisibility('ab')), 'hidden');
  await page.evaluate(async () => {
    await g.getPluginInstance('timebar').filter([1, 2]);
    await g.hideElement('b');
    await g.getPluginInstance('legend').toggle('red');
  });
  assert.deepEqual(await page.evaluate(() => ['a', 'b', 'c'].map((id) => g.getElementVisibility(id))), [
    'visible',
    'hidden',
    'hidden',
  ]);
  await page.locator('.gl6-minimap canvas').click({ position: { x: 40, y: 30 } });
  await page.evaluate(async () => {
    g.setPlugins([]);
    await g.draw();
  });
  assert.deepEqual(await page.evaluate(() => ['a', 'b', 'c'].map((id) => g.getElementVisibility(id))), [
    'visible',
    'hidden',
    'visible',
  ]);
  assert.equal(await page.locator('.gl6-root > div').count(), 0);
});
test('drag history groups edits and supports keyboard undo', async (page) => {
  await graph(page, { data, behaviors: ['drag-element'], plugins: ['history', 'snapline'] });
  await drag(page, 120, 130, 240, 250);
  assert.equal(await page.evaluate(() => g.getPluginInstance('history').getUndoStack().length), 1);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [120, 130]);
  await page.keyboard.press('Control+Shift+z');
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [240, 250]);
});
test('analysis layers and distortion restore the underlying graph', async (page) => {
  await graph(page, {
    data,
    plugins: [
      { type: 'hull', members: ['a', 'b'] },
      { type: 'bubble-sets', members: ['a', 'c'] },
      'fisheye',
      'edge-filter-lens',
      'edge-bundling',
    ],
  });
  await page.mouse.move(185, 160);
  assert.ok(await page.evaluate(() => g.getElementPosition('a')[0] < 120));
  assert.deepEqual(await page.evaluate(() => g.getNodeData('a').style.x), 120);
  await page.evaluate(() => g.getPluginInstance('hull').addMember('c'));
  assert.equal(await page.evaluate(() => g.getPluginInstance('hull').getMembers().length), 3);
  await page.mouse.move(970, 710);
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [120, 130]);
  assert.ok(await page.evaluate(async () => (await g.toDataURL()).length > 3000));
});
test('combo collapse, link endpoint restoration and custom node actions', async (page) => {
  await page.evaluate(() => {
    GL6.register('node', 'custom', (d) => ({
      type: 'rect',
      style: { size: [100, 60] },
      parts: [
        { type: 'rect', key: 'expand', x: 28, y: 0, width: 24, height: 24, fill: 'red' },
        { type: 'text', text: d.id, x: -15, y: 0 },
      ],
    }));
  });
  await graph(page, {
    data: {
      nodes: [{ ...nodes[0], combo: 'g', type: 'custom' }, { ...nodes[1], combo: 'g' }, nodes[2]],
      combos: [{ id: 'g' }],
      edges: [...data.edges, { source: 'a', target: 'c' }],
    },
    behaviors: ['collapse-expand'],
  });
  assert.equal(await page.evaluate(() => g.pick([148, 130]).part), 'expand');
  await page.mouse.dblclick(280, 130);
  assert.equal(await page.evaluate(() => g.getElementVisibility('ab')), 'hidden');
  assert.equal(await page.evaluate(() => g.getElementVisibility('a-c')), 'visible');
  await page.evaluate(() => g.expandElement('g'));
  assert.equal(await page.evaluate(() => g.getEdgeData('a-c').source), 'a');
});

test('export releases stale images, supports concurrent and 20 repeated exports', async (page) => {
  await graph(page, {
    width: 240,
    height: 180,
    data: { nodes: [{ id: 'bad', style: { x: 64, y: 64, iconSrc: 'data:image/png;base64,AAAA' } }] },
  });
  assert.match(await page.evaluate(() => g.toDataURL().catch((e) => e.message)), /Images unavailable/);
  const result = await page.evaluate(async () => {
    g.setData({
      nodes: [{ id: 'n', style: { x: 100, y: 40, labelText: '新图', size: 30, fill: '#0055ee' } }],
    });
    await g.draw();
    const first = await Promise.all([
      g.toDataURL({ mode: 'overall', pixelRatio: 1 }),
      g.toDataURL({ pixelRatio: 2 }),
    ]);
    const sizes = [];
    for (const src of first) {
      const i = new Image();
      i.src = src;
      await i.decode();
      sizes.push(i.width);
    }
    let count = 0;
    for (let i = 0; i < 20; i++)
      if ((await g.toDataURL({ pixelRatio: 1 })).startsWith('data:image/png')) count++;
    await g.translateElementBy('n', [2000, 0]);
    const img = new Image();
    img.src = await g.toDataURL({ mode: 'overall', pixelRatio: 1 });
    await img.decode();
    return {
      sizes,
      count,
      width: img.width,
      lost: g.getCanvas().getContext('webgl2').isContextLost(),
      labels: g.getStats().labels,
    };
  });
  assert.equal(result.count, 20);
  assert.equal(result.lost, false);
  assert.equal(result.width, result.sizes[0]);
  assert.equal(result.sizes[1], 480);
  assert.equal(result.labels, 1);
});
test('hover state queries agree, changing behavior clears hover, click can remove its target', async (page) => {
  await graph(page, { data, behaviors: ['click-select', 'hover-activate'] });
  await page.mouse.move(160, 160);
  assert.deepEqual(await page.evaluate(() => g.getElementDataByState('node', 'active').map((d) => d.id)), [
    'a',
  ]);
  await page.evaluate(async () => {
    g.setBehaviors(['click-select']);
    await g.draw();
    g.on('node:click', (e) => {
      g.removeNodeData([e.target.id]);
      void g.draw();
    });
  });
  assert.deepEqual(await page.evaluate(() => g.getElementState('a')), []);
  await click(page, 120, 130);
  assert.equal(await page.evaluate(() => g.hasNode('a')), false);
});

test('eight named animations, state interpolation, cancellation and single-step history', async (page) => {
  await graph(page, {
    data: {
      nodes: [{ ...nodes[0], children: ['b'] }, { ...nodes[1], combo: 'c1' }, nodes[2]],
      edges: data.edges,
      combos: [{ id: 'c1' }],
    },
    plugins: ['history'],
    node: { state: { selected: { fill: '#123456' } } },
  });
  const result = await page.evaluate(async () => {
    const log = [],
      opts = { duration: 68, easing: 'linear' };
    const history = g.getPluginInstance('history');
    const frames = [];
    g.on('beforeanimate', (e) => log.push('+' + e.data.animation));
    g.on('afteranimate', (e) => log.push('-' + e.data.animation));
    g.on('animationframe', (e) => {
      const { animation, fraction } = e.data;
      if (animation === 'translate')
        frames.push([fraction, g.getElementPosition('a')[0], g.getNodeData('a').style.x]);
      if (animation === 'path-out') frames.push(['path', g.getElementRenderStyle('ab').pathFraction]);
    });
    await g.animateElement('a', 'translate', { ...opts, offset: [30, 0] });
    const commands = history.getUndoStack().length;
    await g.undo();
    const restored = g.getElementPosition('a');
    await g.setElementState('a', 'selected', opts);
    const selected = g.getElementRenderStyle('a').fill;
    await g.animateElement('ab', 'path-out', opts);
    const hidden = g.getElementVisibility('ab');
    await g.animateElement('ab', 'path-in', opts);
    await g.animateElement('c', 'fade', { ...opts, direction: 'out' });
    const faded = g.getElementVisibility('c');
    await g.animateElement('c', 'fade', opts);
    await g.animateElement('a', 'node-collapse', opts);
    const collapsed = g.getElementVisibility('b');
    await g.animateElement('a', 'node-expand', opts);
    await g.animateElement('c1', 'combo-collapse', opts);
    const grouped = g.getElementVisibility('b');
    await g.animateElement('c1', 'combo-expand', opts);
    const visible = g.getElementVisibility('b');
    const pending = g.translateElementTo('a', [90, 90], { duration: 500 });
    g.setData({ nodes: [{ id: 'a', style: { x: 9, y: 1 } }] });
    await pending;
    await g.draw();
    return {
      log,
      frames,
      commands,
      restored,
      selected,
      hidden,
      faded,
      collapsed,
      grouped,
      visible,
      end: g.getElementPosition('a'),
    };
  });
  assert.equal(result.commands, 1);
  assert.deepEqual(result.restored, [120, 130]);
  assert.equal(result.selected, '#123456');
  assert.ok(result.frames.some(([t, x, d]) => t === 1 && x === 150 && d === 120));
  assert.ok(result.frames.some(([t, x]) => t === 'path' && x === 0));
  for (const key of ['hidden', 'faded', 'collapsed', 'grouped']) assert.equal(result[key], 'hidden');
  assert.equal(result.visible, 'visible');
  assert.deepEqual(result.end, [9, 1]);
  assert.deepEqual(
    result.log.filter((x) => x.startsWith('+')).map((x) => x.slice(1)),
    result.log.filter((x) => x.startsWith('-')).map((x) => x.slice(1)),
  );
});
test('initial reveal, animated visibility and stopAnimation', async (page) => {
  await graph(page, { data, animation: { duration: 50 } });
  assert.deepEqual(
    await page.evaluate(async () => {
      const pending = g.hideElement('a', { duration: 900 });
      g.stopAnimation();
      await pending;
      const before = g.getElementVisibility('a');
      await g.setElementVisibility({ a: 'hidden' });
      return [before, g.getElementVisibility('a')];
    }),
    ['visible', 'hidden'],
  );
});

test('bounded DOM nodes and parts, safe text, interactive content, clipping and explicit export', async (page) => {
  await page.evaluate(async () => {
    const input = document.createElement('input');
    input.value = '编辑';
    window.g = new GL6.Graph({
      container: 'graph',
      maxDOMNodes: 2,
      data: {
        nodes: [
          { id: 'html', type: 'html', style: { x: 110, y: 100, innerHTML: '<b>纯文本</b>' } },
          {
            id: 'card',
            type: 'rect',
            style: {
              x: 400,
              y: 100,
              size: [200, 90],
              parts: [
                { type: 'html', key: 'edit', width: 170, height: 40, interactive: true, innerHTML: input },
              ],
            },
          },
          { id: 'far', type: 'html', style: { x: 1600, y: 100, innerHTML: '远端' } },
        ],
      },
    });
    await g.render();
  });
  assert.equal(await page.locator('.gl6-html').count(), 2);
  assert.equal(await page.locator('.gl6-html b').count(), 0);
  assert.equal(await page.evaluate(() => g.getElementDOM('html').textContent), '<b>纯文本</b>');
  await page.locator('.gl6-html input').fill('修改');
  await page.evaluate(() => g.zoomBy(1.25, false, [400, 100]));
  assert.equal(await page.locator('.gl6-html input').inputValue(), '修改');
  assert.match(await page.evaluate(() => g.toDataURL().catch((e) => e.message)), /DOM content/);
  assert.ok(await page.evaluate(async () => (await g.toDataURL({ html: 'omit' })).length > 500));
  await page.evaluate(() => g.focusElement('far', false));
  assert.equal(await page.locator('.gl6-html').count(), 1);
  assert.equal(await page.locator('.gl6-html').textContent(), '远端');
  await page.evaluate(async () => {
    g.setOptions({ allowHTML: true });
    await g.focusElement('html', false);
  });
  assert.equal(await page.locator('.gl6-html b').count(), 1);
  await page.evaluate(() => g.destroy());
  assert.equal(await page.locator('.gl6-html').count(), 0);
});

test('large coordinates preserve nodes, text and curved edges below float32 resolution', async (page) => {
  const high = 1e10;
  await graph(page, {
    data: {
      nodes: [
        {
          id: 'a',
          style: { x: high + 0.125, y: -high + 0.25, size: 14, fill: '#ff0000', labelText: '远端' },
        },
        { id: 'b', style: { x: high + 25.125, y: -high + 0.25, size: 14, fill: '#0000ff' } },
      ],
      edges: [
        {
          source: 'a',
          target: 'b',
          type: 'quadratic',
          style: { lineWidth: 1, curveOffset: 8, stroke: '#00cc00' },
        },
      ],
    },
  });
  const result = await page.evaluate(async () => {
    await g.focusElement('a');
    await g.zoomTo(3);
    const image = new Image();
    image.src = await g.toDataURL({ pixelRatio: 1 });
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const color = (x) => Array.from(ctx.getImageData(x, 300, 1, 1).data);
    const pixel = ctx.getImageData(414, 300, 49, 40).data;
    let green = 0;
    for (let i = 0; i < pixel.length; i += 4)
      if (pixel[i + 1] > pixel[i] + 40 && pixel[i + 1] > pixel[i + 2] + 40) green++;
    return [color(400), color(475), g.pick([475, 300]).id, green];
  });
  assert.deepEqual(result.slice(0, 3), [[255, 0, 0, 255], [0, 0, 255, 255], 'b']);
  assert.ok(result[3] > 10);
});
test('sparse GPU updates, clean idle frame, empty scene releases instance buffers', async (page) => {
  const stats = await page.evaluate(async () => {
    const nodes = Array.from({ length: 2000 }, (_, i) => ({
      id: String(i),
      style: { x: (i % 50) * 15, y: Math.floor(i / 50) * 15, size: 6 },
    }));
    window.g = new GL6.Graph({ container: 'graph', data: { nodes } });
    await g.render();
    g.updateNodeData([
      { id: '0', style: { fill: 'red' } },
      { id: '1999', style: { fill: 'blue' } },
    ]);
    await g.draw();
    const partial = g.getStats();
    await g.draw();
    const idle = g.getStats();
    await g.clear();
    return [partial.uploadedBytes, idle.uploadedBytes, g.getStats().bufferBytes, g.getStats().textureBytes];
  });
  assert.deepEqual(stats, [128, 0, 0, 0]);
});

test('drag out of expanding combo and into another, drop events and undo', async (page) => {
  await graph(page, {
    data: {
      nodes: [{ ...nodes[0], combo: 'A' }, { ...nodes[1], combo: 'B' }, nodes[2]],
      combos: [{ id: 'A' }, { id: 'B' }],
    },
    behaviors: [{ type: 'drag-element', dropEffect: 'move' }],
    plugins: ['history'],
  });
  await page.evaluate(() => {
    window.events = [];
    g.on('combo:dragenter', (e) => events.push(['enter', e.target.id]));
    g.on('combo:drop', (e) => events.push(['drop', e.target.id, e.source.id]));
  });
  await drag(page, 120, 130, 224, 290);
  assert.equal(await page.evaluate(() => g.getNodeData('a').combo), null);
  await drag(page, 224, 290, 354, 132);
  assert.equal(await page.evaluate(() => g.getNodeData('a').combo), 'B');
  assert.deepEqual(await page.evaluate(() => events.slice(-2)), [
    ['enter', 'B'],
    ['drop', 'B', 'a'],
  ]);
  await page.evaluate(() => g.undo());
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [224, 290]);
  await page.evaluate(() => g.undo());
  assert.equal(await page.evaluate(() => g.getNodeData('a').combo), 'A');
});
test('changing data during a captured gesture invalidates the original target', async (page) => {
  await graph(page, { data, behaviors: ['drag-element'] });
  await page.mouse.move(160, 160);
  await page.mouse.down();
  await page.mouse.move(180, 170, { steps: 4 });
  await page.evaluate(async () => {
    g.setData({ nodes: [{ id: 'a', style: { x: 20, y: 21 } }] });
    await g.draw();
  });
  await page.mouse.move(260, 230, { steps: 3 });
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => g.getElementPosition('a')), [20, 21]);
});

test('opt-in navigation preview omits links only in motion and restores hit testing', async (page) => {
  await graph(page, { data, behaviors: [{ type: 'optimize-viewport-transform', debounce: 50 }] });
  assert.equal(await page.evaluate(() => g.getStats().renderedEdges), 1);
  const during = await page.evaluate(async () => {
    await g.translateBy([2, 1]);
    return [g.getStats().renderedEdges, g.getStats().labels, !!g.pick([242, 131])];
  });
  assert.deepEqual(during, [0, 0, false]);
  await wait(page, () => g.getStats().renderedEdges === 1);
  assert.deepEqual(await page.evaluate(() => [g.getStats().labels, g.pick([242, 131]).id]), [1, 'ab']);
});

test('gradient stops, local SVG clips, nested parts and custom hit areas', async (page) => {
  await page.evaluate(() => {
    GL6.register('node', 'hit-sample', () => ({
      type: 'rect',
      hitTest: ([x]) => (x < 0 ? false : 'accept'),
    }));
  });
  await graph(page, {
    data: {
      nodes: [
        {
          id: 'g',
          type: 'rect',
          style: {
            x: 100,
            y: 100,
            size: [120, 72],
            fill: 'linear-gradient(90deg, #ff0000 0%, #0000ff 100%)',
            clipPath: 'M-10 -10H10V10H-10Z',
            parts: [
              {
                type: 'group',
                x: 5,
                children: [{ type: 'circle', key: 'tip', x: -5, r: 24, fill: '#00ff00' }],
              },
            ],
          },
        },
        {
          id: 'r',
          type: 'circle',
          style: { x: 300, y: 100, size: 80, fill: 'radial-gradient(circle at 50% 50%, #ff0000, #0000ff)' },
        },
        { id: 'custom', type: 'hit-sample', style: { x: 450, y: 110, size: 40 } },
      ],
    },
  });
  const values = await page.evaluate(async () => {
    const img = new Image();
    img.src = await g.toDataURL({ pixelRatio: 1 });
    await img.decode();
    const output = document.createElement('canvas');
    output.width = 800;
    output.height = 600;
    const ctx = output.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return {
      colors: [55, 100, 119, 145, 300, 337].map((x) => [...ctx.getImageData(x, 100, 1, 1).data]),
      hit: g.pick([100, 100]).part,
      skip: !g.pick([440, 110]),
      accept: g.pick([456, 110]).part,
    };
  });
  const [l, c, clip, r, center, outer] = values.colors;
  assert.ok(l[0] > 200 && r[2] > 200 && center[0] > 200 && outer[2] > 200);
  assert.ok(c[1] > 240 && clip[1] < 10);
  assert.equal(values.hit, 'tip');
  assert.equal(values.skip, true);
  assert.equal(values.accept, 'accept');
});

test('delayed font and image loading, background lifetime and reusable avatar atlas', async (page) => {
  let requests = 0;
  await page.route('**/late-font.woff2', async (route) => {
    await new Promise((ok) => setTimeout(ok, 100));
    await route.fulfill({
      path: 'node_modules/@fontsource/roboto/files/roboto-latin-400-normal.woff2',
      contentType: 'font/woff2',
    });
  });
  await page.route('**/avatar.svg', async (route) => {
    requests++;
    await new Promise((ok) => setTimeout(ok, 140));
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg width="28" height="28" xmlns="http://www.w3.org/2000/svg"><rect width="28" height="28" fill="#16a085"/></svg>',
    });
  });
  const values = await page.evaluate(async () => {
    const font = new FontFace('GL6-Test', 'url(/late-font.woff2)');
    document.fonts.add(font);
    const pending = font.load();
    window.g = new GL6.Graph({
      container: 'graph',
      data: {
        nodes: [
          {
            id: 'a',
            type: 'image',
            style: {
              x: 80,
              y: 70,
              size: 60,
              src: '/avatar.svg',
              labelText: 'WWW iii',
              labelFontFamily: 'GL6-Test, monospace',
              labelFontSize: 18,
            },
          },
        ],
      },
      plugins: [{ type: 'watermark', image: '/avatar.svg', opacity: 0.05 }],
    });
    await g.render();
    const before = font.status;
    await g.whenReady();
    const ready = font.status;
    await pending;
    const image = new Image();
    image.src = await g.toDataURL({ pixelRatio: 1 });
    await image.decode();
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const count = g.getStats().renderedFrames;
    await new Promise((ok) => setTimeout(ok, 175));
    return {
      before,
      ready,
      rgba: [...ctx.getImageData(80, 70, 1, 1).data],
      tail: g.getStats().renderedFrames - count,
    };
  });
  assert.equal(values.ready, 'loaded');
  assert.ok(values.tail <= 1);
  assert.equal(requests, 1);
  // Software rasterizers (Mesa llvmpipe) can round the composited colour one step differently.
  assert.ok(
    values.rgba.every((v, i) => Math.abs(v - [22, 160, 133, 255][i]) <= 1),
    'Unexpected avatar colour ' + values.rgba,
  );
});
test('cross-screen edges, tile seams, size guard and PNG coordinate fidelity', async (page) => {
  await graph(page, {
    data: {
      nodes: [
        { id: 'l', style: { x: -300, y: 100, size: 30 } },
        { id: 'r', style: { x: 4700, y: 100, size: 30 } },
      ],
      edges: [{ source: 'l', target: 'r', style: { stroke: '#990066', lineWidth: 8 } }],
    },
  });
  const values = await page.evaluate(async () => {
    const hit = g.pick([410, 100]);
    const image = new Image();
    image.src = await g.toDataURL({ mode: 'overall', pixelRatio: 1, padding: 5 });
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const row = [4094, 4095, 4096, 4097, 4700].map((x) => [...ctx.getImageData(x, 20, 1, 1).data]);
    const tooBig = await g.toDataURL({ mode: 'full', maxPixels: 4000 }).catch((e) => e.message);
    return { id: hit?.id, width: image.width, row, tooBig };
  });
  assert.equal(values.id, 'l-r');
  assert.equal(values.width, 5040);
  for (const rgb of values.row) assert.deepEqual(rgb, [153, 0, 102, 255]);
  assert.match(values.tooBig, /too large/);
});
test('two-contact pointer gestures keep their anchor and cancellation resets the gesture', async (page) => {
  await graph(page, { data, behaviors: ['zoom-canvas'] });
  const result = await page.evaluate(() => {
    const canvas = g.getCanvas();
    let pinch = 0;
    g.on('pinch', () => pinch++);
    const point = (type, pointerId, x) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          pointerType: 'touch',
          clientX: x + 40,
          clientY: 230,
          bubbles: true,
          button: 0,
        }),
      );
    point('pointerdown', 1, 200);
    point('pointerdown', 2, 400);
    point('pointermove', 1, 100);
    point('pointermove', 2, 500);
    point('pointercancel', 1, 100);
    point('pointermove', 2, 700);
    return { zoom: g.getZoom(), anchor: g.getViewportByCanvas([300, 200]), pinch };
  });
  assert.equal(result.pinch, 2);
  assert.ok(Math.abs(result.zoom - 2) < 1e-5);
  assert.deepEqual(result.anchor, [300, 200]);
});
test('empty render, missing WebGL2, context menus and minimap navigation', async (page) => {
  await graph(page, { data: {}, plugins: ['contextmenu', 'minimap', 'toolbar', 'tooltip'] });
  assert.equal(await page.evaluate(() => g.getStats().nodes), 0);
  await page.evaluate(async (data) => {
    g.setData(data);
    await g.draw();
  }, data);
  await page.mouse.click(160, 160, { button: 'right' });
  await page.locator('.gl6-contextmenu button').last().click();
  assert.equal(await page.evaluate(() => g.getElementVisibility('a')), 'hidden');
  await page.locator('.gl6-toolbar button').first().click();
  assert.equal(await page.evaluate(() => g.getZoom()), 1.2);
  const previous = await page.evaluate(() => g.getPosition());
  await page.locator('.gl6-minimap canvas').click({ position: { x: 45, y: 27 } });
  assert.notDeepEqual(await page.evaluate(() => g.getPosition()), previous);
  const unavailable = await page.evaluate(async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const native = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : native.call(this, type, ...args);
    };
    const probe = new GL6.Graph({ container: host });
    try {
      return await probe.render().catch((e) => e.message);
    } finally {
      probe.destroy();
      HTMLCanvasElement.prototype.getContext = native;
      host.remove();
    }
  });
  assert.match(unavailable, /WebGL2 unavailable/);
});
test('new labels follow moved endpoints and wide ports are both drawn and pickable', async (page) => {
  await graph(page, {
    data: {
      nodes: [
        { id: 'a', style: { x: 120, y: 130, size: 48 } },
        { id: 'b', style: { x: 360, y: 130, size: 48 } },
      ],
      edges: [{ source: 'a', target: 'b' }],
    },
  });
  const result = await page.evaluate(async () => {
    g.updateEdgeData([
      {
        id: 'a-b',
        style: {
          labelText: '动态',
          labelBackground: true,
          labelFill: '#ff00ff',
          labelBackgroundFill: '#ff00ff',
        },
      },
    ]);
    await g.draw();
    g.updateNodeData([
      { id: 'a', style: { ports: [{ key: 'size', r: 18, fill: '#ff0000', placement: 'top' }] } },
    ]);
    await g.draw();
    await g.translateElementTo('b', [360, 310]);
    const gl = g.getCanvas().getContext('webgl2');
    const rgb = (x, y) => {
      const pixels = new Uint8Array(4);
      gl.readPixels(
        x * devicePixelRatio,
        gl.drawingBufferHeight - y * devicePixelRatio - 1,
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      return [...pixels].slice(0, 3);
    };
    return { moved: rgb(240, 220), old: rgb(240, 130), port: rgb(120, 92), key: g.pick([120, 92])?.port };
  });
  assert.deepEqual(result, { moved: [255, 0, 255], old: [255, 255, 255], port: [255, 0, 0], key: 'size' });
});
test('badge text is centered on its background after icon drawing restores the context', async (page) => {
  await graph(page, {
    data: {
      nodes: [
        {
          id: 'badge',
          style: {
            x: 200,
            y: 200,
            size: 80,
            iconText: 'A',
            badges: [
              { text: '8', fontSize: 18, placement: 'right-top', backgroundFill: '#000000', fill: '#ffffff' },
            ],
          },
        },
      ],
    },
  });
  const midpoint = await page.evaluate(async () => {
    await g.draw();
    const gl = g.getCanvas().getContext('webgl2'),
      scale = devicePixelRatio;
    const side = 20 * scale,
      pixel = new Uint8Array(side * side * 4);
    gl.readPixels(
      230 * scale,
      gl.drawingBufferHeight - 170 * scale,
      side,
      side,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixel,
    );
    let x = 0,
      y = 0,
      n = 0;
    for (let i = 0; i < side * side; i++) {
      const dx = ((i % side) + 0.5) / scale - 10,
        dy = (Math.floor(i / side) + 0.5) / scale - 10;
      if (pixel[i * 4 + 1] > 150 && Math.hypot(dx, dy) < 9.5) {
        x += dx;
        y += dy;
        n++;
      }
    }
    return [n, x / n, y / n];
  });
  assert.ok(midpoint[0] > 8);
  assert.ok(Math.abs(midpoint[1]) < 2 && Math.abs(midpoint[2]) < 3, midpoint.join(','));
});

test('scroll versus zoom modifiers, double-click focus, and click-to-connect callbacks', async (page) => {
  await graph(page, {
    data,
    behaviors: [
      'scroll-canvas',
      'zoom-canvas',
      { type: 'focus-element', trigger: 'dblclick', animation: false },
    ],
  });
  const wheel = await page.evaluate(() => {
    const canvas = g.getCanvas();
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        clientX: 250,
        clientY: 200,
        deltaX: 16,
        deltaY: 48,
        bubbles: true,
        cancelable: true,
      }),
    );
    const scrolled = [g.getPosition(), g.getZoom()];
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        clientX: 250,
        clientY: 200,
        deltaY: -48,
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    return [scrolled, g.getZoom()];
  });
  assert.deepEqual(wheel[0], [[-16, -48], 1]);
  assert.ok(wheel[1] > 1);
  const input = await page.evaluate(() => g.getClientByCanvas(g.getElementPosition('a')));
  await page.mouse.dblclick(...input);
  assert.deepEqual(
    await page.evaluate(() => g.getViewportByCanvas(g.getElementPosition('a')).map(Math.round)),
    [400, 300],
  );
  await page.evaluate(async () => {
    await g.zoomTo(1, false);
    await g.translateTo([0, 0], false);
    window.finishes = [];
    g.setBehaviors([
      {
        type: 'create-edge',
        trigger: 'click',
        onCreate: (e) =>
          e.target === 'b' ? false : { ...e, id: 'added-by-user', style: { endArrow: true } },
        onFinish: (e) => finishes.push(e.id),
      },
    ]);
    await g.draw();
  });
  await click(page, 120, 130);
  await click(page, 360, 130);
  assert.equal(await page.evaluate(() => g.getEdgeData().length), 1);
  await click(page, 120, 130);
  await click(page, 500, 400);
  assert.deepEqual(await page.evaluate(() => [...finishes, g.getEdgeData('added-by-user').target]), [
    'added-by-user',
    'c',
  ]);
});
test('label conflict resolution, selection priority, atlas overflow and export recovery', async (page) => {
  const list = Array.from({ length: 2 }, (_, i) => ({
    id: 'n' + i,
    style: { x: 100, y: 100, labelText: '同位置' + i },
  }));
  await graph(page, { data: { nodes: list }, behaviors: ['auto-adapt-label'] });
  assert.equal(await page.evaluate(() => g.getStats().labels), 1);
  await page.evaluate(async () => {
    g.setOptions({ labelBudget: 0 });
    await g.draw();
  });
  assert.equal(await page.evaluate(() => g.getStats().labels), 0);
  await page.evaluate(() => g.setElementState('n1', 'selected'));
  assert.equal(await page.evaluate(() => g.getStats().labels), 1);
  const result = await page.evaluate(async () => {
    g.setOptions({ behaviors: [], labelBudget: 200, atlasSize: 256, maxAtlasPages: 1 });
    g.setData({
      nodes: Array.from({ length: 100 }, (_, i) => ({
        id: 'p' + i,
        style: { x: 45 + (i % 10) * 72, y: 36 + Math.floor(i / 10) * 53, labelText: '图集测试' + i },
      })),
    });
    await g.draw();
    const skipped = g.getStats().droppedSprites;
    const warning = await g.toDataURL().catch((e) => e.message);
    g.setOptions({ atlasSize: 2048 });
    await g.draw();
    const full = g.getStats();
    const mime = document.createElement('canvas').toDataURL('image/webp').split(';')[0];
    const url = await g.toDataURL({ type: 'image/webp', pixelRatio: 1 });
    const image = new Image();
    image.src = url;
    await image.decode();
    return { skipped, warning, full, mime, output: url.split(';')[0], width: image.width };
  });
  assert.ok(result.skipped > 0);
  assert.match(result.warning, /Atlas capacity/);
  assert.equal(result.full.droppedSprites, 0);
  assert.equal(result.full.labels, 100);
  assert.equal(result.output, result.mime);
  assert.equal(result.width, 800);
});
test('equal icons share one atlas tile whatever their labels, positions and colors', async (page) => {
  const result = await page.evaluate(async () => {
    const icon = (color) =>
      'data:image/svg+xml,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="${color}"/></svg>`,
      );
    const icons = [icon('#ff0000'), icon('#0000ff')];
    window.g = new GL6.Graph({
      container: 'graph',
      animation: false,
      atlasSize: 256,
      maxAtlasPages: 1,
      labelBudget: 0,
      data: {
        nodes: Array.from({ length: 200 }, (_, i) => ({
          id: 'n' + i,
          style: {
            x: 20 + (i % 20) * 38,
            y: 20 + Math.floor(i / 20) * 50,
            size: 30,
            iconSrc: icons[i % 2],
            iconWidth: 16,
            iconHeight: 16,
            labelText: 'node ' + i,
            fill: i % 3 ? '#eeeeee' : '#dddddd',
            opacity: 1 - (i % 4) * 0.01,
          },
        })),
      },
    });
    await g.render();
    await g.whenReady();
    const image = new Image();
    image.src = await g.toDataURL({ pixelRatio: 1 });
    await image.decode();
    const ctx = Object.assign(document.createElement('canvas'), { width: 800, height: 600 }).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const wrong = [];
    for (let i = 0; i < 200; i++) {
      const [r, , b] = ctx.getImageData(20 + (i % 20) * 38, 20 + Math.floor(i / 20) * 50, 1, 1).data;
      if (i % 2 ? b < 200 || r > 60 : r < 200 || b > 60) wrong.push(i);
    }
    return { dropped: g.getStats().droppedSprites, wrong };
  });
  assert.equal(result.dropped, 0);
  assert.deepEqual(result.wrong, []);
});
test('a full atlas replaces labels that left the view and uploads only what is new', async (page) => {
  const result = await page.evaluate(async () => {
    window.options = () => ({
      container: 'graph',
      width: 800,
      height: 600,
      animation: false,
      background: '#ffffff',
      atlasSize: 1024,
      maxAtlasPages: 1,
      labelBudget: 100,
      data: {
        nodes: Array.from({ length: 600 }, (_, i) => ({
          id: 'n' + i,
          style: {
            x: 50 + Math.floor(i / 6) * 100,
            y: 50 + (i % 6) * 90,
            size: 20,
            labelText: 'node ' + i,
            labelFontSize: 10 + (i % 4) * 2,
          },
        })),
      },
    });
    window.g = new GL6.Graph(options());
    await g.render();
    let dropped = 0,
      partial = 0,
      labels = Infinity;
    for (let i = 0; i < 180; i++) {
      await g.translateBy([-50, 0]);
      const s = g.getStats();
      dropped = Math.max(dropped, s.droppedSprites);
      labels = Math.min(labels, s.labels);
      if (s.uploadedBytes < (1024 * 1024 * 4) / 2) partial++;
    }
    return { dropped, partial, labels };
  });
  const seen = await page.locator('#graph').screenshot();
  await page.evaluate(async () => {
    const position = g.getPosition();
    g.destroy();
    window.g = new GL6.Graph({ ...options(), atlasSize: 2048 });
    await g.render();
    await g.translateTo(position);
  });
  const fresh = await page.locator('#graph').screenshot();
  assert.equal(result.dropped, 0);
  assert.ok(result.labels >= 40, 'every label in view is drawn');
  assert.ok(result.partial >= 170, 'only new tiles are uploaded, partial frames: ' + result.partial);
  assert.ok(differs(seen, fresh) < 20, 'an atlas with reused slots renders like a new one');
});
test('icons and labels after random edits equal those of a fresh rebuild', async (page) => {
  const result = await page.evaluate(async () => {
    let seed = 11;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const pick = (list) => list[Math.floor(random() * list.length)];
    const icon = (color) =>
      'data:image/svg+xml,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="${color}"/></svg>`,
      );
    const icons = [undefined, icon('#ff0000'), icon('#0000ff')];
    const nodeIds = Array.from({ length: 60 }, (_, i) => 'n' + i),
      edgeIds = Array.from({ length: 80 }, (_, i) => 'e' + i);
    const place = () => ({ x: 30 + random() * 740, y: 30 + random() * 540 });
    const problems = [];
    let partial = 0;
    for (const extra of [
      { behaviors: ['auto-adapt-label'] },
      { labelBudget: 30 },
      { transforms: [{ type: 'place-radial-labels', center: [400, 300] }] },
      { transforms: ['process-parallel-edges'] },
    ]) {
      const box = document.querySelector('#graph');
      box.replaceChildren();
      window.g = new GL6.Graph({
        container: 'graph',
        animation: false,
        node: {
          style: { labelMaxWidth: '300%', labelWordWrap: true },
          state: { selected: { lineWidth: 5, labelFill: '#ff0000' }, hot: { size: 44, labelFontSize: 18 } },
        },
        edge: { state: { selected: { labelText: 'chosen' } } },
        data: {
          nodes: nodeIds.map((id, i) => ({
            id,
            type: pick(['circle', 'rect', 'hexagon', 'donut']),
            style: { ...place(), labelText: i % 3 ? 'node ' + i : undefined, iconSrc: icons[i % 3] },
          })),
          edges: edgeIds.map((id, i) => ({
            id,
            source: pick(nodeIds),
            target: pick(nodeIds),
            type: pick(['line', 'quadratic']),
            style: { labelText: i % 4 ? 'edge ' + (i % 5) : '', labelAutoRotate: i % 2 > 0 },
          })),
        },
        ...extra,
      });
      await g.render();
      await g.whenReady();
      const { atlas } = g.view();
      const state = () => {
        const list = atlas.candidates.map(({ vertex, paint, removed, ...rest }) => [vertex?.id, rest]);
        const drawn = g.scene.pages.reduce((sum, page) => sum + page.icons.count + page.labels.count, 0);
        const { labels, labelCandidates, droppedSprites } = g.getStats();
        return JSON.stringify({ list, drawn, labels, labelCandidates, droppedSprites });
      };
      for (let step = 0; step < 120; step++) {
        const before = g.getStats().partialUpdates;
        for (let i = random() < 0.2 ? 40 : 1 + Math.floor(random() * 3); i > 0; i--) {
          const style = {};
          if (random() < 0.5) Object.assign(style, place());
          if (random() < 0.3) style.labelText = pick([undefined, null, '', 'x', 'longer text ' + step, 0]);
          if (random() < 0.2) style.labelPriority = pick([0, 2, -3, Infinity]);
          if (random() < 0.2) style.label = random() < 0.5;
          if (random() < 0.2) style.opacity = random();
          if (random() < 0.2) style.labelPlacement = pick(['top', 'center', 'bottom']);
          if (random() < 0.2) style.iconSrc = pick(icons);
          if (random() < 0.2) style.fill = pick(['#aabbcc', 'linear-gradient(90deg, #f00, #00f)']);
          if (random() < 0.1) style.badges = pick([undefined, [{ text: '3' }]]);
          if (random() < 0.2) style.size = pick([20, 32, [40, 24]]);
          g.updateNodeData([{ id: pick(nodeIds), style }]);
          if (random() < 0.4)
            g.updateEdgeData([
              {
                id: pick(edgeIds),
                style: { labelText: pick(['', 'a', 'b' + step]), labelPriority: pick([-1, 4]) },
              },
            ]);
          if (random() < 0.4)
            await g.setElementState(
              {
                [pick(nodeIds)]: pick([[], ['selected'], ['hot']]),
                [pick(edgeIds)]: pick([[], ['selected']]),
              },
              false,
            );
        }
        await g.draw();
        partial += g.getStats().partialUpdates - before;
        // Let changes pile up between comparisons.
        if (step % 4 < 3) continue;
        const seen = state();
        g.view().scene.invalidate();
        atlas.clear();
        g.view().paint();
        if (seen !== state()) problems.push([Object.keys(extra)[0], step]);
      }
      g.destroy();
    }
    return { problems, partial };
  });
  assert.ok(result.partial > 200, 'partial updates: ' + result.partial);
  assert.deepEqual(result.problems, []);
});
test('force drag pins during the gesture, restarts on release, and pausing preserves new positions', async (page) => {
  await graph(page, { data, behaviors: ['drag-element-force'] });
  await page.evaluate(() => {
    window.forceEvents = [];
    g.setLayout({ type: 'force', iterations: 10, seed: 15, enableWorker: true });
    for (const event of ['dragpin', 'dragrelease', 'beforelayout', 'afterlayout'])
      g.on(event, (e) => forceEvents.push([event, e.data?.cancelled]));
  });
  await drag(page, 120, 130, 180, 190);
  await wait(page, () => window.forceEvents.some(([k]) => k === 'afterlayout'));
  const count = await page.evaluate(async () => {
    const first = forceEvents.map(([k]) => k);
    const old = g.getElementPosition('a');
    const running = g.layout({ type: 'grid', cols: 2 });
    g.pauseLayout();
    await running;
    const paused = g.getElementPosition('a');
    const cancelled = forceEvents.at(-1)[1];
    await g.resumeLayout();
    return { first, old, paused, cancelled, after: g.getElementPosition('a'), resumed: forceEvents.at(-1) };
  });
  assert.ok(
    count.first.includes('dragpin') &&
      count.first.includes('dragrelease') &&
      count.first.includes('beforelayout'),
  );
  assert.deepEqual(count.old, count.paused);
  assert.equal(count.cancelled, true);
  assert.deepEqual(count.resumed, ['afterlayout', false]);
  assert.notDeepEqual(count.old, count.after);
});
test('real fullscreen round trip when available and restored dimensions', async (page) => {
  await graph(page, { data, plugins: ['fullscreen'] });
  const available = await page.evaluate(() => {
    const fullscreen = g.getPluginInstance('fullscreen');
    if (!fullscreen || typeof fullscreen.toggle !== 'function') throw new Error('Missing fullscreen API');
    if (!document.fullscreenEnabled || !g.getContainer().requestFullscreen) return false;
    g.on('node:click', () => fullscreen.request().catch((e) => (window.fullscreenError = e.message)));
    return true;
  });
  if (!available) {
    console.log('INFO native fullscreen unavailable in this browser');
    return;
  }
  await click(page, 120, 130);
  await wait(page, () => !!document.fullscreenElement || !!window.fullscreenError);
  assert.equal(await page.evaluate(() => window.fullscreenError), undefined);
  await wait(page, () => g.getSize()[0] === innerWidth && g.getSize()[1] === innerHeight);
  await page.evaluate(() => g.getPluginInstance('fullscreen').exit());
  await wait(page, () => !document.fullscreenElement && g.getSize()[0] === 800 && g.getSize()[1] === 600);
});

test('polygon halos follow outlines on state changes without filling the interior', async (page) => {
  await graph(page, {
    data: {
      nodes: ['triangle', 'star', 'hexagon', 'donut'].map((type, i) => ({
        id: type,
        type,
        style: { x: 120 + 175 * i, y: 100, size: 80, fill: type === 'triangle' ? 'transparent' : '#2473cf' },
      })),
    },
    node: {
      state: {
        selected: {
          stroke: '#2473cf',
          lineWidth: 2,
          halo: true,
          haloLineWidth: 9,
          haloStroke: '#e01824',
          haloStrokeOpacity: 1,
        },
      },
    },
  });
  const result = await page.evaluate(async () => {
    async function sample() {
      const image = new Image();
      image.src = await g.toDataURL({ pixelRatio: 1 });
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
      return {
        rings: [at(143, 100), at(295, 55), at(503, 81), at(645, 55)],
        corners: [at(75, 65), at(250, 69), at(425, 66)],
        holes: [at(120, 100), at(645, 100)],
      };
    }
    const change = async (state) =>
      g.setElementState(Object.fromEntries(g.getNodeData().map((n) => [n.id, state])), false);
    const off = await sample();
    await change(['selected']);
    const on = await sample();
    await change([]);
    return { off, on, restored: await sample() };
  });
  for (const rgba of result.on.rings) assert.deepEqual(rgba, [224, 24, 36, 255], JSON.stringify(result.on));
  for (const rgba of [...result.on.corners, ...result.on.holes]) assert.deepEqual(rgba, [255, 255, 255, 255]);
  assert.deepEqual(result.restored, result.off);
});

test('WebGL arrow symbols are mirrored, distinct and present in PNG export after edits', async (page) => {
  const kinds = ['default', 'triangle', 'simple', 'vee', 'circle', 'rect', 'diamond', 'triangleRect'];
  const vertices = kinds.flatMap((_, i) =>
    [0, 1].map((side) => ({ id: i + '-' + side, style: { x: side ? 540 : 140, y: 50 + i * 65, size: 20 } })),
  );
  const edges = kinds.map((kind, i) => ({
    id: kind,
    source: i + '-0',
    target: i + '-1',
    style: {
      stroke: '#000000',
      lineWidth: 2,
      startArrow: true,
      endArrow: true,
      startArrowSize: [32, 24],
      endArrowSize: [32, 24],
      startArrowType: kind,
      endArrowType: kinds[kinds.length - 1 - i],
    },
  }));
  await graph(page, { data: { nodes: vertices, edges }, strict: true });
  const result = await page.evaluate(async () => {
    const masks = async () => {
      const image = new Image();
      image.src = await g.toDataURL({ pixelRatio: 1 });
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const read = (i, end) => {
        const bytes = ctx.getImageData(end ? 498 : 150, 50 + i * 65 - 12, 32, 24).data;
        let mask = '';
        for (let y = 0; y < 24; y++)
          for (let x = 0; x < 32; x++) mask += bytes[4 * (y * 32 + (end ? 31 - x : x))] < 128 ? '1' : '0';
        return mask;
      };
      return g.getEdgeData().map((_, i) => [read(i, false), read(i, true)]);
    };
    const original = await masks();
    g.updateEdgeData([{ id: 'triangle', style: { startArrowType: 'rect', endArrow: false } }]);
    await g.draw();
    return { original, edited: await masks(), stats: g.getStats() };
  });
  assert.equal(new Set(result.original.map((pair) => pair[0])).size, 7);
  assert.equal(result.original[0][0], result.original[1][0]);
  const count = (m) => m.split('1').length - 1;
  for (const [i, [mask]] of result.original.entries()) {
    const other = result.original[kinds.length - i - 1][1];
    assert.ok(count(mask) > 90);
    assert.ok([...mask].filter((c, j) => c !== other[j]).length <= 4, 'Inconsistent direction: ' + kinds[i]);
  }
  assert.equal(count(result.original[5][0]), 32 * 24);
  assert.equal(result.edited[1][0], result.original[5][0]);
  assert.equal(count(result.edited[1][1]), 64);
  assert.deepEqual(result.edited.slice(2), result.original.slice(2));
  assert.equal(result.stats.drawCalls, 2);
});
test('dragging and animating a Combo carries polyline bends through cancel, pick and undo', async (page) => {
  await graph(page, {
    data: {
      nodes: nodes.slice(0, 2).map((n) => ({ ...n, combo: 'frame' })),
      combos: [{ id: 'frame', type: 'rect', style: { padding: 24 } }],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          type: 'polyline',
          style: {
            controlPoints: [
              [120, 185],
              [360, 185],
            ],
            lineWidth: 4,
          },
        },
      ],
    },
    plugins: ['history'],
    behaviors: ['drag-element'],
  });
  const bends = () => page.evaluate(() => g.getEdgeData('ab').style.controlPoints);
  assert.equal(await page.evaluate(() => g.pick([240, 130])?.id), 'frame');
  await page.mouse.move(280, 160);
  await page.mouse.down();
  await page.mouse.move(320, 200, { steps: 4 });
  assert.deepEqual(await bends(), [
    [160, 225],
    [400, 225],
  ]);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await bends(), [
    [120, 185],
    [360, 185],
  ]);
  await drag(page, 240, 130, 300, 195);
  assert.deepEqual(await bends(), [
    [180, 250],
    [420, 250],
  ]);
  assert.equal(await page.evaluate(() => g.pick([300, 250])?.id), 'ab');
  await page.evaluate(() => g.undo());
  assert.deepEqual(await bends(), [
    [120, 185],
    [360, 185],
  ]);
  const frames = await page.evaluate(async () => {
    const samples = [];
    g.on('animationframe', () => {
      const [x, y] = g.getElementPosition('a');
      const [[bx, by]] = g.getElementRenderStyle('ab').controlPoints;
      samples.push([bx - x, by - y, g.pick([x + 120, y + 55])?.id]);
    });
    await g.translateElementBy('frame', [60, 65], { duration: 220 });
    return samples;
  });
  assert.ok(frames.length >= 2);
  for (const [x, y, id] of frames) {
    assert.ok(Math.abs(x) < 1e-6 && Math.abs(y - 55) < 1e-6);
    assert.equal(id, 'ab');
  }
  assert.deepEqual(await bends(), [
    [180, 250],
    [420, 250],
  ]);
  await page.evaluate(() => g.undo());
  assert.deepEqual(await bends(), [
    [120, 185],
    [360, 185],
  ]);
});
test('one-pass viewport update and animated camera keep the focal point pickable', async (page) => {
  await graph(page, { data });
  const result = await page.evaluate(async () => {
    let before = 0,
      after = 0;
    g.on('beforetransform', () => before++);
    g.on('aftertransform', () => after++);
    const initial = g.getStats().renderedFrames;
    await g.setViewport({ center: [120, 130], zoom: 1.7, rotation: 32 });
    const single = [g.getStats().renderedFrames - initial, before, after, g.pick([400, 300])?.id];
    const centers = [];
    let raf;
    const measure = () => {
      centers.push([...g.getViewportByCanvas([120, 130]), g.pick([400, 300])?.id]);
      raf = requestAnimationFrame(measure);
    };
    measure();
    await g.setViewport({ zoom: 3.25, rotation: -96 }, { duration: 240 });
    cancelAnimationFrame(raf);
    return { single, centers, final: g.getViewport(), before, after };
  });
  assert.deepEqual(result.single, [1, 1, 1, 'a']);
  assert.ok(result.centers.length >= 2);
  assert.ok(
    result.centers.every(([x, y, id]) => Math.abs(x - 400) < 1e-6 && Math.abs(y - 300) < 1e-6 && id === 'a'),
  );
  assert.deepEqual(
    [result.before, result.after, result.final.zoom, result.final.rotation],
    [2, 2, 3.25, -96],
  );
});
test('mixed edge styles promote per batch and return to identical plain pixels after editing', async (page) => {
  await graph(page, {
    data: {
      nodes,
      edges: [{ id: 'ab', source: 'a', target: 'b', style: { lineWidth: 2, stroke: '#1d2434' } }],
    },
  });
  const steps = await page.evaluate(async () => {
    // Observe the main render surface. Export uses a separate scratch device.
    const image = async (style) => {
      if (style) g.updateEdgeData([{ id: 'ab', style }]);
      await g.draw();
      const canvas = g.getCanvas();
      return canvas.toDataURL();
    };
    const line = await image();
    const arrow = await image({ endArrow: true, endArrowSize: 20 });
    const diamond = await image({ endArrowType: 'diamond' });
    const dashed = await image({ lineDash: [4, 6] });
    const again = await image({ lineDash: [], endArrowType: 'triangle' });
    const last = await image({ endArrow: false });
    await g.refresh();
    const reset = await image();
    // Zero-width shafts must be fully invisible even through pixel centers.
    const y = 130 + 0.5 / devicePixelRatio;
    g.updateNodeData([
      { id: 'a', style: { y } },
      { id: 'b', style: { y } },
    ]);
    const hidden = await image({ lineWidth: 0 });
    const clear = await image({ lineWidth: 1, strokeOpacity: 0 });
    const visible = await image({ lineWidth: 1, strokeOpacity: 1 });
    return [
      hidden === clear && hidden !== visible,
      new Set([line, arrow, diamond, dashed]).size,
      arrow === again,
      line === last,
      line === reset,
      g.getStats().renderedEdges,
    ];
  });
  assert.deepEqual(steps, [true, 4, true, true, true, 1]);
});
test('layout callbacks run on the main thread and plain options keep the Worker', async (page) => {
  await graph(page, { data });
  const out = await page.evaluate(async () => {
    const stages = [];
    g.on('beforestagelayout', (e) => stages.push(e.data.worker));
    const finite = () =>
      g.getNodeData().every((d) => Number.isFinite(d.style.x) && Number.isFinite(d.style.y));
    await g.layout({ type: 'd3-force', iterations: 8, collide: { radius: () => 30 } });
    const force = finite();
    await g.layout({ type: 'dagre', ranksepFunc: () => 40 });
    const dagre = finite();
    await g.layout({ type: 'dagre', ranksep: 40, nodeSize: () => 30 });
    return { stages, force, dagre, plain: finite() };
  });
  assert.deepEqual(out, { stages: [false, false, true], force: true, dagre: true, plain: true });
});
test('pointer events and menus skip an element removed since the last draw', async (page) => {
  await graph(page, { data, behaviors: ['hover-activate'], plugins: ['tooltip', 'contextmenu'] });
  await page.mouse.move(40 + 360, 30 + 130);
  await wait(page, () => getComputedStyle(document.querySelector('.gl6-tooltip')).display === 'block');
  await page.mouse.click(40 + 360, 30 + 130, { button: 'right' });
  const seen = await page.evaluate(() => {
    window.seen = [];
    g.on('node:pointerenter', (e) => seen.push(e.target.id));
    g.on('node:pointermove', (e) => seen.push(e.target.id));
    // No draw follows: the scene still holds both nodes.
    g.removeNodeData(['a', 'b']);
    return document.querySelectorAll('.gl6-contextmenu button').length;
  });
  assert.equal(seen, 2);
  await page.locator('.gl6-contextmenu button').first().click();
  await page.mouse.move(40 + 120, 30 + 130, { steps: 3 });
  await page.mouse.move(40 + 362, 30 + 132, { steps: 3 });
  const after = await page.evaluate(() => ({
    seen,
    tooltip: getComputedStyle(document.querySelector('.gl6-tooltip')).display,
    nodes: g.getNodeData().map((d) => d.id),
  }));
  assert.deepEqual(after, { seen: [], tooltip: 'none', nodes: ['c'] });
});
test('ellipse strokes and halos keep their width at every angle, diamond tips are not cut off', async (page) => {
  await graph(page, {
    background: '#ffffff',
    data: {
      nodes: [
        {
          id: 'stroke',
          type: 'ellipse',
          style: { x: 200, y: 100, size: [240, 40], fill: '#0000ff', stroke: '#ff0000', lineWidth: 8 },
        },
        {
          id: 'halo',
          type: 'ellipse',
          style: {
            x: 200,
            y: 250,
            size: [240, 40],
            fill: '#0000ff',
            lineWidth: 0,
            halo: true,
            haloStroke: '#ff0000',
            haloStrokeOpacity: 1,
            haloLineWidth: 6,
          },
        },
        {
          id: 'tips',
          type: 'diamond',
          style: { x: 550, y: 250, size: [200, 40], fill: '#0000ff', stroke: '#ff0000', lineWidth: 8 },
        },
      ],
    },
  });
  const runs = await page.evaluate(async () => {
    const image = new Image();
    image.src = await g.toDataURL({ pixelRatio: 1 });
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    // Count stroke-colored pixels on a ray that leaves a shape through its outline.
    const red = (x, y, dx, dy, n) => {
      let count = 0;
      for (let i = 0; i < n; i++) {
        const [r, green, b] = ctx.getImageData(x + dx * i, y + dy * i, 1, 1).data;
        if (r > 200 && green < 80 && b < 80) count++;
      }
      return count;
    };
    return {
      strokeTip: red(260, 100, 1, 0, 100),
      strokeTop: red(200, 100, 0, -1, 60),
      haloTip: red(260, 250, 1, 0, 100),
      haloTop: red(200, 250, 0, -1, 60),
      // A mitered 8 px stroke on a 200 by 40 diamond crosses the long axis for about 41 px.
      diamondTip: red(610, 250, 1, 0, 100),
    };
  });
  for (const key of ['strokeTip', 'strokeTop'])
    assert.ok(Math.abs(runs[key] - 8) <= 1, key + ' ' + runs[key]);
  for (const key of ['haloTip', 'haloTop']) assert.ok(Math.abs(runs[key] - 6) <= 1, key + ' ' + runs[key]);
  assert.ok(runs.diamondTip >= 37, 'diamondTip ' + runs.diamondTip);
});
test('overlays paint below, above and live without repainting the graph', async (page) => {
  await graph(page, { data, background: '#ffffff' });
  const out = await page.evaluate(async () => {
    const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const count = { under: 0, over: 0, live: 0 };
    let color = '#00ff00',
      camera;
    const spot = (name, x, y) => (ctx, view) => {
      count[name]++;
      camera = view;
      const [a, b] = view.toScreen([x, y]);
      ctx.fillStyle = name === 'live' ? color : name === 'under' ? '#0000ff' : '#ff00ff';
      ctx.fillRect(a - 30, b - 30, 60, 60);
    };
    // The lower overlay lies behind node a, the upper one covers node b.
    const under = g.addOverlay(spot('under', 120, 130), { layer: 'under' });
    const over = g.addOverlay(spot('over', 360, 130));
    const live = g.addOverlay(spot('live', 500, 300), { layer: 'live' });
    await frame();
    const pixel = async (x, y) => {
      const image = new Image();
      image.src = await g.toDataURL({ pixelRatio: 1 });
      await image.decode();
      const ctx = Object.assign(document.createElement('canvas'), image).getContext('2d');
      ctx.canvas.width = image.width;
      ctx.canvas.height = image.height;
      ctx.drawImage(image, 0, 0);
      return [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3).join();
    };
    const exported = {
      node: await pixel(120, 124),
      under: await pixel(94, 104),
      over: await pixel(360, 130),
      live: await pixel(500, 300),
    };
    const frames = () => g.getStats().renderedFrames;
    let before = frames();
    const painted = { ...count };
    for (let i = 0; i < 20; i++) {
      live.redraw();
      live.redraw();
      await new Promise((ok) => requestAnimationFrame(ok));
    }
    await frame();
    const idle = {
      graph: frames() - before,
      live: count.live - painted.live,
      other: count.under + count.over - painted.under - painted.over,
    };
    before = count.live;
    await g.translateBy([40, 0]);
    const follows = count.live - before;
    const moved = camera.toScreen([500, 300]);
    const world = camera.toWorld(moved);
    before = frames();
    over.redraw();
    over.redraw();
    await frame();
    const over1 = frames() - before;
    under.remove();
    over.remove();
    live.remove();
    live.redraw();
    await frame();
    const last = { ...count };
    await g.draw();
    let error = '';
    try {
      g.addOverlay(() => {}, { layer: 'top' });
    } catch (e) {
      error = e.message;
    }
    return {
      exported,
      idle,
      follows,
      moved,
      world,
      over1,
      gone: JSON.stringify(last) === JSON.stringify(count),
      after: {
        over: await pixel(400, 100),
        live: [...document.querySelectorAll('canvas')].filter((c) => c.style.zIndex === '3').length,
      },
      error,
      keys: Object.keys(camera).sort().join(),
    };
  });
  assert.deepEqual(out.exported, {
    node: '238,51,34',
    under: '0,0,255',
    over: '255,0,255',
    live: '255,255,255',
  });
  assert.equal(out.idle.graph, 0, 'live redraws do not paint the graph');
  assert.equal(out.idle.other, 0);
  assert.ok(out.idle.live >= 18 && out.idle.live <= 22, 'one live paint per frame: ' + out.idle.live);
  assert.equal(out.follows, 1, 'live overlays follow the camera in the same frame');
  assert.deepEqual(out.moved, [540, 300]);
  assert.deepEqual(out.world, [500, 300]);
  assert.equal(out.over1, 1, 'redraws within one frame are merged');
  assert.ok(out.gone, 'removed overlays are not painted');
  assert.equal(out.after.over, '255,255,255', 'removed overlays leave nothing behind');
  assert.equal(out.after.live, 0, 'the live canvas goes with its last overlay');
  assert.match(out.error, /Unknown overlay layer "top"/);
  assert.equal(out.keys, 'height,rotation,toScreen,toWorld,width,zoom');
});
test('viewportchange follows every camera step and stays quiet otherwise', async (page) => {
  await graph(page, { data, behaviors: ['drag-canvas', 'zoom-canvas'] });
  await page.evaluate(() => {
    window.seen = [];
    window.ended = 0;
    g.on('viewportchange', (e) => seen.push(e.data));
    g.on('aftertransform', () => ended++);
  });
  const steps = () =>
    page.evaluate(async () => {
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const out = { seen, ended, zoom: g.getZoom(), position: g.getPosition() };
      window.seen = [];
      window.ended = 0;
      return out;
    });
  await page.evaluate(() => g.zoomTo(1.5, { duration: 250, easing: 'linear' }));
  let out = await steps();
  assert.ok(out.seen.length >= 3, 'an animation reports its steps: ' + out.seen.length);
  assert.equal(out.ended, 1, 'aftertransform still marks the end once');
  for (let i = 1; i < out.seen.length; i++) assert.ok(out.seen[i].zoom > out.seen[i - 1].zoom);
  assert.equal(out.seen.at(-1).zoom, 1.5);
  assert.deepEqual(out.seen.at(-1).position, out.position);
  await drag(page, 250, 380, 300, 420);
  out = await steps();
  assert.ok(out.seen.length >= 1, 'dragging the canvas reports');
  assert.deepEqual(out.seen.at(-1).position, out.position);
  await page.mouse.move(300, 300);
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(() => seen.length > 0);
  out = await steps();
  assert.equal(out.seen.at(-1).zoom, out.zoom);
  await page.evaluate(async () => {
    g.updateNodeData([{ id: 'a', style: { x: 130 } }]);
    await g.draw();
    await g.setElementState('b', 'selected');
  });
  assert.equal((await steps()).seen.length, 0, 'edits without a camera move are silent');
  await page.evaluate(() => g.resize(640, 400));
  out = await steps();
  assert.deepEqual([out.seen.at(-1)?.width, out.seen.at(-1)?.height], [640, 400]);
});
test('export rejects types it cannot write instead of returning a PNG', async (page) => {
  await graph(page, { data });
  const out = await page.evaluate(async () => {
    const out = {};
    for (const type of [
      undefined,
      'png',
      'image/png',
      'IMAGE/PNG',
      'jpeg',
      'image/svg+xml',
      'svg',
      'gif',
      '',
    ])
      out[String(type)] = await g.toDataURL({ type }).then(
        (url) => url.slice(5, url.indexOf(';')),
        (error) => error.message,
      );
    return out;
  });
  for (const type of ['undefined', 'png', 'image/png', 'IMAGE/PNG']) assert.equal(out[type], 'image/png');
  assert.equal(out.jpeg, 'image/jpeg');
  for (const type of ['image/svg+xml', 'svg', 'gif', ''])
    assert.match(out[type], /Unsupported export type/, type);
});
test('radial layout returns the same coordinates where a policy blocks WebAssembly', async (page) => {
  const layout = async (policy) => {
    const inner = await browser.newPage();
    const logs = [];
    inner.on('pageerror', (e) => logs.push(e.message));
    inner.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
    await inner.route('**/policy.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          `<!doctype html><link rel="icon" href="data:,"><meta http-equiv="Content-Security-Policy" content="script-src 'self'${policy}; worker-src blob:">` +
          '<div id="graph" style="width:600px;height:420px"></div><script src="/dist/gl6.min.js"></script>',
      }),
    );
    await inner.goto(new URL('/policy.html', page.url()).href);
    const out = await inner.evaluate(async () => {
      let wasm = true;
      try {
        new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
      } catch {
        wasm = false;
      }
      const nodes = Array.from({ length: 41 }, (_, i) => ({ id: 'n' + i }));
      const edges = nodes
        .slice(1)
        .map((n, i) => ({ id: 'e' + i, source: 'n' + Math.floor(i / 3), target: n.id }));
      const g = new GL6.Graph({ container: 'graph', animation: false, data: { nodes, edges } });
      await g.draw();
      await g.layout({ type: 'radial', focusNode: 'n0', preventOverlap: true, nodeSize: 20 });
      const places = g.getNodeData().map((d) => [d.style.x, d.style.y]);
      g.destroy();
      return { wasm, places };
    });
    await inner.close();
    return { ...out, logs };
  };
  const open = await layout(" 'wasm-unsafe-eval'");
  const strict = await layout('');
  assert.ok(open.wasm);
  assert.deepEqual(open.logs, []);
  assert.ok(open.places.flat().every(Number.isFinite));
  assert.equal(strict.wasm, false, 'the policy blocks WebAssembly');
  assert.deepEqual(strict.places, open.places);
  // Firefox reports the blocked module itself. Nothing else may go wrong.
  for (const text of strict.logs) assert.match(text, /WebAssembly/);
});
// More scenarios are registered here.
let failed = 0;
try {
  for (const [i, [name, run]] of tests.entries()) {
    if (process.env.FILTER && !name.toLowerCase().includes(process.env.FILTER.toLowerCase())) continue;
    const page = await browser.newPage({ viewport: { width: 980, height: 720 }, deviceScaleFactor: dpr });
    const errors = [];
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.stack));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    try {
      await page.goto(server.origin + '/tests/');
      if (i === 0) console.log(browser.version(), await page.evaluate(gpuInfo));
      await run(page);
      await page.evaluate(() => window.g?.destroy());
      assert.deepEqual(errors, []);
      console.log('PASS', name);
    } catch (e) {
      console.error('FAIL', name, String(e.stack).slice(0, 1200), errors.slice(0, 3));
      await page.screenshot({ path: directory + '/' + i + '.png' }).catch(() => {});
      failed++;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
if (failed) process.exitCode = 1;
