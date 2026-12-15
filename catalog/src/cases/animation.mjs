import { example } from '../record.mjs';

for (const enter of [true, false]) {
  example(
    'animation/basic/' + (enter ? 'enter' : 'exit'),
    enter
      ? '设置时长和缓动，再点击“添加元素”观察新节点和边淡入。'
      : '设置时长和缓动，再点击“移除元素”观察节点和边淡出。',
    async () => {
      GL6.register('animation', 'ease-in-sine', (t) => 1 - Math.cos((t * Math.PI) / 2));
      GL6.register('animation', 'ease-in-cubic', (t) => t ** 3);
      const data = demo.network(16, 54, 4);
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        node: { style: { size: 28 } },
        animation: enter ? { duration: 730, easing: 'linear' } : false,
      });
      await demo.render(graph);
      const settings = { duration: 1000, easing: 'linear' };
      demo.slider('时长 ms', 500, 5000, settings.duration, 100, (d) => (settings.duration = d));
      demo.choose('缓动', ['linear', 'ease-in-sine', 'ease-in-cubic'], (s) => (settings.easing = s));
      let serial = 0;
      demo.button(enter ? '添加元素' : '移除元素', async () => {
        if (enter) {
          const id = 'extra-' + serial,
            a = serial * 2.4;
          const [x, y] = graph.getViewportCenter(),
            cx = x + Math.cos(a) * 106,
            cy = y + Math.sin(a) * 75;
          const node = demo.node(id, cx, cy, { fill: demo.colors[(serial + 4) % 10] });
          const edge = { id: 'new-edge-' + serial, ...demo.edge(serial % 4, id) };
          graph.addData({ nodes: [node], edges: [edge] });
          serial++;
          await graph.animateElement([id, edge.id], 'fade', { ...settings, direction: 'in' });
        } else {
          const nodes = graph.getNodeData();
          if (nodes.length < 2) {
            demo.tell('已剩最后一个节点，点击复位重新演示');
            return;
          }
          const id = nodes.at(-1).id;
          await graph.animateElement([id, ...graph.getRelatedEdgesData(id).map((e) => e.id)], 'fade', {
            ...settings,
            direction: 'out',
          });
          graph.removeNodeData([id]);
          await graph.draw();
        }
      });
      demo.button('复位', async () => {
        serial = 0;
        graph.setData(data);
        await graph.render();
      });
    },
    { params: { enter } },
  );
}
example('animation/basic/enter-edge-path-in', '点击连接或断开，观察边沿路径绘制或收回。', async () => {
  const data = {
    nodes: [demo.node('start', 0, 180), demo.node('end', 340, 0)],
    edges: [{ id: 'wire', ...demo.edge('start', 'end') }],
  };
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    node: { style: { size: 56, fill: '#287df4', iconText: (d) => (d.id === 'start' ? 'A' : 'B') } },
    edge: {
      type: 'cubic-horizontal',
      style: { stroke: '#387de3', lineWidth: 3, endArrow: true, endArrowSize: 11 },
    },
  });
  await demo.render(graph);
  const animate = (action) => graph.animateElement('wire', action, { duration: 840, easing: 'linear' });
  demo.button('连接', () => animate('path-in'));
  demo.button('断开', () => animate('path-out'));
  await animate('path-in');
});
example(
  'animation/basic/update',
  '分别切换颜色、位置和尺寸。状态过渡和元素移动采用相同的时长。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      padding: 85,
      data: {
        nodes: [demo.node('a', 0, 0), demo.node('b', 300, 125)],
        edges: [{ id: 'wire', ...demo.edge('a', 'b') }],
      },
      node: {
        style: { size: 52, fill: '#2688fe' },
        state: { warm: { fill: '#fd9560' }, large: { size: 88 } },
      },
      edge: {
        style: { lineWidth: 2, stroke: '#7998c4' },
        state: { warm: { stroke: '#f57335' }, large: { lineWidth: 6 } },
      },
    });
    await demo.render(graph);
    const states = new Set();
    const motion = { duration: 640 };
    function toggle(key) {
      if (states.has(key)) states.delete(key);
      else states.add(key);
      return graph.setElementState(
        Object.fromEntries(['a', 'b', 'wire'].map((id) => [id, [...states]])),
        undefined,
        motion,
      );
    }
    demo.button('颜色', () => toggle('warm'));
    let swapped = false;
    demo.button('位置', () => {
      swapped = !swapped;
      return graph.translateElementTo(
        { a: [0, swapped ? 125 : 0], b: [300, swapped ? 0 : 125] },
        undefined,
        motion,
      );
    });
    demo.button('尺寸和线宽', () => toggle('large'));
  },
);
example(
  'animation/basic/combo-collapse-expand',
  '双击组合或用按钮收起和展开。观察组内元素向中心聚拢和外连边的改道。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: demo.groups(),
      animation: { duration: 520 },
      combo: { type: 'rect', style: { padding: 24, radius: 9, collapsedSize: [86, 42] } },
      behaviors: [...demo.base.behaviors, 'collapse-expand'],
    });
    await demo.render(graph);
    let id = 'A';
    demo.choose('组合', ['A', 'B'], (value) => (id = value));
    demo.button('收起', () => graph.collapseElement(id, { animation: true }));
    demo.button('展开', () => graph.expandElement(id, { animation: true }));
  },
);
function clockControls(graph, draw) {
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let elapsed = 0,
    previous = 0;
  demo.button(paused ? '播放' : '暂停', (button) => {
    paused = !paused;
    button.textContent = paused ? '播放' : '暂停';
  });
  draw(0);
  return demo.animate(graph, (time) => {
    if (!paused) {
      elapsed += Math.min(0.06, time - previous);
      draw(elapsed);
    }
    previous = time;
  });
}
example(
  'animation/persistence/ant-line',
  '调节虚线长度，观察蚂蚁线沿多条边连续移动。',
  async () => {
    const data = demo.groups();
    delete data.combos;
    data.nodes.forEach((n) => delete n.combo);
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      node: { style: { size: 34, fill: '#448aff' } },
      edge: { style: { lineWidth: 2.2, stroke: '#3884ed', endArrow: true } },
    });
    await demo.render(graph);
    let length = 8;
    demo.slider('线段长度', 1, 20, length, 1, (v) => (length = v));
    clockControls(graph, (time) => {
      graph.updateEdgeData(
        data.edges.map(({ id }) => ({
          id,
          style: { lineDash: [length, length], lineDashOffset: (-time * 45) % (length * 2) },
        })),
      );
      graph.draw();
    });
  },
  { helpers: [clockControls] },
);
example(
  'animation/persistence/fly-marker',
  '标记沿贝塞尔曲线飞行。拖动任一端点，路径和标记随之更新。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes: [
          demo.node('source', 0, 206),
          demo.node('target', 384, 0),
          demo.node('marker', 192, 103, {
            size: 16,
            fill: '#f5783e',
            halo: true,
            haloStroke: '#ff863b',
            haloLineWidth: 7,
            draggable: false,
            zIndex: 4,
          }),
        ],
        edges: [demo.edge('source', 'target')],
      },
      node: { style: { size: (d) => (d.id === 'marker' ? 16 : 42) } },
      edge: { type: 'cubic-horizontal', style: { stroke: '#649bea', lineWidth: 3, endArrow: true } },
    });
    await demo.render(graph);
    // For a horizontal cubic, both control points are at the middle X.
    clockControls(graph, (time) => {
      const [ax, ay] = graph.getElementPosition('source'),
        [bx, by] = graph.getElementPosition('target');
      const t = (time / 3) % 1,
        s = 1 - t,
        mid = (ax + bx) / 2;
      const start = ax + Math.sign(bx - ax) * 21,
        end = bx - Math.sign(bx - ax) * 21;
      const x = s ** 3 * start + 3 * s * t * mid + t ** 3 * end;
      const y = (s ** 3 + 3 * s * s * t) * ay + (t ** 3 + 3 * t * t * s) * by;
      graph.updateNodeData([{ id: 'marker', style: { x, y } }]);
      graph.draw();
    });
  },
  { helpers: [clockControls], delay: 1150 },
);
example(
  'animation/persistence/breathing-circle',
  '每个节点的光晕以不同相位扩张和收缩。可暂停观察单帧。',
  async () => {
    const data = demo.lattice(4, 3, 122, 112);
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      node: { style: { size: 42, halo: true, haloStroke: (d) => d.style.fill } },
    });
    await demo.render(graph);
    clockControls(graph, (time) => {
      graph.updateNodeData(
        data.nodes.map(({ id }, i) => {
          const k = 0.5 + 0.5 * Math.cos(Math.PI * time + i * 0.58);
          return { id, style: { haloLineWidth: 3 + 20 * k, haloStrokeOpacity: 0.16 + 0.27 * k } };
        }),
      );
      graph.draw();
    });
  },
  { helpers: [clockControls], delay: 250 },
);
example(
  'animation/persistence/ripple-circle',
  '三层波纹从中心向外扩散。滑动调节扩散速度。',
  async () => {
    const data = demo.lattice(3, 2, 175, 160);
    const rings = data.nodes.flatMap((n) =>
      [0, 1, 2].map((i) =>
        demo.node(
          n.id + '-ring' + i,
          n.style.x,
          n.style.y,
          {
            fill: 'transparent',
            stroke: n.style.fill,
            opacity: 0.24,
            lineWidth: 1.6,
            size: 36,
            zIndex: -1,
            pointerEvents: 'none',
          },
          { phase: i / 3 },
        ),
      ),
    );
    const graph = new GL6.Graph({
      ...demo.base,
      padding: 82,
      data: { nodes: [...data.nodes, ...rings] },
      node: {},
      behaviors: ['zoom-canvas', 'drag-canvas'],
    });
    await demo.render(graph);
    let speed = 0.45,
      pos = 0,
      last = 0;
    demo.slider('速度', 0.1, 1, speed, 0.05, (v) => (speed = v));
    clockControls(graph, (time) => {
      pos += (time - last) * speed;
      last = time;
      graph.updateNodeData(
        rings.map(({ id, data: { phase } }) => {
          const p = (pos + phase) % 1;
          return { id, style: { size: 24 + 112 * p, opacity: (1 - p) ** 1.25, lineWidth: 2.8 - 1.7 * p } };
        }),
      );
      graph.draw();
    });
  },
  { helpers: [clockControls], delay: 380 },
);
for (const [mode, hint] of [
  ['zoom', '点击按钮，以画布中心放大或缩小。'],
  ['translate', '使用四个方向按钮平移画布。'],
  ['rotate', '顺时针或逆时针旋转画布，观察方向变化。'],
]) {
  example(
    'animation/viewport/' + mode,
    hint + ' 每次操作持续 500 毫秒。',
    async () => {
      const graph = new GL6.Graph({
        ...demo.base,
        data: demo.network(42, 54, 4),
        node: {},
        layout: { type: 'force', iterations: 160, preventOverlap: true, nodeSpacing: 15, seed: 97 },
      });
      await demo.render(graph);
      const motion = { duration: 500, easing: 'linear' };
      if (mode === 'zoom') {
        demo.button('放大', () => graph.zoomBy(1.2, motion));
        demo.button('缩小', () => graph.zoomBy(1 / 1.2, motion));
      } else if (mode === 'translate') {
        for (const [label, offset] of [
          ['上', [0, -50]],
          ['下', [0, 50]],
          ['左', [-50, 0]],
          ['右', [50, 0]],
        ])
          demo.button(label, () => graph.translateBy(offset, motion));
      } else {
        demo.button('↻ 顺时针', () => graph.rotateBy(-10, motion));
        demo.button('↺ 逆时针', () => graph.rotateBy(10, motion));
      }
      demo.button('复位', async () => {
        await graph.rotateTo(0, motion);
        await demo.refit(graph);
      });
    },
    { params: { mode } },
  );
}
