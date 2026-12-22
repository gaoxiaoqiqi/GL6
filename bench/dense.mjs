import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, platform, release } from 'node:os';
import { basename } from 'node:path';
import { launch, gpuInfo } from '../scripts/browser.mjs';
import { denseData, install } from './dense-page.mjs';

// Graphs where every node has an icon and a label and every edge has a label.
// BUNDLES lists browser builds to compare. Each round opens a fresh page per build and
// alternates their order, so drift of the machine affects all of them alike.
const env = process.env;
const bundles = (env.BUNDLES || 'dist/gl6.min.js').split(',');
const runs = Number(env.RUNS || 1);
const samples = Number(env.SAMPLES || 20);
const sizes = (env.SIZES || '1000,3000').split(',').map(Number);
const layouts = env.LAYOUTS !== '0';
const out = env.OUT || '.temp/dense';
for (const n of [runs, samples, ...sizes]) assert.ok(Number.isInteger(n) && n > 0, 'Invalid number');
await mkdir(out, { recursive: true });

const report = {
  date: new Date().toISOString(),
  platform: platform() + ' ' + release(),
  cpu: cpus()[0].model,
  runs,
  samples,
  bundles: await Promise.all(
    bundles.map(async (file) => ({
      file,
      sha256: createHash('sha256')
        .update(await readFile(file))
        .digest('hex'),
    })),
  ),
  results: [],
};
const browser = await launch();
report.browser = browser.version();
async function open(bundle) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setContent('<!doctype html><body style="margin:0"><div id="graph"></div>');
  await page.addScriptTag({ path: bundle });
  await page.evaluate(`window.denseData = ${denseData}; (${install})()`);
  return { page, errors };
}
try {
  for (let run = 0; run < runs; run++) {
    const order = run % 2 ? bundles.slice().reverse() : bundles;
    for (const size of sizes)
      for (const bundle of order) {
        const { page, errors } = await open(bundle);
        report.gpu ??= await page.evaluate(gpuInfo);
        const row = await page.evaluate(([n, count]) => dense.interactions(n, count), [size, samples]);
        assert.deepEqual(errors, []);
        report.results.push({ kind: 'interaction', run, bundle, size, ...row });
        await page.close();
        console.log(run, basename(bundle), size, JSON.stringify(row.summary));
      }
    if (layouts)
      for (const bundle of order) {
        const { page, errors } = await open(bundle);
        const row = await page.evaluate(() => dense.layouts());
        assert.deepEqual(errors, []);
        report.results.push({ kind: 'layout', run, bundle, ...row });
        await page.close();
        for (const [name, value] of Object.entries(row.positions))
          report.results.at(-1).positions[name] = createHash('sha256').update(value).digest('hex');
        console.log(run, basename(bundle), 'layouts', JSON.stringify(row.ms));
      }
  }
} finally {
  await browser.close();
}
const median = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];
const p95 = (list) => list.slice().sort((a, b) => a - b)[Math.ceil(list.length * 0.95) - 1];
const table = [];
const byBundle = (rows, pick) =>
  Object.fromEntries(
    bundles.map((bundle) => [
      basename(bundle),
      +pick(rows.filter((r) => r.bundle === bundle).flatMap((r) => r.value)).toFixed(1),
    ]),
  );
for (const size of sizes) {
  const rows = report.results.filter((r) => r.kind === 'interaction' && r.size === size);
  for (const name of Object.keys(rows[0].times)) {
    const values = rows.map((r) => ({ bundle: r.bundle, value: r.times[name] }));
    table.push({ size, name, unit: 'ms median', ...byBundle(values, median) });
    table.push({ size, name, unit: 'ms P95', ...byBundle(values, p95) });
  }
  for (const name of ['droppedIcons', 'droppedLabels', 'labels', 'textureMiB']) {
    const values = rows.map((r) => ({ bundle: r.bundle, value: [r.counts[name]] }));
    table.push({ size, name, unit: 'max', ...byBundle(values, (l) => Math.max(...l)) });
  }
}
const layoutRows = report.results.filter((r) => r.kind === 'layout');
for (const name of Object.keys(layoutRows[0]?.ms ?? {}))
  table.push({
    size: 600,
    name,
    unit: 'ms median',
    ...byBundle(
      layoutRows.map((r) => ({ bundle: r.bundle, value: [r.ms[name]] })),
      median,
    ),
  });
for (const name of Object.keys(layoutRows[0]?.positions ?? {}))
  report.identicalLayouts = {
    ...report.identicalLayouts,
    [name]: new Set(layoutRows.map((r) => r.positions[name])).size === 1,
  };
report.table = table;
await writeFile(out + '/results.json', JSON.stringify(report, null, 1) + '\n');
console.table(table);
if (report.identicalLayouts) console.log('Identical layout positions', report.identicalLayouts);
