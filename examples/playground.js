'use strict';
const $ = (id) => document.getElementById(id);
let working = false,
  aborted = false,
  linked = false,
  serial = 0,
  messageTimer;
let dirtySource = false,
  dirtyGraph = false;
const layoutNames = {
  auto: '自动选择',
  preset: '保留坐标',
  grid: '网格',
  circular: '环形',
  concentric: '同心圆',
  dagre: '层次布局',
  'antv-dagre': 'AntV Dagre',
  'combo-combined': '组合布局',
  radial: '辐射',
  force: '力布局',
  'd3-force': 'D3 力布局',
  'force-atlas2': 'ForceAtlas2',
  fruchterman: 'Fruchterman',
  mds: '多维缩放',
  random: '随机',
  snake: '蛇形',
  'compact-box': '紧凑树',
  mindmap: '思维导图',
  dendrogram: '系统树',
  indented: '缩进树',
  fishbone: '鱼骨图',
};
for (const key of ['auto', 'preset', ...GL6.builtins.layout]) {
  $('layout').add(new Option(layoutNames[key] || key, key));
}
const sample = {
  nodes: [
    ['draft', '提出需求', 90, 220, '#325dda'],
    ['review', '需求评审', 280, 220, '#325dda'],
    ['design', '交互设计', 475, 120, '#7b55c4'],
    ['api', '接口开发', 475, 320, '#7b55c4'],
    ['join', '联调', 675, 220, '#0c8b80'],
    ['test', '验收', 870, 220, '#0c8b80'],
    ['release', '上线', 1060, 220, '#0c8b80'],
  ].map(([id, name, x, y, fill]) => ({
    id,
    type: 'rect',
    data: { name },
    style: {
      x,
      y,
      fill,
      size: [132, 54],
      radius: 13,
      labelFill: '#ffffff',
      labelPlacement: 'center',
      labelFontSize: 16,
      labelFontWeight: 600,
    },
  })),
  edges: [
    ['draft', 'review'],
    ['review', 'design'],
    ['review', 'api'],
    ['design', 'join'],
    ['api', 'join'],
    ['join', 'test'],
    ['test', 'release'],
  ].map(([source, target]) => ({ source, target, type: 'cubic-horizontal' })),
};
function notice(text, error = false) {
  clearTimeout(messageTimer);
  $('message').textContent = text;
  $('message').dataset.error = String(error);
  $('message').hidden = false;
  messageTimer = setTimeout(() => ($('message').hidden = true), error ? 9500 : 3200);
}
function guard(action) {
  return async (event) => {
    if (working) return;
    try {
      await action(event);
    } catch (e) {
      if (!showGL6SetupProblem(e)) notice(e.message || String(e), true);
    }
  };
}
function note() {
  $('sourceState').textContent =
    dirtySource && dirtyGraph
      ? '文本和画布都已修改。选择应用文本或从画布读取。'
      : dirtySource
        ? '文本尚未应用。Ctrl / Cmd + Enter 预览。'
        : dirtyGraph
          ? '画布有变化。可读取最新图数据或直接保存 JSON。'
          : '粘贴 GraphData 或树形 JSON，也可以拖入文件。';
}
function lines() {
  const el = $('source');
  const n = el.value.split('\n').length;
  const visible = Math.min(n, Math.ceil(el.clientHeight / 22) + 4);
  const from = Math.floor(el.scrollTop / 22);
  $('lines').textContent = Array.from({ length: Math.min(visible, n - from) }, (_, i) => i + 1 + from).join(
    '\n',
  );
  $('lines').style.paddingTop = Math.max(0, 16 - (el.scrollTop % 22)) + 'px';
  $('lines').style.transform =
    el.scrollTop % 22 > 16 ? 'translateY(' + (16 - (el.scrollTop % 22)) + 'px)' : '';
}
function source(text) {
  $('source').value = text;
  $('source').scrollTop = 0;
  $('source').scrollLeft = 0;
  dirtyGraph = dirtySource = false;
  lines();
  note();
}
function parse(text) {
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('请提供包含 nodes、edges 或 combos 的对象，或一棵有 id 的树。');
  const tree = raw.id !== undefined && !raw.nodes && !raw.edges && !raw.combos;
  if (!tree && !['nodes', 'edges', 'combos'].some((k) => k in raw))
    throw Error('未找到 nodes、edges 或 combos。请仅粘贴图数据。');
  const data = tree ? GL6.treeToGraphData(raw) : raw;
  if (!tree && Object.keys(data).some((k) => !['nodes', 'edges', 'combos'].includes(k)))
    throw Error('图的顶层只接受 nodes、edges 和 combos。业务属性写在元素的 data 中。');
  for (const key of ['nodes', 'edges', 'combos']) {
    if (!(key in data)) continue;
    if (!Array.isArray(data[key])) throw Error(key + ' 必须为数组。');
    for (const [index, item] of data[key].entries()) {
      if (!item || typeof item !== 'object') throw Error(key + '[' + index + '] 需要一个元素对象。');
      const local = (src) => {
        if (src && !String(src).startsWith('data:image/'))
          throw Error(key + '[' + index + '] 包含外部图片。试验台只接受 data:image/ 内嵌图片。');
      };
      const visit = (parts) => {
        for (const part of parts || []) {
          local(part.src);
          visit(part.children);
        }
      };
      const style = item.style || {};
      local(style.src);
      local(style.img);
      local(style.iconSrc);
      visit(style.parts);
    }
  }
  const issues = GL6.diagnoseOptions({ data });
  const fatal = issues.find((d) => d.severity === 'error' && d.path.endsWith('.type'));
  if (fatal) throw Error(fatal.path + ' · ' + fatal.message);
  return { data, issues };
}
function onCanvas() {
  return [
    'zoom-canvas',
    'drag-canvas',
    'click-select',
    'brush-select',
    'lasso-select',
    ...(linked
      ? [{ type: 'create-edge', onlyFromPort: false, allowLoop: true, style: { endArrow: true } }]
      : [
          'collapse-expand',
          { type: 'drag-element', dropEffect: 'none' },
          { type: 'create-edge', onlyFromPort: true, style: { endArrow: true } },
        ]),
  ];
}
function caption(d) {
  return String(d.style?.labelText ?? d.data?.name ?? d.data?.label ?? d.id);
}
const g = (window.graph = new GL6.Graph({
  container: 'graph',
  autoResize: true,
  animation: false,
  padding: [88, 62, 84, 62],
  background: '#f8fafe',
  node: {
    style: (d) => ({ labelText: caption(d) }),
    state: {
      selected: {
        stroke: '#1a51df',
        lineWidth: 3,
        halo: true,
        haloStroke: '#4878f7',
        haloStrokeOpacity: 0.2,
        haloLineWidth: 8,
      },
    },
  },
  edge: {
    style: (d) => ({
      lineWidth: d.style?.lineWidth ?? 2,
      stroke: d.style?.stroke ?? '#94a8c9',
      endArrow: d.style?.endArrow ?? true,
      increasedLineWidthForHitTesting: 4,
    }),
  },
  behaviors: onCanvas(),
  transforms: ['process-parallel-edges'],
  plugins: [
    { type: 'grid-line', dot: true, size: 22, stroke: '#dbe3f1' },
    'snapline',
    { type: 'history', maxStackSize: 30 },
  ],
}));
const editor = new GL6.GraphEditor(g);
function stats() {
  const stats = g.getStats();
  if (!stats) return;
  $('counts').textContent =
    stats.nodes + ' 个节点  ·  ' + stats.edges + ' 条边  ·  ' + stats.combos + ' 个组合';
  $('info').textContent =
    stats.drawCalls +
    ' 次绘制调用 · ' +
    stats.labels +
    ' 个标签' +
    (stats.droppedSprites ? ' · 图集已满，跳过 ' + stats.droppedSprites + ' 项' : '');
  $('scale').textContent = Math.round(g.getZoom() * 100) + '%';
  const history = g.getPluginInstance('history');
  $('undo').disabled = !history?.canUndo();
  $('redo').disabled = !history?.canRedo();
}
function inspect() {
  const ids = editor.selected();
  const active = ids.length === 1 ? ids[0] : undefined;
  $('selected').textContent = active
    ? 'ID · ' + active
    : ids.length
      ? '已选 ' + ids.length + ' 项'
      : '选择元素以修改标签与颜色';
  $('edit').hidden = !active;
  $('delete').hidden = !ids.length;
  const vertices = ids.filter((id) => !g.hasEdge(id));
  $('duplicate').hidden = !vertices.length;
  $('group').hidden = vertices.length < 2;
  $('ungroup').hidden = !ids.some((id) => g.hasCombo(id));
  if (active) {
    const d = g.getElementData(active);
    const style =
      g.getElementVisibility(active) === 'visible' ? g.getElementRenderStyle(active) : d.style || {};
    $('label').value = String(style.labelText ?? '');
    const paint = g.hasEdge(active) ? style.stroke : style.fill;
    $('color').value = /^#[a-f0-9]{6}$/i.test(paint) ? paint : '#305dd6';
  }
  stats();
}
async function fit() {
  await g.fitView();
  if (g.getZoom() > 1.45) await g.zoomTo(1.45, false);
  stats();
}
function chooseLayout(data) {
  const type = $('layout').value;
  if (type !== 'auto') return type;
  const nodes = data.nodes || [];
  if (nodes.every((n) => Number.isFinite(n.style?.x) && Number.isFinite(n.style?.y))) return 'preset';
  if (data.combos?.length && nodes.some((n) => n.combo != null)) return 'combo-combined';
  if (nodes.some((n) => n.children?.length)) return 'compact-box';
  return nodes.length > 100 ? 'grid' : 'circular';
}
async function apply(text, first = false) {
  const parsed = text === undefined ? { data: g.getData(), issues: [] } : parse(text);
  const type = chooseLayout(parsed.data);
  working = true;
  aborted = false;
  $('busy').hidden = false;
  $('busyText').textContent = type === 'preset' ? '正在应用数据…' : '正在计算' + layoutNames[type] + '…';
  $('source').readOnly = true;
  const previous = dirtyGraph;
  try {
    await g.batch(async (graph) => {
      if (text !== undefined) graph.setData(parsed.data);
      if (type !== 'preset')
        await graph.layout({
          type,
          direction: 'LR',
          rankdir: 'LR',
          ranksep: 64,
          nodeSpacing: 24,
          preventOverlap: true,
          iterations: 180,
          seed: 42,
        });
      if (aborted) throw Error('已取消布局，保留原图。');
    });
    if (first) g.getPluginInstance('history').clear();
    await fit();
    if (text !== undefined) source(text);
    if (type !== 'preset') dirtyGraph = true;
    note();
    inspect();
    $('sourcePanel').classList.remove('open');
    $('message').hidden = true;
    if (parsed.issues.length) {
      const first = parsed.issues[0];
      notice(parsed.issues.length + ' 条兼容提示，首项为 ' + first.path + ' · ' + first.message);
    } else if (!first) notice('已应用 · ' + layoutNames[type]);
  } catch (error) {
    dirtyGraph = previous;
    note();
    inspect();
    throw error;
  } finally {
    $('busy').hidden = true;
    $('source').readOnly = false;
    working = false;
  }
}
function download(url, name) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}
async function openFile(file) {
  if (!file) return;
  await apply(await file.text());
}
function placement() {
  const [cx, cy] = g.getViewportCenter();
  const [w, h] = g.getSize();
  const z = g.getZoom();
  const boxes = g
    .getNodeData()
    .filter((n) => g.getElementVisibility(n.id) === 'visible')
    .map((n) => g.getElementRenderBounds(n.id));
  if (!boxes.length) return [cx, cy];
  // Use graph coordinates to leave enough room for the card at any zoom.
  const offsets = [0, 1, -1, 2, -2, 3, -3, 4, -4];
  for (const row of [1, -1, 2, -2, 0, 3, -3, 4, -4]) {
    for (const col of offsets) {
      const dx = col * 150,
        dy = row * 92,
        x = cx + dx,
        y = cy + dy;
      if ((Math.abs(dx) + 65) * z > w / 2 || (Math.abs(dy) + 34) * z > h / 2 - 45) continue;
      if (!boxes.some((b) => x + 72 > b.minX && x - 72 < b.maxX && y + 36 > b.minY && y - 36 < b.maxY))
        return [x, y];
    }
  }
  return [cx, cy];
}
function newNode(position) {
  let id;
  do {
    id = 'node-' + ++serial;
  } while (g.hasNode(id) || g.hasEdge(id) || g.hasCombo(id));
  const [x, y] = position || placement();
  return g.batch(async (graph) => {
    graph.addNodeData([
      {
        id,
        type: 'rect',
        style: {
          x,
          y,
          size: [120, 50],
          labelText: '节点 ' + serial,
          fill: '#305dd6',
          labelPlacement: 'center',
          labelFill: '#ffffff',
          radius: 12,
        },
      },
    ]);
    await editor.select([id]);
  });
}
g.on('afterdraw', stats).on('aftertransform', stats).on('history:change', stats);
g.on('selectionchange', inspect).on('history:undo', inspect).on('history:redo', inspect);
g.on('datachange', () => {
  dirtyGraph = true;
  note();
});
g.on(
  'canvas:dblclick',
  guard((e) => newNode([e.canvas.x, e.canvas.y])),
);
g.on('edgecreated', (e) => notice('已连接 ' + e.data.source + ' → ' + e.data.target));
g.on('aftersizechange', () => {
  if (!working) void fit();
});
$('edit').onsubmit = (event) => {
  event.preventDefault();
  guard(async () => {
    const [id] = editor.selected();
    if (!id) return;
    const edge = g.hasEdge(id);
    g.updateData({
      [edge ? 'edges' : g.hasCombo(id) ? 'combos' : 'nodes']: [
        { id, style: { labelText: $('label').value, [edge ? 'stroke' : 'fill']: $('color').value } },
      ],
    });
    await g.draw();
    inspect();
  })();
};
$('apply').onclick = guard(() => apply($('source').value));
$('arrange').onclick = guard(() => apply());
$('cancel').onclick = () => {
  aborted = true;
  g.stopLayout();
};
$('undo').onclick = guard(() => g.undo());
$('redo').onclick = guard(() => g.redo());
$('group').onclick = guard(() => editor.group());
$('ungroup').onclick = guard(() => editor.ungroup());
$('duplicate').onclick = guard(() => editor.duplicate());
$('delete').onclick = guard(() => editor.delete());
$('in').onclick = guard(() => g.zoomBy(1.2));
$('out').onclick = guard(() => g.zoomBy(1 / 1.2));
$('fit').onclick = guard(fit);
$('add').onclick = guard(() => newNode());
$('link').onclick = guard(() => {
  linked = !linked;
  $('link').setAttribute('aria-pressed', String(linked));
  $('guide').textContent = linked
    ? '从起点拖向终点，再次点击连线退出。'
    : '双击空白处新建节点，双击分支或组合折叠，Shift 拖动框选。';
  g.setBehaviors(onCanvas());
  return g.draw();
});
$('save').onclick = guard(() => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(g.getData(), null, 2)], { type: 'application/json' }),
  );
  download(url, 'GL6-graph.json');
  setTimeout(() => URL.revokeObjectURL(url), 1500);
});
$('png').onclick = guard(async () =>
  download(await g.toDataURL({ mode: 'overall', pixelRatio: 2, padding: 30 }), 'GL6-graph.png'),
);
$('read').onclick = guard(() => source(JSON.stringify(g.getData(), null, 2)));
$('sample').onclick = guard(() => apply(JSON.stringify(sample, null, 2)));
$('format').onclick = guard(() => {
  const graphChanges = dirtyGraph,
    sourceChanges = dirtySource;
  source(JSON.stringify(JSON.parse($('source').value), null, 2));
  dirtyGraph = graphChanges;
  dirtySource = sourceChanges;
  note();
});
$('show').onclick = () => {
  $('sourcePanel').classList.add('open');
  lines();
};
$('close').onclick = () => $('sourcePanel').classList.remove('open');
$('open').onclick = guard(() => $('file').click());
$('file').onchange = guard(async () => {
  const file = $('file').files[0];
  $('file').value = '';
  await openFile(file);
});
$('source').oninput = () => {
  dirtySource = true;
  lines();
  note();
};
$('source').onscroll = lines;
$('source').onkeydown = (event) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    $('apply').click();
  }
};
window.addEventListener(
  'pointerdown',
  () => {
    $('message').hidden = true;
  },
  true,
);
window.addEventListener('resize', lines);
window.addEventListener('dragover', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  $('drop').hidden = false;
});
window.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) $('drop').hidden = true;
});
window.addEventListener('drop', (event) => {
  event.preventDefault();
  $('drop').hidden = true;
  guard(() => openFile(event.dataTransfer.files[0]))();
});
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) g.destroy();
});
const initial = JSON.stringify(sample, null, 2);
source(initial);
guard(async () => {
  await g.render();
  await apply(initial, true);
  window.playgroundReady = true;
})();
