import { example } from '../record.mjs';

function reactMounts() {
  const roots = [];
  function mount(component) {
    const host = document.createElement('div');
    host.style.height = '100%';
    const root = createRoot(host);
    root.render(component);
    roots.push(root);
    return host;
  }
  return {
    mount,
    destroy() {
      for (const root of roots) root.unmount();
    },
  };
}
example(
  'element/custom-node/react-node',
  'React 负责节点内部状态。点击卡片切换服务状态，拖动改变位置。',
  async () => {
    const h = React.createElement;
    function Service({ name, initial }) {
      const [online, setOnline] = React.useState(initial);
      const color = online ? '#21b17b' : '#ec9537';
      return h(
        'button',
        {
          onClick: () => setOnline(!online),
          style: {
            width: '100%',
            height: '100%',
            background: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-evenly',
            cursor: 'pointer',
            border: '1px solid ' + color,
            borderRadius: 9,
            boxShadow: '0 4px 14px #1e3f7012',
          },
        },
        h('span', { style: { color, fontSize: 25 } }, '◉'),
        h(
          'div',
          { style: { display: 'grid', gap: 5, textAlign: 'left' } },
          h('strong', { style: { color: '#1e3655', fontSize: 14 } }, name),
          h('span', { style: { color, fontSize: 12 } }, online ? '已连接' : '待重连'),
        ),
      );
    }
    const controls = reactMounts();
    const nodes = ['本地服务', '远程服务'].map((name, i) =>
      demo.node(i, i * 285, 0, { innerHTML: controls.mount(h(Service, { name, initial: !i })) }),
    );
    const graph = new GL6.Graph({
      ...demo.base,
      padding: 32,
      data: { nodes, edges: [demo.edge(0, 1)] },
      node: { type: 'html', style: { size: [155, 76], interactive: true } },
      edge: { style: { stroke: '#7299cc', endArrow: true, lineWidth: 2, lineDash: [5, 4] } },
      behaviors: ['drag-canvas', 'zoom-canvas'],
    });
    graph.once('beforedestroy', controls.destroy);
    await demo.render(graph);
    draggableCards(graph);
    await demo.nextFrame();
  },
  { helpers: [reactMounts], libraries: ['react'], files: ['drag-html.js'], delay: 120 },
);
example(
  'element/custom-node/reactnode-idcard',
  '拖动卡片可重排位置，点击展开查看资料。React 内容和 GL6 节点尺寸同步更新。',
  async () => {
    const h = React.createElement;
    const controls = reactMounts();
    let graph;
    function Card({ id, name, role }) {
      const [expanded, toggle] = React.useState(false);
      const change = () => {
        toggle(!expanded);
        graph.updateNodeData([{ id, style: { size: [222, expanded ? 90 : 142] } }]);
        graph.draw();
      };
      return h(
        'article',
        {
          style: {
            padding: '12px',
            height: '100%',
            background: '#fff',
            border: '1px solid #d2dfef',
            borderRadius: '10px',
            boxShadow: '0 5px 15px #18457813',
          },
        },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10 } },
          h('img', { width: 37, height: 37, alt: '', src: demo.avatar(Number(id)) }),
          h(
            'div',
            { style: { flex: 1 } },
            h('strong', null, name),
            h('div', { style: { fontSize: 11, color: '#76869c' } }, role),
          ),
          h(
            'button',
            {
              onClick: change,
              style: {
                border: 0,
                cursor: 'pointer',
                color: '#2864ed',
                background: '#edeeff',
                fontSize: 12,
                borderRadius: 4,
                padding: '5px 7px',
              },
            },
            expanded ? '收起' : '展开',
          ),
        ),
        h('div', { style: { fontSize: 12, color: '#60708c', marginTop: 7 } }, '工号　GL-00' + id),
        expanded &&
          h(
            'div',
            { style: { fontSize: 12, borderTop: '1px solid #e4eaf5', marginTop: 6, paddingTop: 6 } },
            '团队　图可视化',
            h('br'),
            '办公区　B 座 · 3F',
          ),
      );
    }
    const nodes = ['周源', '唐欣', '林知夏', '陈苒', '梁禹', '何钧'].map((name, i) => ({
      id: String(i),
      style: {
        size: [222, 90],
        innerHTML: controls.mount(h(Card, { name, role: demo.names[i], id: String(i) })),
      },
    }));
    graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes,
        edges: demo.link([
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
        ]),
      },
      node: { type: 'html', style: { interactive: true } },
      edge: { style: { endArrow: true, lineWidth: 1.65, stroke: '#7197d3' } },
      layout: { type: 'snake', cols: 2, nodeSpacing: 75 },
      behaviors: ['drag-canvas', 'zoom-canvas'],
    });
    graph.once('beforedestroy', controls.destroy);
    await demo.render(graph);
    draggableCards(graph);
    await demo.nextFrame();
  },
  { helpers: [reactMounts], libraries: ['react'], files: ['drag-html.js'], delay: 120 },
);
example(
  'element/custom-node/g2-bar-chart',
  '每个节点内都运行一个 G2 柱状图。拖动卡片，悬停读数，点击按钮更新全图指标。',
  async () => {
    const rng = demo.rnd(51);
    const hosts = [],
      charts = [];
    const width = 186,
      height = 132;
    const nodes = ['访问', '转化', '支付', '复购'].map((name, i) => {
      const card = document.createElement('div');
      card.style.cssText =
        'border:1px solid #d8e3f3;border-radius:8px;background:#fff;overflow:hidden;box-shadow:0 3px 14px #143f8412';
      hosts.push(card);
      return demo.node(i, (i % 2) * 254, Math.floor(i / 2) * 190, { innerHTML: card }, { name });
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes,
        edges: demo.link([
          [0, 1],
          [1, 3],
          [0, 2],
          [2, 3],
        ]),
      },
      node: { type: 'html', style: { size: [width + 2, height + 2], interactive: true } },
      edge: { style: { endArrow: true, stroke: '#6788bb', lineWidth: 1.5 } },
    });
    await demo.render(graph);
    draggableCards(graph);
    function samples() {
      return '一二三四五六日'.split('').map((day) => ({ day, value: Math.floor(10 + rng() * 90) }));
    }
    for (const [i, container] of hosts.entries()) {
      const chart = new Chart({ container, width, height, autoFit: false });
      chart.options({
        type: 'interval',
        padding: 10,
        title: { title: nodes[i].data.name, titleFontSize: 13 },
        data: samples(),
        encode: { x: 'day', y: 'value' },
        style: { fill: demo.colors[i], radiusTopLeft: 3, radiusTopRight: 3 },
        scale: { y: { domain: [0, 100] } },
        axis: { x: { title: false, tick: false, labelFontSize: 9 }, y: false },
        animate: false,
      });
      await chart.render();
      charts.push(chart);
    }
    demo.button('刷新统计', async () => {
      for (const chart of charts) await chart.changeData(samples());
    });
    graph.once('beforedestroy', () => charts.forEach((chart) => chart.destroy()));
  },
  { libraries: ['chart'], files: ['drag-html.js'], delay: 140 },
);
example(
  'element/custom-node/g2-activity-chart',
  'G2 径向柱状图展示三项活动的完成度。拖动节点，点击刷新生成一组新读数。',
  async () => {
    const rng = demo.rnd(120);
    const hosts = [],
      charts = [];
    const size = 138;
    const nodes = ['周一', '周二', '周三'].map((name, i) => {
      const card = document.createElement('div');
      card.style.cssText = 'width:100%;height:100%;background:#12243b;border-radius:50%;overflow:hidden';
      hosts.push(card);
      return demo.node(i, [0, 212, 106][i], [0, 0, 183][i], {
        innerHTML: card,
        label: true,
        labelText: name,
        labelOffsetY: 6,
      });
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes,
        edges: demo.link([
          [0, 1],
          [1, 2],
          [2, 0],
        ]),
      },
      padding: 58,
      node: { type: 'html', style: { interactive: true, size } },
      edge: { style: { stroke: '#95a9c4', lineDash: [5, 4], lineWidth: 2 } },
    });
    await demo.render(graph);
    draggableCards(graph);
    const measure = () =>
      ['运动', '步数', '站立'].map((label) => ({ label, value: Math.floor(32 + 65 * rng()) }));
    for (const container of hosts) {
      const chart = new Chart({ container, width: size, height: size, autoFit: false });
      chart.options({
        type: 'interval',
        padding: 6,
        coordinate: { type: 'radial', innerRadius: 0.25 },
        data: measure(),
        encode: { x: 'label', y: 'value', color: 'label' },
        axis: false,
        legend: false,
        animate: false,
        scale: { y: { domain: [0, 100] }, color: { range: ['#fc4873', '#b3fc43', '#50dafa'] } },
        style: { radius: 6 },
      });
      await chart.render();
      charts.push(chart);
    }
    demo.button('刷新读数', async () => {
      for (const chart of charts) await chart.changeData(measure());
    });
    graph.once('beforedestroy', () => charts.forEach((chart) => chart.destroy()));
  },
  { libraries: ['chart'], files: ['drag-html.js'], delay: 130 },
);
