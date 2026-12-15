import { example } from '../record.mjs';

function tasks() {
  const names = ['提交', '校验', '分发', '鉴权', '读缓存', '查询', '聚合', '存档', '通知', '完成'];
  const nodes = names.map((name, i) => ({ id: String(i), data: { name, group: i < 3 ? 0 : i < 6 ? 1 : 2 } }));
  const edges = demo.link([
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 4],
    [2, 5],
    [3, 6],
    [4, 6],
    [5, 6],
    [5, 7],
    [6, 8],
    [7, 8],
    [8, 9],
  ]);
  return { nodes, edges };
}
for (const type of ['antv-dagre', 'dagre']) {
  example(
    'layout/dagre/' + type,
    '切换层次图方向，查看每次布局产生的分层、折点和箭头。',
    async () => {
      const data = tasks();
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        padding: 36,
        layout: {
          type,
          rankdir: type === 'dagre' ? 'LR' : 'TB',
          nodesep: 38,
          ranksep: 48,
          controlPoints: true,
        },
        node: {
          type: 'rect',
          style: {
            size: (d) => (type === 'dagre' ? [70 + (Number(d.id) % 3) * 14, 36] : [80, 34]),
            radius: 7,
            fill: (d) => (type === 'dagre' ? demo.colors[d.data.group] : '#478fff'),
            labelText: (d) => d.data.name,
            labelFill: '#fff',
            labelFontSize: 13,
            labelPlacement: 'center',
          },
        },
        edge: { type: 'polyline', style: { stroke: '#7e99bd', endArrow: true, radius: 6, lineWidth: 1.65 } },
      });
      await demo.render(graph);
      demo.choose(
        '方向',
        ['TB', 'LR', 'BT', 'RL'],
        async (rankdir) => {
          graph.setLayout({ ...graph.getLayout(), rankdir });
          await graph.render();
        },
        graph.getLayout().rankdir,
      );
      if (type === 'antv-dagre')
        demo.choose('对齐', [['default', '自动'], 'DL', 'UL', 'DR', 'UR'], async (value) => {
          graph.setLayout({ ...graph.getLayout(), align: value === 'default' ? undefined : value });
          await graph.render();
        });
    },
    { params: { type }, helpers: [tasks] },
  );
}
example(
  'layout/dagre/antv-dagre-combo',
  '每个 Combo 的内部和外部都用 Dagre 排布。点击方向重新计算，双击组合折叠。',
  async () => {
    const data = tasks();
    const labels = ['入口', '业务', '输出'];
    data.combos = labels.map((labelText, i) => ({
      id: 'group-' + i,
      style: { labelText, padding: 24, fill: demo.colors[i] + '18', stroke: demo.colors[i] },
    }));
    for (const n of data.nodes) n.combo = 'group-' + n.data.group;
    const settings = (rankdir) => ({
      type: 'combo-combined',
      innerLayout: { type: 'antv-dagre', rankdir, nodesep: 20, ranksep: 28 },
      outerLayout: { type: 'antv-dagre', rankdir, ranksep: 58 },
      comboSpacing: 38,
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      layout: settings('TB'),
      node: {
        type: 'rect',
        style: {
          size: [75, 31],
          radius: 5,
          fill: '#528df4',
          labelText: (d) => d.data.name,
          labelFill: 'white',
          labelPlacement: 'center',
        },
      },
      edge: { type: 'cubic-vertical', style: { endArrow: true, stroke: '#698fb8', lineWidth: 1.4 } },
      combo: { type: 'rect', style: { radius: 10 } },
      behaviors: [...demo.base.behaviors, 'collapse-expand'],
    });
    await demo.render(graph);
    demo.choose('方向', ['TB', 'LR'], async (direction) => {
      graph.setLayout(settings(direction));
      graph.setEdge({
        type: direction === 'TB' ? 'cubic-vertical' : 'cubic-horizontal',
        style: { endArrow: true, stroke: '#698fb8', lineWidth: 1.4 },
      });
      await graph.render();
    });
  },
  { helpers: [tasks] },
);
example(
  'layout/combo-layout/combo-combined',
  '分别选择内部与外部布局。分组尺寸由成员和内边距共同确定，双击分组可折叠。',
  async () => {
    const data = demo.network(28, 18, 5);
    data.combos = Array.from({ length: 5 }, (_, i) => ({
      id: 'group' + i,
      style: {
        fill: demo.colors[i] + '19',
        stroke: demo.colors[i],
        labelText: demo.names[i],
        padding: 20,
      },
    }));
    for (const n of data.nodes) n.combo = 'group' + n.data.group;
    const layout = {
      type: 'combo-combined',
      innerLayout: 'grid',
      outerLayout: 'circular',
      comboSpacing: 54,
      nodeSpacing: 16,
    };
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      layout,
      node: { style: { size: 22 } },
      combo: { type: 'rect' },
      behaviors: [...demo.base.behaviors, 'collapse-expand'],
    });
    await demo.render(graph);
    for (const [key, name] of [
      ['innerLayout', '组内'],
      ['outerLayout', '组间'],
    ]) {
      demo.choose(
        name,
        ['grid', 'circular', 'dagre'],
        async (value) => {
          graph.setLayout({ ...graph.getLayout(), [key]: value });
          await graph.render();
        },
        layout[key],
      );
    }
  },
);
for (const [slug, options, hint] of [
  ['basic', { radius: 230 }, '所有节点等距放在同一个圆上。'],
  ['degree', { radius: 238, ordering: 'degree' }, '节点按度数排序，圆内数字显示当前度数。'],
  ['spiral', { startRadius: 98, endRadius: 345, angleRatio: 1.8 }, '节点沿螺旋线从内向外分布，可调节圈数。'],
  ['division', { divisions: 5, radius: 236, angleRatio: 0.66 }, '设置分段数量，在多个等分的圆弧上排布节点。'],
]) {
  example(
    'layout/circular/' + slug,
    hint + ' 拖动节点后可点击复位。',
    async () => {
      const data = demo.network(30, 11, 5);
      const degree = Object.fromEntries(data.nodes.map((n) => [n.id, 0]));
      for (const e of data.edges) {
        degree[e.source]++;
        degree[e.target]++;
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        layout: { type: 'circular', startAngle: -Math.PI / 2, endAngle: Math.PI * 1.5, ...options },
        node: {
          style: {
            size: options.divisions ? 24 : options.startRadius ? 26 : 31,
            iconText: (d) => (options.ordering ? String(degree[d.id]) : d.id),
            iconFontSize: 11,
          },
        },
        edge: { style: { stroke: '#adc0d9', lineWidth: 1.1 } },
      });
      await demo.render(graph);
      async function change(patch) {
        graph.setLayout({ ...graph.getLayout(), ...patch });
        await graph.render();
      }
      if (options.divisions)
        demo.slider('分段', 2, 6, options.divisions, 1, (divisions) => change({ divisions }));
      if (options.startRadius)
        demo.slider('圈数', 1, 3, options.angleRatio, 0.1, (angleRatio) => change({ angleRatio }));
      demo.button('复位', () => graph.render());
    },
    { params: { options } },
  );
}
for (const [slug, options, hint] of [
  ['basic', { unitRadius: 100, linkDistance: 375 }, '每圈表示到中心节点的图距离。'],
  [
    'strict-prevent-overlap',
    { unitRadius: 93, preventOverlap: true, strictRadial: true },
    '启用严格辐射与碰撞处理。',
  ],
  [
    'non-strict-prevent-overlap',
    { unitRadius: 72, preventOverlap: true, strictRadial: false },
    '允许节点离开理想圆环以减少碰撞。',
  ],
  [
    'cluster-sort',
    { unitRadius: 102, preventOverlap: true, sortStrength: 48 },
    '同层节点按类别排序，同色元素尽量靠近。',
  ],
]) {
  example(
    'layout/radial/' + slug,
    hint + ' 单击任一节点将它设为新的中心。',
    async () => {
      const data = demo.network(36, 32, 4);
      const layout = { type: 'radial', focusNode: '0', linkDistance: 65, nodeSpacing: 4, ...options };
      if (options.sortStrength) {
        layout.sortBy = (n) => data.nodes[Number(n.id)].data.group;
        layout.enableWorker = false;
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        layout,
        node: {
          style: {
            size: (d) =>
              d.id === graph.getLayout().focusNode
                ? 44
                : !options.preventOverlap
                  ? 24
                  : options.strictRadial === false
                    ? 36
                    : 28,
            iconText: (d) => d.id,
            iconFontSize: 11,
          },
        },
        edge: { style: { stroke: '#9cb3ce', lineWidth: 1.3 } },
      });
      await demo.render(graph);
      graph.on('node:click', async (e) => {
        graph.setLayout({ ...graph.getLayout(), focusNode: e.target.id });
        await graph.render();
      });
    },
    { params: { options } },
  );
}
example('layout/concentric/basic', '越靠近中心的节点连接数越高。调整环间距后重新排布。', async () => {
  const data = demo.network(44, 72, 4);
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    layout: {
      type: 'concentric',
      maxLevelDiff: 1,
      sortBy: 'degree',
      preventOverlap: true,
      nodeSize: 24,
      nodeSpacing: 14,
      width: 620,
      height: 620,
    },
    node: { style: { size: 23, iconText: (d) => d.id, iconFontSize: 9 } },
    edge: { style: { lineWidth: 1, stroke: '#a3b8ce' } },
  });
  await demo.render(graph);
  demo.slider('间距', 4, 38, 14, 2, async (n) => {
    graph.setLayout({ ...graph.getLayout(), nodeSpacing: n });
    await graph.render();
  });
});
example('layout/grid/basic', '切换按编号、类别或连接数量排序，观察网格内节点次序。', async () => {
  const data = demo.network(30, 15, 5);
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    node: { style: { size: 34, iconText: (d) => d.id, iconFontSize: 12 } },
    layout: { type: 'grid', cols: 6, sortBy: 'id', width: 535, height: 432 },
  });
  await demo.render(graph);
  demo.choose(
    '排列',
    [
      ['id', '编号'],
      ['cluster', '类别'],
      ['degree', '连接数'],
    ],
    async (by) => {
      const group = (n) => data.nodes[Number(n.id)].data.group;
      const sortBy = by === 'cluster' ? (a, b) => group(a) - group(b) : by;
      graph.setLayout({ ...graph.getLayout(), sortBy, enableWorker: by !== 'cluster' });
      await graph.render();
    },
  );
});
example('layout/mds/basic', 'MDS 将图上距离映射为平面位置。点击节点观察与它直接相连的节点。', async () => {
  const data = demo.network(40, 12, 4);
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    node: { style: { size: 21 } },
    layout: { type: 'mds', linkDistance: 74, preventOverlap: true, nodeSpacing: 6 },
    behaviors: [
      ...demo.base.behaviors,
      'click-select',
      { type: 'hover-activate', degree: 1, inactiveState: 'inactive' },
    ],
  });
  await demo.render(graph);
  graph.on('node:click', (e) =>
    demo.tell(
      '相邻节点 ' +
        graph
          .getNeighborNodesData(e.target.id)
          .map((n) => n.id)
          .join('、'),
    ),
  );
  demo.slider('边长', 35, 160, 74, 1, async (linkDistance) => {
    graph.setLayout({ ...graph.getLayout(), linkDistance });
    await graph.render();
  });
});
example('layout/mechanism/switch', '在同一份图数据上切换六种布局，观察连线和节点位置的关系。', async () => {
  const layouts = {
    circular: { radius: 250 },
    grid: { cols: 6 },
    force: { iterations: 200, preventOverlap: true },
    radial: { unitRadius: 90, preventOverlap: true },
    concentric: { preventOverlap: true },
    mds: { linkDistance: 72, preventOverlap: true },
  };
  const graph = new GL6.Graph({
    ...demo.base,
    data: demo.network(36, 54, 5),
    node: { style: { size: 23 } },
    layout: { type: 'circular', ...layouts.circular },
  });
  await demo.render(graph);
  demo.choose('布局', Object.keys(layouts), async (type) => {
    graph.setLayout({ type, ...layouts[type] });
    await graph.render();
  });
});
example(
  'layout/mechanism/change-data',
  '切换数据规模。图实例和布局配置保留，新数据重新计算坐标。',
  async () => {
    function sample(size) {
      return demo.network(size, size, 5);
    }
    const graph = new GL6.Graph({
      ...demo.base,
      data: sample(16),
      node: { style: { size: 20 } },
      layout: { type: 'force', iterations: 160, preventOverlap: true, linkDistance: 48, nodeSpacing: 8 },
    });
    await demo.render(graph);
    demo.choose('节点数量', ['16', '72', '180'], async (size) => {
      graph.setData(sample(Number(size)));
      await graph.render();
      const { nodes, edges } = graph.getStats();
      demo.tell(nodes + ' 个节点 · ' + edges + ' 条边');
    });
  },
);
example('layout/custom/bi-graph', '自定义二分图布局。切换方向，比较两侧节点和跨列关系。', async () => {
  GL6.register('layout', 'bipartite', ({ nodes }, { horizontal }) => {
    const sides = [0, 0];
    return {
      nodes: nodes.map((n) => {
        const side = n.data.side;
        const x = side * 286,
          y = sides[side]++ * 68;
        return { id: n.id, x: horizontal ? x : y, y: horizontal ? y : x };
      }),
    };
  });
  const nodes = Array.from({ length: 12 }, (_, i) => ({ id: String(i), data: { side: i < 6 ? 0 : 1 } }));
  const edges = demo.link([
    [0, 6],
    [0, 7],
    [1, 9],
    [1, 6],
    [2, 8],
    [2, 7],
    [3, 6],
    [3, 11],
    [4, 9],
    [4, 10],
    [5, 11],
  ]);
  const graph = new GL6.Graph({
    ...demo.base,
    data: { nodes, edges },
    layout: { type: 'bipartite', horizontal: true },
    node: {
      style: { size: 38, fill: (d) => demo.colors[d.data.side], iconText: (n) => n.id, iconFontSize: 14 },
    },
    edge: { style: { stroke: '#829eca', lineWidth: 1.48 } },
  });
  await demo.render(graph);
  demo.choose('排列', ['左右', '上下'], async (value) => {
    graph.setLayout({ type: 'bipartite', horizontal: value === '左右' });
    await graph.render();
  });
});
example('layout/custom/arc', '节点沿水平基线排列，弧高随距离变化。点击“反转”切换弧线方向。', async () => {
  GL6.register('layout', 'baseline', ({ nodes }, { step }) => ({
    nodes: nodes.map((n, i) => ({ id: n.id, x: i * step, y: 0 })),
  }));
  GL6.register('edge', 'semicircle', (_, style, [x, y], [u, v]) => {
    const points = [];
    for (let i = 0; i <= 50; i++) {
      const angle = (i * Math.PI) / 50;
      points.push([
        (x + u) / 2 + ((x - u) / 2) * Math.cos(angle),
        y + ((v - y) * i) / 50 + style.side * Math.abs(u - x) * 0.5 * Math.sin(angle),
      ]);
    }
    return points;
  });
  const data = demo.network(26, 18, 5);
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    layout: { type: 'baseline', step: 32 },
    node: { style: { size: 20 } },
    edge: {
      type: 'semicircle',
      style: {
        side: -1,
        lineWidth: 1.65,
        opacity: 0.7,
        stroke: (d) => data.nodes[Number(d.source)].style.fill,
      },
    },
  });
  await demo.render(graph);
  demo.button('反转', async () => {
    const { edge } = graph.getOptions();
    edge.style.side *= -1;
    graph.setEdge(edge);
    await graph.draw();
    await demo.refit(graph);
  });
});
example(
  'layout/sub-graph/basic',
  '十个独立的环分别执行一轮布局。选择局部分组，仅改变该组的半径。',
  async () => {
    const nodes = Array.from({ length: 60 }, (_, i) => ({
      id: String(i),
      data: { group: Math.floor(i / 6) },
    }));
    const layouts = Array.from({ length: 10 }, (_, i) => ({
      type: 'circular',
      radius: 62,
      center: [(i % 5) * 180, Math.floor(i / 5) * 203],
      nodeFilter: (d) => d.data.group === i,
      enableWorker: false,
    }));
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes },
      layout: layouts,
      node: {
        style: {
          size: 38,
          fill: (d) => demo.colors[d.data.group],
          iconFontSize: 13,
          iconText: (d) => d.data.group + 1 + '-' + ((Number(d.id) % 6) + 1),
        },
      },
    });
    await demo.render(graph);
    let active = 0;
    demo.choose(
      '分组',
      layouts.map((_, i) => [String(i), '第 ' + (i + 1) + ' 组']),
      (v) => (active = Number(v)),
    );
    demo.slider('半径', 38, 81, 62, 1, (radius) => graph.layout({ ...layouts[active], radius }));
  },
);
for (const gutter of [false, true]) {
  example(
    'layout/snake/' + (gutter ? 'gutter' : 'basic'),
    gutter
      ? '分别调整列和行之间的空白，保持节点自身尺寸不变。'
      : '使用蛇形折返排列顺序节点。改变列数观察换行。',
    async () => {
      const nodes = Array.from({ length: 16 }, (_, i) => ({ id: String(i) }));
      const edges = nodes.slice(1).map((n, i) => demo.edge(i, n.id));
      const settings = { cols: gutter ? 3 : 4, gapX: gutter ? 120 : 68, gapY: gutter ? 80 : 68 };
      // Give the layout a larger cell. Keep the rendered diameter at 36.
      const layout = () => ({
        type: 'snake',
        cols: settings.cols,
        nodeSpacing: 0,
        nodeSize: [36 + settings.gapX, 36 + settings.gapY],
      });
      const graph = new GL6.Graph({
        ...demo.base,
        data: { nodes, edges },
        layout: layout(),
        node: { style: { fill: '#2683fc', size: 36, iconText: (d) => d.id, iconFontSize: 13 } },
        edge: { style: { stroke: '#789ac5', lineWidth: 1.6, endArrow: true } },
      });
      await demo.render(graph);
      const change = (key) => async (value) => {
        settings[key] = value;
        graph.setLayout(layout());
        await graph.render();
      };
      if (gutter) {
        demo.slider('列间距', 25, 160, settings.gapX, 5, change('gapX'));
        demo.slider('行间距', 25, 160, settings.gapY, 5, change('gapY'));
      } else demo.slider('列数', 2, 8, settings.cols, 1, change('cols'));
    },
    { params: { gutter } },
  );
}
