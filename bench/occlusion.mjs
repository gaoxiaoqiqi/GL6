import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkImage } from './quality.mjs';
import { digest } from './aggregate.mjs';
import { launch, gpuInfo } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';

// Diagnostic only. No timing from the label-free frame is used in performance comparisons.
const out = process.env.OUT || '.temp/occlusion';
const bench = process.env.REPORT_INPUT || 'reports/raw';
await mkdir(out, { recursive: true });
const server = await serve();
const browser = await launch();
const r = {
  date: new Date().toISOString(),
  browser: browser.version(),
  sha256: await digest('dist/gl6.min.js'),
};
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(server.origin + '/bench/');
  r.gpu = await page.evaluate(gpuInfo);
  await page.addScriptTag({ url: server.origin + '/dist/gl6.min.js' });
  await page.waitForFunction(() => window.benchmark);
  await page.evaluate(() => benchmark.setup({ engine: 'gl6', name: 'B' }));
  async function capture(filename) {
    const path = join(out, filename);
    await page.screenshot({ path });
    const stats = await page.evaluate(() => graph.getStats());
    assert.equal(stats.nodes, 10000);
    assert.equal(stats.renderedEdges, 30000);
    return { filename, sha256: await digest(path), labels: stats.labels, ...(await checkImage(path, 'B')) };
  }
  r.normal = await capture('with-labels.png');
  await page.evaluate(async () => {
    graph.setNode({ style: { label: false } });
    await graph.draw();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  r.control = await capture('without-labels.png');
  r.sameAsB = r.normal.sha256 === (await digest(join(bench, 'warm-BC/B-gl6-0.png')));
  r.sameAsD = r.normal.sha256 === (await digest(join(bench, 'warm-D/D-gl6-0.png')));
  r.recovered = r.normal.unmatchedCenterIds.filter((id) => !r.control.unmatchedCenterIds.includes(id));
  await writeFile(join(out, 'results.json'), JSON.stringify(r, null, 2) + '\n');
  console.log(
    'B and D initial image matches:',
    r.sameAsB,
    r.sameAsD,
    'center colors:',
    r.normal.centers,
    '→',
    r.control.centers,
  );
  assert.equal(r.normal.labels, 300);
  assert.equal(r.control.labels, 0);
  assert.equal(r.control.centers, 10000);
  assert.equal(r.recovered.length, r.normal.unmatchedCenterIds.length);
} finally {
  await browser.close();
  server.close();
}
