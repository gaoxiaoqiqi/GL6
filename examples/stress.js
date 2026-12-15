'use strict';
const $ = (id) => document.getElementById(id);
const colors = ['#5b92ff', '#2bc6b1', '#b092ff', '#efad6d', '#63c6ef', '#df7eac'];
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
let graph,
  pan = 0,
  stream = 0,
  times = [],
  generation = 0;
function dataset(n) {
  let seed = 92;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const size = n <= 1000 ? 7 : n <= 20000 ? 3.8 : 1.8;
  const nodes = Array.from({ length: n }, (_, i) => {
    const angle = random() * Math.PI * 2,
      radius = Math.sqrt(random()) * 165;
    const group = i % 6;
    const x = 245 + (group % 3) * 404 + Math.cos(angle) * radius * 1.12;
    const y = 208 + Math.floor(group / 3) * 385 + Math.sin(angle) * radius;
    return { id: 'n' + i, style: { x, y, size, fill: colors[group] } };
  });
  const edges = Array.from({ length: n * 3 }, (_, i) => {
    const a = i % n;
    const b = i % 127 === 0 ? (a + 1) % n : (a % 6) + 6 * Math.floor(random() * Math.floor(n / 6));
    return { id: 'e' + i, source: 'n' + a, target: 'n' + (b === a ? (a + 6) % n : b) };
  });
  return { nodes, edges };
}
function behaviors() {
  const list = ['zoom-canvas', 'drag-canvas', 'drag-element', 'click-select'];
  if ($('preview').checked) list.push({ type: 'optimize-viewport-transform', debounce: 160 });
  return list;
}
function metrics() {
  const stats = graph.getStats();
  if (!stats) return;
  $('total').textContent = stats.nodes.toLocaleString() + ' / ' + stats.edges.toLocaleString();
  $('calls').textContent = stats.drawCalls;
  $('rendered').textContent = stats.renderedEdges.toLocaleString();
  $('sent').textContent = (stats.uploadedBytes / 1024).toFixed(1) + ' KiB';
  $('memory').textContent = ((stats.bufferBytes + stats.textureBytes) / 1048576).toFixed(1) + ' MiB';
}
function stop() {
  cancelAnimationFrame(pan);
  pan = 0;
  clearInterval(stream);
  stream = 0;
  $('pan').classList.remove('active');
  $('stream').classList.remove('active');
}
async function load() {
  const seq = ++generation;
  stop();
  graph?.destroy();
  $('message').textContent = '正在构建图…';
  $('load').disabled = true;
  $('frame').textContent = '—';
  times = [];
  await frame();
  const data = dataset(Number($('count').value));
  const start = performance.now();
  graph = window.graph = new GL6.Graph({
    container: 'graph',
    autoResize: true,
    autoFit: 'view',
    padding: 28,
    data,
    devicePixelRatio: 1,
    background: '#091221',
    edge: { style: { stroke: '#71a4e2', lineWidth: 0.7, opacity: data.nodes.length > 20000 ? 0.055 : 0.11 } },
    behaviors: behaviors(),
  });
  await graph.render();
  await frame();
  await frame();
  if (generation !== seq) return;
  $('first').textContent = Math.round(performance.now() - start) + ' ms';
  $('message').textContent =
    '固定 DPR 1。初绘从构造图实例计到连续两次浏览器帧回调。开启连续缩放可查看最近 120 帧的 P95。显存估算只含图缓冲和纹理。';
  $('load').disabled = false;
  metrics();
  graph.on('aftertransform', metrics).on('navigationend', metrics);
}
$('pan').onclick = () => {
  if (pan) {
    cancelAnimationFrame(pan);
    pan = 0;
    $('pan').classList.remove('active');
    return;
  }
  $('pan').classList.add('active');
  let prev = 0,
    start = performance.now();
  const base = graph.getZoom();
  function animate(now) {
    if (prev) {
      times.push(now - prev);
      if (times.length > 120) times.shift();
      const sorted = times.slice().sort((a, b) => a - b);
      $('frame').textContent = sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(1) + ' ms';
    }
    prev = now;
    void graph.zoomTo(base * (1.15 - 0.15 * Math.cos((now - start) * 0.0018)), false);
    pan = requestAnimationFrame(animate);
  }
  pan = requestAnimationFrame(animate);
};
$('stream').onclick = () => {
  if (stream) {
    clearInterval(stream);
    stream = 0;
    $('stream').classList.remove('active');
    return;
  }
  $('stream').classList.add('active');
  let step = 0;
  const total = graph.getStats().nodes;
  stream = setInterval(async () => {
    graph.updateNodeData(
      Array.from({ length: 100 }, (_, i) => ({
        id: 'n' + ((step * 100 + i) % total),
        style: { fill: colors[step % 6] },
      })),
    );
    step++;
    await graph.draw();
    metrics();
  }, 100);
};
$('preview').onchange = async () => {
  if (!graph?.rendered) return;
  graph.setBehaviors(behaviors());
  await graph.draw();
  metrics();
};
$('load').onclick = load;
$('count').onchange = load;
$('restore').onclick = () => {
  stop();
  graph.fitView();
};
load().catch((error) => {
  if (!showGL6SetupProblem(error)) $('message').textContent = error.message;
});
