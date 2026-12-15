import { example } from '../record.mjs';

for (const [slug, type, hint] of [
  ['force', 'force', '同色节点向各自群组靠拢。调节簇内吸引力再运行布局。'],
  ['atlas2', 'force-atlas2', 'ForceAtlas2 根据连接关系分布节点，拖动后可重新计算。'],
  ['d3-force', 'd3-force', '调节边长，重新计算 D3 力导向布局。'],
  ['functional-params', 'force', '中心和叶子节点分别使用不同的大小、排斥力、间距和理想边长。'],
  ['prevent-overlap', 'd3-force', '切换碰撞约束，对比大小不同的节点在同一组初始坐标下的分布。'],
  ['bubbles', 'd3-force', '点击气泡展开详情或还原大小。拖动后按碰撞半径重新排布。'],
]) {
  example(
    'layout/force-directed/' + slug,
    hint,
    async () => {
      const data = demo.network(variant === 'bubbles' ? 47 : 38, 14, 4);
      const layout = { type, iterations: 205, seed: 36, preventOverlap: true, nodeSpacing: 6 };
      if (variant === 'force')
        Object.assign(layout, {
          clustering: true,
          clusterNodeStrength: 70,
          linkDistance: 51,
          nodeClusterBy: (n) => String(data.nodes[Number(n.id)].data.group),
          enableWorker: false,
        });
      if (type === 'force-atlas2') Object.assign(layout, { kr: 22, kg: 2.6, prune: false });
      if (variant === 'd3-force') layout.link = { distance: 60 };
      if (variant === 'functional-params') {
        const size = (id) => (Number(id) < 4 ? 56 : Number(id) < 12 ? 28 : 14);
        for (const n of data.nodes) n.style.size = size(n.id);
        Object.assign(layout, {
          nodeSize: (n) => size(n.id),
          nodeSpacing: (n) => size(n.id) / 3,
          nodeStrength: (n) => (Number(n.id) < 4 ? 900 : 320),
          linkDistance: (_, a, b) => size(a.id) + size(b.id) + 20,
          enableWorker: false,
        });
      }
      if (variant === 'bubbles' || variant === 'prevent-overlap') {
        for (const n of data.nodes) n.style.size = Math.sqrt(n.data.score) * 6.4;
        Object.assign(layout, {
          link: { distance: 24 },
          manyBody: { strength: -14 },
          collide: { strength: 0.94, iterations: 4 },
          nodeSpacing: 3,
        });
      }
      const bubbles = variant === 'bubbles';
      if (bubbles) {
        data.edges = [];
        layout.manyBody = { strength: 3.5 };
        layout.collide = { strength: 0.98, iterations: 6 };
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        layout,
        node: {
          style: bubbles
            ? {
                iconText: (n) => (n.data.detail ? '' : n.data.score.toString()),
                iconFontSize: 12,
                stroke: 'white',
                lineWidth: 1.3,
                labelText: (n) =>
                  n.data.detail ? n.data.name + '中心\n评分 ' + n.data.score + ' / 100\n点击收起' : '',
                labelFill: 'white',
                labelFontSize: 15,
                labelLineHeight: 21,
                labelPlacement: 'center',
              }
            : {},
        },
        edge: { style: { stroke: '#acbbd0', lineWidth: 1.28, opacity: bubbles ? 0 : 0.86 } },
        behaviors: [
          'drag-canvas',
          'zoom-canvas',
          'drag-element-force',
          { type: 'hover-activate', degree: 1 },
        ],
      });
      await demo.render(graph);
      async function relayout() {
        graph.setLayout({ ...layout });
        await graph.layout();
        await demo.refit(graph);
      }
      if (bubbles)
        graph.on('node:click', async (e) => {
          const id = e.target.id;
          const detail = !graph.getNodeData(id).data.detail;
          graph.updateNodeData([
            { id, data: { detail }, style: { size: detail ? 158 : data.nodes[Number(id)].style.size } },
          ]);
          await relayout();
        });
      if (variant === 'force')
        demo.slider('簇内引力', 0, 150, 70, 5, (v) => {
          layout.clusterNodeStrength = v;
        });
      if (variant === 'd3-force')
        demo.slider('边长', 20, 150, 60, 5, (v) => {
          layout.link = { distance: v };
        });
      if (variant === 'prevent-overlap') {
        demo.choose('防止重叠', ['开启', '关闭'], (v) => {
          graph.setData(data);
          layout.preventOverlap = v === '开启';
          layout.collide = layout.preventOverlap ? { strength: 0.94, iterations: 4 } : false;
          return relayout();
        });
      }
      demo.button('重新布局', relayout);
    },
    { params: { type, variant: slug } },
  );
}
example(
  'layout/force-directed/drag-fixed',
  '拖动后节点会固定在释放位置。双击解除单个固定，也可以全部解锁。',
  async () => {
    const graph = new GL6.Graph({
      ...demo.base,
      data: demo.network(28, 62, 4),
      node: { state: { pinned: { stroke: '#112c60', lineWidth: 3, halo: true } } },
      layout: { type: 'd3-force', link: { distance: 72 }, iterations: 180, preventOverlap: true },
    });
    await demo.render(graph);
    async function pin(ids, locked) {
      graph.updateNodeData(
        ids.map((id) => {
          const [x, y] = graph.getElementPosition(id);
          return {
            id,
            style: { fx: locked ? x : null, fy: locked ? y : null },
            states: locked ? ['pinned'] : [],
          };
        }),
      );
      await graph.layout();
    }
    graph.on('node:dragend', (e) => {
      if (!e.cancelled) pin([e.target.id], true);
    });
    graph.on('node:dblclick', (e) => pin([e.target.id], false));
    demo.button('全部解锁', () =>
      pin(
        graph.getNodeData().map((d) => d.id),
        false,
      ),
    );
  },
);
example('layout/force-directed/mesh', '拖动网格中的节点，释放时通过弹簧连接重新松弛。', async () => {
  const data = demo.lattice(15, 11, 24, 24);
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    node: { style: { size: 9, fill: '#398bff' } },
    edge: { style: { lineWidth: 0.85, stroke: '#8dafdf' } },
    layout: {
      type: 'd3-force',
      iterations: 170,
      link: { distance: 23, strength: 0.8 },
      manyBody: { strength: -8 },
      animation: true,
    },
    behaviors: ['drag-element-force', 'zoom-canvas', 'drag-canvas'],
  });
  await demo.render(graph);
  graph.on('afterlayout', () => demo.refit(graph));
  demo.button('复位', async () => {
    graph.setData(data);
    await graph.render();
  });
});
example(
  'layout/force-directed/collision',
  '移动指针推动气泡。气泡按面积分配质量，沿接触法线交换动量。',
  async () => {
    const rng = demo.rnd(9);
    const points = Array.from({ length: 84 }, (_, i) => ({
      id: String(i),
      x: (i % 12) * 49 + 28,
      y: Math.floor(i / 12) * 52 + 30,
      vx: (rng() - 0.5) * 28,
      vy: (rng() - 0.5) * 28,
      r: 8 + 14 * rng(),
    }));
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes: points.map((p, i) => demo.node(p.id, p.x, p.y, { fill: demo.colors[i % 8], size: 2 * p.r })),
      },
      behaviors: [],
      node: { style: { stroke: '#ffffff', lineWidth: 1.35 } },
    });
    await demo.render(graph);
    let cursor = null,
      pause = false,
      previous = 0;
    graph.on('pointermove', (e) => (cursor = { x: e.canvas.x, y: e.canvas.y }));
    graph.getCanvas().addEventListener('pointerleave', () => (cursor = null));
    demo.button('暂停', (b) => {
      pause = !pause;
      b.textContent = pause ? '继续' : '暂停';
    });
    function step(dt) {
      for (const p of points) {
        if (cursor) {
          const dx = p.x - cursor.x,
            dy = p.y - cursor.y;
          const distance = Math.hypot(dx, dy) || 0.001;
          const impulse = (dt * Math.max(0, 96 - distance) * 26) / distance;
          p.vx += dx * impulse;
          p.vy += dy * impulse;
        }
        p.vx += dt * (290 - p.x) * 0.26;
        p.vy += dt * (180 - p.y) * 0.26;
        p.vx *= Math.exp(-0.34 * dt);
        p.vy *= Math.exp(-0.34 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        for (const [axis, key, limit] of [
          ['x', 'vx', 600],
          ['y', 'vy', 365],
        ]) {
          if (p[axis] < p.r || p[axis] > limit - p.r) {
            p[axis] = Math.max(p.r, Math.min(limit - p.r, p[axis]));
            p[key] *= -0.93;
          }
        }
      }
      for (let i = 0; i < points.length; i++)
        for (let j = 0; j < i; j++) {
          const a = points[i],
            b = points[j],
            dx = b.x - a.x,
            dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.001,
            penetration = a.r + b.r - d;
          if (penetration <= 0) continue;
          const nx = dx / d,
            ny = dy / d,
            ma = a.r * a.r,
            mb = b.r * b.r;
          const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          const impulse = -1.87 * Math.min(0, relative);
          for (const [p, f] of [
            [a, -mb / (ma + mb)],
            [b, ma / (ma + mb)],
          ]) {
            p.x += nx * penetration * f;
            p.y += ny * penetration * f;
            p.vx += nx * impulse * f;
            p.vy += ny * impulse * f;
          }
        }
    }
    demo.animate(graph, (t) => {
      const dt = Math.min(1 / 24, t - previous);
      previous = t;
      if (pause) return;
      for (let i = 0; i < 3; i++) step(dt / 3);
      graph.updateNodeData(points.map(({ id, x, y }) => ({ id, style: { x, y } })));
      graph.draw();
    });
  },
  { delay: 310 },
);
for (const slug of ['basic', 'cluster']) {
  example(
    'layout/fruchterman/' + slug,
    slug === 'cluster'
      ? '同簇节点使用同一种颜色。调节簇内引力，重新计算聚类布局。'
      : '调整迭代次数，观察 Fruchterman 布局的收敛过程。',
    async () => {
      const data = demo.network(64, 79, 5);
      const layout = { type: 'fruchterman', iterations: 180, preventOverlap: true, nodeSpacing: 5, seed: 78 };
      if (cluster)
        Object.assign(layout, {
          clustering: true,
          clusterGravity: 16,
          nodeClusterBy: (node) => String(data.nodes[Number(node.id)].data.group),
          enableWorker: false,
        });
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        layout,
        node: { style: { size: 17, fill: (d) => (cluster ? demo.colors[d.data.group] : '#548ef6') } },
        behaviors: ['drag-element-force', 'drag-canvas', 'zoom-canvas'],
      });
      await demo.render(graph);
      if (cluster) demo.slider('簇内引力', 1, 48, 16, 1, (v) => (layout.clusterGravity = v));
      else demo.slider('迭代次数', 10, 400, 180, 10, (v) => (layout.iterations = v));
      demo.button('计算', async () => {
        graph.setData(data);
        graph.setLayout({ ...layout });
        await graph.render();
      });
    },
    { params: { cluster: slug === 'cluster' } },
  );
}
example(
  'layout/fruchterman/run-in-web-worker',
  '布局由 Web Worker 计算。点击重新计算，查看耗时与进度回调数。',
  async () => {
    const data = demo.network(212, 2, 6);
    let ticks = 0;
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      node: { style: { size: 12 } },
      layout: {
        type: 'fruchterman',
        iterations: 260,
        enableWorker: true,
        onTick: () => ticks++,
        preventOverlap: true,
      },
    });
    const out = document.createElement('span');
    demo.panel.append(out);
    let start, worker;
    graph.on('beforestagelayout', (e) => {
      start = performance.now();
      ticks = 0;
      worker = e.data.worker;
      out.textContent = (worker ? 'Worker' : '主线程') + ' 计算中…';
    });
    graph.on('afterstagelayout', () => {
      out.textContent =
        (worker ? 'Worker' : '主线程') +
        ' · ' +
        Math.round(performance.now() - start) +
        ' ms · ' +
        ticks +
        ' 次回调';
    });
    demo.button('重新计算', async () => {
      graph.setData(data);
      await graph.render();
    });
    await demo.render(graph);
  },
);
example(
  'layout/fruchterman/run-in-gpu',
  '通过 WebGL2 片元着色器迭代位置，右上角显示本次实际采用的布局后端。',
  async () => {
    const gpu = createGpuLayout();
    if (gpu) GL6.register('layout', 'fruchterman-gpu', gpu.layout);
    const data = demo.network(256, 58, 6);
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      node: { style: { size: 9 } },
      layout: { type: gpu ? 'fruchterman-gpu' : 'fruchterman', iterations: 160, k: 25, enableWorker: !gpu },
    });
    if (gpu) graph.once('beforedestroy', gpu.destroy);
    const out = document.createElement('span');
    demo.panel.append(out);
    let start;
    graph.on('beforelayout', () => (start = performance.now()));
    graph.on('afterlayout', () => {
      out.textContent =
        (gpu ? 'WebGL2 · GPU' : '回退至 Worker · 缺少浮点颜色缓冲') +
        ' · ' +
        Math.round(performance.now() - start) +
        ' ms';
    });
    await demo.render(graph);
    let n = 160;
    demo.slider('迭代次数', 20, 400, 160, 20, (v) => (n = v));
    demo.button('重新计算', async () => {
      graph.setLayout({ ...graph.getLayout(), iterations: n });
      await graph.layout();
      await demo.refit(graph);
    });
  },
  {
    files: ['gpu.js'],
    note: '这是使用 GL6 自定义布局接口的 GPU 示例。计时包括坐标初始化、迭代和读回。需要 EXT_color_buffer_float，不具备该能力时改用 Worker。',
  },
);
