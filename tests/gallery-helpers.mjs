import { strict as assert } from 'node:assert';
import { PNG } from 'pngjs';
// TEST_TIMEOUT raises interaction timeouts for slow software-rendering CI runners.
export const slow = (ms) => Math.max(ms, Number(process.env.TEST_TIMEOUT) || 0);

export function issuesFor(page, origin = null) {
  const errors = [],
    warnings = [],
    requests = [];
  const short = (v) =>
    String(v)
      .replace(/file:.*?\/examples\/gallery\//g, 'gallery/')
      .slice(0, 420);
  page.on('pageerror', (e) => errors.push(short(e.stack || e.message)));
  page.on('console', (message) => {
    const value = short(message.text());
    if (message.type() === 'error') errors.push(value);
    if (message.type() === 'warning' && !value.includes('GPU stall due to ReadPixels')) warnings.push(value);
  });
  page.on('request', (req) => {
    const url = req.url();
    if (/^https?:/i.test(url) && (!origin || new URL(url).origin !== origin)) requests.push(url);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(short(res.status() + ' ' + res.url()));
  });
  return {
    errors,
    warnings,
    requests,
    reset() {
      errors.length = warnings.length = requests.length = 0;
    },
  };
}
export async function waitForExample(page, selector = '#stage iframe') {
  const handle = await page.waitForSelector(selector, { state: 'attached', timeout: 12000 });
  const frame = await handle.contentFrame();
  assert.ok(frame, 'Missing preview');
  await frame.waitForFunction(() => window.exampleReady || window.exampleError, undefined, {
    timeout: 27000,
  });
  const error = await frame.evaluate(() =>
    window.exampleError ? document.querySelector('#failure').textContent.slice(0, 700) : null,
  );
  assert.equal(error, null, error || 'Preview error');
  await frame.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
  );
  return frame;
}
export async function position(frame, id, delta = [0, 0]) {
  const box = await (await frame.frameElement()).boundingBox();
  const [x, y] = await frame.evaluate(
    ({ id, delta }) => {
      const [x, y] = graph.getElementPosition(String(id));
      return graph.getViewportByCanvas([x + delta[0], y + delta[1]]);
    },
    { id, delta },
  );
  return [box.x + x, box.y + y];
}
export async function drag(page, from, to, steps = 9, release = true) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps });
  if (release) await page.mouse.up();
}
export function measureGraph() {
  if (!window.exampleReady || window.exampleError) throw Error(window.exampleError || 'Example not ready');
  const graph = window.graph;
  if (!(graph instanceof GL6.Graph) || !graph.rendered || graph.destroyed)
    throw Error('GL6 graph is not live');
  const stats = graph.getStats();
  const nodes = graph.getNodeData();
  const edges = graph.getEdgeData();
  const space = window.space;
  const gl = space ? space.renderer.getContext() : graph.getCanvas().getContext('webgl2');
  if (!gl || gl.isContextLost() || !gl.drawingBufferWidth || !gl.drawingBufferHeight)
    throw Error('WebGL2 is unavailable');
  const distinct = new Set(),
    reported = [];
  let inView = 0;
  const [width, height] = graph.getSize();
  for (const n of nodes) {
    if (!space && graph.getElementVisibility(n.id) === 'hidden') continue;
    const [x, y] = space ? [n.style.x, n.style.y] : graph.getElementPosition(n.id);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Invalid geometry ' + n.id);
    distinct.add(x.toFixed(3) + ',' + y.toFixed(3));
    if (space) continue;
    const [sx, sy] = graph.getViewportByCanvas([x, y]);
    if (sx >= 0 && sx <= width && sy >= 0 && sy <= height) inView++;
    else if (reported.length < 5) reported.push(n.id);
  }
  let objectMargins;
  if (space && !space.pickables[0]?.isInstancedMesh) {
    const v = new THREE.Vector3();
    objectMargins = space.pickables.map((mesh) => {
      const positions = mesh.geometry.attributes.position;
      let margin = 1;
      for (let i = 0; i < positions.count; i++) {
        v.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(space.camera);
        margin = Math.min(margin, 1 - Math.abs(v.x), 1 - Math.abs(v.y));
      }
      return +margin.toFixed(4);
    });
  }
  let radialGap;
  if (graph.getLayout()?.radial) {
    const visible = graph.getVisibleData().nodes;
    const positions = visible.map(({ id }) => graph.getElementPosition(id));
    const sizes = visible.map(({ id }) => {
      const size = graph.getElementRenderStyle(id).size;
      return Array.isArray(size) ? size : [size, size];
    });
    radialGap = Infinity;
    for (const [i, [x, y]] of positions.entries()) {
      for (let j = 0; j < i; j++) {
        const dx = Math.abs(x - positions[j][0]) - (sizes[i][0] + sizes[j][0]) / 2;
        const dy = Math.abs(y - positions[j][1]) - (sizes[i][1] + sizes[j][1]) / 2;
        radialGap = Math.min(radialGap, Math.max(dx, dy));
      }
    }
  }
  return {
    radialGap,
    objectMargins,
    version: GL6.version,
    renderer: space ? 'three' : 'gl6',
    webgl: gl.getParameter(gl.VERSION),
    nodes: nodes.length,
    edges: edges.length,
    combos: graph.getComboData().length,
    visible: stats?.nodes ?? nodes.length,
    visibleEdges: stats?.renderedEdges ?? edges.length,
    inView: space ? undefined : inView,
    offscreen: reported,
    distinct: distinct.size,
    calls: stats?.drawCalls ?? space.renderer.info.render.calls,
    labels: stats?.labels ?? 0,
    dom: stats?.domMounted ?? 0,
    dropped: stats?.droppedSprites ?? 0,
    controls: document.querySelectorAll('#panel button,#panel input,#panel select').length,
    panel: document.getElementById('panel').textContent.trim().slice(0, 96),
    zoom: space ? undefined : Number(graph.getZoom().toFixed(3)),
    stage: [window.innerWidth, window.innerHeight],
  };
}
export function assertScene(row, metrics) {
  assert.match(metrics.webgl, /WebGL 2/);
  assert.ok(metrics.nodes > 0 && metrics.visible > 0, 'Empty scene');
  assert.ok(metrics.calls > 0 || metrics.dom > 0, 'No draw calls or custom DOM');
  assert.ok(metrics.distinct >= Math.min(2, metrics.visible), 'All nodes overlap');
  assert.equal(metrics.dropped, 0, 'Sprite budget exceeded');
  if (metrics.renderer === 'gl6') {
    assert.ok(metrics.inView >= Math.min(2, metrics.visible), 'No nodes in viewport');
    assert.ok(Number.isFinite(metrics.zoom) && metrics.zoom > 0);
  }
  if (/^(layout\/(compact-box|dendrogram)\/radial|scene-case\/tree-graph\/radial-)/.test(row.id))
    assert.ok(metrics.radialGap > 0, 'Radial tree nodes overlap, gap ' + metrics.radialGap);
  if (row.slug === '3d-node' || row.slug === 'lite-solar-system') {
    assert.equal(metrics.objectMargins?.length, metrics.nodes);
    assert.ok(
      metrics.objectMargins.every((m) => m > 0),
      '3D object clipped by the viewport: ' + metrics.objectMargins.join(', '),
    );
  }
  if (row.section === 'layout')
    assert.ok(metrics.distinct >= Math.floor(metrics.visible * 0.95), 'Overlapping layout positions');
  if (row.id.startsWith('element/custom-node/'))
    assert.equal(metrics.dom, metrics.visible, 'A DOM node was not mounted');
  if (row.id.endsWith('run-in-web-worker')) assert.match(metrics.panel, /Worker/);
  if (row.id.endsWith('run-in-gpu')) assert.match(metrics.panel, /GPU|回退至 Worker/);
  if (row.id === 'feature/default/unicorns-investors')
    assert.deepEqual([metrics.nodes, metrics.edges], [1086, 1247]);
  if (row.section === 'performance') assert.ok(metrics.nodes + metrics.edges >= Number(row.slug));
  if (row.id === 'transform/process-parallel-edges/merge') assert.ok(metrics.edges > metrics.visibleEdges);
}
// Measure the visible, composited iframe. HTML and plugin decorations count, hidden canvases do not.
export function checkPixels(bytes) {
  const { data, width, height } = PNG.sync.read(bytes);
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 4) << 8) + ((data[i + 1] >> 4) << 4) + (data[i + 2] >> 4);
    bins.set(key, (bins.get(key) || 0) + 1);
  }
  let background = 0;
  for (const n of bins.values()) background = Math.max(n, background);
  const changed = width * height - background;
  assert.ok(
    changed > 110 && bins.size > 4,
    'Blank or monochrome image (' + changed + ' px, ' + bins.size + ' colors)',
  );
  return { width, height, changed, colors: bins.size };
}
export function verifyLog(log) {
  assert.deepEqual(log.errors, [], 'Browser errors: ' + log.errors.join(' | '));
  assert.deepEqual(log.requests, [], 'Unexpected outbound requests: ' + log.requests.join(', '));
}
// Interact with controls after the initial screenshot, then inspect the still-live model.
// Detailed tests in gallery-ui.mjs check changed values and pointer-driven behavior separately.
export async function exercisePanel(frame, record) {
  const steps = (record.actions = []);
  const controls = await frame.locator('#panel select,#panel input[type=range],#panel button').all();
  assert.equal(controls.length, record.metrics.controls);
  const complete = async () => {
    await frame.waitForFunction(
      () =>
        window.exampleError || !document.querySelector('#panel [aria-busy="true"], #panel button:disabled'),
      undefined,
      { timeout: 12000 },
    );
    const error = await frame.evaluate(() => window.exampleError || '');
    assert.equal(error, '', 'Interaction failed: ' + steps.at(-1));
  };
  for (const control of controls) {
    const { name, tag, values } = await control.evaluate((el) => {
      const name = el.getAttribute('aria-label') || el.textContent.trim();
      const tag = el.localName;
      if (tag === 'select') {
        const options = Array.from(el.options, (o) => o.value).filter((value) => value !== el.value);
        return { name, tag, values: options.concat(el.value) };
      }
      if (tag === 'input') {
        const min = Number(el.min),
          max = Number(el.max),
          step = Number(el.step);
        const current = Number(el.value);
        const next =
          min + Math.floor(((max - min) * (current < (max + min) / 2 ? 0.73 : 0.28)) / step) * step;
        return { name, tag, values: [String(+next.toFixed(6))] };
      }
      return { tag, name };
    });
    if (tag === 'button') {
      steps.push(name);
      await control.click({ timeout: slow(5200) });
      await complete();
    } else {
      for (const value of values) {
        steps.push(name + ' → ' + value);
        if (tag === 'select') await control.selectOption(value, { timeout: slow(5200) });
        else await control.fill(value, { timeout: slow(5200) });
        await complete();
        assert.equal(await control.inputValue(), value);
      }
    }
  }
  await frame.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
  );
  const after = await frame.evaluate(measureGraph);
  assert.ok(after.nodes > 0 && after.distinct > 0, 'Empty graph after interacting with controls');
  assert.equal(after.dropped, 0, 'Exceeded sprite budget after interaction');
  assert.ok(after.calls > 0 || after.dom > 0, 'Lost drawing surface after interaction');
  return steps.length;
}
