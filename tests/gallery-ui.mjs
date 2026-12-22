import { strict as assert } from 'node:assert';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { inspectGallery } from '../scripts/gallery.mjs';
import {
  issuesFor,
  waitForExample,
  measureGraph,
  position,
  drag,
  verifyLog,
  checkPixels,
} from './gallery-helpers.mjs';

const root = resolve(process.env.GALLERY_ROOT || '.');
const gallery = await inspectGallery({ root });
const out = resolve(process.env.OUT || '.temp/verification');
const photos = resolve('.temp/gallery/ui', process.env.BROWSER || 'chrome');
await mkdir(out, { recursive: true });
await mkdir(photos, { recursive: true });
const engine = process.env.BROWSER || 'chrome';
const server = await serve(0, root);
const browser = await launch(engine);
const file = pathToFileURL(join(gallery.dir, 'index.html')).href;
const report = {
  started: new Date().toISOString(),
  browser: engine,
  version: browser.version(),
  contentSha256: gallery.contentHash,
  checks: [],
  failed: [],
};
const tests = [];
const test = (title, fn) => tests.push([title, fn]);
const viewport = { width: 1440, height: 940 };
let page, frame, log;

async function open(id, url = file) {
  await page.goto(url + '#/' + id, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#stage iframe[data-example="' + id + '"]', {
    state: 'attached',
    timeout: 12000,
  });
  frame = await waitForExample(page);
  return frame;
}
const shot = (name) => page.screenshot({ path: join(photos, name + '.png') });
const click = async (id, offset, options) =>
  page.mouse.click(...(await position(frame, id, offset)), options);
const hover = async (id) => page.mouse.move(...(await position(frame, id)));
const button = (text) => frame.getByRole('button', { name: text, exact: true }).click();
const choose = async (key, value) => {
  const node = frame.getByLabel(key, { exact: true });
  await node.selectOption(value);
  await until(() => !document.querySelector('#panel select[aria-busy=true]'));
};
const until = (fn, arg) => frame.waitForFunction(fn, arg, { timeout: 7800 });
const get = (fn) => frame.evaluate(fn);
async function edit(text) {
  const editor = page.locator('#editor .cm-content');
  await editor.click();
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}
async function run() {
  const before = await page.locator('#stage iframe').elementHandle();
  await page.click('#run');
  await before.waitForElementState('hidden');
  frame = await waitForExample(page);
}
async function saved(name) {
  const pending = page.waitForEvent('download', { timeout: 9000 });
  await page.click('#download');
  const download = await pending;
  const target = join(photos, name + '.html');
  await download.saveAs(target);
  const text = await readFile(target, 'utf8');
  assert.ok(text.includes('gl6-index.js') && !text.includes('<script src='), 'Export must be independent');
  const single = await browser.newPage({ viewport });
  const issues = issuesFor(single);
  try {
    await single.goto(pathToFileURL(target).href);
    await single.waitForFunction(() => window.exampleReady || window.exampleError);
    const result = await single.evaluate(measureGraph);
    verifyLog(issues);
    return result;
  } finally {
    await single.close();
  }
}
test('catalog order, thumbnails, group jump and responsive columns', async () => {
  await page.goto(file);
  assert.equal(await page.locator('main section').count(), 10);
  assert.equal(await page.locator('main h3').count(), 61);
  assert.deepEqual(
    await page.locator('a.card').evaluateAll((els) => els.map((e) => e.getAttribute('href'))),
    gallery.rows.map((r) => '#/' + r.id),
  );
  const loaded = await page.evaluate(async () => {
    const images = Array.from(document.querySelectorAll('a.card img'));
    for (const img of images) img.loading = 'eager';
    await Promise.all(images.map((img) => img.decode()));
    return images.map((i) => i.naturalWidth + 'x' + i.naturalHeight);
  });
  assert.equal(loaded.length, 182);
  assert.deepEqual([...new Set(loaded)], ['640x400']);
  for (const [width, count] of [
    [1440, 4],
    [1200, 4],
    [850, 3],
    [680, 2],
    [390, 1],
  ]) {
    await page.setViewportSize({ width, height: width < 720 ? 844 : 940 });
    const grid = await page
      .locator('.cards')
      .first()
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    assert.equal(grid.split(' ').length, count);
    assert.equal(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth === innerWidth &&
          document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth,
      ),
      true,
    );
    if (width === 1440 || width === 390) await shot('list-' + width);
  }
  await page.setViewportSize(viewport);
  await page.click('.tabs button[data-jump="layout"]');
  await page.waitForSelector('.tabs button[data-jump="layout"][aria-current]');
  await page.click('.groups button[data-jump="layout-dagre"]');
  const bar = await page.locator('.catalog-bar').boundingBox();
  assert.ok(Math.abs(bar.y - (await page.locator('main').boundingBox()).y) < 2, 'filter bar stays pinned');
  assert.ok(Math.abs((await page.locator('#layout-dagre').boundingBox()).y - (bar.y + bar.height) - 24) < 2);
  await page.fill('#card-filter', 'dagre');
  const shown = await page.locator('a.card:visible').count();
  assert.ok(shown > 0 && shown < 182);
  assert.equal(await page.locator('#card-count').innerText(), String(shown));
  await page.fill('#card-filter', '');
  assert.equal(await page.locator('a.card:visible').count(), 182);
  const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  await page.click('#theme');
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), !dark);
  await page.click('#theme');
});
test('keyboard search, bilingual aliases, sidebar filtering and browser back', async () => {
  await page.goto(file);
  await page.keyboard.press('/');
  await page.fill('#query', '固定被做拽节点');
  assert.equal(await page.locator('#results a').count(), 1);
  await page.fill('#query', 'element/node/circle');
  await page.press('#query', 'Enter');
  frame = await waitForExample(page);
  assert.equal(await page.locator('h1').innerText(), '圆形');
  await page.fill('#rail-query', 'LOUVAIN');
  assert.equal(await page.locator('.minicard').count(), 1);
  await page.click('.minicard');
  await page.locator('iframe[data-example="algorithm/case/louvain"]').waitFor();
  await waitForExample(page);
  await page.goBack();
  await page.locator('iframe[data-example="element/node/circle"]').waitFor();
  await waitForExample(page);
  await page.click('#language');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  assert.equal(
    await page.locator('h1').innerText(),
    gallery.rows.find((r) => r.id === 'element/node/circle').en,
  );
  await page.click('#collapse');
  assert.equal(await page.locator('#sections details[open]').count(), 0);
});
test('G6-style HTTP paths, history, offline local documentation and reference link', async () => {
  await page.goto(server.origin + '/zh/examples/');
  await page.click('a.card[href="/zh/examples/feature/default/theme/"]');
  frame = await waitForExample(page);
  assert.equal(page.url(), server.origin + '/zh/examples/feature/default/theme/');
  assert.equal(
    await page.locator('.preview-foot>a').getAttribute('href'),
    'https://g6.antv.antgroup.com/zh/examples/feature/default/theme/',
  );
  await page.reload();
  await waitForExample(page);
  await page.click('.pager a[aria-label="下一个示例"]');
  await page.waitForSelector('iframe[data-example="feature/default/lite-solar-system"]');
  await waitForExample(page);
  await page.click('.pager a[aria-label="上一个示例"]');
  await page.waitForSelector('iframe[data-example="feature/default/theme"]');
  await waitForExample(page);
  await page.click('#top a[data-page="api"]');
  await page.waitForSelector('.prose h1');
  assert.match(await page.locator('h1').innerText(), /使用手册/);
  await page.click('#top a[data-page="gallery"]');
  await page.waitForSelector('a.card');
  await page.goto(server.origin + '/en/examples/layout/dagre/dagre/');
  await waitForExample(page);
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await page.goto(file + '#/docs/README');
  await page.waitForSelector('.docs article');
  for (const name of [
    'README',
    'api',
    'extensions',
    'gallery',
    'performance',
    'performance-dense',
    'migration',
    'testing',
    'architecture',
    'playground',
  ]) {
    await page.click('#rail > a[href="#/docs/' + name + '"]');
    await page.waitForSelector('#rail a[aria-current][href="#/docs/' + name + '"]');
    await page.evaluate(() =>
      Promise.all(Array.from(document.querySelectorAll('article img'), (img) => img.decode())),
    );
    assert.ok((await page.locator('.docs .prose').innerText()).length > 100);
  }
  await shot('guide');
});
test('CodeMirror, edited HTML roundtrip, multi-file editing, failure recovery and reset', async () => {
  await open('element/node/circle');
  await shot('circle');
  const marker =
    'const graph = new GL6.Graph({ ...demo.base, data: { nodes: [demo.node("changed",0,0)] } }); await demo.render(graph);';
  await edit(marker);
  await run();
  assert.ok(await get(() => graph.hasNode('changed')));
  assert.equal((await saved('edited')).nodes, 1);
  await page.click('#tabs [data-file="demo-runtime.js"]');
  assert.match(await page.locator('.cm-content').innerText(), /demo/);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#tabs [aria-selected=true]').getAttribute('data-file'), 'index.js');
  await page.click('#markdown');
  assert.ok((await page.locator('#info pre').textContent()).includes('changed'));
  await page.keyboard.press('Escape');
  await edit("throw Error('intentional sample error')");
  await page.keyboard.press('Control+Enter');
  await page.waitForSelector('iframe[data-state="error"]');
  await page.click('#reset');
  frame = await waitForExample(page);
  assert.equal(await get(() => graph.getNodeData().length), 9);
  await page.click('#auto');
  frame = await waitForExample(page);
  await edit(marker);
  await page.waitForFunction(
    () =>
      document.querySelector('#stage iframe').srcdoc.includes('demo.node("changed"') &&
      document.querySelector('#stage iframe').dataset.state === 'ready',
  );
  frame = await waitForExample(page);
  assert.equal(await get(() => graph.hasNode('changed')), true);
  await page.click('#auto');
  await page.click('#run');
  await waitForExample(page);
  await page.click('#reset');
  await waitForExample(page);
});
test('edited files survive switching HTTP language, navigation and Markdown export', async () => {
  const slug = 'element/node/circle';
  const origin = server.origin;
  await page.goto(origin + '/zh/examples/' + slug + '/');
  frame = await waitForExample(page);
  const marker =
    'const graph = new GL6.Graph({ ...demo.base, data: { nodes: [demo.node("temporary",0,0)] } }); await demo.render(graph);';
  await edit(marker);
  await page.click('#language');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  assert.equal(page.url(), origin + '/en/examples/' + slug + '/');
  assert.equal(await page.locator('#top a[data-page="gallery"]').getAttribute('href'), '/en/examples/');
  frame = await waitForExample(page);
  assert.equal(await get(() => graph.hasNode('temporary')), true);
  const back = await page.locator('.pager a[aria-label="Next example"]').getAttribute('href');
  await page.click('.pager a[aria-label="Next example"]');
  await page.waitForURL(origin + back);
  await waitForExample(page);
  await page.goBack();
  await page.waitForURL(origin + '/en/examples/' + slug + '/');
  frame = await waitForExample(page);
  assert.equal(await get(() => graph.hasNode('temporary')), true);
  await page.goBack();
  await page.waitForURL(origin + '/zh/examples/' + slug + '/');
  await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
  frame = await waitForExample(page);
  assert.equal(await get(() => graph.hasNode('temporary')), true);
  await page.click('#markdown');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  assert.equal(download.suggestedFilename(), 'gl6-element-node-circle.md');
  const source = await readFile(await download.path(), 'utf8');
  assert.ok(source.includes(marker));
  assert.ok(source.includes('## demo-runtime.js') && source.includes('/zh/examples/' + slug + '/'));
  await page.keyboard.press('Escape');
  await page.click('#reset');
  frame = await waitForExample(page);
  assert.equal(await get(() => graph.hasNode('temporary')), false);
});
test('split pane resize, focus mode, mobile navigation and run', async () => {
  await open('feature/default/theme');
  await shot('detail');
  const sep = await page.locator('#separator').boundingBox();
  const before = await get(() => innerWidth);
  await drag(page, [sep.x + 0.5, sep.y + 150], [sep.x - 70, sep.y + 150]);
  await until((n) => innerWidth < n - 55, before);
  await page.click('#expand');
  await until((n) => innerWidth > n + 200, before);
  await page.click('#expand');
  await page.setViewportSize({ width: 390, height: 844 });
  await until(() => innerWidth <= 390);
  await page.waitForTimeout(240);
  await shot('detail-mobile');
  await page.click('#code');
  await page.waitForSelector('#main.code-open .cm-content');
  await shot('source-mobile');
  await run();
  assert.equal(await page.locator('#main.code-open').count(), 0);
  await page.click('#toggle-rail');
  await page.fill('#rail-query', 'element/node/donut');
  await page.click('.minicard');
  await page.waitForSelector('iframe[data-example="element/node/donut"]');
  await waitForExample(page);
  assert.equal(await page.locator('body.rail-open').count(), 0);
});
const bounds = async () => page.locator('#stage iframe').boundingBox();
const status = () => frame.locator('#panel').innerText();
async function action(name, fn) {
  const btn = frame.getByRole('button', { name, exact: true });
  await btn.click();
  await until(
    (label) => [...document.querySelectorAll('button')].some((b) => b.textContent === label && !b.disabled),
    name,
  );
  if (fn) await until(fn);
}
async function slider(name, value) {
  const input = frame.getByLabel(name, { exact: true });
  await input.fill(String(value));
  assert.equal(await input.inputValue(), String(value));
  await until(() => !document.querySelector('#panel input[aria-busy=true]'));
}
// Wait until a node stays put on screen for a few frames, so that a click aimed at it does not land
// where a layout or camera animation has just moved it from.
const settled = (id) =>
  until(
    (id) =>
      new Promise((done) => {
        const at = () => graph.getViewportByCanvas(graph.getElementPosition(id)).join();
        const first = at();
        let frames = 3;
        const step = () =>
          at() !== first ? done(false) : --frames ? requestAnimationFrame(step) : done(true);
        requestAnimationFrame(step);
      }),
    id,
  );
async function ready() {
  await get(() => (window.space ? space.renderer.info.render.calls > 0 : graph.whenReady().then(() => true)));
  await get(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
}
test('theme switch preserves model and viewport, zoom via mouse wheel', async () => {
  await open('feature/default/theme');
  const { x, y, width, height } = await bounds();
  const before = await get(() => graph.getZoom());
  await page.mouse.move(x + width * 0.35, y + height * 0.56);
  await page.mouse.wheel(0, -140);
  await until((z) => graph.getZoom() > z, before);
  const read = () =>
    get(() => [
      graph.getPosition(),
      graph.getZoom(),
      graph.getNodeData().length,
      graph.getElementPosition('26'),
    ]);
  const model = await read();
  await choose('主题', 'Dark');
  await ready();
  assert.equal(await get(() => graph.getOptions().background), '#07111e');
  assert.deepEqual(await read(), model);
  await choose('主题', 'Blue');
  await until(() => graph.getOptions().background === '#f1f8ff');
  await choose('主题', 'Yellow');
  await until(() => graph.getOptions().background === '#fffaf0');
  assert.deepEqual(await read(), model);
});
test('tree editor folds, adds, renames, reparents, removes and restores a branch', async () => {
  await open('scene-case/tree-graph/mindmap');
  const visible = () => get(() => graph.getVisibleData().nodes.length);
  assert.equal(await visible(), 17);
  await click('section-0', [-67, 0]);
  await until(() => graph.getVisibleData().nodes.length === 14);
  await ready();
  await click('section-0', [-67, 0]);
  await until(() => graph.getVisibleData().nodes.length === 17);
  await ready();
  await click('section-0', [67, 0]);
  const input = frame.getByLabel('节点名称');
  await input.fill('新分支');
  await input.press('Enter');
  await until(() => graph.getNodeData('new-1').data.name === '新分支');
  await settled('new-1');
  await click('new-1', undefined, { button: 'right' });
  await frame.getByText('重命名', { exact: true }).click();
  await input.fill('数据校验');
  await input.press('Enter');
  await until(() => graph.getNodeData('new-1').data.name === '数据校验');
  await drag(page, await position(frame, 'new-1'), await position(frame, 'section-1'), 15);
  await until(() => graph.getParentData('new-1', 'tree')?.id === 'section-1');
  await ready();
  assert.equal(await visible(), 18);
  await settled('section-1');
  await click('section-1', undefined, { button: 'right' });
  await frame.getByText('删除分支', { exact: true }).click();
  await until(() => !graph.hasNode('new-1') && !graph.hasNode('section-1'));
  await ready();
  assert.equal(await visible(), 13);
  await action('撤销编辑', () => graph.hasNode('new-1'));
  assert.equal(await visible(), 18);
  await action('撤销编辑', () => graph.getParentData('new-1', 'tree')?.id === 'section-0');
  await action('复位', () => !graph.hasNode('new-1'));
  assert.equal(await visible(), 17);
});
test('fund-flow hit areas, nested subgraph expansion and parent cleanup', async () => {
  await open('scene-case/default/fund-flow');
  await click('服务');
  assert.equal(await get(() => graph.getVisibleData().nodes.length), 11);
  await click('服务', [72, -13]);
  await until(() => graph.getVisibleData().nodes.length === 8);
  await ready();
  await click('服务', [72, -13]);
  await until(() => graph.getVisibleData().nodes.length === 11);
  await open('scene-case/default/sub-graph');
  const count = () =>
    get(() => Array.from(document.querySelectorAll('canvas')).filter((c) => !!c.getContext('webgl2')).length);
  assert.equal(await count(), 4);
  await action('切换 D', () => graph.getVisibleData().nodes.length === 4);
  await ready();
  assert.equal(await count(), 5);
  await action('切换 D', () => graph.getVisibleData().nodes.length === 3);
  await ready();
  assert.equal(await count(), 4);
  await action('切换 D', () => graph.getVisibleData().nodes.length === 4);
  await ready();
  assert.equal(await count(), 5);
  await get(() => graph.destroy());
  assert.equal(await count(), 0);
});
test('organization detail zoom and branch closure', async () => {
  await open('scene-case/default/organization-chart');
  await action('查看详情', () => Math.abs(graph.getZoom() - 1) < 0.001);
  const [dx, dy] = await get(() => {
    const [x, y] = graph.getViewportByCanvas(graph.getElementPosition('2'));
    return [x - innerWidth / 2, y - innerHeight / 2];
  });
  assert.ok(Math.hypot(dx, dy) < 2);
  await click('2', undefined, { clickCount: 2 });
  await until(() => graph.getVisibleData().nodes.length === 8);
  await action('全图');
  assert.ok(await get(() => graph.getZoom() < 1));
});
test('dagre and nested layout direction, layout-specific controls', async () => {
  await open('layout/combo-layout/combo-combined');
  const points = () => get(() => graph.getNodeData().map((d) => graph.getElementPosition(d.id)));
  const start = await points();
  await choose('组内', 'dagre');
  await until(() => graph.getLayout().innerLayout === 'dagre');
  await ready();
  assert.notDeepEqual(await points(), start);
  const grouped = await points();
  await choose('组间', 'grid');
  await until(() => graph.getLayout().outerLayout === 'grid');
  await ready();
  assert.notDeepEqual(await points(), grouped);
  assert.equal((await get(measureGraph)).inView, 28);
  await open('layout/dagre/dagre');
  const top = await points();
  await choose('方向', 'TB');
  await ready();
  const left = await points();
  assert.notDeepEqual(left, top);
  await choose('方向', 'RL');
  await ready();
  assert.notDeepEqual(await points(), left);
});
test('worker re-run, custom GPU solver with readback and standalone download', async () => {
  await open('layout/fruchterman/run-in-web-worker');
  assert.match(await status(), /Worker.*[1-9]\d* 次回调/);
  await action('重新计算');
  assert.match(await status(), /Worker.*[1-9]\d* 次回调/);
  const worker = await saved('layout-worker');
  assert.equal(worker.nodes, 212);
  assert.match(worker.panel, /Worker/);
  await open('layout/fruchterman/run-in-gpu');
  const gpu = await get(
    () =>
      document.createElement('canvas').getContext('webgl2')?.getExtension('EXT_color_buffer_float') != null,
  );
  assert.match(await status(), gpu ? /WebGL2 · GPU/ : /回退至 Worker/);
  const before = await get(() => graph.getElementPosition('13'));
  await slider('迭代次数', 40);
  await action('重新计算', () => graph.getLayout().iterations === 40);
  assert.notDeepEqual(await get(() => graph.getElementPosition('13')), before);
  assert.equal((await saved('layout-gpu')).nodes, 256);
});
test('drag and pin a force node, clear its fixed coordinates', async () => {
  await open('layout/force-directed/drag-fixed');
  const from = await position(frame, '1');
  const box = await bounds();
  const to = [box.x + box.width * 0.45, box.y + box.height * 0.47];
  await drag(page, from, to);
  await until(() => graph.getElementState('1').includes('pinned'));
  await ready();
  const actual = await position(frame, '1');
  assert.ok(Math.hypot(actual[0] - to[0], actual[1] - to[1]) < 4, 'pin must constrain the solver');
  await action('全部解锁');
  assert.equal(await get(() => graph.getElementState('1').length), 0);
  assert.ok(await get(() => graph.getNodeData('1').style.fx == null));
});
test('draw edge by dragging or clicking, custom style and undo/redo', async () => {
  for (const mode of ['by-drag', 'by-click', 'custom-edge-style']) {
    await open('behavior/create-edge/' + mode);
    if (mode === 'by-drag') await drag(page, await position(frame, '0'), await position(frame, '4'));
    else {
      await click('0');
      await click('4');
    }
    await until(() => graph.getEdgeData().length === 7);
    const edge = await get(() => graph.getEdgeData().find((d) => d.source === '0' && d.target === '4'));
    assert.ok(edge, 'Expected new 0 → 4 edge');
    if (mode === 'custom-edge-style') assert.equal(edge.style.stroke, '#ee4d41');
    await action('撤销', () => graph.getEdgeData().length === 6);
    await action('重做', () => graph.getEdgeData().length === 7);
  }
});
test('select neighbors, shift multiselect, brush combos only, hit custom parts', async () => {
  await open('behavior/select/click');
  await click('0');
  await until(() => graph.getElementState('1').includes('neighbor'));
  await page.keyboard.down('Shift');
  await click('2');
  await page.keyboard.up('Shift');
  assert.deepEqual(
    await get(() =>
      graph
        .getElementDataByState('node', 'selected')
        .map((d) => d.id)
        .sort(),
    ),
    ['0', '2'],
  );
  await open('behavior/select/brush-combo');
  const { x, y, width, height } = await bounds();
  await drag(page, [x + 7, y + 62], [x + width - 10, y + height - 12]);
  await until(() => graph.getElementDataByState('combo', 'selected').length === 2);
  assert.equal(await get(() => graph.getElementDataByState('node', 'selected').length), 0);
  await action('清空', () => !graph.getElementDataByState('combo', 'selected').length);
  await open('behavior/inner-event/basic');
  await click('1');
  assert.ok(!(await get(() => graph.getNodeData('1').data.on)));
  await click('1', [0, -26]);
  await until(() => graph.getNodeData('1').data.on === true);
});
test('vertical scrolling rejects horizontal wheel motion, label hover updates', async () => {
  await open('behavior/canvas/scroll-y');
  const [left, top] = await get(() => graph.getPosition());
  await hover('1');
  await page.mouse.wheel(135, 92);
  await until((n) => Math.abs(graph.getPosition()[1] - n) > 10, top);
  assert.equal((await get(() => graph.getPosition()))[0], left);
  await open('behavior/update-label/update');
  await hover('0');
  await until(() => graph.getNodeData('0').style.labelText === 'Hovered');
  await hover('1');
  await until(
    () =>
      graph.getNodeData('0').style.labelText !== 'Hovered' &&
      graph.getNodeData('1').style.labelText === 'Hovered',
  );
});
test('history, legend filters, contextual actions and histogram time range', async () => {
  await open('plugin/history/basic');
  const size = () => get(() => [graph.getNodeData().length, graph.getEdgeData().length]);
  const [n, e] = await size();
  await action('增加节点');
  assert.deepEqual(await size(), [n + 1, e + 1]);
  await action('↶ 撤销');
  assert.deepEqual(await size(), [n, e]);
  await action('↷ 重做');
  await action('删除末项');
  assert.deepEqual(await size(), [n, e]);
  await open('plugin/legend/click');
  const legend = frame.locator('.gl6-legend').getByText('服务', { exact: true });
  await legend.click();
  await until(() => graph.getVisibleData().nodes.length === 18);
  await legend.click();
  await until(() => graph.getVisibleData().nodes.length === 24);
  await open('plugin/contextmenu/basic');
  await click('6', undefined, { button: 'right' });
  await frame.getByText('隐藏节点', { exact: true }).click();
  await until(() => graph.getElementVisibility('6') === 'hidden');
  await action('显示全部', () => graph.getElementVisibility('6') === 'visible');
  await open('plugin/timebar/chart');
  await frame.locator('.gl6-timebar button[title^="12 月 3 日"]').click();
  await until(() => graph.getVisibleData().nodes.every((d) => d.data.day <= 3));
  assert.equal(
    await get(() => graph.getVisibleData().nodes.length),
    await get(() => graph.getNodeData().filter((d) => d.data.day <= 3).length),
  );
  await frame.locator('.gl6-timebar button[title^="12 月 10 日"]').click();
  await until(() => graph.getVisibleData().nodes.length === 49);
});
test('parallel edge merge and separation preserve input', async () => {
  await open('transform/process-parallel-edges/bundle');
  const read = () => get(() => [graph.getEdgeData().length, graph.getVisibleData().edges.length]);
  assert.deepEqual(await read(), [6, 6]);
  await choose('模式', 'merge');
  await until(() => graph.getVisibleData().edges.length === 3);
  assert.deepEqual(await read(), [6, 3]);
  await choose('模式', 'bundle');
  await slider('分离间距', 80);
  await ready();
  assert.deepEqual(await read(), [6, 6]);
});
test('weighted path endpoints, subgraph matching and community labels', async () => {
  await open('algorithm/case/shortest-path');
  await click('8');
  assert.match(await status(), /请选择终点/);
  await click('19');
  await until(() => document.querySelector('#panel').textContent.includes('8 → 19'));
  const path = await get(() =>
    new GL6.GraphAnalyzer(graph.getData()).shortestPath('8', '19', { weight: 'cost' }),
  );
  assert.ok((await status()).includes('总权重 ' + path.distance));
  assert.deepEqual(
    await get(() =>
      graph
        .getElementDataByState('edge', 'path')
        .map((d) => d.id)
        .sort(),
    ),
    path.edges.sort(),
  );
  await open('algorithm/case/pattern-matching');
  assert.match(await status(), /1 \/ 3/);
  const marked = () => get(() => graph.getElementDataByState('edge', 'match').map((d) => d.id));
  const first = await marked();
  assert.equal(first.length, 3);
  await action('下一个匹配');
  assert.match(await status(), /2 \/ 3/);
  assert.notDeepEqual(await marked(), first);
  for (const algorithm of ['louvain', 'label-propagation']) {
    await open('algorithm/case/' + algorithm);
    const colors = () => get(() => new Set(graph.getNodeData().map((d) => d.style.fill)).size);
    assert.ok((await colors()) > 1);
    await action('清除着色');
    assert.equal(await colors(), 1);
    if (algorithm === 'louvain') await slider('分辨率', 1.8);
    await action('重新聚类');
    assert.ok((await colors()) > 1);
    assert.match(await status(), /\d+ 个社区/);
  }
});
test('React state, GL6 bounds and independent exported card', async () => {
  await open('element/custom-node/react-node');
  const host = frame.getByRole('button', { name: /本地服务/ });
  await host.click();
  assert.match(await host.innerText(), /待重连/);
  await host.click();
  assert.match(await host.innerText(), /已连接/);
  await open('element/custom-node/reactnode-idcard');
  await frame.getByRole('button', { name: '展开' }).first().click();
  await frame.getByText('收起', { exact: true }).waitFor();
  assert.equal(await get(() => graph.getNodeData().filter((d) => d.style.size[1] === 142).length), 1);
  await button('收起');
  await until(() => graph.getNodeData().every((d) => d.style.size[1] === 90));
  const result = await saved('react-card');
  assert.equal(result.dom, 6);
});
test('embedded G2 activity and bar charts redraw on refresh', async () => {
  for (const [id, label, total] of [
    ['g2-activity-chart', '刷新读数', 3],
    ['g2-bar-chart', '刷新统计', 4],
  ]) {
    await open('element/custom-node/' + id);
    assert.equal((await get(measureGraph)).dom, total);
    const charts = frame.locator('#container canvas');
    assert.ok((await charts.count()) >= total + 1);
    const capture = () => page.locator('#stage').screenshot({ type: 'png' });
    const before = await capture();
    checkPixels(before);
    await action(label);
    await ready();
    const after = await capture();
    checkPixels(after);
    assert.notDeepEqual(before, after, 'G2 did not repaint');
  }
  assert.equal((await saved('g2-chart')).dom, 4);
});
test('3D camera orbit, ray-based selection and independent solar scene', async () => {
  await open('element/node/3d-node');
  const box = await bounds();
  const read = () => get(() => space.camera.position.toArray());
  const before = await read();
  const [nx, ny] = await get(() => {
    const point = space.pickables[0].position.clone().project(space.camera);
    return [((1 + point.x) * innerWidth) / 2, ((1 - point.y) * innerHeight) / 2];
  });
  await page.mouse.click(box.x + nx, box.y + ny);
  await until(() => graph.getElementState('sphere').includes('selected'));
  const a = box.x + box.width / 2,
    b = box.y + box.height / 2;
  await drag(page, [a, b], [a + 107, b - 63]);
  await ready();
  const after = await read();
  assert.ok(Math.hypot(...after.map((v, i) => v - before[i])) > 10);
  await action('重置视角');
  await open('feature/default/lite-solar-system');
  await button('暂停');
  await frame.getByRole('button', { name: '继续' }).waitFor();
  await slider('速度', 2);
  await button('继续');
  const solar = await saved('solar');
  assert.equal(solar.renderer, 'three');
  assert.ok(solar.calls > 5);
  await open('feature/default/3d-massive');
  assert.deepEqual(await get(() => [graph.getNodeData().length, graph.getEdgeData().length]), [7167, 5421]);
  await button('暂停旋转');
  await button('隐藏边');
  assert.ok(
    await get(
      () =>
        !space.controls.autoRotate && space.scene.children.find((o) => o.isLineSegments).visible === false,
    ),
  );
});
test('large datasets switch between catalog and reference counts', async () => {
  for (const [slug, n, e] of [
    ['5000', 1589, 2742],
    ['20000', 7167, 5421],
    ['60000', 55001, 4862],
  ]) {
    await open('performance/massive-data/' + slug);
    const size = () => get(() => [graph.getNodeData().length, graph.getEdgeData().length]);
    const before = await size();
    assert.ok(before[0] + before[1] >= Number(slug));
    await choose('规模', '参考');
    await until((n) => graph.getNodeData().length === n[0] && graph.getEdgeData().length === n[1], [n, e]);
    await ready();
    const m = await get(measureGraph);
    assert.deepEqual([m.nodes, m.edges], [n, e]);
    assert.equal(m.visible, n);
    assert.ok(m.calls > 0);
    await choose('规模', '目录');
    await ready();
    assert.deepEqual(await size(), before);
  }
});

test('persistent animations pause, resume and update their visible data', async () => {
  for (const [slug, prop] of [
    ['ant-line', 'offset'],
    ['fly-marker', 'x'],
    ['breathing-circle', 'halo'],
    ['ripple-circle', 'size'],
  ]) {
    await open('animation/persistence/' + slug);
    const read = () =>
      frame.evaluate((prop) => {
        if (prop === 'offset') return graph.getEdgeData('e0').style.lineDashOffset;
        if (prop === 'x') return graph.getElementPosition('marker')[0];
        if (prop === 'halo') return graph.getNodeData('0').style.haloLineWidth;
        return graph.getNodeData('0-ring0').style.size;
      }, prop);
    await button('暂停');
    const paused = await read();
    assert.ok(Number.isFinite(paused));
    await page.waitForTimeout(125);
    assert.equal(await read(), paused);
    await button('播放');
    await page.waitForTimeout(240);
    assert.ok(Math.abs((await read()) - paused) > 0.0001, 'No animation progress: ' + slug);
  }
});
test('edge reveal, interpolated states and fold animations finish in the correct state', async () => {
  await open('animation/basic/enter-edge-path-in');
  await action('断开', () => graph.getElementVisibility('wire') === 'hidden');
  await action('连接', () => graph.getElementVisibility('wire') === 'visible');
  await open('animation/basic/update');
  await action('位置');
  assert.deepEqual(await get(() => graph.getElementPosition('a')), [0, 125]);
  await action('颜色');
  await action('尺寸和线宽');
  assert.deepEqual(
    await get(() => [graph.getElementRenderStyle('a').size, graph.getElementRenderStyle('wire').lineWidth]),
    [88, 6],
  );
  await open('animation/basic/combo-collapse-expand');
  await choose('组合', 'B');
  await action('收起');
  const visible = await get(() => graph.getVisibleData());
  assert.equal(visible.nodes.length, 4);
  assert.ok(visible.edges.some((e) => e.target === 'B'));
  await action('展开');
  assert.equal(await get(() => graph.getVisibleData().edges.length), 9);
});
test('local layout radius, six solvers and same-instance data replacement', async () => {
  await open('layout/sub-graph/basic');
  const read = () => get(() => graph.getNodeData().map((d) => graph.getElementPosition(d.id)));
  const initial = await read();
  await choose('分组', '2');
  await slider('半径', 78);
  await ready();
  const after = await read();
  assert.equal(after.length, 60);
  for (let i = 0; i < after.length; i++) {
    if (i >= 12 && i < 18) {
      const d = Math.hypot(after[i][0] - 360, after[i][1]);
      assert.ok(Math.abs(d - 78) < 0.001);
    } else assert.deepEqual(initial[i], after[i]);
  }
  await open('layout/mechanism/switch');
  const positions = new Set();
  for (const kind of ['grid', 'force', 'radial', 'concentric', 'mds', 'circular']) {
    await choose('布局', kind);
    assert.equal(await get(() => graph.getLayout().type), kind);
    const coords = await read();
    assert.ok(coords.flat().every(Number.isFinite) && coords.length === 36);
    positions.add(JSON.stringify(coords));
  }
  assert.equal(positions.size, 6);
  await open('layout/mechanism/change-data');
  await get(() => {
    window.initialGraph = graph;
  });
  for (const n of [72, 180, 16]) {
    await choose('节点数量', String(n));
    const metrics = await get(measureGraph);
    assert.equal(await get(() => window.initialGraph === graph), true);
    assert.equal(metrics.nodes, n);
    assert.equal(metrics.distinct, n);
  }
});
test('node ports, movable polyline control points and custom endpoint geometry', async () => {
  await open('element/node/port');
  await choose('位置', '顶侧');
  assert.deepEqual(await get(() => graph.getNodeData('target').style.ports.map((p) => p.placement)), [
    [0.15, 0],
    [0.5, 0],
    [0.85, 0],
  ]);
  await button('隐藏连接桩');
  await until(() => graph.getNodeData('target').style.port === false);
  await button('显示连接桩');
  await until(() => graph.getNodeData('target').style.port === true);
  await open('element/edge/polyline');
  const grip = await position(frame, 'grip');
  await drag(page, grip, [grip[0] - 37, grip[1] - 41]);
  await ready();
  const [x, y] = await get(() => graph.getElementPosition('grip'));
  assert.ok(x < 197 && y < 155);
  assert.deepEqual(await get(() => graph.getEdgeData('path').style.controlPoints), [[x, y]]);
  await open('element/custom-edge/custom-arrow');
  const marker = frame.locator('#container svg g').first();
  const before = await marker.getAttribute('transform');
  const end = await position(frame, 't0');
  await drag(page, end, [end[0] - 61, end[1] + 38]);
  await ready();
  assert.notEqual(await marker.getAttribute('transform'), before);
  assert.equal(await frame.locator('#container svg image').count(), 1);
});
test('custom combo button follows collapse, expanded visibility and viewport zoom', async () => {
  await open('element/custom-combo/extra-button');
  const collapse = frame.locator('button[title="收起 A"]');
  await collapse.click();
  await until(() => graph.getElementVisibility('a') === 'hidden');
  await frame.locator('button[title="展开 A"]').click();
  await until(() => graph.getElementVisibility('a') === 'visible');
  const before = await collapse.boundingBox();
  await hover('a');
  await page.mouse.wheel(0, 212);
  await until(
    (y) => Math.abs(parseFloat(document.querySelector('button[title="收起 A"]').style.top) - y) > 1,
    before.y - (await bounds()).y + before.height / 2,
  );
  const { x, y } = await bounds();
  const after = await collapse.boundingBox();
  const [cx, cy] = await get(() => {
    const box = graph.getElementRenderBounds('A');
    return graph.getViewportByCanvas([(box.minX + box.maxX) / 2, box.maxY]);
  });
  assert.ok(
    Math.abs(x + cx - after.x - after.width / 2) < 1 && Math.abs(y + cy - after.y - after.height / 2) < 1,
  );
  await open('behavior/create-edge/between-combos');
  await drag(page, await position(frame, 'A'), await position(frame, 'B'));
  await until(() => graph.getEdgeData().some((e) => e.source === 'A' && e.target === 'B'));
  const old = await get(() => graph.getElementPosition('A'));
  await action('移动组合');
  assert.ok(Math.abs((await get(() => graph.getElementPosition('A')))[1] - old[1]) > 50);
});
test('hull membership, hover summary, pinned details and click-away dismissal', async () => {
  for (const type of ['hull', 'bubble-sets']) {
    await open('plugin/' + type + '/basic');
    const members = () => get(() => graph.getPluginInstance('set-0').getMembers());
    const before = await members();
    assert.ok(before.includes('0'));
    await click('0');
    await until(() => !graph.getPluginInstance('set-0').getMembers().includes('0'));
    await click('0');
    await until(() => graph.getPluginInstance('set-0').getMembers().includes('0'));
    assert.deepEqual((await members()).sort(), before.sort());
  }
  await open('plugin/tooltip/dual');
  await hover('6');
  await frame.locator('[data-key="summary"][role="tooltip"]').waitFor({ state: 'visible' });
  await click('6');
  const info = frame.locator('[data-key="details"][role="tooltip"]');
  await info.waitFor({ state: 'visible' });
  assert.match(await info.innerText(), /相邻节点/);
  const { x, y } = await bounds();
  await page.mouse.click(x + 10, y + 10);
  await info.waitFor({ state: 'hidden' });
});
test('toolbar adds and undoes, exported PNG contains the rendered drawing', async () => {
  await open('plugin/toolbar/custom');
  await button('新增节点');
  await until(() => graph.hasNode('added-1'));
  await button('撤销');
  await until(() => !graph.hasNode('added-1'));
  const pending = page.waitForEvent('download');
  await button('导出 PNG');
  const download = await pending;
  assert.equal(download.suggestedFilename(), 'gl6-toolbar.png');
  const screen = checkPixels(await readFile(await download.path()));
  const size = await get(() => graph.getSize());
  assert.deepEqual([screen.width, screen.height], size);
});
test('navigation preview drops work only during motion and fixed labels keep screen size', async () => {
  await open('behavior/canvas/optimize');
  const { x, y } = await bounds();
  const edges = await get(() => graph.getStats().renderedEdges);
  await drag(page, [x + 11, y + 103], [x + 55, y + 170], 6, false);
  assert.deepEqual(await get(() => [graph.getStats().renderedEdges, graph.getStats().labels]), [0, 0]);
  await page.mouse.up();
  await until((n) => graph.getStats().renderedEdges === n && graph.getStats().labels > 0, edges);
  await open('behavior/fix-element-size/fix-font-size');
  const read = () =>
    get(() => ['0', 'e0'].map((id) => graph.getElementRenderStyle(id).labelFontSize * graph.getZoom()));
  const original = await read();
  await action('放大');
  const scaled = await read();
  assert.ok(scaled.every((v, i) => Math.abs(v - original[i]) < 0.01));
  await open('behavior/auto-adapt-label/basic');
  const visible = await get(() => graph.getStats().labels);
  await button('关闭避让');
  await until((n) => graph.getStats().labels > n, visible);
  await button('开启避让');
  await until((n) => graph.getStats().labels === n, visible);
});

test('drag HTML, React and G2 nodes while preserving clicks, local state and zoom', async () => {
  for (const id of ['node/html', 'custom-node/react-node', 'custom-node/g2-activity-chart']) {
    await open('element/' + id);
    const center = await position(frame, '0');
    const previous = await get(() => graph.getNodeData('0').style.innerHTML.textContent);
    const next = [center[0] + 48, center[1] - 40];
    await drag(page, center, next);
    await ready();
    const now = await position(frame, '0');
    assert.ok(Math.hypot(now[0] - next[0], now[1] - next[1]) < 2, 'Card did not move to pointer');
    if (id !== 'custom-node/g2-activity-chart')
      assert.equal(await get(() => graph.getNodeData('0').style.innerHTML.textContent), previous);
    const zoom = await get(() => graph.getZoom());
    await page.mouse.wheel(0, -125);
    await until((z) => graph.getZoom() > z, zoom);
    if (id === 'node/html') {
      await frame.getByRole('button', { name: '调用 · 0' }).first().click();
      await frame.getByRole('button', { name: '调用 · 1' }).waitFor();
    }
    await drag(page, now, [now[0] - 18, now[1] + 22], 9, false);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await ready();
    const reset = await position(frame, '0');
    assert.ok(Math.hypot(now[0] - reset[0], now[1] - reset[1]) < 2, 'Cancelled drag changed position');
  }
});
test('lens radius, distortion, drag position and endpoint filters', async () => {
  for (const id of ['fisheye/custom', 'edge-filter-lens/basic']) {
    await open('plugin/' + id);
    const box = await bounds();
    const p = [box.x + box.width * 0.4, box.y + box.height * 0.6];
    await page.mouse.click(...p);
    const begin = await get(() => graph.getPlugins().find((p) => p.key === 'lens').r);
    const zoom = await get(() => graph.getZoom());
    await page.mouse.wheel(0, -100);
    await until((r) => graph.getPlugins().find((p) => p.key === 'lens').r > r, begin);
    assert.equal(await get(() => graph.getZoom()), zoom);
    if (id.startsWith('fisheye')) {
      await drag(page, p, [p[0], p[1] - 40]);
      await ready();
      assert.ok(await get(() => graph.getPlugins().find((p) => p.key === 'lens').d > 3));
      await choose('边框', '隐藏');
      assert.equal(await get(() => graph.getPlugins().find((p) => p.key === 'lens').stroke), 'transparent');
    } else {
      await choose('端点', 'either');
      assert.equal(await get(() => graph.getPlugins().find((p) => p.key === 'lens').nodeType), 'either');
    }
    await choose('触发', 'drag');
    await get(() => {
      window.focuses = [];
      graph.on('click', (e) => {
        if (e.viewport) focuses.push(e.viewport);
      });
    });
    const position = await get(() => graph.getPosition());
    await drag(page, p, [p[0] + 69, p[1] - 57]);
    await ready();
    assert.deepEqual(await get(() => graph.getPosition()), position);
    const last = await get(() => focuses.at(-1));
    assert.ok(Math.hypot(p[0] + 69 - box.x - last.x, p[1] - 57 - box.y - last.y) < 2);
    await choose('调半径', 'unset');
    await page.mouse.wheel(0, -100);
    await until((z) => graph.getZoom() > z, zoom);
  }
});

test('native arrow controls change both ends, survive a drag and export all marker types', async () => {
  await open('element/edge/arrows');
  const read = () =>
    get(() =>
      graph.getEdgeData().map((d) => {
        const { startArrow, endArrow, startArrowType, endArrowType, endArrowSize } =
          graph.getElementRenderStyle(d.id);
        return [d.id, startArrow, endArrow, startArrowType, endArrowType, endArrowSize];
      }),
    );
  const before = await read();
  assert.equal(before.length, 8);
  assert.ok(
    before.every(([id, start, end, a, b, size]) => !start && end && a === id && b === id && size === 14),
  );
  await slider('大小', 23);
  await button('双向箭头');
  await ready();
  assert.ok(
    (await read()).every(
      ([id, start, end, a, b, size]) => start && end && a === id && b === id && size === 23,
    ),
  );
  assert.equal(await frame.locator('#container svg').count(), 0);
  const [x, y] = await position(frame, 't3');
  await drag(page, [x, y], [x - 67, y + 24]);
  assert.ok((await position(frame, 't3'))[0] < x - 50);
  const png = await get(() => graph.toDataURL({ pixelRatio: 1 }));
  checkPixels(Buffer.from(png.split(',')[1], 'base64'));
  await button('单向箭头');
  await slider('大小', 14);
  assert.deepEqual(await read(), before);
  const single = await saved('native-arrows');
  assert.deepEqual([single.nodes, single.edges], [16, 8]);
});
test('radial tree folds preserve anchors, leaf spacing and the label origin', async () => {
  for (const id of [
    'layout/compact-box/radial',
    'layout/dendrogram/radial',
    'scene-case/tree-graph/radial-compact-tree',
    'scene-case/tree-graph/radial-dendrogram',
  ]) {
    await open(id);
    const start = await frame.evaluate(measureGraph);
    const anchor = await position(frame, '1');
    await get(() => {
      window.folds = [];
      for (const name of ['collapse', 'expand'])
        graph.on(name, (e) => window.folds.push(name + ':' + e.data.id));
    });
    for (const name of ['collapse', 'expand']) {
      await click('1', undefined, { clickCount: 2 });
      await until((key) => window.folds.includes(key + ':1'), name);
      await ready();
      const curr = await frame.evaluate(measureGraph);
      assert.equal(curr.nodes, start.nodes);
      assert.ok(name === 'collapse' ? curr.visible < start.visible : curr.visible === start.visible);
      assert.ok(curr.radialGap > 0, id + ' overlap on ' + name);
      const at = await position(frame, '1');
      assert.ok(Math.hypot(at[0] - anchor[0], at[1] - anchor[1]) < 1);
      assert.deepEqual(
        await get(() => graph.getTransforms().find((t) => t.type === 'place-radial-labels').center),
        await get(() => graph.getElementPosition('0')),
      );
    }
  }
});
test('investor focus locks one-hop relationships, shows rounds and restores the overview', async () => {
  await open('feature/default/unicorns-investors');
  const initial = await get(() => graph.getZoom());
  await hover('0');
  await until(() => graph.getElementState('0').includes('active'));
  const stages = await get(() =>
    graph
      .getRelatedEdgesData('0')
      .map((e) => graph.getElementRenderStyle(e.id))
      .filter((s) => s.label)
      .map((s) => s.labelText),
  );
  assert.ok(new Set(stages).size >= 4);
  await click('0');
  await until(() => {
    const [x, y] = graph.getViewportByCanvas(graph.getElementPosition('0'));
    return (
      Math.abs(x - innerWidth * 0.5) < 0.5 && Math.abs(y - innerHeight * 0.5) < 0.5 && graph.getZoom() > 0.95
    );
  });
  await page.mouse.move(15, 15);
  const choices = await get(() => ({
    expected: graph
      .getNeighborNodesData('0')
      .map((n) => n.id)
      .concat('0')
      .sort(),
    actual: graph
      .getElementDataByState('node', 'selected')
      .map((n) => n.id)
      .sort(),
    relations: graph
      .getRelatedEdgesData('0')
      .map((e) => e.id)
      .sort(),
    active: graph
      .getElementDataByState('edge', 'selected')
      .map((e) => e.id)
      .sort(),
  }));
  assert.deepEqual(choices.actual, choices.expected);
  assert.deepEqual(choices.active, choices.relations);
  await action('查看全图');
  await ready();
  assert.equal(await get(() => graph.getElementDataByState('node', 'selected').length), 0);
  assert.equal(await get(() => graph.getElementDataByState('edge', 'selected').length), 0);
  assert.ok(Math.abs(initial - (await get(() => graph.getZoom()))) < 0.01);
});
const filter = process.env.FILTER ? new RegExp(process.env.FILTER) : null;
try {
  for (const [index, [title, fn]] of tests.entries()) {
    if (filter && !filter.test(title)) continue;
    const started = Date.now();
    const record = { title };
    page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'zh-CN', acceptDownloads: true });
    page.setDefaultTimeout(Number(process.env.TEST_TIMEOUT) || 9000);
    log = issuesFor(page, server.origin);
    try {
      await fn();
      verifyLog(log);
      console.log('PASS', title);
    } catch (error) {
      record.error = String(error.stack || error)
        .replaceAll(root, '.')
        .replaceAll(process.cwd(), '.')
        .slice(0, 1200);
      if (log.errors.length) record.console = log.errors;
      report.failed.push(title);
      console.error('FAIL', title, record.error, log.errors);
      await page.screenshot({ path: join(photos, 'error-' + index + '.png'), timeout: 5000 }).catch(() => {});
    } finally {
      await page.close().catch(() => {});
      if (log.warnings.length) record.warnings = [...new Set(log.warnings)];
      record.ms = Date.now() - started;
      report.checks.push(record);
    }
  }
} finally {
  await browser.close();
  server.close();
  report.finished = new Date().toISOString();
  const filename = filter ? 'gallery-ui-subset' : engine === 'chrome' ? 'gallery-ui' : 'gallery-ui-' + engine;
  await writeFile(join(out, filename + '.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(
  'Gallery UI',
  report.checks.length - report.failed.length,
  'passed and',
  report.failed.length,
  'failed',
);
assert.ok(report.checks.length, 'No gallery interaction tests selected');
assert.deepEqual(report.failed, []);
