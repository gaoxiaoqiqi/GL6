import { example } from '../record.mjs';

function simpleGrid() {
  const nodes = [0, 1, 2, 3, 4].map((i) => ({ id: String(i) }));
  const edges = demo.link([
    [0, 1],
    [1, 2],
    [0, 3],
    [3, 4],
    [1, 4],
    [2, 4],
  ]);
  return { nodes, edges };
}
example(
  'behavior/auto-adapt-label/basic',
  '缩放查看标签随空间自动增减。切换避让，比较可读性和候选数量。',
  async () => {
    const data = demo.network(156, 92, 5);
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      node: {
        style: {
          size: 9,
          labelText: (d) => d.data.name,
          labelPriority: (d) => d.data.score,
          labelBackground: true,
          labelFontSize: 12,
          labelPadding: [1, 4],
        },
      },
      edge: { style: { opacity: 0.45 } },
      behaviors: [
        ...demo.base.behaviors,
        'auto-adapt-label',
        { type: 'fix-element-size', node: { shape: 'label' } },
      ],
      plugins: [{ type: 'grid-line', size: 30, stroke: '#edf1fa' }],
    });
    await demo.render(graph);
    const label = document.createElement('span');
    demo.panel.append(label);
    function stats() {
      const { labels, labelCandidates } = graph.getStats();
      label.textContent = labels + ' / ' + labelCandidates + ' 个标签';
    }
    graph.on('aftertransform', stats);
    stats();
    let on = true;
    demo.button('关闭避让', async (b) => {
      on = !on;
      graph.setBehaviors([
        ...demo.base.behaviors,
        { type: 'fix-element-size', node: { shape: 'label' } },
        ...(on ? ['auto-adapt-label'] : []),
      ]);
      await graph.draw();
      stats();
      b.textContent = on ? '关闭避让' : '开启避让';
    });
  },
);
for (const [slug, hint, behaviors] of [
  ['drag', '在空白处按下并拖动画布。此例只响应平移。', ['drag-canvas']],
  ['scroll-xy', '使用双轴滚轮或触控板上下、左右滚动。', ['scroll-canvas']],
  ['scroll-y', '只能纵向滚动。横向移动会被忽略。', [{ type: 'scroll-canvas', direction: 'y' }]],
  ['zoom', '滚轮缩放或双指捏合，以指针位置为缩放中心。', ['zoom-canvas']],
  [
    'optimize',
    '拖动或缩放时临时隐藏边和标签，停下后恢复完整画面。',
    ['drag-canvas', 'zoom-canvas', { type: 'optimize-viewport-transform', debounce: 270 }],
  ],
  ['scroll-and-zoom', '滚轮平移，按住 Ctrl 或 ⌘ 滚动以缩放。', ['scroll-canvas', 'zoom-canvas']],
]) {
  example(
    'behavior/canvas/' + slug,
    hint,
    async () => {
      const graph = new GL6.Graph({
        ...demo.base,
        data: optimize ? demo.lattice(13, 10, 52, 50) : simpleGrid(),
        node: {
          style: {
            size: optimize ? 17 : 35,
            fill: '#267fff',
            labelText: (d) => (optimize ? d.id : ''),
            labelFontSize: 10,
          },
        },
        edge: { style: { lineWidth: 1.35, stroke: '#9fb2cb' } },
        layout: optimize ? undefined : { type: 'grid', cols: 3, rows: 2, width: 480, height: 370 },
        behaviors,
      });
      await demo.render(graph);
      const meter = document.createElement('span');
      demo.panel.append(meter);
      function refresh() {
        const [x, y] = graph.getPosition();
        meter.textContent =
          'X ' + Math.round(x) + '　Y ' + Math.round(y) + '　' + Math.round(graph.getZoom() * 100) + '%';
      }
      graph.on('aftertransform', refresh);
      refresh();
      demo.button('复位', async () => {
        await demo.refit(graph);
        refresh();
      });
    },
    { params: { behaviors, optimize: slug === 'optimize' }, helpers: [simpleGrid] },
  );
}
example('behavior/combo/basic', '双击组合背景折叠或展开。收起时，外连边会指向组合。', async () => {
  const graph = new GL6.Graph({
    ...demo.base,
    data: demo.groups(),
    combo: { type: 'rect', style: { padding: 30, radius: 12, collapsedSize: [98, 56] } },
    behaviors: [...demo.base.behaviors, 'collapse-expand'],
  });
  await demo.render(graph);
});
example(
  'behavior/combo/collapse-expand',
  '双击组合 A、单击组合 B 的空白区域，分别控制展开和收起。',
  async () => {
    const data = demo.groups();
    data.combos[0].style.labelText = 'A · 双击';
    data.combos[1].style.labelText = 'B · 单击';
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      combo: { type: 'circle', style: { padding: 22, collapsedSize: 82 } },
      behaviors: [
        ...demo.base.behaviors,
        { key: 'double', type: 'collapse-expand', trigger: 'dblclick', enable: (e) => e.target.id === 'A' },
        { key: 'single', type: 'collapse-expand', trigger: 'click', enable: (e) => e.target.id === 'B' },
      ],
    });
    await demo.render(graph);
  },
);

for (const [slug, hint, trigger, custom] of [
  ['by-drag', '从一个节点拖到另一个节点创建连线。Esc 取消。', 'drag', false],
  ['by-click', '先后点击两个节点创建连线，点击空白处取消。', 'click', false],
  ['custom-edge-style', '依次点击起点和终点。新连线使用红色箭头，可撤销。', 'click', true],
]) {
  example(
    'behavior/create-edge/' + slug,
    hint,
    async () => {
      const graph = new GL6.Graph({
        ...demo.base,
        data: simpleGrid(),
        plugins: ['history'],
        node: {
          style: { fill: '#388bff', size: 42, iconText: (d) => String(Number(d.id) + 1), iconFontSize: 15 },
        },
        edge: { style: { endArrow: true } },
        layout: { type: 'grid', width: 510, height: 366, cols: 3, rows: 2 },
        transforms: [{ type: 'process-parallel-edges', distance: 32 }],
        behaviors: [
          'zoom-canvas',
          'drag-canvas',
          {
            type: 'create-edge',
            trigger,
            onCreate: (edge) => {
              if (custom) edge.style = { ...edge.style, stroke: '#ee4d41', lineWidth: 2.5, endArrow: true };
              return edge;
            },
            onFinish: (e) => demo.tell('新建 ' + (Number(e.source) + 1) + ' → ' + (Number(e.target) + 1)),
          },
        ],
      });
      await demo.render(graph);
      graph.getPluginInstance('history').clear();
      demo.button('撤销', () => graph.undo());
      demo.button('重做', () => graph.redo());
    },
    { params: { trigger, custom }, helpers: [simpleGrid] },
  );
}
example(
  'behavior/create-edge/between-combos',
  '从一个组合的空白处拖到另一个组合。连接会跟随组合一起移动。',
  async () => {
    const data = demo.groups();
    data.nodes = data.nodes.filter((n) => n.combo);
    data.edges = data.edges.filter((e) => ['e0', 'e1', 'e2', 'e5', 'e6'].includes(e.id));
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      combo: { type: 'rect', style: { padding: 36, radius: 12 } },
      node: { style: { fill: '#3585f4', iconText: (d) => d.id } },
      edge: {},
      transforms: [{ type: 'process-parallel-edges', distance: 32 }],
      behaviors: [
        'zoom-canvas',
        'drag-canvas',
        {
          type: 'create-edge',
          trigger: 'drag',
          enable: (e) => e.targetType === 'combo',
          style: { lineWidth: 2, lineDash: [5, 3] },
          onCreate: (edge) =>
            graph.hasCombo(edge.target)
              ? { ...edge, style: { stroke: '#4c68cb', lineWidth: 2, endArrow: true } }
              : false,
        },
        { type: 'drag-element', enable: (e) => e.targetType === 'node' || e.originalEvent.shiftKey },
      ],
    });
    await demo.render(graph);
    demo.button('移动组合', () =>
      graph.translateElementBy('A', [0, graph.getElementPosition('A')[1] < 165 ? 54 : -54], {
        duration: 350,
      }),
    );
  },
);
for (const [mode, hint] of [
  ['fix-size', '点击选中节点，再缩放画布。只有选中节点保持像素大小。'],
  ['fix-font-size', '滚动缩放，观察节点和边上的标签字号保持不变。'],
  ['autosize-label', '缩放时根据空间调整标签最大宽度。放大可阅读完整信息。'],
]) {
  example(
    'behavior/fix-element-size/' + mode,
    hint,
    async () => {
      const data = demo.network(17, 12, 4);
      const fixBody = mode === 'fix-size';
      const adaptive = mode === 'autosize-label';
      if (fixBody) data.nodes[0].states = ['selected'];
      const behavior = fixBody
        ? { type: 'fix-element-size', state: 'selected' }
        : { type: 'fix-element-size', node: { shape: 'label' }, edge: { shape: 'label' } };
      function nodeOptions(zoom) {
        return {
          style: {
            labelText: (d) => (adaptive ? d.data.name + '系统 · ' + d.data.category + '中心' : d.id),
            labelMaxWidth: adaptive ? Math.min(148, Math.max(22, 92 * zoom)) / zoom : 120,
            labelFontSize: 12,
            labelOffsetY: 2,
            labelBackground: true,
            labelPriority: (d) => d.data.score,
          },
          state: { selected: { stroke: '#16395f', haloStroke: '#5292f4' } },
        };
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        padding: 62,
        node: nodeOptions(1),
        edge: {
          style: {
            labelText: (d) => (fixBody || adaptive ? '' : d.source + '–' + d.target),
            labelBackground: true,
            labelFontSize: 10,
          },
        },
        behaviors: [
          ...demo.base.behaviors,
          'click-select',
          behavior,
          ...(adaptive ? ['auto-adapt-label'] : []),
        ],
      });
      await demo.render(graph);
      if (adaptive) {
        const resize = () => {
          graph.setNode(nodeOptions(graph.getZoom()));
          graph.draw();
        };
        graph.on('aftertransform', resize);
        resize();
      }
      demo.button('放大', () => graph.zoomBy(1.4));
      demo.button('缩小', () => graph.zoomBy(1 / 1.4));
      demo.button('复位', () => demo.refit(graph));
    },
    { params: { mode } },
  );
}
example('behavior/focus/basic', '单击让节点或组合居中。双击组合可收起和展开。', async () => {
  const data = demo.groups();
  data.combos.push({ id: 'outer', style: { padding: 41, fill: '#f7faff', labelText: '外层组合' } });
  data.combos[0].combo = 'outer';
  data.nodes.at(-1).combo = 'outer';
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    node: { style: { labelText: (d) => d.id, size: 32 } },
    combo: { style: { radius: 11 } },
    behaviors: [
      'drag-canvas',
      'zoom-canvas',
      'collapse-expand',
      'click-select',
      { type: 'focus-element', animation: { duration: 350 } },
    ],
  });
  await demo.render(graph);
  demo.button('显示全图', () => demo.refit(graph));
});
for (const [mode, degree, hint] of [
  ['basic', 0, '悬停节点或边，只有指针下的元素会高亮。'],
  ['activate-relations', 1, '悬停节点高亮相邻关系，其余元素淡出。'],
  ['config-params', 1, '悬停节点，并调节高亮跳数。橙色表示当前范围。'],
]) {
  example(
    'behavior/highlight-element/' + mode,
    hint,
    async () => {
      const custom = mode === 'config-params';
      const behavior = {
        type: 'hover-activate',
        key: 'hover',
        degree,
        state: custom ? 'highlight' : 'active',
      };
      if (degree) behavior.inactiveState = 'inactive';
      if (custom) behavior.enable = (e) => e.targetType === 'node';
      const graph = new GL6.Graph({
        ...demo.base,
        data: demo.network(56, 13, 5),
        node: {
          style: { size: 20 },
          state: {
            active: {
              halo: true,
              stroke: '#2268bc',
              lineWidth: 2.2,
              labelText: (d) => d.data.name,
              labelBackground: true,
            },
            highlight: {
              fill: '#ffa846',
              stroke: '#d66016',
              lineWidth: 2,
              halo: true,
              haloStroke: '#faa246',
              labelText: (d) => d.data.name,
              labelBackground: true,
            },
          },
        },
        edge: {
          style: { stroke: '#9cafc7', lineWidth: 1.5 },
          state: {
            active: { stroke: '#245eb5', lineWidth: 2.6 },
            highlight: { stroke: '#e28632', lineWidth: 2.5 },
          },
        },
        behaviors: [...demo.base.behaviors, behavior],
      });
      await demo.render(graph);
      if (custom)
        demo.slider('高亮跳数', 0, 4, degree, 1, (n) => {
          graph.updateBehavior({ key: 'hover', degree: n });
          graph.draw();
        });
    },
    { params: { degree, mode } },
  );
}
example(
  'behavior/inner-event/basic',
  '点击节点里的绿色指示灯。只有灯的命中区域能触发变更，点击空白处复位。',
  async () => {
    GL6.register('node', 'signal', (d) => ({
      type: 'circle',
      style: { size: 114, fill: '#418afa' },
      parts: [
        {
          type: 'circle',
          key: 'lamp',
          y: -26,
          r: 11,
          fill: d.data.on ? '#ffc65b' : '#48ef91',
          stroke: 'white',
          lineWidth: 2,
        },
        {
          type: 'text',
          y: 9,
          text: d.data.on ? '已点亮' : '点击指示灯',
          fill: 'white',
          font: '600 14px sans-serif',
        },
      ],
    }));
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes: [demo.node(0, 0, 0), demo.node(1, 248, 0)], edges: [demo.edge(0, 1)] },
      node: { type: 'signal' },
    });
    await demo.render(graph);
    graph.on('node:click', (e) => {
      if (e.part !== 'lamp') return;
      graph.updateNodeData([{ id: e.target.id, data: { on: true }, states: ['selected'] }]);
      graph.draw();
    });
    graph.on('canvas:click', () => {
      graph.updateNodeData(graph.getNodeData().map((d) => ({ id: d.id, states: [], data: { on: false } })));
      graph.draw();
    });
  },
);
example(
  'behavior/select/click',
  '点击选择，Shift 加点选进行多选。选中节点的一阶邻居会同时标记。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: simpleGrid(),
      layout: { type: 'grid', rows: 2, cols: 3, width: 490, height: 340 },
      node: {
        style: { size: 39, fill: '#679bff', iconText: (d) => d.id },
        state: {
          selected: { stroke: '#0a418e', lineWidth: 3, haloStroke: '#146fee' },
          neighbor: { fill: '#f59938' },
        },
      },
      behaviors: [...demo.base.behaviors, { type: 'click-select', multiple: true, trigger: ['shift'] }],
    });
    graph.on('selectionchange', (e) => {
      const chosen = new Set(e.data.ids);
      const neighbors = new Set();
      for (const id of chosen)
        if (graph.hasNode(id))
          for (const neighbor of graph.getNeighborNodesData(id)) neighbors.add(neighbor.id);
      graph.setElementState(
        Object.fromEntries(
          graph
            .getNodeData()
            .map((d) => [d.id, chosen.has(d.id) ? ['selected'] : neighbors.has(d.id) ? ['neighbor'] : []]),
        ),
      );
    });
    await demo.render(graph);
  },
  { helpers: [simpleGrid] },
);
for (const [slug, type, combo, hint] of [
  ['brush', 'brush-select', false, '按住鼠标拖出矩形框，选中框内节点。切换模式组合多次选择。'],
  ['brush-combo', 'brush-select', true, '拖出矩形框，按组合中心是否入框选择整个组合。'],
  ['lasso', 'lasso-select', false, '按住鼠标绘制套索，松手选中圈内节点。'],
]) {
  example(
    'behavior/select/' + slug,
    hint,
    async () => {
      const graph = new GL6.Graph({
        ...demo.base,
        data: combo ? demo.groups() : demo.network(54, 25, 4),
        node: {
          style: { size: 22 },
          state: { selected: { lineWidth: 3, stroke: '#19345b', halo: true, haloStroke: '#438dff' } },
        },
        combo: { state: { selected: { stroke: '#1f64ff', fill: '#cfdeff', lineWidth: 3 } } },
        behaviors: [
          'zoom-canvas',
          { type, key: 'area', trigger: 'drag', enableElements: combo ? ['combo'] : ['node'] },
        ],
      });
      await demo.render(graph);
      const meter = document.createElement('span');
      meter.textContent = '已选 0';
      demo.panel.append(meter);
      graph.on('selectionchange', (e) => (meter.textContent = '已选 ' + e.data.ids.length));
      demo.choose(
        '选择方式',
        [
          ['default', '替换'],
          ['union', '追加'],
          ['remove', '移除'],
          ['diff', '反选'],
        ],
        (mode) => {
          graph.updateBehavior({ key: 'area', mode });
        },
      );
      demo.button('清空', async () => {
        const selected = graph.getElementDataByState(combo ? 'combo' : 'node', 'selected');
        await graph.setElementState(Object.fromEntries(selected.map((d) => [d.id, []])));
        meter.textContent = '已选 0';
      });
    },
    { params: { type, combo } },
  );
}
example('behavior/update-label/update', '将指针移入节点或边，标签和颜色随之更新。移开后恢复。', async () => {
  const graph = new GL6.Graph({
    ...demo.base,
    data: { nodes: [demo.node(0, 0, 0), demo.node(1, 286, 0)], edges: [{ id: 'line', ...demo.edge(0, 1) }] },
    node: { style: { size: 48, labelOffsetY: 6 } },
    edge: { style: { labelBackground: true, increasedLineWidthForHitTesting: 9 } },
  });
  function label(kind, id, on) {
    const style = { labelText: on ? 'Hovered' : 'Hover me!', labelFill: on ? '#119060' : '#1c2e42' };
    const color = on ? '#34bb82' : '#4389fc';
    if (kind === 'node') graph.updateNodeData([{ id, style: { ...style, fill: color } }]);
    else graph.updateEdgeData([{ id, style: { ...style, stroke: color, lineWidth: on ? 4 : 1.5 } }]);
  }
  label('node', '0', false);
  label('node', '1', false);
  label('edge', 'line', false);
  for (const kind of ['node', 'edge']) {
    graph.on(kind + ':pointerenter', (e) => {
      label(kind, e.target.id, true);
      graph.draw();
    });
    graph.on(kind + ':pointerout', (e) => {
      label(kind, e.target.id, false);
      graph.draw();
    });
  }
  await demo.render(graph);
});
