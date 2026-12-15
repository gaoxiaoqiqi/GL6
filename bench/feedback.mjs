import { launch, gpuInfo } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { PNG } from 'pngjs';

const output = process.env.OUT || '.temp/feedback';
const moves = Number(process.env.MOVES || 80);
const repeat = Number(process.env.RUNS || 1);
const dpr = Number(process.env.DPR || 1);
const browser = await launch();
const server = await serve();
await mkdir(output, { recursive: true });
const report = { browser: browser.version(), dpr, date: new Date().toISOString(), results: [] };
const metrics = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return {
    n: sorted.length,
    median: sorted[Math.floor(sorted.length / 2)],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted.at(-1),
  };
};
async function start(test) {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
  await p.goto(server.origin + '/bench/');
  report.gpu ||= await p.evaluate(gpuInfo);
  await p.addScriptTag({ url: server.origin + '/dist/gl6.min.js' });
  await p.waitForFunction(() => window.benchmark);
  await p.evaluate(async (name) => {
    await benchmark.setup({ engine: 'gl6', name: name === 'update' ? 'D' : name === 'drag' ? 'C' : 'B' });
    graph.setOptions({
      behaviors:
        name === 'drag'
          ? ['drag-element']
          : [{ type: 'hover-activate', degree: 1, inactiveState: name === 'dim' ? 'inactive' : undefined }],
      node: { state: { active: { fill: '#ff317a', stroke: '#ff317a', lineWidth: 1 } } },
    });
    await graph.draw();
    window.logs = [];
    const canvas = graph.getCanvas();
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const input = e.timeStamp;
        const start = performance.now();
        const point = [e.clientX, e.clientY];
        window.feedback = new Promise((resolve) => {
          requestAnimationFrame(() => {
            const first = performance.now();
            requestAnimationFrame(() => {
              const second = performance.now();
              const id = graph.pick(point)?.id;
              const active = id && graph.getElementState(id).includes('active');
              const row = {
                id,
                active,
                dispatch: start - input,
                first: first - input,
                second: second - input,
                cpu: graph.getStats().frameMs,
              };
              logs.push(row);
              resolve(row);
            });
          });
        });
      },
      true,
    );
  }, test);
  return p;
}
async function hover(type, run) {
  const page = await start(type);
  try {
    const points = await page.evaluate(
      (n) =>
        Array.from({ length: n + 5 }, (_, i) => {
          const id = 'n' + (((i * 347) % 9997) + 1);
          return [id, ...graph.getElementPosition(id)];
        }),
      moves,
    );
    const rows = [];
    let bad = 0;
    for (const [id, x, y] of points) {
      await page.mouse.move(x, y);
      const row = await page.evaluate(() => window.feedback);
      if (row.id !== id || !row.active) bad++;
      rows.push(row);
    }
    const last = points.at(-1);
    const shot = await page.screenshot();
    if (!run) await writeFile(output + '/hover-' + type + '.png', shot);
    const { width, data } = PNG.sync.read(shot);
    const k = (Math.floor(last[2] * dpr) * width + Math.floor(last[1] * dpr)) * 4;
    const rgb = [...data.slice(k, k + 3)];
    const result = { type, run, bad, rgb };
    for (const field of ['dispatch', 'first', 'second', 'cpu'])
      result[field] = metrics(rows.slice(5).map((r) => r[field]));
    result.valid = !bad && rgb[0] === 255 && rgb[1] === 49 && rgb[2] === 122;
    return result;
  } finally {
    await page.close();
  }
}
async function drag() {
  const page = await start('drag');
  try {
    await page.evaluate(() => {
      window.clicked = [];
      graph.on('node:click', (e) => clicked.push(e.target.id));
    });
    const point = await page.evaluate(() => graph.getElementPosition('n0'));
    await page.mouse.move(...point);
    await page.mouse.down();
    await page.mouse.move(885, 460, { steps: 26 });
    await page.mouse.move(20, 531, { steps: 28 });
    await page.mouse.up();
    await page.mouse.click(20, 531);
    const info = await page.evaluate(() => {
      const [x, y] = graph.getElementPosition('n0');
      const edges = graph.getRelatedEdgesData('n0');
      const vertices = edges.map((e) => graph.scene.links.get(e.id)?.source);
      const distances = vertices.map((v) => Math.hypot(v.x - x, v.y - y));
      const wrong = distances.filter((v) => v > 1e-5 || !Number.isFinite(v));
      return { x, y, wrong: wrong.length, links: edges.length, clicked, stats: graph.getStats() };
    });
    const shot = await page.screenshot();
    await writeFile(output + '/drag.png', shot);
    const { width, data } = PNG.sync.read(shot);
    const pos = (531 * dpr * width + 20 * dpr) * 4;
    const rgb = Array.from(data.slice(pos, pos + 3));
    return {
      type: 'drag',
      ...info,
      rgb,
      valid:
        Math.hypot(info.x - 20, info.y - 531) < 2 &&
        !info.wrong &&
        info.links === 10000 &&
        info.clicked.includes('n0') &&
        rgb[0] > 190 &&
        rgb[1] < 95,
    };
  } finally {
    await page.close();
  }
}
try {
  for (const mode of (process.env.MODES || 'hover,dim,drag').split(',')) {
    for (let i = 0; i < (mode === 'drag' ? 1 : repeat); i++) {
      const result = mode === 'drag' ? await drag() : await hover(mode, i);
      console.log(
        mode,
        i,
        result.valid,
        result.bad,
        result.first?.p95,
        result.second?.p95,
        result.cpu?.p95,
        result.rgb,
      );
      report.results.push(result);
      await writeFile(output + '/results.json', JSON.stringify(report, null, 2) + '\n');
    }
  }
  assert.ok(report.results.every((r) => r.valid));
} finally {
  await browser.close();
  server.close();
}
