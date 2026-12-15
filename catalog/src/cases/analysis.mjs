import { example } from '../record.mjs';

for (const mode of ['bundle', 'merge']) {
  example(
    'transform/process-parallel-edges/' + mode,
    mode === 'merge'
      ? '平行边按端点合并。粗线标签显示原始数量，双向箭头保留方向信息。'
      : '拖动节点或调节间距，区分同向和反向的平行边。',
    async () => {
      const nodes = [demo.node('A', 0, 208), demo.node('B', 206, 0), demo.node('C', 412, 208)];
      const edges = demo.link([
        ['A', 'B'],
        ['B', 'A'],
        ['B', 'C'],
        ['B', 'C'],
        ['B', 'C'],
        ['A', 'C'],
      ]);
      const transform = {
        type: 'process-parallel-edges',
        key: 'parallel',
        mode,
        distance: 54,
        style: (group) => ({
          stroke: '#ef7854',
          lineWidth: group.length + 1,
          labelText: group.length + ' 条关系',
        }),
      };
      const graph = new GL6.Graph({
        ...demo.base,
        data: { nodes, edges },
        transforms: [transform],
        node: { style: { size: 45, fill: '#3c85ff', iconText: (d) => d.id, iconFontSize: 16 } },
        edge: {
          style: {
            stroke: '#617ead',
            endArrow: true,
            lineWidth: 1.6,
            labelText: (d) => d.source + ' → ' + d.target,
            labelBackground: true,
            labelAutoRotate: true,
            labelPadding: 3,
          },
        },
      });
      await demo.render(graph);
      if (mode === 'bundle')
        demo.slider('分离间距', 20, 116, 54, 2, (distance) => {
          graph.updateTransform({ key: 'parallel', distance });
          graph.draw();
        });
      const readout = document.createElement('span');
      demo.panel.append(readout);
      const report = () =>
        (readout.textContent =
          '数据 ' + graph.getEdgeData().length + ' 条 · 显示 ' + graph.getVisibleData().edges.length + ' 条');
      report();
      demo.choose(
        '模式',
        ['bundle', 'merge'],
        async (mode) => {
          graph.updateTransform({ key: 'parallel', mode });
          await graph.draw();
          report();
        },
        mode,
      );
    },
    { params: { mode } },
  );
}
example(
  'algorithm/case/pattern-matching',
  '匹配 A → B、B → C 和 A → C 组成的有向三角形。切换匹配项检查节点与边。',
  async () => {
    const nodes = [],
      edges = [];
    for (let i = 0; i < 6; i++) {
      const x = (i % 3) * 205,
        y = Math.floor(i / 3) * 205;
      for (let j = 0; j < 3; j++) {
        const kind = ['A', 'B', 'C'][j];
        nodes.push(
          demo.node(kind + i, x + [0, 112, 56][j], y + [0, 0, 102][j], { fill: demo.colors[j] }, { kind }),
        );
      }
      edges.push(demo.edge('A' + i, 'B' + i), demo.edge('B' + i, 'C' + i));
      edges.push(i % 2 ? demo.edge('C' + i, 'A' + i) : demo.edge('A' + i, 'C' + i));
      if (i % 3) edges.push(demo.edge('B' + (i - 1), 'A' + i));
      if (i >= 3) edges.push(demo.edge('C' + (i - 3), 'A' + i));
    }
    edges.forEach((e, i) => (e.id = 'edge-' + i));
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes, edges },
      padding: [72, 52],
      node: { style: { size: 32, iconText: (d) => d.data.kind, iconFontSize: 14 } },
      edge: {
        style: { endArrow: true, lineWidth: 1.6 },
        state: { match: { stroke: '#6056d5', lineWidth: 3 } },
      },
      plugins: [
        { type: 'hull', key: 'result', members: [], stroke: '#8461e6', fill: '#a88fff2b', padding: 14 },
      ],
    });
    await demo.render(graph);
    const pattern = {
      nodes: ['A', 'B', 'C'].map((kind) => ({ id: kind, data: { kind } })),
      edges: demo.link([
        ['A', 'B'],
        ['B', 'C'],
        ['A', 'C'],
      ]),
    };
    const analysis = new GL6.GraphAnalyzer(graph.getData());
    const matches = analysis.matchPattern(pattern, { directed: true, nodeField: 'kind' });
    let index = -1;
    const output = document.createElement('span');
    demo.panel.append(output);
    async function next() {
      if (!matches.length) {
        demo.tell('没有匹配项');
        return;
      }
      index = (index + 1) % matches.length;
      const match = matches[index];
      graph.getPluginInstance('result').setMembers(match.nodes);
      await graph.setElementState(
        Object.fromEntries(edges.map((e) => [e.id, match.edges.includes(e.id) ? ['match'] : []])),
      );
      output.textContent = '匹配 ' + (index + 1) + ' / ' + matches.length + ' · ' + match.nodes.join(' ');
    }
    demo.button('下一个匹配', next);
    await next();
  },
);
example(
  'algorithm/case/shortest-path',
  '点击两个节点，按边权计算最短路径。再次点击选择新的起点，点击空白重置。',
  async () => {
    const data = demo.lattice(7, 5, 84, 80),
      rng = demo.rnd(41);
    data.edges.forEach((e, i) => {
      e.id = 'route-' + i;
      e.data.cost = 1 + Math.floor(rng() * 9);
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      padding: 58,
      node: {
        style: { size: 28, fill: '#c8dcfa', iconText: (d) => d.id, iconFill: '#245591', iconFontSize: 12 },
        state: {
          path: { fill: '#3c8afa', iconFill: 'white' },
          end: { fill: '#ef7941', iconFill: 'white', halo: true, haloStroke: '#ff9e40' },
        },
      },
      edge: {
        style: {
          stroke: '#b5c6dc',
          lineWidth: 1.6,
          labelText: (e) => String(e.data.cost),
          labelBackground: true,
          labelFontSize: 11,
          labelFill: '#6480a8',
        },
        state: { path: { stroke: '#2678e6', lineWidth: 4, labelFill: '#175ab7' } },
      },
    });
    await demo.render(graph);
    const analysis = new GL6.GraphAnalyzer(graph.getData());
    let selected = ['0', '34'];
    const meter = document.createElement('span');
    demo.panel.append(meter);
    function search() {
      const [a, b] = selected;
      const path = b === undefined ? null : analysis.shortestPath(a, b, { weight: 'cost' });
      const marks = Object.fromEntries([...data.nodes, ...data.edges].map((e) => [e.id, []]));
      if (path) for (const id of [...path.nodes, ...path.edges]) marks[id] = ['path'];
      for (const id of selected) marks[id] = ['end'];
      meter.textContent = path
        ? a + ' → ' + b + ' · 总权重 ' + path.distance
        : b !== undefined
          ? '不可达'
          : a === undefined
            ? '选择起点'
            : '请选择终点';
      graph.setElementState(marks);
    }
    graph.on('node:click', (e) => {
      if (selected.length === 2) selected = [];
      selected.push(e.target.id);
      search();
    });
    graph.on('canvas:click', () => {
      selected = [];
      search();
    });
    demo.button('计算最短路径', search);
    search();
  },
);
for (const [slug, algorithm] of [
  ['label-propagation', 'labelPropagation'],
  ['louvain', 'louvain'],
]) {
  example(
    'algorithm/case/' + slug,
    algorithm === 'louvain'
      ? '调节分辨率后重新计算，观察社区数量和颜色。'
      : '重新运行标签传播，比较不同的投票顺序对社区划分的影响。',
    async () => {
      const data = demo.network(75, 87, 5),
        rng = demo.rnd(91);
      for (let i = 0; i < 75; i++) {
        for (let j = 1; j <= 2; j++) {
          const target = (i + j * 5) % 75;
          if (rng() > 0.13) data.edges.push({ id: 'extra' + i + '-' + j, ...demo.edge(i, target) });
        }
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        node: { style: { size: 15 } },
        edge: { style: { lineWidth: 1.25, opacity: 0.62 } },
        behaviors: [...demo.base.behaviors, 'hover-activate'],
      });
      await demo.render(graph);
      const analysis = new GL6.GraphAnalyzer(graph.getData());
      let seed = 14,
        resolution = 1;
      const result = document.createElement('span');
      demo.panel.append(result);
      async function run() {
        const sets =
          algorithm === 'louvain'
            ? analysis.louvain({ seed, resolution })
            : analysis.labelPropagation({ seed, iterations: 60 });
        const changes = sets.flatMap((set, i) =>
          set.map((id) => ({ id, style: { fill: demo.colors[i % demo.colors.length] } })),
        );
        graph.updateNodeData(changes);
        await graph.draw();
        result.textContent = sets.length + ' 个社区';
      }
      if (algorithm === 'louvain')
        demo.slider('分辨率', 0.2, 4, 1, 0.1, (v) => {
          resolution = v;
          run();
        });
      demo.button('重新聚类', () => {
        seed++;
        return run();
      });
      demo.button('清除着色', async () => {
        graph.updateNodeData(data.nodes.map((d) => ({ id: d.id, style: { fill: '#b2c4dd' } })));
        result.textContent = '未分组';
        await graph.draw();
      });
      await run();
    },
    { params: { algorithm } },
  );
}
