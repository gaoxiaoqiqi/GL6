import { strict as assert } from 'node:assert';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { launch } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { inspectGallery, sha256 } from '../scripts/gallery.mjs';
import {
  issuesFor,
  waitForExample,
  measureGraph,
  assertScene,
  checkPixels,
  verifyLog,
} from './gallery-helpers.mjs';

// Exercise direct HTTP routes, then reopen each real download in a separate
// browser context that is offline and has never visited the example site.
const root = resolve(process.env.GALLERY_ROOT || '.');
const gallery = await inspectGallery({ root });
const out = resolve(process.env.OUT || '.temp/verification');
const filter = process.env.FILTER ? new RegExp(process.env.FILTER) : null;
const rows = gallery.rows.filter((r) => !filter || filter.test(r.id));
assert.ok(rows.length, 'Empty download selection');
const browser = await launch('chrome');
const server = await serve(0, root);
const temp = await mkdtemp(join(tmpdir(), 'gl6-standalone-'));
const downloads = {
  started: new Date().toISOString(),
  browser: 'chrome',
  version: browser.version(),
  packageSha256: gallery.hash,
  contentSha256: gallery.contentHash,
  results: [],
  failed: [],
};
const filenames = new Set();
const pick = ({ nodes, edges, combos, renderer }) => ({ nodes, edges, combos, renderer });
try {
  await mkdir(out, { recursive: true });
  const host = await browser.newPage({
    viewport: { width: 1440, height: 940 },
    locale: 'zh-CN',
    acceptDownloads: true,
  });
  host.setDefaultTimeout(16000);
  const online = issuesFor(host, server.origin);
  for (const [i, row] of rows.entries()) {
    const record = { id: row.id, route: '/zh/examples/' + row.id + '/' };
    downloads.results.push(record);
    let single, download;
    try {
      online.reset();
      const expected = server.origin + record.route;
      const response = await host.goto(expected, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200);
      assert.equal(host.url(), expected);
      const frame = await waitForExample(host);
      assert.equal(await host.locator('#stage iframe').getAttribute('data-example'), row.id);
      assert.equal(await host.locator('.preview h1').innerText(), row.title);
      assert.equal(
        await host.locator('.preview-foot>a').getAttribute('href'),
        'https://g6.antv.antgroup.com' + record.route,
      );
      const original = await frame.evaluate(measureGraph);
      assertScene(row, original);
      const pending = host.waitForEvent('download');
      await host.click('#download');
      download = await pending;
      const filename = download.suggestedFilename();
      assert.equal(filename, 'gl6-' + row.id.replaceAll('/', '-') + '.html');
      assert.ok(!filenames.has(filename), 'Duplicate download name');
      filenames.add(filename);
      const file = join(temp, filename);
      await download.saveAs(file);
      const bytes = await readFile(file);
      Object.assign(record, { filename, bytes: bytes.length, sha256: sha256(bytes) });
      const text = bytes.toString('utf8');
      assert.ok(
        text.includes('gl6-index.js') && !/<script\s+[^>]*src\s*=/i.test(text),
        'External script in download',
      );
      verifyLog(online);
      single = await browser.newPage({
        viewport: { width: 1056, height: 742 },
        locale: 'zh-CN',
        offline: true,
      });
      const log = issuesFor(single),
        additional = [];
      single.on('request', (req) => {
        if (req.url().startsWith('file:') && req.url() !== pathToFileURL(file).href)
          additional.push(req.url());
      });
      await single.goto(pathToFileURL(file).href);
      await single.waitForFunction(() => window.exampleReady || window.exampleError, undefined, {
        timeout: 25000,
      });
      const result = await single.evaluate(measureGraph);
      assertScene(row, result);
      assert.deepEqual(pick(result), pick(original), 'The standalone data differs from the HTTP preview');
      const screen = checkPixels(await single.screenshot({ timeout: 9000 }));
      verifyLog(log);
      assert.deepEqual(additional, [], 'Local dependency in download');
      Object.assign(record, pick(result), { screen, offline: true });
      if (online.warnings.length || log.warnings.length)
        record.warnings = [...new Set([...online.warnings, ...log.warnings])];
      if ((i + 1) % 20 === 0 || i + 1 === rows.length)
        console.log('PASS HTTP and offline', i + 1 + '/' + rows.length, row.id);
    } catch (error) {
      record.error = String(error.stack || error)
        .replaceAll(root, '.')
        .replaceAll(temp, '(download)')
        .slice(0, 1200);
      downloads.failed.push(row.id);
      console.error('FAIL', row.id, record.error);
    } finally {
      await single?.close().catch(() => {});
      await download?.delete().catch(() => {});
    }
  }
} finally {
  await browser.close();
  server.close();
  await rm(temp, { recursive: true, force: true });
  downloads.finished = new Date().toISOString();
  const filename = filter ? 'gallery-downloads-subset.json' : 'gallery-downloads.json';
  await writeFile(join(out, filename), JSON.stringify(downloads, null, 2) + '\n');
}
console.log(
  'Standalone checks',
  rows.length - downloads.failed.length,
  'passed and',
  downloads.failed.length,
  'failed',
);
assert.deepEqual(downloads.failed, []);
