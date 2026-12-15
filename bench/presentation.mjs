import { tracePresentation, combineTraces } from './trace.mjs';
import { launch, gpuInfo } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { writeFile, mkdir } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const output = process.env.OUT || '.temp/presentation';
const count = Number(process.env.SAMPLES || 60);
const blockSize = Number(process.env.TRACE_BLOCK || 120);
assert.ok(Number.isInteger(count) && count > 0 && Number.isInteger(blockSize) && blockSize > 0);
await mkdir(output, { recursive: true });
const browser = await launch(),
  server = await serve();
const report = { date: new Date().toISOString(), browser: browser.version(), count, blockSize, results: [] };
async function collect(mode, length) {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  try {
    await p.goto(server.origin + '/bench/');
    report.gpu ||= await p.evaluate(gpuInfo);
    await p.addScriptTag({ url: server.origin + '/dist/gl6.min.js' });
    await p.waitForFunction(() => window.benchmark);
    const info = await p.evaluate(async (mode) => {
      const info = await benchmark.setup({ engine: 'gl6', name: mode === 'changes' ? 'D' : 'B' });
      if (mode === 'pointer') {
        graph.setOptions({
          behaviors: [{ type: 'hover-activate', degree: 1 }],
          node: { state: { active: { fill: '#00ff00', lineWidth: 0 } } },
        });
        await graph.draw();
      }
      window.sequence = -1;
      window.timeOrigins = [];
      graph.getCanvas().addEventListener(
        'pointermove',
        (event) => {
          const now = performance.now();
          performance.mark('gl6-input-' + sequence);
          timeOrigins[sequence] = now - event.timeStamp;
        },
        true,
      );
      return info;
    }, mode);
    return await tracePresentation(p, info, mode, length);
  } finally {
    await p.close();
  }
}
try {
  for (const mode of ['changes', 'pointer']) {
    // Chrome can stop producing screenshots during a long trace. Use bounded
    // recording sessions with independent warmups. Pool timings, never percentiles.
    const parts = [];
    for (let i = 0; i < count; i += blockSize) {
      parts.push(await collect(mode, Math.min(blockSize, count - i)));
    }
    const merged = combineTraces(parts);
    console.log(mode, 'overall', merged.capture, merged.display);
    report.results.push(merged);
    await writeFile(output + '/results.json', JSON.stringify(report, null, 2) + '\n');
  }
  assert.ok(
    report.results.every((r) => !r.dataLoss && r.inputs === count && r.capture.samples >= 0.95 * count),
  );
} finally {
  await browser.close();
  server.close();
}
