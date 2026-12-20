'use strict';
const $ = (id) => document.getElementById(id);
const icons = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M6 18L18 6',
  gauge: 'M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6M7 11l-1-1M12 7V5',
  moon: 'M20.5 14.2A9 9 0 0 1 9.8 3.5a9 9 0 1 0 10.7 10.7Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  cursor: 'M5 3l15 10-7 1-4 7Z',
  brush: 'M4 7V4h3m4 0h2m4 0h3v3m0 4v2m0 4v3h-3m-4 0h-2m-4 0H4v-3m0-4v-2',
  lasso: 'M5 16c-6-6 0-13 7-13 12 0 13 14 0 14h-2m-2 2c0 2 3 3 5 1M9 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  edge: 'M8 16l8-8M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM21 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  undo: 'M9 5 3 11l6 6M3 11h12q6 0 6 7',
  redo: 'M15 5l6 6-6 6m6-6H9q-6 0-6 7',
  layout: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  focus:
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 1v4M12 19v4M1 12h4M19 12h4M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M8 8h8v8H8z',
  reset: 'M3.5 10a9 9 0 1 1 2 8M3 4v6h6',
  keyboard: 'M2 5h20v14H2zM6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8',
  arrow: 'M9 6l6 6-6 6',
  copy: 'M8 8h12v13H8zM5 16H3V3h12v2',
  remove: 'M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3M10 10v7M14 10v7',
  cloud: 'M7 18h11a4.5 4.5 0 0 0 .3-9A6.5 6.5 0 0 0 6 8a5 5 0 0 0 1 10Z',
  shop: 'M3 4h3l3 12h10l2-9H7M10 20h.2M18 20h.2',
  data: 'M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2c0-7 16-7 16 0v2',
  cube: 'M3 7l9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5M12 12v10M8 5l9 5',
  shield: 'M12 2 4 5v6c0 5 3 8 8 11 5-3 8-6 8-11V5ZM8 11l3 3 5-5',
  stats: 'M4 3v17h17M8 15v-4M13 15V6M18 15V9',
  folder: 'M3 5h7l2 2h9v13H3z',
};
function icon(name) {
  const i = document.createElement('i');
  i.innerHTML =
    '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="' +
    icons[name] +
    '"/></svg>';
  return i;
}
for (const el of document.querySelectorAll('[data-icon]')) el.replaceWith(icon(el.dataset.icon));
const colors = ['#3867e6', '#119e91', '#8763dc', '#e28b42', '#408dce', '#d46484'];
const services = ['平台核心', '交易服务', '用户服务', '商品服务', '数据服务', '安全服务'];
let groups = services;
const symbols = ['cloud', 'shop', 'user', 'cube', 'data', 'shield'];
const names = ['关系探索', '服务依赖', '组织树', '分组拓扑', '实时监控', '编辑器'];
const titles = [
  '星河商城 · 服务关系网',
  '订单处理链路',
  '产品研发团队',
  '平台基础设施',
  '集群运行状态',
  '新用户入驻流程',
];
const hints = [
  '拖动节点 · 滚轮缩放 · Shift 多选',
  '拖动端口创建连线',
  '双击部门展开或折叠',
  '双击组合背景折叠 · 拖动移动整组',
  '每秒更新 20 个服务 · 模拟数据',
  '拖动端口连线 · Ctrl / ⌘ + Z 撤销',
];
const labels = [
  '预设坐标',
  '紧凑树',
  '分层布局',
  '力导向',
  '同心圆',
  '环形',
  '网格',
  '径向',
  'D3 力导向',
  'ForceAtlas2',
  '思维导图',
  '缩进树',
  '谱系树',
  '复合分组',
  'AntV 分层',
  '随机',
  '蛇形',
  '多维尺度',
  'Fruchterman',
  '鱼骨图',
];
const layouts = [
  'preset',
  'compact-box',
  'dagre',
  'force',
  'concentric',
  'circular',
  'grid',
  'radial',
  'd3-force',
  'force-atlas2',
  'mindmap',
  'indented',
  'dendrogram',
  'combo-combined',
  'antv-dagre',
  'random',
  'snake',
  'mds',
  'fruchterman',
  'fishbone',
];
let scene = 0,
  graph,
  editor,
  tool = 'move',
  monitor,
  epoch = 0,
  active = 'core',
  hidden = new Set(),
  timer,
  focused,
  layoutRun = 0;
const dark = () => document.documentElement.classList.contains('dark');
const css = (key) =>
  getComputedStyle(document.documentElement)
    .getPropertyValue('--' + key)
    .trim();
function notice(text) {
  clearTimeout(timer);
  $('status').textContent = text;
  $('status').hidden = false;
  timer = setTimeout(() => ($('status').hidden = true), 2400);
}
function button(title, callback, symbol) {
  const b = document.createElement('button');
  if (symbol) b.append(icon(symbol));
  b.append(document.createTextNode(title));
  b.onclick = callback;
  return b;
}
function edge(source, target, group = 0, offset = 0) {
  return {
    source,
    target,
    type: offset ? 'quadratic' : 'line',
    style: { stroke: colors[group], opacity: dark() ? 0.58 : 0.48, lineWidth: 1.65, curveOffset: offset },
  };
}
function node(id, name, group, x, y, hub = false) {
  const color = colors[group];
  const core = id === 'core';
  const size = core ? 72 : hub ? 50 : 24;
  const style = {
    x,
    y,
    size,
    fill: hub ? color : css('base'),
    stroke: hub ? css('base') : color,
    lineWidth: hub ? 3 : 2.2,
    halo: hub,
    haloStroke: color,
    haloLineWidth: core ? 10 : 6,
    haloStrokeOpacity: 0.12,
    labelText: name,
    labelFill: css('text'),
    labelPlacement: 'bottom',
    labelOffsetY: hub ? 7 : 3,
    labelFontWeight: hub ? 650 : 450,
    labelFontSize: core ? 17 : hub ? 15 : 13,
    labelBackground: true,
    labelBackgroundFill: css('paper'),
    labelPadding: [0, 2],
  };
  if (hub)
    style.parts = [
      { type: 'path', x: -12, y: -12, path: icons[symbols[group]], stroke: '#ffffff', lineWidth: 2 },
    ];
  else style.parts = [{ type: 'circle', r: 4, fill: color }];
  return { id, data: { name, group }, style };
}
function network() {
  const nodes = [node('core', '星河商城', 0, 495, 314, true)],
    edges = [];
  const branches = [
    [
      1,
      '交易中心',
      250,
      187,
      [
        ['结算', 126, 77],
        ['支付', 269, 53],
        ['订单', 406, 113],
        ['退款', 85, 200],
        ['账单', 200, 307],
      ],
    ],
    [
      2,
      '用户中心',
      727,
      155,
      [
        ['会员', 572, 64],
        ['账号', 724, 37],
        ['积分', 873, 70],
        ['画像', 918, 193],
        ['消息', 796, 279],
      ],
    ],
    [
      3,
      '商品中心',
      239,
      473,
      [
        ['仓储', 85, 374],
        ['库存', 80, 523],
        ['分类', 200, 613],
        ['品牌', 327, 583],
        ['定价', 377, 412],
      ],
    ],
    [
      4,
      '数据中心',
      742,
      467,
      [
        ['看板', 888, 376],
        ['数仓', 919, 525],
        ['报表', 786, 602],
        ['埋点', 646, 583],
        ['指标', 625, 396],
      ],
    ],
    [
      5,
      '安全网关',
      496,
      530,
      [
        ['鉴权', 419, 648],
        ['反欺诈', 555, 654],
      ],
    ],
  ];
  for (const [group, name, x, y, children] of branches) {
    const id = 'svc-' + group;
    nodes.push(node(id, name, group, x, y, true));
    edges.push({
      ...edge('core', id, group, group % 2 ? 15 : -12),
      style: { stroke: colors[group], lineWidth: 2.6, opacity: 0.76, curveOffset: group % 2 ? 18 : -16 },
    });
    for (const [i, [label, cx, cy]] of children.entries()) {
      const key = id + '-' + i;
      nodes.push(node(key, label, group, cx, cy));
      edges.push(edge(id, key, group, i % 2 ? -12 : 14));
    }
  }
  for (const [a, b, bend] of [
    ['1-2', '2-0', -30],
    ['1-4', '3', 16],
    ['2-4', '4-0', -27],
    ['3-4', '1', 27],
    ['3-3', '5-0', 15],
    ['5-1', '4-3', -13],
    ['1-0', '1-1', 18],
    ['2-1', '2-2', -14],
    ['4-2', '4-3', -20],
    ['3-0', '3-1', 18],
    ['3-4', '5', 17],
    ['4-4', '5', -22],
  ]) {
    edges.push({
      source: 'svc-' + a,
      target: 'svc-' + b,
      type: 'quadratic',
      style: { stroke: css('weak'), lineWidth: 1.4, opacity: 0.75, lineDash: [5, 5], curveOffset: bend },
    });
  }
  return { nodes, edges };
}
function card(id, name, group, x, y, detail) {
  const ink = css('text'),
    color = colors[group];
  return {
    id,
    type: 'rect',
    data: { name, group },
    style: {
      x,
      y,
      size: [154, 65],
      radius: 12,
      fill: css('base'),
      lineWidth: 1.5,
      stroke: color,
      portR: 4,
      portStroke: color,
      ports: [
        { key: 'in', placement: 'left' },
        { key: 'out', placement: 'right' },
      ],
      parts: [
        { type: 'rect', x: -48, y: 0, width: 32, height: 32, radius: 8, fill: color + '18' },
        {
          type: 'path',
          path: icons[
            scene === 2 ? (id.startsWith('user') ? 'user' : 'folder') : scene === 3 ? 'data' : symbols[group]
          ],
          x: -60,
          y: -12,
          stroke: color,
          lineWidth: 1.7,
        },
        {
          type: 'text',
          x: -23,
          y: -9,
          align: 'left',
          fill: ink,
          text: name,
          font: '600 14px sans-serif',
          width: 92,
        },
        {
          type: 'text',
          x: -23,
          y: 12,
          align: 'left',
          text: detail,
          fill: css('muted'),
          font: '11px sans-serif',
          width: 92,
        },
      ],
    },
  };
}
function flow(edit) {
  const stages = edit
    ? ['注册申请', '邮箱验证', '手机验证', '完善资料', '审核', '重新提交', '开通账户']
    : ['提交订单', '校验库存', '风险检查', '创建订单', '处理支付', '推送消息', '安排发货'];
  const coords = [
    [80, 200],
    [310, 95],
    [310, 305],
    [545, 200],
    [765, 200],
    [986, 95],
    [986, 305],
  ];
  const nodes = stages.map((s, i) =>
    card(
      's' + i,
      s,
      [0, 3, 5, 1, 2, 4, 1][i],
      ...coords[i],
      (edit ? '步骤 ' : '服务 ') + String(i + 1).padStart(2, '0'),
    ),
  );
  const edges = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
    [3, 4],
    [4, 5],
    [4, 6],
  ].map(([a, b]) => ({
    source: 's' + a,
    target: 's' + b,
    type: 'cubic-horizontal',
    style: { stroke: css('muted'), lineWidth: 1.8, sourcePort: 'out', targetPort: 'in', endArrow: true },
  }));
  return { nodes, edges };
}
function organization() {
  const root = {
    id: 'org',
    name: '研发团队',
    children: ['前端组', '后端组', '数据组', '体验组'].map((name, i) => ({
      id: 'dept' + i,
      name,
      children: ['负责人', '工程师'].map((job, k) => ({
        id: 'user' + i + '-' + k,
        name: [
          '林禾',
          '周乔',
          '夏言',
          '李卓',
          '陈晴',
          '苏乐',
          '江川',
          '许宁',
          '温然',
          '孙琪',
          '张晨',
          '方林',
        ][3 * i + k],
        job,
      })),
    })),
  };
  const data = GL6.treeToGraphData(root);
  data.nodes = data.nodes.map((n) => {
    const group = n.depth === 0 ? 0 : 1 + Number(n.id.match(/\d/)[0]);
    return { ...n, ...card(n.id, n.name, group, 0, 0, n.job || n.children.length + ' 个下级') };
  });
  data.edges = data.edges.map((e) => ({
    ...e,
    type: 'cubic-horizontal',
    style: { lineWidth: 1.6, sourcePort: 'out', targetPort: 'in' },
  }));
  return data;
}
function topology() {
  const nodes = [],
    combos = [],
    edges = [];
  const labels = [
    ['入口集群', '负载均衡', 'API 网关', '缓存服务'],
    ['业务集群', '订单服务', '用户服务', '商品服务'],
    ['数据集群', '关系存储', '对象存储', '日志存储'],
  ];
  for (let i = 0; i < 3; i++) {
    combos.push({
      id: 'group' + i,
      data: { name: labels[i][0], group: i + 1 },
      style: {
        padding: [56, 27, 28, 27],
        fill: colors[i + 1] + (dark() ? '25' : '10'),
        stroke: colors[i + 1],
        labelText: labels[i][0],
        labelPlacement: 'top',
        labelOffsetY: 36,
        labelFontSize: 17,
        labelFontWeight: 600,
        labelFill: colors[i + 1],
        radius: 16,
      },
    });
    for (let j = 0; j < 3; j++) {
      nodes.push({
        ...card('n' + i + j, labels[i][j + 1], i + 1, 110 + 310 * i, 80 + 145 * j, '区域 0' + (i + 1)),
        combo: 'group' + i,
      });
      if (i > 0)
        edges.push({
          source: 'n' + (i - 1) + j,
          target: 'n' + i + j,
          style: { endArrow: true, lineWidth: 2, stroke: css('muted') },
        });
    }
  }
  edges.push({
    source: 'n01',
    target: 'n12',
    type: 'cubic-horizontal',
    style: { endArrow: true, lineWidth: 2, stroke: colors[1] },
  });
  return { nodes, edges, combos };
}
function monitoring() {
  const nodes = [],
    edges = [];
  for (let i = 0; i < 600; i++) {
    const id = 'host-' + i;
    nodes.push({
      id,
      data: { name: '服务 ' + (i + 1), group: i % 6 },
      style: { x: (i % 30) * 32, y: Math.floor(i / 30) * 32, size: 14, fill: colors[i % 6] },
    });
    if (i % 30) edges.push({ source: 'host-' + (i - 1), target: id });
    if (i >= 30) edges.push({ source: 'host-' + (i - 30), target: id });
  }
  return { nodes, edges };
}
const dataset = () =>
  [network, () => flow(false), organization, topology, monitoring, () => flow(true)][scene]();
function plugins() {
  const list = [
    { type: 'grid-line', dot: true, size: 23, stroke: dark() ? '#37465d' : '#dbe2ef' },
    'snapline',
    'history',
    {
      type: 'contextmenu',
      getItems: (e) =>
        e.targetType === 'canvas'
          ? [{ name: '适应画布', value: 'fit' }]
          : [
              { name: '定位到这里', value: 'focus' },
              { name: '删除', value: 'delete' },
            ],
      onClick: (key, _, target) => {
        if (key === 'fit') fit();
        else if (key === 'delete') void editor.delete([target.id]);
        else void graph.focusElement(target.id, true);
      },
    },
    {
      type: 'tooltip',
      getContent: (e, [d]) =>
        e.targetType === 'edge' ? d.source + ' → ' + d.target : d.data?.name + '  ·  ' + d.id,
    },
  ];
  if ($('map').checked)
    list.push({
      type: 'minimap',
      size: [137, 86],
      fill: dark() ? '#738ba9' : '#7a96c9',
      style: { bottom: '18px', right: '18px', boxShadow: 'var(--shadow)' },
    });
  return list;
}
function behaviors() {
  const list = [
    'zoom-canvas',
    'drag-canvas',
    'click-select',
    { type: 'brush-select', trigger: tool === 'brush' ? 'drag' : 'shift' },
    { type: 'lasso-select', trigger: tool === 'lasso' ? 'drag' : 'alt' },
  ];
  if (['move', 'link'].includes(tool)) {
    if (tool === 'move') list.push({ type: 'drag-element', dropEffect: scene === 3 ? 'move' : 'none' });
    if (tool === 'link' || [1, 2, 5].includes(scene))
      list.push({
        type: 'create-edge',
        onlyFromPort: tool !== 'link',
        style: { endArrow: true, stroke: css('muted'), lineWidth: 1.8 },
      });
  }
  if ($('highlight').checked) list.push({ type: 'hover-activate', degree: 1, inactiveState: 'inactive' });
  list.push('collapse-expand');
  return list;
}
function nodeSettings() {
  return {
    style: {
      label: $('labels').checked,
      ...(!$('labels').checked ? { parts: (d) => d.style.parts?.filter((p) => p.type !== 'text') } : {}),
      ...(scene === 4
        ? {
            labelText: (d) =>
              $('labels').checked && Number(d.id.split('-')[1]) % 60 === 0 ? d.data.name : '',
          }
        : {}),
    },
    state: {
      selected: {
        stroke: css('blue'),
        lineWidth: 3,
        halo: true,
        haloLineWidth: 9,
        haloStroke: css('blue'),
        haloStrokeOpacity: 0.16,
      },
      active: { stroke: css('blue'), halo: true, haloStroke: css('blue'), haloLineWidth: 6 },
      inactive: { opacity: 0.35 },
    },
  };
}
function layoutFor(type) {
  return {
    type,
    rankdir: 'LR',
    direction: 'LR',
    ranksep: 95,
    nodesep: 45,
    iterations: 100,
    linkDistance: 118,
    nodeSpacing: 40,
    hGap: 80,
    vGap: 11,
    preventOverlap: true,
    controlPoints: false,
  };
}
function updateStats() {
  if (!graph?.rendered) return;
  const stats = graph.getStats();
  $('counts').innerHTML =
    stats.nodes +
    ' 个节点 <span>·</span> ' +
    stats.edges +
    ' 条边' +
    (stats.combos ? ' <span>·</span> ' + stats.combos + ' 个组合' : '');
  $('stats').textContent = stats.drawCalls + ' 次绘制调用';
  $('scale').textContent = Math.round(graph.getZoom() * 100) + '%';
  const history = graph.getPluginInstance('history');
  $('undo').disabled = !history?.canUndo();
  $('redo').disabled = !history?.canRedo();
}
function dot(group) {
  const el = document.createElement('span');
  el.className = 'dot';
  el.style.background = colors[group] || css('muted');
  return el;
}
function caption(d) {
  if (!d) return '';
  return d.data?.name ?? d.style?.labelText ?? d.id;
}
function exist(id) {
  return graph.hasNode(id) || graph.hasEdge(id) || graph.hasCombo(id);
}
async function choose(id, center = false) {
  if (!exist(id)) return;
  if (graph.getElementVisibility(id) === 'hidden') {
    notice('该元素已被筛选或折叠');
    return;
  }
  active = id;
  await editor.select([id]);
  if (center) await graph.focusElement(id, { duration: 230 });
  inspect();
}
function inspect() {
  if (!graph || graph.destroyed) return;
  const selected = editor.selected();
  if (selected.length) active = selected[0];
  const profile = $('profile'),
    neighbors = $('neighbors'),
    commands = $('commands');
  profile.replaceChildren();
  neighbors.replaceChildren();
  commands.replaceChildren();
  commands.className = 'button-line';
  $('focus').disabled = !active || !exist(active);
  if (!active || !exist(active)) {
    $('detailTitle').textContent = '元素详情';
    profile.innerHTML = '<p class="muted">点击图中元素查看详情</p>';
    $('degree').textContent = '0';
    return;
  }
  if (selected.length > 1) {
    $('detailTitle').textContent = '多选操作';
    profile.innerHTML = '<div class="profile-line">已选 ' + selected.length + ' 个元素</div>';
    commands.append(
      button('顶对齐', () => editor.align('top')),
      button('等距分布', () => editor.distribute('x')),
      button('组合', () => editor.group()),
      button('复制副本', () => editor.duplicate()),
    );
    $('degree').textContent = '—';
    return;
  }
  const d = graph.getElementData(active),
    kind = graph.getElementType(active);
  const group = d.data?.group ?? 0;
  $('detailTitle').textContent = kind === 'edge' ? '连线详情' : kind === 'combo' ? '组合详情' : '节点详情';
  const line = document.createElement('div');
  line.className = 'profile-line';
  const symbol = document.createElement('div');
  symbol.className = 'symbol';
  symbol.style.background = colors[group] + '1a';
  symbol.style.color = colors[group];
  symbol.append(
    icon(
      kind === 'edge'
        ? 'edge'
        : kind === 'combo'
          ? 'folder'
          : scene === 2
            ? d.id.startsWith('user')
              ? 'user'
              : 'folder'
            : scene === 3
              ? 'data'
              : symbols[group],
    ),
  );
  const desc = document.createElement('div');
  const name = document.createElement('strong'),
    other = document.createElement('small');
  name.textContent = kind === 'edge' ? '服务连接' : caption(d);
  other.textContent = kind === 'edge' ? d.source + ' → ' + d.target : groups[group] + '  ·  ' + active;
  desc.append(name, other);
  line.append(symbol, desc);
  profile.append(line);
  const near =
    kind === 'edge'
      ? [graph.getElementData(d.source), graph.getElementData(d.target)]
      : kind === 'combo'
        ? graph.getChildrenData(active)
        : graph.getNeighborNodesData(active);
  const visible = graph.getElementVisibility(active) === 'visible';
  $('focus').disabled = !visible;
  if (visible) {
    if (kind === 'combo' || (kind === 'node' && d.children?.length)) {
      commands.append(
        button(
          d.style?.collapsed ? '展开' : '折叠',
          async () => {
            // Read the live state: this panel is only rebuilt when the fold has finished.
            const collapsed = graph.getElementData(active).style?.collapsed;
            await (collapsed ? graph.expandElement(active) : graph.collapseElement(active));
            inspect();
          },
          'layout',
        ),
      );
      if (kind === 'combo') commands.append(button('解散', () => editor.ungroup([active])));
    } else if (kind === 'node') {
      const pick = button(
        '选择邻居',
        () =>
          editor.select([
            active,
            ...near.filter((n) => graph.getElementVisibility(n.id) === 'visible').map((n) => n.id),
          ]),
        'edge',
      );
      pick.className = 'accent';
      pick.disabled = near.length === 0;
      commands.append(
        pick,
        button(
          '创建副本',
          async () => {
            await editor.duplicate([active], [50, 54]);
            inspect();
          },
          'copy',
        ),
      );
    }
    if (scene === 5 || kind === 'edge')
      commands.append(
        button(
          '删除',
          async () => {
            await editor.delete([active]);
            inspect();
          },
          'remove',
        ),
      );
  } else commands.append(button('显示全部', () => applyFilter(true)));
  $('degree').textContent = String(near.length);
  for (const n of near) {
    const b = button('', () => choose(n.id, true));
    b.className = 'neighbor';
    const note = document.createElement('small');
    note.textContent = groups[n.data?.group] || '';
    b.append(dot(n.data?.group), document.createTextNode(caption(n)), note, icon('arrow'));
    neighbors.appendChild(b);
  }
  updateStats();
}
async function applyFilter(reset = false) {
  if (reset) hidden.clear();
  await graph.setFilter(
    'category',
    hidden.size ? (d, kind) => kind !== 'node' || !hidden.has(d.data?.group) : undefined,
  );
  if (active && exist(active) && graph.getElementVisibility(active) === 'hidden') {
    const first = graph.getNodeData().find((n) => graph.getElementVisibility(n.id) === 'visible');
    active = first?.id;
    await editor.select(first ? [first.id] : []);
  }
  legend();
  inspect();
  updateStats();
}
function legend() {
  const list = $('legend');
  list.replaceChildren();
  const used = new Set(graph.getNodeData().map((n) => n.data.group));
  for (const [i, label] of groups.entries()) {
    if (!used.has(i)) continue;
    const b = button(label, () => {
      if (hidden.has(i)) hidden.delete(i);
      else hidden.add(i);
      void applyFilter();
    });
    b.prepend(dot(i));
    b.setAttribute('aria-pressed', !hidden.has(i));
    list.appendChild(b);
  }
}
function fit(animate = true) {
  return graph.fitView(
    { padding: [$('graph').clientWidth < 500 ? 80 : 60, 42, 72, 42] },
    animate ? { duration: 220 } : false,
  );
}
function updateTools() {
  for (const b of document.querySelectorAll('[data-tool]')) {
    b.classList.toggle('active', b.dataset.tool === tool);
    b.setAttribute('aria-pressed', b.dataset.tool === tool);
  }
  $('hint').textContent =
    tool === 'move'
      ? hints[scene]
      : tool === 'link'
        ? '从一个节点拖动到另一个节点'
        : '拖动画布空白区域进行选择';
}
async function start(index) {
  const seq = ++epoch;
  clearInterval(monitor);
  clearTimeout(timer);
  if (graph) graph.destroy();
  scene = index;
  hidden.clear();
  tool = 'move';
  updateTools();
  groups =
    scene === 2
      ? ['研发团队', '前端组', '后端组', '数据组', '体验组']
      : scene === 3
        ? ['平台', '入口集群', '业务集群', '数据集群']
        : scene === 4
          ? ['集群 A', '集群 B', '集群 C', '集群 D', '集群 E', '集群 F']
          : scene === 5
            ? ['注册', '资料', '审核', '验证', '复核', '安全']
            : services;
  $('sceneTitle').textContent = titles[scene];
  $('status').hidden = true;
  $('search').value = '';
  $('suggestions').hidden = true;
  $('layout').replaceChildren();
  const available =
    scene === 2
      ? ['compact-box', 'mindmap', 'dendrogram', 'indented', 'fishbone', 'dagre', 'radial']
      : layouts.filter(
          (l) =>
            !['compact-box', 'mindmap', 'dendrogram', 'indented', 'fishbone'].includes(l) &&
            ((l === 'combo-combined') === (scene === 3) || l !== 'combo-combined'),
        );
  for (const key of available) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = labels[layouts.indexOf(key)];
    $('layout').append(opt);
  }
  const layout = [1].includes(scene) ? 'dagre' : scene === 2 ? 'compact-box' : 'preset';
  $('layout').value = layout;
  const data = dataset();
  for (const [i, el] of [...$('scenes').children].entries()) {
    el.classList.toggle('active', scene === i);
    el.setAttribute('aria-pressed', scene === i);
  }
  active = data.nodes[0].id;
  const g = (graph = new GL6.Graph({
    container: 'graph',
    data,
    autoResize: true,
    background: css('paper'),
    theme: dark() ? 'dark' : 'light',
    padding: [65, 44, 70, 44],
    layout: layout === 'preset' ? undefined : layoutFor(layout),
    animation: false,
    node: nodeSettings(),
    plugins: plugins(),
    behaviors: behaviors(),
    edge: { state: { active: { lineWidth: 2.5, stroke: css('blue') }, inactive: { opacity: 0.16 } } },
    transforms: ['process-parallel-edges'],
  }));
  window.graph = g;
  editor = new GL6.GraphEditor(g);
  await g.render();
  if (seq !== epoch) return;
  await fit(false);
  await g.whenReady();
  if (seq !== epoch) return;
  g.getPluginInstance('history').clear();
  g.on('selectionchange', (e) => {
    active = e.data.ids[0];
    inspect();
  });
  g.on('aftertransform', updateStats).on('afterdraw', updateStats).on('history:change', updateStats);
  g.on('history:undo', inspect)
    .on('history:redo', inspect)
    .on('collapse', inspect)
    .on('expand', inspect)
    .on('edgecreated', inspect);
  g.on('aftersizechange', () => fit(false));
  legend();
  inspect();
  updateStats();
  if (scene === 4) {
    let step = 0;
    g.setPlugins(g.getPlugins().filter((v) => v !== 'history'));
    monitor = setInterval(() => {
      const changes = [];
      for (let i = 0; i < 20; i++) {
        const id = 'host-' + ((step * 20 + i) % 600),
          n = g.getNodeData(id);
        changes.push({
          id,
          style: { fill: step % 3 === 0 ? '#e15a56' : colors[n.data.group], size: step % 3 === 0 ? 18 : 14 },
        });
      }
      step++;
      g.updateNodeData(changes);
      void g.draw();
    }, 1000);
  }
}
function safe(promise) {
  Promise.resolve(promise).catch((e) => {
    if (showGL6SetupProblem(e)) return;
    console.error(e);
    notice(e.message);
  });
}
for (const [i, name] of names.entries()) $('scenes').append(button(name, () => safe(start(i))));
$('layout').onchange = async (e) => {
  const type = e.target.value;
  const run = ++layoutRun,
    g = graph;
  if (type === 'preset') {
    await start(scene);
    return;
  }
  try {
    notice('正在计算布局…');
    g.setLayout(layoutFor(type));
    await g.layout();
    if (run !== layoutRun || g.destroyed) return;
    await fit();
    $('status').hidden = true;
  } catch (error) {
    notice(error.message);
  }
};
for (const b of document.querySelectorAll('[data-tool]'))
  b.onclick = () => {
    tool = b.dataset.tool;
    updateTools();
    graph.setBehaviors(behaviors());
    void graph.draw();
  };
$('focus').onclick = () => active && graph.focusElement(active, true);
$('in').onclick = () => graph.zoomBy(1.2, true);
$('out').onclick = () => graph.zoomBy(1 / 1.2, true);
$('scale').onclick = () => graph.zoomTo(1, true);
$('fit').onclick = () => fit();
$('reset').onclick = () => safe(start(scene));
$('undo').onclick = () => graph.undo();
$('redo').onclick = () => graph.redo();
$('showAll').onclick = () => applyFilter(true);
$('labels').onchange = () => {
  graph.setNode(nodeSettings());
  void graph.draw();
};
$('highlight').onchange = () => {
  graph.setBehaviors(behaviors());
  void graph.draw();
};
$('map').onchange = () => {
  const rest = graph.getPlugins().filter((p) => p.type !== 'minimap');
  if ($('map').checked) rest.push(plugins().find((p) => p.type === 'minimap'));
  graph.setPlugins(rest);
  void graph.draw();
};
$('theme').onclick = () => {
  document.documentElement.classList.toggle('dark');
  $('theme').replaceChildren(icon(dark() ? 'sun' : 'moon'));
  graph.setOptions({ theme: dark() ? 'dark' : 'light', background: css('paper'), node: nodeSettings() });
  const changes = graph.getNodeData().map((n) => ({
    id: n.id,
    style: {
      labelFill: css('text'),
      labelBackgroundFill: css('paper'),
      ...(n.type === 'rect'
        ? {
            fill: css('base'),
            parts: n.style.parts?.map((part) =>
              part.type === 'text' ? { ...part, fill: part.y < 0 ? css('text') : css('muted') } : part,
            ),
          }
        : {}),
    },
  }));
  graph.updateNodeData(changes);
  graph.setPlugins(
    graph
      .getPlugins()
      .map((o) => (o.type === 'grid-line' ? { ...o, stroke: dark() ? '#34445f' : '#dbe2ef' } : o)),
  );
  void graph.draw();
};
$('export').onclick = () =>
  safe(
    (async () => {
      const a = document.createElement('a');
      a.href = await graph.toDataURL({ pixelRatio: 2 });
      a.download = 'GL6-' + names[scene] + '.png';
      a.click();
    })(),
  );
$('help').onclick = () => $('guide').showModal();
$('close').onclick = () => $('guide').close();
function search() {
  const q = $('search').value.trim().toLowerCase();
  const list = $('suggestions');
  list.replaceChildren();
  const matches = graph
    .getNodeData()
    .filter((n) => (caption(n) + ' ' + n.id).toLowerCase().includes(q))
    .slice(0, 8);
  list.hidden = !q;
  focused = matches[0]?.id;
  if (!matches.length) list.textContent = '无匹配节点';
  for (const n of matches) {
    const b = button(caption(n), () => {
      choose(n.id, true);
      list.hidden = true;
    });
    b.prepend(dot(n.data?.group));
    list.appendChild(b);
  }
}
$('search').oninput = search;
$('search').onkeydown = (e) => {
  if (e.key === 'Enter' && focused) {
    choose(focused, true);
    $('suggestions').hidden = true;
  }
  if (e.key === 'Escape') $('suggestions').hidden = true;
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.search, #suggestions')) $('suggestions').hidden = true;
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== $('search')) {
    e.preventDefault();
    $('search').focus();
  }
});
safe(start(0));
