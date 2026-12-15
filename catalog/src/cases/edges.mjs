import { example } from '../record.mjs';

for (const [slug, type] of [
  ['line', 'line'],
  ['quadratic', 'quadratic'],
  ['cubic', 'cubic'],
  ['vertical-cubic', 'cubic-vertical'],
  ['horizontal-cubic', 'cubic-horizontal'],
]) {
  example(
    'element/edge/' + slug,
    '拖动端点观察路径变化。单击一条边切换选中态，对比不同线型。',
    async () => {
      const states = ['default', 'active', 'selected', 'highlight', 'inactive'];
      const radial = type === 'line',
        vertical = type === 'cubic-vertical';
      const nodes = [demo.node('root', 0, 0)];
      const edges = states.map((state, i) => {
        const t = (i * Math.PI * 2) / states.length - Math.PI / 2;
        let [x, y] = [344, (i - 2) * 100];
        if (radial) {
          x = 230 * Math.cos(t);
          y = 210 * Math.sin(t);
        }
        if (vertical) [x, y] = [y, x];
        nodes.push(demo.node(state, x, y));
        return {
          id: 'edge-' + i,
          states: i ? [state] : [],
          ...demo.edge('root', state, { labelText: state }),
        };
      });
      const graph = new GL6.Graph({
        ...demo.base,
        data: { nodes, edges },
        node: { style: { size: (d) => (d.id === 'root' ? 40 : 28), fill: '#1784ff' } },
        edge: {
          type,
          style: {
            labelBackground: true,
            labelPadding: [2, 5],
            labelFontSize: 12,
            labelAutoRotate: vertical,
            endArrow: true,
            endArrowSize: 8,
            lineWidth: 1.5,
            stroke: '#92a5bc',
            curveOffset: type === 'cubic' ? [56, -56] : 46,
          },
          state: {
            active: { stroke: '#1682ff', lineWidth: 2.5 },
            selected: { stroke: '#166de4', lineWidth: 4, labelFontWeight: 650 },
            highlight: { stroke: '#203963', lineWidth: 3 },
            inactive: { opacity: 0.35, lineDash: [7, 4] },
          },
        },
        behaviors: [...demo.base.behaviors, 'click-select'],
      });
      await demo.render(graph, 1.4);
      if (type === 'quadratic' || type === 'cubic')
        demo.slider('曲率', -130, 130, 46, 2, (value) => {
          const { edge } = graph.getOptions();
          graph.setEdge({
            ...edge,
            style: { ...edge.style, curveOffset: type === 'cubic' ? [value, -value] : value },
          });
          graph.draw();
        });
    },
    { params: { type } },
  );
}

example('element/edge/polyline', '拖动橙色控制点改变折线的形状。', async () => {
  const data = {
    nodes: [
      demo.node('a', 30, 196),
      demo.node('b', 374, 24),
      demo.node('grip', 198, 156, { size: 14, fill: '#ff954c', stroke: 'white', lineWidth: 2 }),
    ],
    edges: [{ id: 'path', ...demo.edge('a', 'b', { controlPoints: [[198, 156]] }) }],
  };
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    node: { style: { labelText: (d) => (d.id === 'grip' ? '控制点' : '') } },
    edge: { type: 'polyline', style: { lineWidth: 2, stroke: '#6b8bc4', endArrow: true } },
  });
  graph.on('node:drag', (e) => {
    if (e.target.id !== 'grip') return;
    graph.updateEdgeData([{ id: 'path', style: { controlPoints: [graph.getElementPosition('grip')] } }]);
    graph.draw();
  });
  await demo.render(graph);
});
example('element/edge/polyline-orth', '任意拖动节点，路径根据端点位置自动改为水平和竖直线段。', async () => {
  const data = {
    nodes: [demo.node('A', 42, 12), demo.node('B', 378, 208), demo.node('C', 370, -66)],
    edges: demo.link([
      ['A', 'B'],
      ['A', 'C'],
    ]),
  };
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    node: { type: 'rect', style: { size: [56, 40], fill: '#3287fa', radius: 6, iconText: (d) => d.id } },
    edge: {
      type: 'polyline',
      style: { router: { type: 'orth' }, stroke: '#80a2d6', lineWidth: 2, radius: 5, endArrow: true },
    },
  });
  await demo.render(graph);
  demo.slider('圆角', 0, 30, 5, 1, (radius) => {
    const { edge } = graph.getOptions();
    graph.setEdge({ ...edge, style: { ...edge.style, radius } });
    graph.draw();
  });
});
example(
  'element/edge/polyline-orth-with-cps',
  '拖动端点或滑动折点位置，保留正交路径中的两处手动转向。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes: [demo.node('a', 30, 20), demo.node('b', 370, 220)],
        edges: [
          {
            id: 'orth',
            ...demo.edge('a', 'b', {
              controlPoints: [
                [180, 20],
                [180, 220],
              ],
            }),
          },
        ],
      },
      node: { style: { size: 36, fill: '#3587ff' } },
      edge: {
        type: 'polyline',
        style: { lineWidth: 2, endArrow: true, router: { type: 'orth' }, stroke: '#637fa7' },
      },
    });
    let fold = 180;
    function update() {
      const [, ay] = graph.getElementPosition('a'),
        [, by] = graph.getElementPosition('b');
      graph.updateEdgeData([
        {
          id: 'orth',
          style: {
            controlPoints: [
              [fold, ay],
              [fold, by],
            ],
          },
        },
      ]);
      graph.draw();
    }
    graph.on('node:drag', update);
    await demo.render(graph);
    demo.slider('折点 X', 70, 330, 180, 1, (v) => {
      fold = v;
      update();
    });
  },
);
for (const [slug, type] of [
  ['loop-polyline', 'polyline'],
  ['loop-curve', 'cubic'],
]) {
  example(
    'element/edge/' + slug,
    '八个方向的自环。拖动滑块，观察环路和箭头的位置。',
    async () => {
      const directions = [
        'left-top',
        'top',
        'right-top',
        'left',
        'right',
        'left-bottom',
        'bottom',
        'right-bottom',
      ];
      const nodes = directions.map((key, i) => {
        const j = i < 4 ? i : i + 1;
        return demo.node(key, (j % 3) * 162, Math.floor(j / 3) * 126);
      });
      const edges = nodes.map(({ id }, i) => ({
        id: 'loop' + i,
        ...demo.edge(id, id, { loopPlacement: id }),
      }));
      const graph = new GL6.Graph({
        ...demo.base,
        data: { nodes, edges },
        padding: 58,
        node: { type: 'rect', style: { size: [58, 35], radius: 5, fill: '#2988ff' } },
        edge: { type, style: { stroke: '#426a9f', lineWidth: 1.6, endArrow: true, loopDist: 46, radius: 5 } },
      });
      await demo.render(graph, 1.3);
      demo.slider('自环大小', 20, 88, 46, 1, async (d) => {
        const { edge } = graph.getOptions();
        graph.setEdge({ ...edge, style: { ...edge.style, loopDist: d } });
        await graph.draw();
        await demo.refit(graph, 1.3);
      });
    },
    { params: { type } },
  );
}
example('element/edge/loop-nested', '同一节点可以有多条自环。改变间距，对比不同半径。', async () => {
  const nodes = [demo.node('A', 0, 0), demo.node('B', 320, 0)];
  const edges = [];
  function loops(side, id) {
    for (let i = 0; i < 4; i++)
      edges.push({
        id: id + i,
        ...demo.edge(id, id, {
          loopPlacement: side,
          loopDist: 58 + i * 35,
          stroke: demo.colors[i],
          endArrow: true,
        }),
      });
  }
  loops('top', 'A');
  loops('bottom', 'B');
  edges.push({
    id: 'link',
    ...demo.edge('A', 'B', { labelText: 'A → B', labelBackground: true, endArrow: true }),
  });
  const graph = new GL6.Graph({
    ...demo.base,
    data: { nodes, edges },
    node: { style: { size: 58, iconText: (d) => d.id } },
    edge: { type: 'quadratic', style: { lineWidth: 2.1 } },
  });
  await demo.render(graph);
  demo.slider('环间距', 12, 64, 35, 1, async (step) => {
    graph.updateEdgeData(
      edges.slice(0, -1).map(({ id }, i) => ({ id, style: { loopDist: 58 + step * (i % 4) } })),
    );
    await graph.draw();
    await demo.refit(graph);
  });
});
function installEndMarks() {
  // Straight edges and circular endpoints. Keep marks tangent to the edge as nodes move.
  GL6.register('plugin', 'end-marks', (graph) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.assign(svg.style, {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '2',
    });
    demo.container.append(svg);
    function make(type, attrs, parent) {
      const node = document.createElementNS(svg.namespaceURI, type);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      parent.append(node);
      return node;
    }
    function draw() {
      svg.replaceChildren();
      const k = graph.getZoom();
      for (const edge of graph.getEdgeData()) {
        const [x, y] = graph.getViewportByCanvas(graph.getElementPosition(edge.source));
        const [u, v] = graph.getViewportByCanvas(graph.getElementPosition(edge.target));
        const angle = Math.atan2(v - y, u - x);
        const r = graph.getElementRenderStyle(edge.target).size / 2;
        const transform =
          'translate(' +
          u +
          ' ' +
          v +
          ') rotate(' +
          (angle * 180) / Math.PI +
          ') scale(' +
          k +
          ') translate(' +
          -r +
          ' 0)';
        const item = make('g', { transform }, svg);
        const { color, path, icon } = edge.data;
        if (path)
          make(
            'path',
            {
              d: path,
              stroke: color,
              fill: edge.data.outline ? 'none' : color,
              'stroke-width': 1.5,
              'stroke-linejoin': 'round',
            },
            item,
          );
        if (icon) make('image', { href: icon, x: -24, y: -12, width: 24, height: 24 }, item);
        for (const [label, pos, sign] of [
          [edge.data.from, [x, y], 1],
          [edge.data.to, [u, v], -1],
        ]) {
          if (!label) continue;
          const dx = (r + 24) * Math.cos(angle) * sign * k,
            dy = (r + 24) * Math.sin(angle) * sign * k;
          make(
            'text',
            {
              x: pos[0] + dx,
              y: pos[1] + dy - 10 * k,
              'text-anchor': 'middle',
              'font-size': 13 * k,
              fill: color,
            },
            svg,
          ).textContent = label;
        }
      }
    }
    const events = ['afterdraw', 'aftertransform', 'drag', 'aftersizechange', 'afterelementtranslate'];
    for (const event of events) graph.on(event, draw);
    return {
      destroy() {
        for (const event of events) graph.off(event, draw);
        svg.remove();
      },
    };
  });
}
example('element/edge/arrows', '拖动两端观察箭头方向，调节大小，或者改成双向箭头。', async () => {
  const kinds = ['default', 'triangle', 'simple', 'vee', 'circle', 'rect', 'diamond', 'triangleRect'];
  const data = { nodes: [], edges: [] };
  for (const [i, kind] of kinds.entries()) {
    const source = 's' + i,
      target = 't' + i;
    data.nodes.push(demo.node(source, 0, i * 58), demo.node(target, 330, i * 58));
    data.edges.push({ id: kind, source, target });
  }
  let both = false,
    size = 14;
  const edge = () => ({
    style: {
      stroke: '#4b84ea',
      lineWidth: 1.7,
      labelText: (d) => d.id,
      labelBackground: true,
      startArrow: both,
      endArrow: true,
      startArrowType: (d) => d.id,
      endArrowType: (d) => d.id,
      startArrowSize: size,
      endArrowSize: size,
    },
  });
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    edge: edge(),
    node: { style: { size: 28, fill: '#b9d4ff', lineWidth: 1.2, stroke: '#508feb' } },
  });
  await demo.render(graph);
  async function repaint() {
    graph.setEdge(edge());
    await graph.draw();
  }
  demo.slider('大小', 6, 30, size, 1, (v) => {
    size = v;
    return repaint();
  });
  demo.button('双向箭头', (button) => {
    both = !both;
    button.textContent = both ? '单向箭头' : '双向箭头';
    return repaint();
  });
});
for (const [id, marks] of [
  [
    'custom-edge/custom-arrow',
    [
      { title: '十字星', path: 'M-12 -13 -9 -3 0 0 -9 3 -12 13 -15 3 -24 0 -15 -3Z' },
      { title: '梯形', path: 'M-15 -9 -2 -4 -2 4 -15 9Z' },
      { title: '图片', image: true },
    ],
  ],
  [
    'custom-edge/extra-label',
    [
      { title: '调用服务', from: '入口', to: 'API' },
      { title: '写入记录', from: '服务', to: '存储' },
      { title: '读取缓存', from: '网关', to: '缓存' },
    ],
  ],
]) {
  example(
    'element/' + id,
    '拖动节点。端点装饰由自定义插件绘制，随边移动并保持方向。',
    async () => {
      installEndMarks();
      const nodes = [],
        edges = [];
      marks.forEach((mark, i) => {
        const y = i * (marks.length > 4 ? 58 : 118);
        const color = mark.image ? '#4d84fa' : mark.from ? '#6451c8' : '#4b84ea';
        nodes.push(demo.node('s' + i, 0, y), demo.node('t' + i, 330, y));
        const icon = mark.image
          ? demo.svg('<path fill="#ffab16" d="M0 0 100 50 0 100 19 54 81 50 19 46Z"/>')
          : null;
        edges.push(
          demo.edge(
            's' + i,
            't' + i,
            {
              stroke: color,
              lineWidth: 1.7,
              labelText: mark.title,
              labelBackground: true,
              labelPadding: [3, 6],
              endArrow: !!mark.native,
            },
            { ...mark, color, icon },
          ),
        );
      });
      const graph = new GL6.Graph({
        ...demo.base,
        data: { nodes, edges },
        node: { style: { size: 28, fill: '#b9d4ff', lineWidth: 1.2, stroke: '#508feb' } },
        edge: {},
        plugins: ['end-marks'],
      });
      await demo.render(graph);
    },
    {
      params: { marks },
      helpers: [installEndMarks],
      note: 'GL6 内置三角箭头。附加形状和文字由此页的 SVG 覆盖层提供。',
    },
  );
}
example(
  'element/custom-edge/custom-path',
  '拖动端点或调整转折比例，自定义边工厂会重新计算路线。',
  async () => {
    GL6.register('edge', 'step-line', (_, style, [a, b], [x, y]) => {
      const sign = x >= a ? 1 : -1;
      const m = a + (x - a) * style.fraction;
      return [
        [a + 30 * sign, b],
        [m, b],
        [m, y],
        [x - 30 * sign, y],
      ];
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes: [demo.node('A', 0, 0), demo.node('B', 360, 182)],
        edges: [{ id: 'line', ...demo.edge('A', 'B', { fraction: 0.5 }) }],
      },
      node: { type: 'rect', style: { size: [60, 40], radius: 7, fill: '#2282ff', iconText: (d) => d.id } },
      edge: { type: 'step-line', style: { stroke: '#55769c', lineWidth: 2, endArrow: true } },
    });
    await demo.render(graph);
    demo.slider('转折比例', 0.15, 0.85, 0.5, 0.01, (value) => {
      graph.updateEdgeData([{ id: 'line', style: { fraction: value } }]);
      graph.draw();
    });
  },
);
