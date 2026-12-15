import { build, stop } from 'esbuild';
import { tracePresentation, traceIsolated } from './trace.mjs';
import { recordWindowTime } from './wall.mjs';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { workloads } from './data.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, totalmem, platform, release } from 'node:os';
import { PNG } from 'pngjs';
import { serve } from '../scripts/serve.mjs';
import { launch, gpuInfo } from '../scripts/browser.mjs';

const env = process.env;
const engines = (env.ENGINES || 'canvas,webgl,gl6').split(',');
const cases = (env.CASES || 'smoke').split(',');
const runs = Number(env.RUNS || 1);
const ms = Number(env.MS || 3000);
const dpr = Number(env.DPR || 1);
const out = env.OUT || '.temp/bench';
const adaptive = !!Number(env.ADAPTIVE || 0);
const replays = Number(env.REPLAYS || 1);
for (const k of engines)
  if (!['gl6', 'canvas', 'webgl'].includes(k)) throw new Error('Unsupported engine ' + k);
for (const k of cases) if (!Object.hasOwn(workloads, k)) throw new Error('Unsupported case ' + k);
for (const value of [ms, runs, replays])
  if (!(Number.isInteger(value) && value > 0)) throw new Error('Invalid MS, RUNS or REPLAYS');
if (!Number.isFinite(dpr) || dpr <= 0) throw new Error('Invalid DPR');
if (adaptive && engines.some((k) => k !== 'gl6')) throw new Error('ADAPTIVE measures GL6 only');
await mkdir(out, { recursive: true });
if (engines.some((e) => e !== 'gl6'))
  await build({
    entryPoints: ['bench/g6-entry.mjs'],
    outfile: '.temp/g6.js',
    bundle: true,
    target: 'es2021',
    minify: true,
  });
// A single prebuilt G6 bundle serves the entire run, including multi-hour trials.
await stop();
const server = await serve();
const report = {
  replays,
  warmupMs: Number(env.WARMUP ?? 1000),
  sampleTimeoutMs: ms * replays + Number(env.TIMEOUT || 90000),
  date: new Date().toISOString(),
  platform: platform() + ' ' + release(),
  cpu: cpus()[0].model,
  memory: totalmem(),
  ms,
  runs,
  dpr,
  adaptive,
  results: [],
};
const bundles = engines.map((e) => (e === 'gl6' ? 'dist/gl6.min.js' : '.temp/g6.js'));
report.sha256 = {};
for (const file of new Set([...bundles, 'bench/data.mjs', 'bench/page.mjs']))
  report.sha256[file] = createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
const browser = await launch();
report.browser = browser.version();
function pixels(buf, [x, y]) {
  const { width, height, data } = PNG.sync.read(buf);
  const index = 4 * (Math.floor(y * dpr) * width + Math.floor(x * dpr));
  let ink = 0,
    red = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 248 || data[i + 1] < 248 || data[i + 2] < 248) ink++;
    if (data[i] > 160 && data[i + 1] < 100 && data[i + 2] < 120) red++;
  }
  return { width, height, ink, red, probeColor: Array.from(data.slice(index, index + 3)) };
}
async function sample(page, engine, name, run, row) {
  const errors = (row.errors = []);
  page.on('pageerror', (e) => {
    if (errors.length < 5) errors.push(String(e).slice(0, 400));
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && errors.length < 5) errors.push(m.text().slice(0, 400));
  });
  await page.goto(server.origin + '/bench/');
  if (!report.gpu) report.gpu = await page.evaluate(gpuInfo);
  await page.addScriptTag({ url: server.origin + (engine === 'gl6' ? '/dist/gl6.min.js' : '/.temp/g6.js') });
  await page.waitForFunction(() => window.benchmark);
  const start = Date.now();
  const info = (row.initial = await page.evaluate((params) => benchmark.setup(params), {
    engine,
    name,
    adaptive,
  }));
  await page.mouse.move(...info.probe);
  await page.waitForFunction(() => benchmark.hit().lastHit, null, { timeout: 1500 }).catch(() => {});
  const hit = (row.hit = await page.evaluate(() => benchmark.hit()));
  row.hostMsToProbe = Date.now() - start;
  const shot = await page.screenshot({ timeout: Number(env.SHOT_TIMEOUT || 120000) });
  row.pixels = pixels(shot, info.probe);
  if (!run || hit.lastHit !== 'n0' || row.pixels.ink < 1000)
    await writeFile(out + '/' + name + '-' + engine + '-' + run + '.png', shot);
  row.valid = hit.lastHit === 'n0' && row.pixels.ink > 1000 && row.pixels.red > 0 && !errors.length;
  const repeat = () => page.evaluate((opts) => benchmark.run(opts), { ms, warmup: report.warmupMs });
  if (replays > 1) {
    console.log('ready', name, engine, Math.round(info.paintMs), 'ms', hit.lastHit);
    await writeFile(out + '/partial.json', JSON.stringify(row, null, 2) + '\n');
  }
  const result = await repeat();
  Object.assign(row, result);
  if (replays > 1) {
    // Extra runs exercise the exact same absolute animation on an already mounted graph.
    // These are independent timing windows. They never count as new first-render samples.
    row.additionalWindows = [];
    for (let i = 1; i < replays; i++) {
      console.log('window', name, engine, i, 'of', replays);
      await writeFile(out + '/partial.json', JSON.stringify(row, null, 2) + '\n');
      row.additionalWindows.push(await repeat());
    }
    await writeFile(out + '/partial.json', JSON.stringify(row, null, 2) + '\n');
    if (!run && replays === 5 && engine === 'webgl') await recordWindowTime(out, name);
    console.log(
      'measured',
      name,
      engine,
      replays,
      'windows',
      [row, ...row.additionalWindows].map((w) => w.frame.samples),
    );
  }
  if (!run && name === 'D' && Number(env.TRACE_BATCHES) > 0) {
    // Keep CDP tracing outside the primary RAF timings.
    const count = Number(env.TRACE_BATCHES);
    row.batchProbe =
      Number(env.TRACE_BLOCK) > 0
        ? await traceIsolated(page, info, count, Number(env.TRACE_BLOCK), async (completed) => {
            await writeFile(out + '/trace-' + engine + '.json', JSON.stringify(completed, null, 2) + '\n');
            console.log('probe', engine, completed.inputs, 'of', count, 'loss', completed.dataLoss);
          })
        : await tracePresentation(page, info, 'isolated', count);
    if (
      row.batchProbe.dataLoss ||
      row.batchProbe.inputs !== count ||
      row.batchProbe.capture.samples < 0.95 * count
    )
      row.valid = false;
    if (replays > 1) await writeFile(out + '/partial.json', JSON.stringify(row, null, 2) + '\n');
  }
  if (!run && adaptive) {
    await writeFile(
      out + '/' + name + '-' + engine + '-moving.png',
      await page.screenshot({ timeout: 30000 }),
    );
    await page.waitForTimeout(400);
    row.restored = await page.evaluate(() => window.graph.getStats?.());
    await writeFile(
      out + '/' + name + '-' + engine + '-settled.png',
      await page.screenshot({ timeout: 30000 }),
    );
  }
  const stats = result.stats;
  if (errors.length || !result.frame?.samples || row.additionalWindows?.some((w) => !w.frame?.samples))
    row.valid = false;
  if (
    stats &&
    !adaptive &&
    engine === 'gl6' &&
    (stats.nodes !== workloads[name][0] || stats.edges !== workloads[name][1])
  )
    row.valid = false;
  if (row.restored && (row.restored.droppedSprites || row.restored.renderedEdges !== row.restored.edges))
    row.valid = false;
  if (stats && !adaptive && stats.renderedEdges !== stats.edges) row.valid = false;
  if (stats && (stats.droppedSprites || (!adaptive && stats.labels !== info.labels))) row.valid = false;
  if (engine === 'gl6' && !stats) row.valid = false;
  await page.evaluate(() => benchmark.dispose());
}
try {
  for (const name of cases)
    for (let run = 0; run < runs; run++)
      for (let k = 0; k < engines.length; k++) {
        const engine = engines[(k + run) % engines.length];
        const page = await browser.newPage({
          viewport: { width: 1920, height: 1080 },
          deviceScaleFactor: dpr,
        });
        const row = { case: name, engine, run };
        let timer;
        try {
          const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('sample timeout')), report.sampleTimeoutMs);
          });
          await Promise.race([sample(page, engine, name, run, row), timeout]);
        } catch (e) {
          row.failure = String(e).slice(0, 700);
          row.valid = false;
        } finally {
          clearTimeout(timer);
          await page.close().catch(() => {});
        }
        report.results.push(row);
        await writeFile(out + '/results.json', JSON.stringify(report, null, 2) + '\n');
        console.log(
          name,
          engine,
          run,
          row.valid ? 'ok' : 'CHECK',
          Math.round(row.initial?.paintMs),
          row.frame?.p95?.toFixed(2),
          row.api?.p95?.toFixed(2),
          row.toNextRAF?.p95?.toFixed(2),
          row.hit?.lastHit,
          row.pixels?.ink,
          row.errors?.slice(0, 1),
          row.failure || '',
        );
      }
} finally {
  server.close();
  // On long CDP traces the browser process can finish while the automation
  // channel is still awaiting its close notification. Record cleanup separately.
  let timer;
  const start = Date.now();
  try {
    const result = await Promise.race([
      browser.close().then(() => 'closed'),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve('unconfirmed'), 45000);
      }),
    ]);
    const cleanup = { result, elapsedMs: Date.now() - start, connected: browser.isConnected() };
    await writeFile(out + '/cleanup.json', JSON.stringify(cleanup, null, 2) + '\n');
    if (result !== 'closed')
      console.warn('Browser shutdown confirmation timed out after all pages were closed', cleanup);
  } finally {
    clearTimeout(timer);
  }
}
if (!env.ALLOW_FAILURES && report.results.some((row) => !row.valid)) process.exitCode = 1;
// Don't keep the suite waiting on a transport timer once the browser has closed
// and all results have been persisted. This is a command-line entry point.
await new Promise((resolve) => process.stdout.write('', resolve));
process.exit(process.exitCode ?? 0);
