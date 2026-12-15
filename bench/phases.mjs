import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launch, gpuInfo } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { workloads } from './data.mjs';

const dir = process.env.OUT || '.temp/phases';
await mkdir(dir, { recursive: true });
const browser = await launch(),
  server = await serve();
const ms = Number(process.env.MS || 5000),
  warmup = Number(process.env.WARMUP || 1500);
const report = { date: new Date().toISOString(), browser: browser.version(), ms, warmup, results: [] };
try {
  for (const name of ['A', 'B', 'C', 'D', 'E']) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    try {
      await page.goto(server.origin + '/bench/');
      report.gpu ||= await page.evaluate(gpuInfo);
      await page.addScriptTag({ url: server.origin + '/dist/gl6.min.js' });
      await page.waitForFunction(() => window.benchmark);
      const row = await page.evaluate(
        async ({ name, ms, warmup }) => {
          const settings = await benchmark.setup({ engine: 'gl6', name });
          const initial = graph.getStats();
          await benchmark.run({ ms: warmup, warmup: 0 });
          const original = graph.surface.paint;
          const records = [];
          let layouts = 0;
          graph.on('beforelayout', () => layouts++);
          // Capture every rendering pass, including both calls in a paired camera operation.
          // This instrumentation runs in a separate diagnostic sample.
          graph.surface.paint = function (...args) {
            const result = original.apply(this, args);
            records.push(graph.getStats());
            return result;
          };
          let result;
          try {
            result = await benchmark.run({ ms, warmup: 0 });
          } finally {
            graph.surface.paint = original;
          }
          const summary = {};
          for (const key of [
            'sceneMs',
            'atlasMs',
            'submitMs',
            'overlayMs',
            'frameMs',
            'drawCalls',
            'uploadedBytes',
            'bufferBytes',
            'textureBytes',
            'nodes',
            'renderedEdges',
            'renderedSegments',
            'labelCandidates',
            'labels',
            'droppedSprites',
            'fullBuilds',
          ]) {
            const series = records.map((r) => r[key]).sort((a, b) => a - b);
            const n = series.length;
            summary[key] = {
              min: series[0],
              median: series[Math.floor(n / 2)],
              p95: series[Math.ceil(0.95 * n) - 1],
              max: series.at(-1),
            };
          }
          benchmark.dispose();
          return {
            name,
            settings,
            initial,
            operations: result.frame.samples,
            passes: records.length,
            layouts,
            summary,
          };
        },
        { name, ms, warmup },
      );
      const [n, m, labels] = workloads[name];
      const s = row.summary;
      report.results.push(row);
      await writeFile(dir + '/results.json', JSON.stringify(report, null, 2) + '\n');
      console.log(
        name,
        row.operations,
        row.passes,
        s.drawCalls.median,
        s.uploadedBytes.median,
        s.frameMs.p95,
      );
      assert.ok(row.passes > 0);
      assert.equal(row.layouts, 0);
      assert.equal(s.fullBuilds.max, row.initial.fullBuilds);
      assert.equal(s.nodes.min, n);
      assert.equal(s.renderedEdges.min, m);
      assert.equal(s.labels.min, labels);
      assert.equal(s.droppedSprites.max, 0);
      if (name === 'D') assert.ok(s.uploadedBytes.max <= 6400);
      if (name === 'C') assert.ok(s.uploadedBytes.max <= 96);
      if (!['C', 'D'].includes(name)) assert.equal(s.uploadedBytes.max, 0);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
