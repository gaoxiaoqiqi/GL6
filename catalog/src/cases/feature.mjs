import { example } from '../record.mjs';

function constellation(total, links, groups = 28, seed = 50) {
  const rng = demo.rnd(seed);
  const nodes = [],
    edges = [];
  for (let i = 0; i < total; i++) {
    const group = i % groups,
      k = Math.floor(i / groups);
    const theta = group * 2.399963,
      orbit = Math.sqrt(group) * 228;
    const arm = k * 2.399963 + theta,
      r = k ? 13 + Math.pow(rng(), 0.65) * 132 : 0;
    const x = 1.44 * orbit * Math.cos(theta) + Math.cos(arm) * r;
    const y = orbit * Math.sin(theta) + Math.sin(arm) * r;
    nodes.push(demo.node(i, x, y, {}, { group, level: k }));
    if (k > 0) {
      const target = group + (rng() < 0.68 ? 0 : Math.floor(k * rng())) * groups;
      edges.push(demo.edge(i, target));
    } else if (i) edges.push(demo.edge(i, Math.max(0, i - 5)));
  }
  // Keep group hubs when the dataset has more nodes than links.
  if (links < edges.length) edges.length = links;
  while (edges.length < links) {
    const a = Math.floor(rng() * total);
    const b = (a + groups * (1 + Math.floor(rng() * 4))) % total;
    if (a !== b) edges.push(demo.edge(a, b));
  }
  for (const [i, e] of edges.entries()) e.id = 'edge-' + i;
  return { nodes, edges };
}
example(
  'feature/default/theme',
  '在右上角切换四种主题。拖动画布或缩放，图的坐标、当前视角都会保留。',
  async () => {
    const themes = {
      Light: { background: '#ffffff', theme: 'light', color: demo.colors, stroke: '#adb8cb' },
      Dark: { background: '#07111e', theme: 'dark', color: demo.colors, stroke: '#6f89b8' },
      Blue: {
        background: '#f1f8ff',
        theme: 'light',
        color: ['#70abef', '#3180d2', '#2266bf', '#0056a8', '#0a3777'],
        stroke: '#8bb9e8',
      },
      Yellow: {
        background: '#fffaf0',
        theme: 'light',
        color: ['#ffd591', '#ffaf46', '#f98424', '#cd6714', '#9c480a'],
        stroke: '#e9a753',
      },
    };
    const data = constellation(7167, 5421, 26);
    function config(key) {
      const { background, theme, color, stroke } = themes[key];
      return {
        theme,
        background,
        node: {
          palette: { type: 'group', field: 'group', color },
          style: { size: (d) => (d.data.level ? 7 : 24) },
        },
        edge: { style: { stroke, opacity: 0.39, lineWidth: 1.95 } },
      };
    }
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      padding: 26,
      ...config('Light'),
      behaviors: ['drag-canvas', 'zoom-canvas'],
    });
    await demo.render(graph);
    demo.choose('主题', Object.keys(themes), async (key) => {
      graph.setOptions(config(key));
      await graph.draw();
    });
  },
  { helpers: [constellation], note: '同一份离线生成数据含 7,167 个节点、5,421 条边。' },
);
example(
  'feature/default/unicorns-investors',
  '悬停查看投资机构、公司和轮次。放大后更多标签可见，点击节点锁定周边关系。',
  async () => {
    const rng = demo.rnd(92),
      nodes = [],
      edges = [];
    const investors = 96;
    for (let i = 0; i < 1086; i++) {
      const fund = i < investors,
        group = i % investors;
      const angle = 2.399963 * group;
      const orbit = 465 * Math.sqrt(group);
      const phi = Math.floor(i / investors) * 2.4;
      const radius = fund ? 0 : 116 + 144 * rng();
      const x = orbit * Math.cos(angle) + radius * Math.cos(phi);
      const y = orbit * Math.sin(angle) + radius * Math.sin(phi);
      const name = fund
        ? '创投 ' + (i + 1)
        : demo.names[i % demo.names.length] + '科技 ' + (i - investors + 1);
      nodes.push(demo.node(i, x, y, { fill: fund ? '#5296ff' : '#ff9470' }, { name, fund }));
      if (!fund)
        edges.push(
          demo.edge(
            group,
            i,
            {},
            { stage: ['天使轮', 'A 轮', 'B 轮', 'C 轮'][(group + Math.floor(i / investors) - 1) % 4] },
          ),
        );
    }
    while (edges.length < 1247) {
      const company = investors + Math.floor(rng() * (nodes.length - investors));
      const fund = ((company % investors) + 1 + Math.floor(rng() * (investors - 1))) % investors;
      edges.push(demo.edge(fund, company, {}, { stage: '联合投资' }));
    }
    edges.forEach((e, i) => (e.id = 'investment-' + i));
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes, edges },
      padding: 27,
      node: {
        style: {
          labelText: (d) => d.data.name,
          labelPriority: (d) => (d.data.fund ? 2 : 0),
          labelBackground: true,
          labelFontSize: 11,
        },
        state: {
          inactive: { opacity: 0.17, label: false },
          active: { stroke: '#ed5c41', lineWidth: 2, halo: true },
          selected: { label: true },
        },
      },
      edge: {
        style: {
          stroke: '#a5b6cd',
          lineWidth: 3,
          opacity: 0.35,
          label: false,
          labelText: (d) => d.data.stage,
          labelBackground: true,
        },
        state: {
          active: { label: true, lineWidth: 4, opacity: 1, stroke: '#517eb9' },
          inactive: { opacity: 0.025 },
        },
      },
      transforms: [{ type: 'map-node-size', minSize: 3.6, maxSize: 12 }],
      behaviors: [
        'drag-canvas',
        'zoom-canvas',
        'auto-adapt-label',
        { type: 'fix-element-size', edge: { shape: 'label' } },
        {
          type: 'hover-activate',
          degree: 1,
          inactiveState: 'inactive',
          enable: (e) => e.targetType === 'node',
        },
      ],
    });
    await demo.render(graph);
    let locked = [];
    graph.on('node:click', async (e) => {
      const id = e.target.id;
      const update = Object.fromEntries(locked.map((k) => [k, []]));
      locked = [
        id,
        ...graph.getNeighborNodesData(id).map((n) => n.id),
        ...graph.getRelatedEdgesData(id).map((edge) => edge.id),
      ];
      for (const key of locked) update[key] = ['selected'];
      await graph.setElementState(update);
      await graph.zoomTo(1, false);
      await graph.focusElement(id, { duration: 380 });
    });
    demo.button('查看全图', async () => {
      await graph.setElementState(Object.fromEntries(locked.map((k) => [k, []])));
      locked = [];
      await demo.refit(graph);
    });
  },
  { note: '生成了 96 家机构和 990 家公司，保留 1,086 个节点和 1,247 条边的规模。' },
);

for (const [slug, total, links, groups, refN, refE] of [
  ['5000', 1900, 3450, 13, 1589, 2742],
  ['20000', 8750, 11250, 28, 7167, 5421],
  ['60000', 55001, 5030, 48, 55001, 4862],
]) {
  example(
    'performance/massive-data/' + slug,
    '滚轮缩放，拖动平移。可对比目录标称规模和参考数据实际规模，数据在本地生成。',
    async () => {
      const graph = new GL6.Graph({
        ...demo.base,
        data: constellation(total, links, groups),
        padding: 28,
        node: {
          style: { size: (d) => (d.data.level ? pointSize : 23) },
          palette: { field: 'group', color: demo.colors },
        },
        edge: { style: { stroke: '#90aac8', opacity: 0.44, lineWidth: 1.5 } },
        behaviors: total < 3000 ? demo.base.behaviors : ['drag-canvas', 'zoom-canvas'],
      });
      await demo.render(graph);
      const stats = document.createElement('span');
      demo.panel.append(stats);
      function update() {
        const { nodes, edges, drawCalls } = graph.getStats();
        stats.textContent =
          nodes.toLocaleString() + ' 节点 · ' + edges.toLocaleString() + ' 边 · ' + drawCalls + ' 次绘制';
      }
      update();
      demo.choose('规模', ['目录', '参考'], async (mode) => {
        const data =
          mode === '目录'
            ? constellation(total, links, groups)
            : constellation(reference.nodes, reference.edges, groups);
        graph.setData(data);
        await graph.render();
        update();
      });
      demo.button('复位', () => graph.fitView());
    },
    {
      params: {
        total,
        links,
        groups,
        reference: { nodes: refN, edges: refE },
        pointSize: total < 3000 ? 11 : total < 20000 ? 7 : 4.5,
      },
      helpers: [constellation],
      note: '画面中的绘制次数来自最近一帧的 WebGL 统计。三种渲染器的同条件计时另见性能报告。',
    },
  );
}
