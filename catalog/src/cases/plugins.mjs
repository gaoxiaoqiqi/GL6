import { example } from '../record.mjs';

function board() {
  const data = demo.lattice(5, 4, 110, 92);
  data.nodes.forEach((node, i) => {
    node.data.name = demo.names[i];
    node.data.score = ((i * 17 + 4) % 99) + 1;
    Object.assign(node.style, { size: 34, labelOffsetY: 3, labelText: node.data.name });
  });
  return data;
}
example(
  'plugin/background/background',
  '背景图使用本地 SVG，缩放时保持与画布对齐。可调节透明度。',
  async () => {
    const image = demo.svg(
      '<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#a2ceff"/><stop offset="1" stop-color="#f9fafc"/></linearGradient></defs><rect width="900" height="630" fill="url(#sky)"/><circle cx="684" cy="123" r="59" fill="#fff4c8"/><path d="M0 372 170 177 268 331 405 150 717 401 789 289 900 393V630H0Z" fill="#709cc2"/><path d="M0 380Q190 446 324 360T630 382T900 397V630H0Z" fill="#397994"/><path d="M0 528Q200 386 430 500T900 456V630H0Z" fill="#69c3b6"/>',
      900,
      630,
    );
    const graph = new GL6.Graph({
      ...demo.base,
      data: board(),
      node: { style: { labelBackground: true } },
      plugins: [{ type: 'background', key: 'sky', image, opacity: 0.53 }],
    });
    await demo.render(graph);
    demo.slider('背景透明度', 0, 1, 0.53, 0.01, (opacity) => {
      graph.updatePlugin({ key: 'sky', opacity });
      graph.draw();
    });
  },
  { helpers: [board] },
);
for (const type of ['bubble-sets', 'hull']) {
  example(
    'plugin/' + type + '/basic',
    type === 'hull'
      ? '拖动彩色节点，观察各组的凸包跟随。点击节点将其移出或移回轮廓。'
      : '拖动节点改变气泡轮廓，点击节点切换其成员身份。',
    async () => {
      const data = demo.network(32, 124, 4);
      const groups = [0, 1, 2, 3].map((i) => ({
        type,
        key: 'set-' + i,
        members: data.nodes.filter((d) => d.data.group === i).map((d) => d.id),
        padding: 15,
        fill: demo.colors[i] + '22',
        stroke: demo.colors[i],
        lineWidth: 1.7,
        labelText: ['业务', '数据', '运营', '平台'][i],
      }));
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        node: { style: { size: (d) => (Number(d.id) < 4 ? 26 : 16) } },
        edge: { style: { stroke: '#b9c2ce', opacity: 0.85 } },
        plugins: groups,
        padding: 66,
      });
      await demo.render(graph);
      graph.on('node:click', (e) => {
        const node = graph.getNodeData(e.target.id);
        const hull = graph.getPluginInstance('set-' + node.data.group);
        if (hull.getMembers().includes(node.id)) hull.removeMember(node.id);
        else hull.addMember(node.id);
      });
    },
    { params: { type } },
  );
}
example(
  'plugin/contextmenu/basic',
  '右击节点，选择定位、标记或隐藏。点击“显示全部”恢复隐藏节点。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: board(),
      node: {},
      plugins: [
        {
          type: 'contextmenu',
          enable: (e) => e.targetType === 'node',
          getItems: (e) => [
            { name: '定位 · ' + graph.getNodeData(e.target.id).data.name, value: 'focus' },
            { name: '切换标记', value: 'mark' },
            { name: '隐藏节点', value: 'hide' },
          ],
          onClick(value, _, target) {
            const id = target.id;
            if (value === 'focus') graph.focusElement(id, { duration: 360 });
            if (value === 'hide') graph.hideElement(id);
            if (value === 'mark')
              graph.setElementState(id, graph.getElementState(id).length ? [] : ['selected']);
          },
        },
      ],
    });
    await demo.render(graph);
    demo.button('显示全部', () => graph.showElement(graph.getNodeData().map((d) => d.id)));
  },
  { helpers: [board] },
);
example(
  'plugin/edge-bundling/basic',
  '连接相似区域的边共用弯曲路径。切换绑定，对比环形图中的交叉线。',
  async () => {
    const rng = demo.rnd(81),
      nodes = [],
      edges = [];
    for (let i = 0; i < 92; i++) {
      const a = (Math.PI * 2 * i) / 92;
      nodes.push(
        demo.node(i, 300 + Math.cos(a) * 260, 300 + Math.sin(a) * 260, {
          size: 12,
          fill: demo.colors[Math.floor(i / 12)],
        }),
      );
      for (let k = 0; k < 4; k++) {
        const j = (Math.floor(i / 12) * 12 + 34 + Math.floor(rng() * 23)) % 92;
        edges.push({
          id: 'e' + edges.length,
          ...demo.edge(i, j, { stroke: demo.colors[Math.floor(i / 12)], opacity: 0.36 }),
        });
      }
    }
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes, edges },
      node: {},
      edge: { style: { lineWidth: 1.1 } },
      plugins: [{ type: 'edge-bundling', cellSize: 210 }],
      padding: 42,
    });
    await demo.render(graph);
    let enabled = true;
    demo.button('取消绑定', async (btn) => {
      enabled = !enabled;
      btn.textContent = enabled ? '取消绑定' : '开启绑定';
      graph.setPlugins(enabled ? [{ type: 'edge-bundling', cellSize: 210 }] : []);
      await graph.draw();
    });
  },
);
function focusLens(graph, type, trigger) {
  const [w, h] = graph.getSize();
  graph.emit(trigger, {
    targetType: 'canvas',
    target: { id: 'canvas' },
    viewport: { x: w * 0.48, y: h * 0.52 },
    originalEvent: { buttons: 0 },
    type,
  });
}
example(
  'plugin/edge-filter-lens/basic',
  '移动、单击或拖动定位镜头，滚轮改变半径。切换端点条件，查看哪些边会被突出。',
  async () => {
    const data = demo.lattice(10, 8, 56, 52);
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      node: { style: { size: 15 } },
      edge: { style: { stroke: '#c5d1e2', endArrow: true } },
      plugins: [
        {
          type: 'edge-filter-lens',
          key: 'lens',
          r: 106,
          nodeType: 'both',
          stroke: '#497af9',
          edgeStroke: '#2850cb',
          lineWidth: 2,
        },
      ],
    });
    await demo.render(graph);
    lensControls(graph);
  },
  { files: ['lens.js'] },
);
for (const custom of [false, true]) {
  example(
    'plugin/fisheye/' + (custom ? 'custom' : 'basic'),
    custom
      ? '单击定位，滚轮调半径，上下拖动调强度。触发改为拖动时，拖动会优先移动镜头。'
      : '移动指针查看局部放大，移出画布恢复。',
    async () => {
      const data = demo.lattice(14, 11, 41, 38);
      let trigger = custom ? 'click' : 'pointermove';
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        node: { style: { size: 13, iconText: (d) => d.id, iconFontSize: 6 } },
        plugins: [{ type: 'fisheye', key: 'lens', trigger, d: custom ? 3 : 1.6, r: 115, stroke: '#3e81e7' }],
      });
      await demo.render(graph);
      if (custom) lensControls(graph);
      else focusLens(graph, 'fisheye', trigger);
    },
    { params: { custom }, helpers: [focusLens], files: custom ? ['lens.js'] : [] },
  );
}
example('plugin/fullscreen/basic', '点击左上角的全屏按钮。按 Esc 或再次点击退出。', async () => {
  const graph = new GL6.Graph({
    ...demo.base,
    data: demo.network(92, 11, 5),
    node: {},
    plugins: [
      'fullscreen',
      {
        type: 'toolbar',
        items: ['fullscreen'],
        onClick: async () => {
          try {
            await graph.getPluginInstance('fullscreen').toggle();
          } catch {
            demo.tell('当前浏览器不允许全屏，请下载 HTML 单独打开。');
          }
        },
      },
    ],
  });
  await demo.render(graph);
});
example(
  'plugin/grid-line/basic',
  '拖动和缩放，让网格随图移动，或切换至固定网格、点阵视图。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: board(),
      node: {},
      plugins: [{ type: 'grid-line', size: 24, stroke: '#dce4ee' }],
    });
    await demo.render(graph);
    demo.choose('网格', ['跟随', '固定', '点阵'], async (mode) => {
      // A fixed backdrop stays in CSS pixels. The built-in grid follows the camera.
      const marks =
        mode === '固定'
          ? 'linear-gradient(#dce4ee 1px,transparent 1px),linear-gradient(90deg,#dce4ee 1px,transparent 1px)'
          : 'none';
      graph.setPlugins(
        mode === '固定'
          ? []
          : [
              {
                type: 'grid-line',
                size: 24,
                stroke: mode === '点阵' ? '#9aafc9' : '#dce4ee',
                dot: mode === '点阵',
              },
            ],
      );
      graph.setOptions({ background: mode === '固定' ? 'transparent' : '#fff' });
      demo.container.style.backgroundImage = marks;
      demo.container.style.backgroundSize = '24px 24px';
      await graph.draw();
    });
  },
  { helpers: [board] },
);
example(
  'plugin/history/basic',
  '移动节点、增加和删除节点，使用撤销和重做。也可以在画布里按 Ctrl / ⌘ + Z。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: demo.network(12),
      node: { style: { size: 42, iconText: (d) => d.id, iconFontSize: 14 } },
      plugins: ['history'],
    });
    await demo.render(graph);
    let next = 12;
    demo.button('增加节点', async () => {
      const id = String(next++),
        [x, y] = graph.getViewportCenter();
      graph.addData({
        nodes: [demo.node(id, x + (next % 5) * 27, y + (next % 3) * 26, { fill: demo.colors[next % 10] })],
        edges: [demo.edge(0, id)],
      });
      await graph.draw();
    });
    demo.button('删除末项', async () => {
      const nodes = graph.getNodeData();
      if (nodes.length < 2) return;
      graph.removeNodeData([nodes.at(-1).id]);
      await graph.draw();
    });
    demo.button('↶ 撤销', () => graph.undo());
    demo.button('↷ 重做', () => graph.redo());
  },
);
for (const mode of ['basic', 'click', 'style']) {
  example(
    'plugin/legend/' + mode,
    '点击图例项显示或隐藏类别。再次点击恢复该类节点和相连的边。',
    async () => {
      const data = demo.network(mode === 'basic' ? 8 : 24, 13, 4);
      for (const n of data.nodes) n.type = ['circle', 'rect', 'triangle', 'diamond'][n.data.group];
      const styled = mode === 'style';
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        padding: [84, 56, 52, 56],
        node: { style: { size: mode === 'basic' ? 40 : 26, labelText: (d) => d.data.name, labelOffsetY: 3 } },
        edge: { type: mode === 'click' ? 'quadratic' : 'line' },
        plugins: [
          {
            type: 'legend',
            field: 'category',
            position: styled ? 'top-left' : 'top-right',
            style: styled
              ? {
                  border: 'none',
                  borderRadius: '20px',
                  background: '#f0f5ff',
                  color: '#214887',
                  boxShadow: 'none',
                }
              : {},
            onChange: (hidden) => {
              if (mode !== 'basic') demo.tell(hidden.length ? '已隐藏 ' + hidden.join('、') : '全部可见');
            },
          },
        ],
      });
      await demo.render(graph);
      if (styled) {
        const restyle = () => {
          for (const [i, mark] of Array.from(document.querySelectorAll('.gl6-legend span')).entries()) {
            mark.style.borderRadius = i === 0 ? '50%' : '1px';
            if (i === 2) mark.style.clipPath = 'polygon(50% 0,100% 100%,0 100%)';
            if (i === 3) mark.style.transform = 'rotate(45deg)';
          }
        };
        graph.on('afterdraw', restyle);
        restyle();
      }
    },
    { params: { mode } },
  );
}
example('plugin/minimap/basic', '在右下角小地图中点击或拖动可视区域，快速导航到图的其他位置。', async () => {
  const graph = new GL6.Graph({
    ...demo.base,
    data: demo.network(85, 21, 6),
    node: { style: { size: 17 } },
    layout: { type: 'circular', radius: 305, ordering: 'degree' },
    plugins: [{ type: 'minimap', size: [168, 108], position: 'bottom-right', fill: '#427cee' }],
  });
  await demo.render(graph);
  await graph.zoomBy(1.36);
  demo.button('适应画布', () => demo.refit(graph));
});
for (const autoSnap of [false, true]) {
  example(
    'plugin/snapline/' + (autoSnap ? 'autosnap' : 'basic'),
    autoSnap
      ? '拖动蓝色卡片靠近其他元素的中心线，自动吸附到对齐位置。'
      : '拖动蓝色卡片，对齐时显示参考线，松手后保留当前位置。',
    async () => {
      const nodes = [];
      for (let i = 0; i < 9; i++) {
        const center = i === 4;
        nodes.push(
          demo.node(
            i,
            84 + (i % 3) * 166 + (center ? 29 : 0),
            66 + Math.floor(i / 3) * 123 + (center ? 20 : 0),
            {
              fill: center ? '#3688f7' : '#e8f1ff',
              stroke: center ? '#1662de' : '#b4ccf3',
              iconFill: center ? 'white' : '#4374c2',
              iconText: center ? '拖动' : String(i + 1),
            },
          ),
        );
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data: { nodes },
        node: { type: 'rect', style: { size: [90, 44], lineWidth: 1.4, radius: 6, iconFontSize: 14 } },
        plugins: [{ key: 'snap', type: 'snapline', autoSnap, tolerance: 9 }],
      });
      await demo.render(graph);
      demo.slider('容差', 1, 24, 9, 1, (tolerance) => graph.updatePlugin({ key: 'snap', tolerance }));
      demo.button('复位', async () => {
        graph.setData({ nodes });
        await graph.draw();
      });
    },
    { params: { autoSnap } },
  );
}
for (const chart of [false, true]) {
  example(
    'plugin/timebar/' + (chart ? 'chart' : 'time'),
    chart
      ? '点击柱形或拖动时间轴，查看截止到当日的节点。柱高表示每日新增量。'
      : '点击播放或拖动底部时间轴，逐日筛选显示的节点。',
    async () => {
      const data = demo.lattice(7, 7, 55, 53);
      const rng = demo.rnd(17);
      const totals = Array(10).fill(0);
      for (const [index, node] of data.nodes.entries()) {
        const day = index < 10 ? index + 1 : 1 + Math.floor(10 * rng());
        node.data.day = day;
        node.style.fill = demo.colors[day - 1];
        totals[day - 1]++;
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        padding: [30, 40, chart ? 119 : 78, 40],
        node: { style: { size: 27, iconText: (d) => d.data.day.toString(), iconFontSize: 11 } },
        plugins: [
          {
            type: 'timebar',
            min: 1,
            max: 10,
            step: 1,
            field: 'day',
            interval: 720,
            format: (day) => '12 月 ' + day + ' 日',
            onChange: ([, day]) => bars.forEach((b, i) => (b.style.opacity = i < day ? '1' : '.22')),
          },
        ],
      });
      const bars = [];
      await demo.render(graph);
      const timebar = graph.getPluginInstance('timebar');
      const panel = document.querySelector('.gl6-timebar');
      Object.assign(panel.style, { left: '50%', width: 'min(440px,92%)', transform: 'translateX(-50%)' });
      Object.assign(panel.querySelector('input').style, { minWidth: 0, flex: 1, accentColor: '#437be7' });
      if (chart) {
        const hist = document.createElement('div');
        Object.assign(hist.style, {
          position: 'absolute',
          height: '41px',
          left: '47px',
          right: '77px',
          bottom: '44px',
          display: 'flex',
          alignItems: 'end',
          gap: '4px',
        });
        for (const [i, n] of totals.entries()) {
          const b = document.createElement('button');
          b.title = '12 月 ' + (i + 1) + ' 日新增 ' + n + ' 项';
          Object.assign(b.style, {
            padding: 0,
            background: 'none',
            display: 'flex',
            alignItems: 'end',
            border: 'none',
            height: '100%',
            flex: 1,
            cursor: 'pointer',
          });
          const bar = document.createElement('span');
          Object.assign(bar.style, {
            width: '100%',
            height: (100 * n) / Math.max(...totals) + '%',
            background: demo.colors[i],
            borderRadius: '3px 3px 0 0',
          });
          b.append(bar);
          b.onclick = () => {
            timebar.pause();
            timebar.filter(i + 1);
          };
          hist.append(b);
          bars.push(b);
        }
        panel.append(hist);
      }
    },
    { params: { chart } },
  );
}
example(
  'plugin/toolbar/basic',
  '使用左上角工具栏缩放、适配视口。拖动节点后可撤销和重做。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: board(),
      node: {},
      padding: 72,
      plugins: [
        'history',
        {
          type: 'toolbar',
          position: 'top-left',
          items: ['zoom-in', 'zoom-out', 'auto-fit', 'reset', 'undo', 'redo'],
        },
      ],
    });
    await demo.render(graph);
  },
  { helpers: [board] },
);
example('plugin/toolbar/custom', '使用右侧竖排工具栏创建节点、撤销操作或保存当前视图。', async () => {
  let seq = 0;
  const graph = new GL6.Graph({
    ...demo.base,
    data: demo.network(18),
    node: {},
    padding: 68,
    plugins: [
      'history',
      {
        type: 'toolbar',
        position: 'top-right',
        orientation: 'vertical',
        items: [
          { value: 'new', text: '＋', title: '新增节点' },
          { value: 'back', text: '↶', title: '撤销' },
          { value: 'image', text: '↓', title: '导出 PNG' },
        ],
        onClick: async (value) => {
          if (value === 'back') return graph.undo();
          if (value === 'new') {
            const id = 'added-' + ++seq;
            const [x, y] = graph.getViewportCenter();
            graph.addData({
              nodes: [demo.node(id, x + Math.sin(seq) * 72, y + Math.cos(seq) * 76, { fill: '#eb754e' })],
              edges: [demo.edge(0, id)],
            });
            await graph.draw();
          }
          if (value === 'image') {
            const a = document.createElement('a');
            a.href = await graph.toDataURL();
            a.download = 'gl6-toolbar.png';
            a.click();
          }
        },
      },
    ],
  });
  await demo.render(graph);
});
for (const [mode, hint] of [
  ['basic', '悬停节点查看名称和分数，悬停边查看起点和终点。'],
  ['click', '单击节点或边打开提示框。点击空白区域关闭。'],
  ['dual', '移入查看摘要，单击固定详细信息。点击空白区域取消固定。'],
]) {
  example(
    'plugin/tooltip/' + mode,
    hint,
    async () => {
      let pinned = false;
      const graph = new GL6.Graph({
        ...demo.base,
        data: board(),
        node: {},
        plugins: [
          ...(mode === 'click'
            ? []
            : [
                {
                  type: 'tooltip',
                  key: 'summary',
                  trigger: 'hover',
                  enable: () => !pinned,
                  getContent: (_, [d]) =>
                    d.source !== undefined
                      ? d.source + ' → ' + d.target
                      : d.data.name + ' · ' + d.data.score + ' 分',
                },
              ]),
          ...(mode === 'basic'
            ? []
            : [
                {
                  type: 'tooltip',
                  key: 'details',
                  trigger: 'click',
                  getContent: (_, [d]) => {
                    if (mode === 'dual') {
                      graph.getPluginInstance('summary').hide();
                      pinned = true;
                    }
                    const block = document.createElement('div'),
                      name = document.createElement('strong');
                    name.textContent = d.source !== undefined ? '关系 ' + d.id : d.data.name + '中心';
                    block.append(
                      name,
                      document.createElement('br'),
                      d.source !== undefined
                        ? '从 ' + d.source + ' 到 ' + d.target
                        : '评分 ' + d.data.score + '　相邻节点 ' + graph.getNeighborNodesData(d.id).length,
                    );
                    return block;
                  },
                },
              ]),
        ],
      });
      for (const event of ['canvas:click', 'dragstart', 'aftertransform'])
        graph.on(event, () => (pinned = false));
      await demo.render(graph);
    },
    { params: { mode }, helpers: [board] },
  );
}
for (const picture of [false, true]) {
  example(
    'plugin/watermark/' + (picture ? 'repeat' : 'text'),
    '拖动滑块调整水印透明度。放大或移动图形时水印保持固定。',
    async () => {
      const logo = demo.svg(
        '<path d="M78 23 49 8 12 30v40l37 22 38-22V48H49M12 30l37 18v44" fill="none" stroke="#6425ff" stroke-width="9" stroke-linejoin="round"/><circle cx="49" cy="48" r="9" fill="#ff9200"/>',
      );
      const watermark = picture
        ? { image: logo, width: 124, height: 102, rotate: -0.12 }
        : { text: 'GL6 · WebGL', fontSize: 17, width: 154, height: 96, rotate: -0.38 };
      const graph = new GL6.Graph({
        ...demo.base,
        data: board(),
        node: {},
        plugins: [{ type: 'watermark', key: 'stamp', ...watermark, opacity: 0.22 }],
      });
      await demo.render(graph);
      demo.slider('透明度', 0, 0.8, 0.22, 0.02, (opacity) => {
        graph.updatePlugin({ key: 'stamp', opacity });
        graph.draw();
      });
    },
    { params: { picture }, helpers: [board] },
  );
}
