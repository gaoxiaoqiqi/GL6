import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { inspectGallery } from '../scripts/gallery.mjs';
import {
  exercisePanel,
  issuesFor,
  waitForExample,
  assertScene,
  checkPixels,
  measureGraph,
  verifyLog,
  slow,
} from './gallery-helpers.mjs';

const root = resolve(process.env.GALLERY_ROOT || '.');
const gallery = await inspectGallery({ root });
const out = resolve(process.env.OUT || '.temp/verification');
const pictures = resolve('.temp/gallery/errors');
const filter = process.env.FILTER ? new RegExp(process.env.FILTER) : null;
const rows = filter ? gallery.rows.filter((r) => filter.test(r.id)) : gallery.rows;
assert.ok(rows.length, 'Empty gallery selection');
const matrix = process.argv.includes('--matrix');
const compactOnly = process.argv.includes('--compact');
assert.ok(!compactOnly || !matrix, 'The matrix already includes compact mode');
const engines = matrix ? ['chrome', 'firefox', 'webkit'] : [process.env.BROWSER || 'chrome'];
await mkdir(out, { recursive: true });
await mkdir(pictures, { recursive: true });
const report = {
  started: new Date().toISOString(),
  version: gallery.baseline.version,
  packageSha256: gallery.hash,
  contentSha256: gallery.contentHash,
  reference: gallery.baseline,
  examples: rows.length,
  runs: [],
  failed: [],
  passed: 0,
  actions: 0,
};
const server = await serve(0, root);
async function checkEngine(engine, compact = false) {
  const surface = compact ? 'compact' : engine;
  const viewport = compact ? { width: 390, height: 844 } : { width: 1440, height: 940 };
  const dpr = compact ? 2 : 1;
  const browser = await launch(engine);
  const protocol = process.env.SERVE === '1' ? 'http' : 'file';
  const url =
    protocol === 'http'
      ? server.origin + '/examples/gallery/index.html'
      : pathToFileURL(join(gallery.dir, 'index.html')).href;
  const run = {
    browser: engine,
    version: browser.version(),
    protocol,
    viewport: [viewport.width, viewport.height],
    dpr,
    compact,
    results: [],
  };
  report.runs.push(run);
  let page, logs;
  try {
    for (const [index, row] of rows.entries()) {
      const entry = gallery.examples[row.id];
      const record = { id: row.id };
      try {
        if (!page || index % 24 === 0 || page.isClosed()) {
          if (page && !page.isClosed()) await page.close();
          page = await browser.newPage({
            viewport,
            deviceScaleFactor: dpr,
            locale: 'zh-CN',
            ...(compact ? { hasTouch: true, isMobile: true } : {}),
          });
          logs = issuesFor(page, protocol === 'http' ? server.origin : null);
          await page.goto(url + '#/' + row.id, { waitUntil: 'domcontentloaded' });
        } else {
          logs.reset();
          await page.evaluate((id) => (location.hash = '#/' + id), row.id);
        }
        await page.waitForFunction(
          (id) =>
            document.querySelector('#stage iframe')?.dataset.example === id ||
            document.querySelector('#stage-error')?.hidden === false,
          row.id,
          { timeout: 14000 },
        );
        const failed = await page.locator('#stage-error').innerText();
        if (failed) throw Error(failed);
        const frame = await waitForExample(page);
        assert.equal(await page.locator('.preview h1').innerText(), row.title);
        assert.equal(await page.locator('#tabs button').count(), entry.files.length + 2);
        assert.equal(await page.locator('.cm-editor').count(), 1, 'Missing source editor');
        assert.equal(await page.locator('#rail [aria-current="page"]').count(), 1, 'Sidebar selection');
        const ds = await page.locator('#stage iframe').getAttribute('sandbox');
        assert.ok(ds.includes('allow-scripts') && !ds.includes('allow-same-origin'), 'Isolate edited code');
        if (entry.delay) await page.waitForTimeout(Math.min(entry.delay, 330));
        const { panel, ...metrics } = await frame.evaluate(measureGraph);
        record.metrics = metrics;
        if (row.slug.startsWith('run-in-')) record.backend = panel.split(' · ')[0];
        assertScene(row, { ...metrics, panel });
        const bytes = await page.locator('#stage').screenshot({ timeout: 9500, type: 'png' });
        record.screen = checkPixels(bytes);
        if (process.env.GALLERY_SHOTS === '1') {
          const sub = resolve('.temp/gallery/screens/' + surface);
          await mkdir(sub, { recursive: true });
          await writeFile(join(sub, row.id.replaceAll('/', '-') + '.png'), bytes);
        }
        if (compact) {
          const extent = await page.evaluate(() => ({
            width: innerWidth,
            content: document.documentElement.scrollWidth,
            touch: navigator.maxTouchPoints > 0,
            scale: devicePixelRatio,
          }));
          assert.deepEqual(
            extent,
            { width: viewport.width, content: viewport.width, touch: true, scale: dpr },
            'Viewport overflow or touch emulation disabled',
          );
          assert.equal(metrics.stage[0], viewport.width, 'The preview should fill the compact viewport');
          assert.ok(metrics.stage[1] > viewport.height * 0.6, 'The preview is too short to interact with');
          const clipped = await frame.evaluate(() =>
            [...document.querySelectorAll('#panel button,#panel select,#panel input,#panel>span')]
              .filter((el) => {
                const box = el.getBoundingClientRect();
                return (
                  box.left < -0.5 ||
                  box.right > innerWidth + 0.5 ||
                  box.top < 0 ||
                  box.bottom > innerHeight ||
                  box.width < 1
                );
              })
              .map((el) => el.getAttribute('aria-label') || el.textContent),
          );
          assert.deepEqual(clipped, [], 'Off-screen control ' + clipped.join(', '));
          await page.tap('#code', { timeout: slow(5000) });
          await page.waitForSelector('#main.code-open .cm-content', { timeout: slow(4000) });
          await page.tap('#preview', { timeout: slow(5000) });
          assert.equal(await page.locator('#main.code-open').count(), 0);
          record.compactTabs = true;
        } else if (engine === 'chrome' && metrics.controls) {
          report.actions += await exercisePanel(frame, record);
        }
        assert.equal(await frame.evaluate(() => window.exampleError || ''), '', 'Late exception');
        assert.equal(
          await page.locator('#stage iframe').getAttribute('data-state'),
          'ready',
          'Iframe ready message',
        );
        verifyLog(logs);
        if (logs.warnings.length) record.warnings = [...new Set(logs.warnings)];
        report.passed++;
        if ((index + 1) % 20 === 0 || index === rows.length)
          console.log('PASS', surface, index + 1 + '/' + rows.length, row.id);
      } catch (error) {
        record.error = error.message.replaceAll(root, '.').slice(0, 780);
        if (logs?.errors.length) record.console = [...logs.errors];
        report.failed.push(surface + ' ' + row.id);
        console.error(
          'FAIL',
          surface,
          row.id,
          record.actions?.at(-1) || '',
          record.error,
          record.console || '',
        );
        await page
          ?.screenshot({
            path: join(pictures, surface + '-' + row.id.replaceAll('/', '-') + '.png'),
            timeout: 5000,
          })
          .catch(() => {});
        await page?.close().catch(() => {});
        page = null;
      }
      run.results.push(record);
    }
  } finally {
    await browser.close();
  }
}
try {
  for (const engine of engines) await checkEngine(engine, compactOnly);
  if (matrix) await checkEngine('chrome', true);
} finally {
  server.close();
  report.finished = new Date().toISOString();
  await writeFile(
    join(
      out,
      filter
        ? 'gallery-subset.json'
        : matrix
          ? 'gallery.json'
          : compactOnly
            ? 'gallery-compact.json'
            : 'gallery-' + engines[0] + '.json',
    ),
    JSON.stringify(report, null, 2) + '\n',
  );
}
console.log(
  'Gallery checks',
  report.passed,
  'passed and',
  report.failed.length,
  'failed,',
  report.actions,
  'panel actions',
);
assert.deepEqual(report.failed, []);
assert.equal(report.passed, rows.length * (engines.length + Number(matrix)));
