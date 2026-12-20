import { exercisePlayground } from './playground.mjs';
import { launch } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { PNG } from 'pngjs';

const browser = await launch();
const server = await serve();
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
// TEST_TIMEOUT gives a slow software-rendering CI runner more time for the 10,000-node stress page.
page.setDefaultTimeout(Number(process.env.TEST_TIMEOUT) || 5500);
page.on('pageerror', (e) => {
  errors.push(e.message);
  console.error(e);
});
page.on('console', (e) => {
  if (e.type() === 'error' && !e.text().includes('favicon')) errors.push(e.text());
});
const get = (fn) => page.evaluate(fn);
const wait = (fn) => page.waitForFunction(fn);
const click = (sel) => page.locator(sel).first().click();
const position = (id) => page.evaluate((id) => graph.getClientByCanvas(graph.getElementPosition(id)), id);
const ready = () =>
  wait(
    () =>
      window.graph?.rendered &&
      !!document.getElementById('profile').textContent &&
      document.getElementById('counts').textContent.startsWith(graph.getStats().nodes + ' '),
  );
async function select(index, n) {
  await page.locator('#scenes button').nth(index).click();
  await ready();
  assert.equal(await get(() => graph.getStats().nodes), n);
}
async function test(name, fn) {
  await fn();
  assert.deepEqual(errors, []);
  console.log('✓ ' + name);
}
try {
  await test('workbench search, filtering and multi-selection', async () => {
    await page.goto(server.origin);
    await ready();
    assert.deepEqual(await get(() => [graph.getStats().nodes, graph.getStats().edges]), [28, 39]);
    await page.keyboard.press('/');
    assert.equal(await get(() => document.activeElement.id), 'search');
    await page.keyboard.type('svc-1');
    await page.keyboard.press('Enter');
    await wait(() => document.querySelector('#profile strong')?.textContent === '交易中心');
    await click('#commands button');
    await wait(() => document.getElementById('detailTitle').textContent === '多选操作');
    await click('#legend button:nth-child(2)');
    await wait(() => graph.getElementVisibility('svc-1') === 'hidden');
    await click('#showAll');
    await wait(() => graph.getStats().nodes === 28);
    await click('#help');
    assert.ok(await get(() => document.getElementById('guide').open));
    await click('#close');
  });
  await test('labels, theme, minimap and PNG download', async () => {
    await click('#theme');
    assert.equal(await get(() => graph.getTheme()), 'dark');
    await click('#map');
    assert.ok(await get(() => !graph.getPluginInstance('minimap')));
    await click('#map');
    await click('#labels');
    assert.equal(await get(() => graph.getElementRenderStyle('core').label), false);
    await click('#labels');
    await click('#theme');
    const download = page.waitForEvent('download');
    await click('#export');
    const file = await download;
    const { data, width, height } = PNG.sync.read(await readFile(await file.path()));
    assert.ok(width > 1000 && height > 900);
    assert.ok(data.some((v, i) => i % 4 === 0 && v < 150));
  });
  await test('layout switch and tree collapse/expand', async () => {
    await select(1, 7);
    await page.selectOption('#layout', 'circular');
    await wait(() => graph.getLayout()?.type === 'circular' && document.getElementById('status').hidden);
    await select(2, 13);
    await click('#commands button');
    await wait(() => graph.getStats().nodes === 1);
    await click('#commands button');
    await wait(() => graph.getStats().nodes === 13);
  });
  await test('combo drag, selection, live data and editor undo', async () => {
    await select(3, 9);
    const p = await position('group0');
    const origin = await position('n00');
    const start = [p[0], origin[1] + (p[1] - origin[1]) * 0.52];
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(start[0] + 38, start[1] + 25, { steps: 8 });
    await page.mouse.up();
    const dest = await position('n00');
    assert.ok(dest[0] - origin[0] > 25, JSON.stringify({ origin, dest }));
    await select(4, 600);
    await wait(() => graph.getNodeData('host-0').style.size === 18);
    await select(5, 7);
    await click('[data-tool="link"]');
    await page.mouse.move(...(await position('s0')));
    await page.mouse.down();
    const [x, y] = await position('s3');
    await page.mouse.move(x, y, { steps: 12 });
    await page.mouse.up();
    await wait(() => graph.getStats().edges === 8);
    await click('#undo');
    await wait(() => graph.getStats().edges === 7);
    await click('#redo');
    await wait(() => graph.getStats().edges === 8);
  });
  await test('transit analysis: directed rank, route costs, years, lenses and hulls', async () => {
    await click('a[href="analysis.html"]');
    await wait(() => document.getElementById('cost').textContent === '22 分钟');
    assert.equal(await page.locator('#ranking button').count(), 5);
    await page.selectOption('#mode', 'near');
    assert.match(await page.locator('#cost').textContent(), /座可达车站/);
    await page.selectOption('#hull', 'hull');
    await page.selectOption('#hull', 'bubble-sets');
    await page.selectOption('#lens', 'fisheye');
    await page.mouse.move(...(await position('1')));
    await page.selectOption('#lens', 'edge-filter-lens');
    await page.mouse.move(...(await position('6')));
    await click('#bundle');
    await page.selectOption('#mode', 'rank');
    assert.equal(await page.locator('#from').isDisabled(), true);
    await page.selectOption('#lens', '');
    await page.selectOption('#hull', '');
    await page.selectOption('#mode', 'route');
    await page.locator('.gl6-timebar input').press('Home');
    await wait(() => graph.getStats().nodes === 9);
    assert.equal(await page.locator('#cost').textContent(), '29 分钟');
    await page.locator('.gl6-timebar input').press('End');
    await wait(() => graph.getStats().nodes === 20);
    await page.selectOption('#to', '12');
    assert.equal(await page.locator('#cost').textContent(), '22 分钟');
    await click('header a');
    await ready();
  });
  await test('stress view updates and zoom, capacity sample, minimal example', async () => {
    await click('a[href="stress.html"]');
    await wait(() => !document.getElementById('load').disabled && window.graph?.rendered);
    assert.equal(await get(() => graph.getStats().nodes), 10000);
    await click('#pan');
    await click('#stream');
    await wait(
      () =>
        document.getElementById('frame').textContent.includes('ms') &&
        graph.getNodeData('n1').style.fill === graph.getNodeData('n2').style.fill,
    );
    await click('#restore');
    await page.locator('#preview').check();
    await click('#pan');
    await wait(() => graph.getStats().renderedEdges === 0);
    await click('#pan');
    await wait(() => graph.getStats().renderedEdges === 30000);
    await page.locator('#preview').uncheck();
    for (const n of [1000, 20000, 100000]) {
      await page.selectOption('#count', String(n));
      await page.waitForFunction(
        (n) => !document.getElementById('load').disabled && graph.getStats().nodes === n,
        n,
        { timeout: 30000 },
      );
      assert.equal(await get(() => graph.getStats().edges), 3 * n);
    }
    await click('a[href="./minimal.html"]');
    await wait(() => graph.rendered);
    assert.equal(await get(() => graph.getStats().nodes), 3);
  });
  await test('offline standalone on a narrow viewport', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(pathToFileURL('examples/index.html').href);
    await ready();
    assert.equal(await get(() => document.documentElement.scrollWidth), 390);
    await select(2, 13);
  });
  await exercisePlayground(page, test);
  await test('all examples explain a missing WebGL2 context', async () => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (name, ...opts) {
        return name === 'webgl2' ? null : getContext.call(this, name, ...opts);
      };
    });
    for (const demo of ['index', 'minimal', 'analysis', 'stress', 'playground']) {
      await page.goto(pathToFileURL('examples/' + demo + '.html').href);
      const dialog = page.locator('#webgl-unavailable');
      await dialog.waitFor({ state: 'visible' });
      assert.match(await dialog.innerText(), /WebGL2/);
      assert.equal(await dialog.locator('button').innerText(), '重新加载');
    }
  });
} finally {
  await browser.close();
  server.close();
}
