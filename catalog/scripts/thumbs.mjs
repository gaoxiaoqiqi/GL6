import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { launch } from '../../scripts/browser.mjs';
import { inspectGallery, picture, sha256 } from '../../scripts/gallery.mjs';
import {
  assertScene,
  measureGraph,
  issuesFor,
  verifyLog,
  waitForExample,
  position,
  drag,
} from '../../tests/gallery-helpers.mjs';

const filter = new RegExp(process.env.FILTER || '.');
const { rows, examples, dir, codeHash } = await inspectGallery({ thumbs: false });
const actual = rows.filter((row) => filter.test(row.id));
if (!actual.length) throw Error('No matching examples');
const browser = await launch('chrome');
const results = [],
  failed = [];
const root = pathToFileURL(resolve('catalog/scripts/preview.html')).href;
const directory = '.temp/gallery/capture';
await mkdir(directory, { recursive: true });
let page, log;
const origins = new Map();
async function start() {
  if (page) await page.close();
  page = await browser.newPage({
    viewport: { width: 640, height: 400 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    reducedMotion: 'no-preference',
  });
  log = issuesFor(page);
  await page.goto(root);
  verifyLog(log);
}
async function demonstrate(frame, row) {
  const { id, slug } = row;
  const hover = async (key) => page.mouse.move(...(await position(frame, key)));
  const click = async (key, options) => page.mouse.click(...(await position(frame, key)), options);
  // Capture observable states using the same pointer and view APIs available to the user.
  if (id === 'feature/default/theme') {
    // Render the four real themes at the same zoom and place them in overlapping cards.
    await frame.evaluate(async () => {
      const chooser = document.querySelector('#panel select');
      const view = document.createElement('aside');
      view.style.cssText = 'position:fixed;inset:0;background:white;overflow:hidden';
      await graph.zoomBy(3.9, false);
      for (const [i, theme] of ['Light', 'Dark', 'Blue', 'Yellow'].entries()) {
        chooser.value = theme;
        await chooser.onchange();
        const sample = new Image();
        sample.src = await graph.toDataURL({ mode: 'viewport', pixelRatio: 1.25 });
        await sample.decode();
        Object.assign(sample.style, {
          position: 'absolute',
          width: '249px',
          height: '267px',
          objectFit: 'cover',
          left: 28 + i * 111 + 'px',
          top: 24 + i * 27 + 'px',
          boxShadow: '0 13px 24px rgba(15,36,61,.16)',
          border: '1px solid rgba(78,94,148,.08)',
          borderRadius: '4px',
        });
        view.append(sample);
      }
      document.body.append(view);
    });
  }
  if (id === 'scene-case/default/music-festival')
    await frame.evaluate(async () => {
      await graph.fitView({ padding: 9 });
    });
  if (id.startsWith('behavior/canvas/')) {
    if (slug === 'zoom') {
      await page.mouse.move(320, 200);
      await page.mouse.wheel(0, -96);
    }
    if (slug === 'scroll-y') await page.mouse.wheel(0, 32);
    if (slug === 'scroll-xy') await page.mouse.wheel(54, 18);
    if (slug === 'drag') await drag(page, [48, 106], [101, 117]);
    if (slug === 'scroll-and-zoom') {
      await page.mouse.move(315, 186);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, 222);
      await page.keyboard.up('Control');
    }
  }
  if (id.startsWith('behavior/highlight-element/')) await hover('0');
  if (id === 'behavior/focus/basic') await click('a');
  if (id === 'behavior/select/click') await click('1');
  if (id === 'behavior/select/brush') await drag(page, [172, 52], [370, 282], 8, false);
  if (id === 'behavior/select/brush-combo') await drag(page, [55, 60], [330, 300], 8, false);
  if (id === 'behavior/select/lasso') {
    await page.mouse.move(280, 127);
    await page.mouse.down();
    for (let i = 0; i <= 20; i++)
      await page.mouse.move(280 + 132 * Math.sin(i / 3.2), 225 - 98 * Math.cos(i / 3.2));
  }
  if (id.startsWith('behavior/create-edge/') && slug !== 'between-combos') {
    if (slug === 'by-drag') await drag(page, await position(frame, '0'), [335, 224], 12, false);
    else {
      await click('0');
      if (slug === 'custom-edge-style') await click('4');
      else await page.mouse.move(255, 160);
    }
  }
  if (id === 'behavior/combo/collapse-expand') await click('B');
  if (id === 'behavior/combo/basic') await frame.evaluate(() => graph.collapseElement('A'));
  if (id === 'behavior/update-label/update') await hover('1');
  if (id === 'behavior/inner-event/basic') await page.mouse.click(...(await position(frame, '0', [0, -26])));
  if (id.startsWith('plugin/tooltip/')) {
    if (slug === 'basic') await hover('6');
    else if (slug === 'click') await click('7');
    else await click('13');
  }
  if (id === 'plugin/contextmenu/basic') await click('6', { button: 'right' });
  if (id.startsWith('plugin/snapline/')) {
    const from = await position(frame, '4'),
      target = await position(frame, '1');
    await drag(
      page,
      from,
      [target[0] + (slug === 'basic' ? 6 : 2), from[1] + (slug === 'basic' ? 19 : 42)],
      15,
      false,
    );
  }
  if (id === 'plugin/timebar/time') await frame.evaluate(() => graph.getPluginInstance('timebar').filter(7));
  if (id === 'plugin/legend/click') await frame.locator('.gl6-legend button').first().click();
  if (id === 'feature/default/unicorns-investors') {
    await click('0');
    await page.waitForTimeout(450);
    await frame.evaluate(() => graph.zoomTo(0.66, false));
    await hover('0');
  }
  if (id.endsWith('fix-size')) await frame.evaluate(() => graph.zoomBy(0.62));
  if (id.startsWith('animation/viewport/')) {
    if (slug === 'zoom') await frame.evaluate(() => graph.zoomBy(1.23, false));
    if (slug === 'rotate') await frame.evaluate(() => graph.rotateBy(-25));
    if (slug === 'translate') await frame.evaluate(() => graph.translateBy([56, 0]));
  }
  if (id === 'animation/basic/combo-collapse-expand')
    await frame.evaluate(() => graph.collapseElement('B', { animation: false }));
  if (id === 'animation/basic/exit')
    await frame.evaluate(() => graph.hideElement(['12', '13', '14', '15'], false));
  if (id === 'animation/basic/update')
    await frame.evaluate(() => graph.setElementState({ a: ['large', 'warm'], wire: ['warm'] }));
  if (row.section === 'algorithm' && slug === 'label-propagation')
    await frame.evaluate(() => graph.rotateBy(12));
  if (id === 'layout/force-directed/drag-fixed') {
    const from = await position(frame, '0');
    await drag(page, from, [from[0] + 20, from[1] - 16]);
    await page.waitForTimeout(230);
  }
}
try {
  for (const [i, row] of actual.entries()) {
    if (!page || i % 18 === 0) await start();
    log.reset();
    let record = { id: row.id };
    try {
      await page.mouse.move(0, 0);
      await page.evaluate(async ({ id, title }) => {
        const entry = GL6Examples[id];
        await Promise.all(entry.libraries.map(GL6Frames.asset));
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts allow-modals allow-downloads');
        frame.setAttribute('allow', 'fullscreen');
        frame.srcdoc = GL6Frames.page({
          entry,
          codes: GL6Frames.sources(entry),
          title,
          thumbnail: !id.includes('run-in-'),
        });
        document.body.replaceChildren(frame);
      }, row);
      const frame = await waitForExample(page, 'iframe');
      if (examples[row.id].delay) await page.waitForTimeout(examples[row.id].delay);
      const metrics = await frame.evaluate(measureGraph);
      Object.assign(record, { metrics });
      assertScene(row, metrics);
      await demonstrate(frame, row);
      await page.waitForTimeout(110);
      const image = await page.screenshot({ type: 'jpeg', quality: 88, timeout: 15000 });
      const file = picture(row),
        hash = sha256(image);
      const error = await frame.evaluate(() => window.exampleError);
      if (error) throw Error(error);
      verifyLog(log);
      if (origins.has(hash)) console.log('Identical screens', origins.get(hash), row.id);
      origins.set(hash, row.id);
      await writeFile(join(dir, 'thumbs', file), image);
      record = { ...record, hash, bytes: image.length, warnings: [...log.warnings] };
      console.log('OK', i + 1, row.id, metrics.visible, metrics.visibleEdges, image.length);
    } catch (error) {
      record.error = error.message.slice(0, 850);
      record.console = [...log.errors];
      failed.push(row.id);
      console.error('FAILED', row.id, record.error, record.console);
      await page
        .screenshot({ path: join(directory, row.id.replaceAll('/', '-') + '.png'), timeout: 5000 })
        .catch(() => {});
    } finally {
      await page.mouse.up().catch(() => {});
      results.push(record);
    }
  }
  console.log('Screenshots:', results.length - failed.length, 'of', results.length, 'failed:', failed);
  await writeFile(
    join(directory, process.env.FILTER ? 'subset.json' : 'results.json'),
    JSON.stringify({ codeHash, results }, null, 2) + '\n',
  );
  if (failed.length) process.exitCode = 1;
  if (!process.env.FILTER && !failed.length) await inspectGallery();
} finally {
  await browser.close();
}
