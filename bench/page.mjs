import { graphData, workloads } from './data.mjs';
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const nextPaint = async () => {
  await frame();
  await frame();
};
let graph, subject, caseName, probe, initial, kind;
let lastHit, overCount;
const now = () => performance.now();
function memory() {
  return Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576);
}
async function setup({ engine, name, adaptive = false }) {
  subject = engine;
  caseName = name;
  const icon = document.createElement('canvas');
  icon.width = icon.height = 24;
  const ctx = icon.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(9, 3, 6, 18);
  ctx.fillRect(3, 9, 18, 6);
  const iconURL = icon.toDataURL();
  const image = new Image();
  image.src = iconURL;
  await image.decode();
  await document.fonts.ready;
  const data = graphData(name, iconURL);
  probe = [data.nodes[0].style.x, data.nodes[0].style.y];
  const base = memory();
  const options = {
    data,
    container: 'graph',
    animation: false,
    autoResize: false,
    width: 1920,
    height: 1080,
    devicePixelRatio,
    behaviors: adaptive ? ['auto-adapt-label', 'optimize-viewport-transform'] : [],
    background: '#ffffff',
  };
  if (engine === 'webgl') options.renderer = () => new G6.Renderer();
  const Graph = engine === 'gl6' ? GL6.Graph : G6.Graph;
  const start = now();
  graph = window.graph = new Graph(options);
  lastHit = null;
  overCount = 0;
  graph.on('node:pointermove', (e) => {
    lastHit = e.target.id;
    overCount++;
  });
  const created = now();
  await graph.render();
  const returned = now();
  await nextPaint();
  const end = now();
  const canvases = Array.from(document.querySelectorAll('#graph canvas'));
  kind = canvases.map((c) => [
    c.width,
    c.height,
    c.getContext('2d') ? '2d' : c.getContext('webgl2') ? 'webgl2' : 'other',
  ]);
  initial = {
    constructorMs: created - start,
    renderMs: returned - start,
    paintMs: end - start,
    heapDeltaMiB: memory() - base,
    layers: kind,
    probe,
    labels: data.nodes.filter((n) => n.style.labelText).length,
  };
  return initial;
}
function hit() {
  return { lastHit, overCount, stats: graph.getStats?.() };
}
function summary(series) {
  const s = series.slice().sort((a, b) => a - b);
  return {
    samples: s.length,
    median: s[Math.floor(s.length / 2)] || 0,
    p95: s[Math.ceil(s.length * 0.95) - 1] || 0,
    max: s.at(-1) || 0,
  };
}
async function run({ ms, warmup = 1000 }) {
  const times = [],
    cost = [],
    lags = [];
  const test = async (duration, record) => {
    const start = await frame();
    let previous = start,
      sequence = 0;
    while (previous - start < duration) {
      const t = previous - start;
      const before = now();
      if (caseName.startsWith('D')) {
        if (t >= sequence * 100) {
          const batch = Array.from({ length: 100 }, (_, i) => ({
            id: 'n' + ((sequence * 100 + i) % workloads[caseName][0]),
            style: { fill: ['#df633f', '#189f83', '#7648a8'][sequence % 3] },
          }));
          graph.updateNodeData(batch);
          await graph.draw();
          sequence++;
        } else {
          previous = await frame();
          continue;
        }
      } else if (caseName.startsWith('C')) {
        await graph.translateElementTo(
          'n0',
          [960 + 510 * Math.cos(t / 780), 540 + 300 * Math.sin(t / 670)],
          false,
        );
      } else {
        const k = 0.975 + 0.025 * Math.cos(t / 1100);
        await graph.zoomTo(k, false, [960, 540]);
        await graph.translateTo([25 * Math.sin(t / 600), 20 * Math.sin(t / 750)], false);
      }
      const cpu = now() - before;
      const next = await frame();
      if (record) {
        times.push(next - previous);
        cost.push(cpu);
        lags.push(now() - before);
      }
      previous = next;
    }
  };
  if (warmup) await test(warmup, false);
  await test(ms, true);
  return {
    engine: subject,
    case: caseName,
    frame: summary(times),
    api: summary(cost),
    toNextRAF: summary(lags),
    heapMiB: memory(),
    stats: graph.getStats?.(),
    endPosition: graph.getElementPosition('n0'),
    zoom: graph.getZoom(),
    offset: graph.getPosition(),
  };
}
window.benchmark = {
  setup,
  run,
  hit,
  dispose() {
    graph?.destroy();
  },
};
