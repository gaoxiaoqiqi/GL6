import { launch } from '../scripts/browser.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, access } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { digest, collect } from '../bench/aggregate.mjs';
import { windowTable } from '../bench/windows.mjs';
import { checkBudgets } from '../bench/budgets.mjs';

const draft = process.argv.includes('--draft');
// The release job ships benchmarks recorded on reference hardware for an earlier bundle. Then the
// summary cannot be regenerated from the current dist, so only the bundle-independent checks run.
const stale = process.env.ALLOW_STALE_BENCHMARKS === '1';
const dir = process.env.REPORT_OUTPUT || (draft ? '.temp/report' : 'reports');
const data = JSON.parse(await readFile(join(dir, 'summary.json'), 'utf8'));
const active = data.cases.filter((c) => c.results.length || c.independent.length);
if (!draft) {
  assert.equal(data.missing.length, 0);
  assert.equal(active.length, 8);
  assert.equal(data.viewport.matched, 10);
  assert.equal(data.viewport.samples.length, 4);
  assert.deepEqual(data.checks, checkBudgets(data));
  if (!stale) {
    const regenerated = await collect(join(dir, 'raw'));
    regenerated.checks = checkBudgets(regenerated);
    assert.deepEqual(
      data,
      JSON.parse(JSON.stringify(regenerated)),
      'Summary must reproduce from delivered data',
    );
  }
  const csv = await readFile(join(dir, 'windows.csv'), 'utf8');
  assert.equal(csv, await windowTable(join(dir, 'raw')));
  const [header, ...records] = csv
    .trimEnd()
    .split('\r\n')
    .map((line) => line.split(','));
  assert.equal(records.length, 191);
  assert.ok(records.every((row) => row.length === header.length));
  assert.ok(records.every((row) => (row[10] === '1' ? Number(row[16]) > 0 : row[16] === '')));
  console.log('PASS reproducible report and', records.length, 'CSV windows');
  if (!stale) assert.equal(data.environment.hashes['dist/gl6.min.js'], await digest('dist/gl6.min.js'));
  const reasons = data.cases
    .flatMap((c) => [...c.results, ...c.independent])
    .filter((r) => !r.imageStats?.centers || !r.imageStats?.darkWindows);
  assert.deepEqual(reasons, []);
}
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, offline: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
const images = () =>
  page.evaluate(async () => {
    await Promise.all(Array.from(document.images, (img) => img.decode()));
    return Array.from(document.images, (img) => [img.naturalWidth, img.naturalHeight]);
  });
async function validate(c, independent = false) {
  const g = c.id === 'E' ? data.capacity : independent ? c.independent : c.results;
  const primary = c.id.startsWith('D') ? 'next' : 'time';
  await page.getByRole('button', { name: /帧间隔 P95|提交至下帧 P95/ }).click();
  assert.equal(await page.locator('#title').textContent(), c.title);
  assert.equal(await page.locator('#rawbody tr').count(), g.length);
  assert.equal(await page.locator('#chart .series').count(), g.length);
  for (const [i, r] of g.entries()) {
    const label = await page.locator('#chart .value').nth(i).textContent();
    assert.ok(
      label.includes(
        r[primary].p95.median.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      ),
      label,
    );
    await access(join(dir, r.raw));
  }
  const sizes = await images();
  assert.ok(sizes.length > 0 && sizes.every(([w, h]) => w === 1920 && h === 1080));
  for (const label of ['首次命中', c.id.startsWith('D') ? '完成批数' : '操作数', 'JS 堆']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    assert.equal(await page.locator('#metrics [aria-pressed="true"]').textContent(), label);
    assert.equal(await page.locator('#rawbody a').count(), g.length);
  }
}
try {
  await mkdir('.temp', { recursive: true });
  await page.goto(pathToFileURL(join(dir, 'index.html')).href);
  await images();
  await page.screenshot({ path: '.temp/report-desktop.png' });
  assert.deepEqual(await page.evaluate(() => JSON.parse(document.getElementById('data').textContent)), data);
  for (const [k, c] of active.entries()) {
    await page.locator('#scenes button').nth(k).click();
    await validate(c, !c.results.length);
    if (c.results.length && c.independent.length) {
      await page.getByRole('button', { name: '独立页面' }).click();
      await validate(c, true);
    }
    console.log('PASS report ' + c.id);
  }
  if (data.viewport) {
    await page
      .locator('#scenes button')
      .nth(active.findIndex((s) => s.id === 'E'))
      .click();
    await page.locator('#caption a').click();
    assert.ok(page.url().endsWith('#viewport'));
    const list = page.locator('#viewport-body tr');
    assert.equal(await list.count(), data.viewport.samples.length);
    for (const [index, sample] of data.viewport.samples.entries()) {
      const cells = await list.nth(index).locator('td').allTextContents();
      assert.equal(cells[1], sample.method);
      assert.equal(cells[2], sample.renders + ' 次');
      assert.equal(cells[3], sample.operations.toLocaleString('en-US'));
      assert.equal(cells[4], sample.median.toFixed(1) + ' ms');
      const image = list.nth(index).locator('a');
      assert.equal(await image.getAttribute('href'), sample.image);
      assert.deepEqual(
        await image.evaluate(async (a) => {
          const i = new Image();
          i.src = a.href;
          await i.decode();
          return [i.naturalWidth, i.naturalHeight];
        }),
        [1920, 1080],
      );
    }
    await page.locator('#viewport').screenshot({ path: '.temp/report-viewport.png' });
    console.log('PASS retained quality, paired and combined viewport samples');
  }
  await page.locator('#log').uncheck();
  assert.equal(await page.locator('#checkbody tr').count(), data.checks.length);
  const traceRows = [
    ...(data.presentation || []),
    ...active.find((s) => s.id === 'D').results.map((r) => r.probe),
  ].filter(Boolean);
  assert.equal(await page.locator('#tracebody tr').count(), traceRows.length);
  for (const [idx, t] of traceRows.entries()) {
    const cells = await page.locator('#tracebody tr').nth(idx).locator('td').allTextContents();
    assert.equal(cells[2], t.capture.samples + ' / ' + t.inputs);
    assert.equal(cells[4], t.display.samples + ' / ' + t.inputs);
    const duration = (ms) =>
      ms.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ms';
    assert.equal(cells[3], duration(t.capture.p95));
    assert.equal(cells[5], t.display.samples ? duration(t.display.p95) : '—');
  }
  if (!draft) {
    for (const h of await page.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))))
      if (h && !h.startsWith('#')) await access(join(dir, h));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const candidate of ['C', 'D', 'E']) {
    const idx = active.findIndex((s) => s.id === candidate);
    if (idx < 0) continue;
    await page.locator('#scenes button').nth(idx).click();
    for (const label of ['首次命中', candidate === 'D' ? '提交至下帧 P95' : '帧间隔 P95']) {
      await page.getByRole('button', { name: label, exact: true }).click();
      const fit = await page.locator('#chart .value').evaluateAll((els) =>
        els.every((e) => {
          const { left, right } = e.getBoundingClientRect();
          return left > 0 && right <= innerWidth && e.scrollWidth <= e.offsetWidth + 1;
        }),
      );
      assert.ok(fit, 'Measured value does not fit the viewport: ' + candidate + ' ' + label);
    }
  }
  await page.locator('#scenes button').nth(0).click();
  await images();
  await page.screenshot({ path: '.temp/report-mobile.png' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  console.log('PASS local data, embedded chart values, screenshot links and mobile layout');
} finally {
  await browser.close();
}
