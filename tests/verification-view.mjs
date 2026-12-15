import { strict as assert } from 'node:assert';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from '../scripts/browser.mjs';
import { verificationPage } from '../scripts/verification-view.mjs';
import { issuesFor, verifyLog, waitForExample, measureGraph } from './gallery-helpers.mjs';
const root = resolve(process.env.VERIFICATION_DIR || 'reports');
const dir = join(root, 'verification');
const index = join(dir, 'index.html');
const data = JSON.parse(await readFile(join(dir, 'summary.json'), 'utf8'));
const current = await readFile(index, 'utf8');
assert.ok(current === (await verificationPage(root)), 'Rebuild the verification viewer before distribution');
for (const marker of ['/* STYLE */', '/* RECORDS */', '/* VIEWER */']) assert.ok(!current.includes(marker));
const browser = await launch('chrome');
const photos = resolve('.temp/verification-view');
await mkdir(photos, { recursive: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
const log = issuesFor(page);
page.setDefaultTimeout(8000);
const go = async (key) => {
  await page.click('#nav a[href="#' + key + '"]');
  await page.waitForSelector('#nav a[href="#' + key + '"][aria-current]');
};
const shot = (name) => page.screenshot({ path: join(photos, name + '.png') });
const narrow = async () =>
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth === innerWidth),
    true,
    'Unexpected horizontal overflow',
  );
try {
  await page.goto(pathToFileURL(index).href);
  assert.equal(await page.locator('#summary a').count(), 5);
  assert.equal(await page.locator('details.example').count(), data.gallery.examples);
  assert.equal(await page.locator('details.example p.download').count(), data.gallery.downloads);
  assert.equal(await page.locator('details.example tbody tr').count(), data.gallery.renderChecks);
  await page.evaluate(async () => {
    const images = [...document.images];
    for (const img of images) img.loading = 'eager';
    await Promise.all(images.map((img) => img.decode()));
  });
  await shot('desktop');
  await narrow();
  await page.click('#show-diff');
  assert.equal(await page.locator('.compare tbody tr').count(), data.compatibility.differences.length);
  assert.match(await page.locator('.compare tbody').innerText(), /focusedAfterRotation/);
  await page.click('#clear');
  assert.equal(await page.locator('.compare tbody tr').count(), data.compatibility.observations);
  await go('browser');
  assert.equal(await page.locator('details.matrix .check').count(), data.totalScenarios);
  await page.fill('#search', 'WebGL context loss');
  assert.ok((await page.locator('details.matrix').count()) >= 3);
  await page.locator('details.matrix summary').first().click();
  await page.waitForSelector('.matrix[open] .check');
  await go('unit');
  assert.ok((await page.locator('.check').count()) > data.unit.pass);
  await go('interactions');
  assert.equal(await page.locator('.check').count(), data.gallery.interactionChecks);
  await go('gallery');
  await page.selectOption('#category', 'layout');
  assert.equal(await page.locator('details.example').count(), 52);
  await page.fill('#search', 'run-in-web-worker');
  await page.click('details.example summary');
  assert.equal(await page.locator('details.example[open] tbody tr').count(), 4);
  assert.match(await page.locator('details.example[open] tbody').innerText(), /Chrome 窄屏/);
  assert.match(
    await page.locator('details.example[open] p.download').innerText(),
    /gl6-layout-fruchterman-run-in-web-worker\.html/,
  );
  await page.evaluate(() => scrollTo(0, 0));
  await shot('filtered');
  await page.setViewportSize({ width: 390, height: 844 });
  await narrow();
  await shot('mobile');
  for (const route of ['compat', 'unit', 'browser', 'interactions', 'gallery']) {
    await go(route);
    await narrow();
  }
  await page.fill('#search', 'element/node/circle');
  await page.click('details.example summary');
  await page.click('details.example .open');
  const frame = await waitForExample(page);
  assert.equal((await frame.evaluate(measureGraph)).nodes, 9);
  verifyLog(log);
  console.log(
    'Verified raw records, example tables, compatibility differences, interactive filters, narrow viewport and offline launch',
  );
} finally {
  await browser.close();
}
