import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { gpuInfo, launch } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { digest, cameraHashes, checkViewport, cases, order, steps } from './viewport-check.mjs';

// GL6-only supplement. The three-engine suite always uses the two public
// operations common to all implementations, in the original bench/page.mjs.
const check = process.argv.includes('--check');
const dir = resolve(process.env.OUT || (check ? 'reports/raw/viewport' : '.temp/viewport'));
const out = join(dir, 'results.json');
async function measure() {
  const hashes = await cameraHashes();
  const report = {
    started: new Date().toISOString(),
    hashes,
    ms: Number(process.env.MS || 30000),
    runs: Number(process.env.RUNS || 5),
    warmup: 1500,
    width: 1920,
    height: 1080,
    dpr: 1,
    results: [],
  };
  assert.ok(Number.isInteger(report.runs) && report.runs > 0 && report.ms > 0);
  await mkdir(dir, { recursive: true });
  const browser = await launch('chrome');
  const server = await serve();
  report.browser = browser.version();
  try {
    for (const name of cases) {
      for (let i = 0; i < report.runs; i++) {
        const page = await browser.newPage({
          viewport: { width: report.width, height: report.height },
          deviceScaleFactor: report.dpr,
        });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text());
        });
        try {
          await page.goto(server.origin + '/bench/');
          report.gpu ||= await page.evaluate(gpuInfo);
          await page.addScriptTag({ url: server.origin + '/dist/gl6.min.js' });
          await page.waitForFunction(() => window.benchmark);
          await page.evaluate(async (name) => {
            await benchmark.setup({ engine: 'gl6', name });
            window.pose = async (t, mode) => {
              const zoom = 0.975 + 0.025 * Math.cos(t / 1100);
              const dx = 25 * Math.sin(t / 600),
                dy = 20 * Math.sin(t / 750);
              if (mode === 'paired') {
                await graph.zoomTo(zoom, false, [960, 540]);
                await graph.translateTo([dx, dy], false);
              } else {
                await graph.setViewport({ zoom, center: [960 - dx / zoom, 540 - dy / zoom] }, false);
              }
            };
          }, name);
          const row = {
            name,
            run: i,
            order: i % 2 ? order.slice().reverse() : order.slice(),
            t: steps[i % steps.length],
            images: {},
            windows: {},
          };
          for (const mode of row.order) {
            row.windows[mode] = await page.evaluate(
              async ({ mode, warmup, ms }) => {
                const raf = () => new Promise((resolve) => requestAnimationFrame(resolve));
                async function run(duration) {
                  const gaps = [];
                  const before = graph.getStats().renderedFrames;
                  const start = await raf();
                  let previous = start;
                  while (previous - start < duration) {
                    await pose(previous - start, mode);
                    const next = await raf();
                    gaps.push(next - previous);
                    previous = next;
                  }
                  const stats = graph.getStats();
                  gaps.sort((a, b) => a - b);
                  return {
                    operations: gaps.length,
                    elapsed: previous - start,
                    draws: stats.renderedFrames - before,
                    median: gaps[Math.floor(gaps.length / 2)],
                    p95: gaps[Math.ceil(gaps.length * 0.95) - 1],
                    max: gaps.at(-1),
                    nodes: stats.nodes,
                    edges: stats.renderedEdges,
                    labels: stats.labels,
                    dropped: stats.droppedSprites,
                  };
                }
                await pose(0, mode);
                await run(warmup);
                return run(ms);
              },
              { mode, warmup: report.warmup, ms: report.ms },
            );
          }
          // Start both paths at identity, then capture a common non-zero sample.
          for (const mode of order) {
            await page.evaluate(
              async ({ mode, t }) => {
                await pose(0, mode);
                await pose(t, mode);
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              },
              { mode, t: row.t },
            );
            const png = await page.screenshot();
            row.images[mode] = digest(png);
            if (i === 0 || row.images.paired !== row.images[mode])
              await writeFile(join(dir, name + '-' + mode + '-' + i + '.png'), png);
          }
          assert.deepEqual(errors, []);
          report.results.push(row);
          await writeFile(out, JSON.stringify(report, null, 2) + '\n');
          console.log(
            name,
            i,
            row.order.join(' then '),
            ...order.map((k) => row.windows[k].p95.toFixed(2)),
            row.images.paired === row.images.combined ? 'identical' : 'CHECK',
          );
        } finally {
          await page.close();
        }
      }
    }
    report.finished = new Date().toISOString();
    await writeFile(out, JSON.stringify(report, null, 2) + '\n');
    return report;
  } finally {
    server.close();
    await browser.close();
  }
}
const report = check ? JSON.parse(await readFile(out, 'utf8')) : await measure();
const summary = await checkViewport(dir, report, check);
for (const sample of summary.samples)
  console.log(sample.name, sample.method, 'ops', sample.operations, 'P95', sample.median.toFixed(1), 'ms');
