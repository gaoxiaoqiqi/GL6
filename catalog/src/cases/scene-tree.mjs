import { example } from '../record.mjs';

function projectTree() {
  const tracks = [
    ['用户研究', '用户访谈', '竞品调研', '问卷分析'],
    ['产品设计', '需求梳理', '交互原型', '视觉设计'],
    ['研发计划', '数据模型', '前端集成', '性能优化'],
    ['上线验收', '回归测试', '灰度发布', '指标跟踪'],
  ];
  const root = {
    id: 'root',
    data: { name: '项目计划', color: '#3879fc' },
    children: tracks.map(([name, ...topics], i) => ({
      id: 'section-' + i,
      data: { name, color: demo.colors[(i + 1) % 10] },
      children: topics.map((topic, j) => ({
        id: 'leaf-' + i + '-' + j,
        data: { name: topic, color: demo.colors[(i + 1) % 10] },
      })),
    })),
  };
  return GL6.treeToGraphData(root);
}
for (const tree of [true, false]) {
  example(
    'scene-case/tree-graph/' + (tree ? 'indented-tree' : 'mindmap'),
    '点击左侧圆点折叠，右侧 + 添加子项。拖到另一节点可调整父级，右键重命名或删除。',
    async () => {
      const data = projectTree();
      let sequence = 0;
      const history = [];
      function save() {
        history.push(graph.getData());
        if (history.length > 30) history.shift();
      }
      GL6.register('node', 'topic-card', (d) => {
        const color = d.data.color;
        const dark = d.id === 'root' || (!tree && d.depth === 1);
        const parts = [
          {
            type: 'text',
            text: d.data.name,
            width: 95,
            font: '600 14px sans-serif',
            fill: dark ? 'white' : '#254363',
          },
          { type: 'circle', key: 'add', x: 67, r: 9, fill: dark ? '#ffffff3b' : color + '24' },
          {
            type: 'text',
            text: '+',
            x: 67,
            y: 1,
            font: 'bold 16px sans-serif',
            fill: dark ? 'white' : color,
          },
        ];
        if (d.children?.length)
          parts.push(
            { type: 'circle', key: 'fold', x: -67, r: 9, fill: dark ? 'white' : color },
            {
              type: 'text',
              text: d.style?.collapsed ? String(d.children.length) : '−',
              x: -67,
              y: 1,
              font: '600 12px sans-serif',
              fill: dark ? color : 'white',
            },
          );
        return {
          type: 'rect',
          style: {
            size: [160, 38],
            radius: tree ? 6 : 17,
            fill: dark ? color : '#fff',
            stroke: color,
            lineWidth: 1.4,
          },
          parts,
        };
      });
      function rename(id) {
        const node = graph.getNodeData(id);
        const field = document.createElement('input');
        field.type = 'text';
        field.value = node.data.name;
        field.maxLength = 14;
        field.setAttribute('aria-label', '节点名称');
        const [x, y] = graph.getViewportByCanvas(graph.getElementPosition(id));
        Object.assign(field.style, {
          position: 'absolute',
          left: Math.min(innerWidth - 78, Math.max(78, x)) + 'px',
          top: y + 'px',
          transform: 'translate(-50%,-50%)',
          width: '146px',
          padding: '8px',
          border: '2px solid #4381fc',
          borderRadius: '6px',
          zIndex: 10,
        });
        document.body.append(field);
        field.focus();
        field.select();
        field.onkeydown = (e) => {
          if (e.key === 'Escape') {
            field.value = node.data.name;
            field.blur();
          }
          if (e.key === 'Enter' && !e.isComposing) field.blur();
        };
        field.onblur = () => {
          const name = field.value.trim();
          field.remove();
          if (!name || name === node.data.name) return;
          save();
          graph.updateNodeData([{ id, data: { name } }]);
          graph.draw();
        };
      }
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        padding: [60, 24, 28, 24],
        node: { type: 'topic-card' },
        edge: {
          type: tree ? 'polyline' : 'cubic-horizontal',
          style: {
            router: tree ? { type: 'orth' } : undefined,
            radius: 7,
            stroke: '#9caed3',
            lineWidth: 1.9,
          },
        },
        layout: tree
          ? { type: 'indented', direction: 'LR', indent: 181, hGap: 2, vGap: 5 }
          : { type: 'mindmap', direction: 'H', hGap: 19, vGap: 9 },
        behaviors: [
          'drag-canvas',
          'zoom-canvas',
          { type: 'drag-element', enable: (e) => e.target.id !== 'root' && !e.part },
        ],
        plugins: [
          {
            type: 'contextmenu',
            enable: (e) => e.targetType === 'node',
            getItems: (e) => [
              { value: 'edit', name: '重命名' },
              { value: 'remove', name: '删除分支', disabled: e.target.id === 'root' },
            ],
            onClick: async (action, _, { id }) => {
              if (action === 'edit') return rename(id);
              if (id === 'root') return;
              save();
              graph.removeNodeData([id, ...graph.getDescendantsData(id).map((d) => d.id)]);
              await graph.render();
            },
          },
        ],
      });
      await demo.render(graph);
      graph.on('node:click', async (e) => {
        const id = e.target.id,
          n = graph.getNodeData(id);
        if (e.part === 'fold') {
          if (n.style?.collapsed) await graph.expandElement(id);
          else await graph.collapseElement(id);
          await demo.refit(graph);
        }
        if (e.part === 'add') {
          save();
          const child = 'new-' + ++sequence;
          graph.addChildrenData(id, [
            {
              id: child,
              depth: n.depth + 1,
              children: [],
              data: { name: '新主题 ' + sequence, color: n.data.color },
            },
          ]);
          graph.updateNodeData([{ id, style: { collapsed: false } }]);
          await graph.render();
          rename(child);
        }
      });
      let snapshot = null;
      graph.on('node:dragstart', () => (snapshot = graph.getData()));
      graph.on('node:dragend', async (e) => {
        if (e.cancelled || !snapshot) return;
        const id = e.target.id,
          source = graph.getParentData(id, 'tree');
        const blocked = new Set([id, ...graph.getDescendantsData(id).map((n) => n.id)]);
        const target = graph.getVisibleData().nodes.find((n) => {
          if (blocked.has(n.id)) return false;
          const [x, y] = graph.getElementPosition(n.id);
          return Math.abs(x - e.canvas.x) < 84 && Math.abs(y - e.canvas.y) < 24;
        });
        if (!target || target.id === source.id) {
          graph.setData(snapshot);
          await graph.draw();
          return;
        }
        history.push(snapshot);
        const next = graph.getData();
        for (const n of next.nodes) {
          if (n.id === source.id) n.children = n.children.filter((k) => k !== id);
          if (n.id === target.id) {
            n.children = [...(n.children || []), id];
            n.style.collapsed = false;
          }
          if (blocked.has(n.id)) {
            n.depth += target.depth + 1 - graph.getNodeData(id).depth;
            n.data.color = target.data.color;
          }
        }
        next.edges = next.edges.filter((e) => e.target !== id);
        next.edges.push(demo.edge(target.id, id));
        graph.setData(next);
        await graph.render();
      });
      demo.button('撤销编辑', async () => {
        if (!history.length) return demo.tell('暂无可撤销的编辑');
        graph.setData(history.pop());
        await graph.render();
      });
      demo.button('复位', async () => {
        save();
        graph.setData(data);
        await graph.render();
      });
    },
    { params: { tree }, helpers: [projectTree] },
  );
}
for (const [slug, direction, root, topics] of [
  [
    'anti-procrastination-fishbone',
    'LR',
    '克服拖延',
    [
      ['确认目标', '设定截止日期', '定义成果', '选择下一步'],
      ['分解任务', '拆成小块', '优先重要项', '估计时长'],
      ['减少干扰', '关闭通知', '整理桌面', '专注一件事'],
      ['复盘习惯', '记录时间', '识别诱因', '调整节奏'],
    ],
  ],
  [
    'product-fishbone',
    'RL',
    '收益不足',
    [
      ['产品定位', '用户需求', '价格区间', '品牌差异', '产品组合'],
      ['渠道覆盖', '覆盖区域', '获客成本', '转化漏斗', '销售网络'],
      ['市场环境', '市场容量', '季节波动', '竞争情况'],
      ['成本结构', '采购成本', '履约效率', '维护支出', '退货比例'],
    ],
  ],
]) {
  example(
    'scene-case/tree-graph/' + slug,
    '沿主干阅读分支。悬停突出当前路径，双击一级分支可折叠。',
    async () => {
      const data = GL6.treeToGraphData({
        id: root,
        data: { color: '#24569f' },
        children: topics.map(([name, ...details], i) => {
          const color = ['#4169d3', '#169e8a', '#e77a46', '#8762c4'][i];
          return { id: name, data: { color }, children: details.map((id) => ({ id, data: { color } })) };
        }),
      });
      const colors = new Map(data.nodes.map((n) => [n.id, n.data.color]));
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        padding: 26,
        layout: {
          type: 'fishbone',
          direction,
          categoryDistance: 222,
          itemGap: 12,
          categoryGap: 185,
          itemHStep: 18,
        },
        node: {
          type: 'rect',
          style: {
            size: (d) => (d.depth === 2 ? [108, 32] : [116, 44]),
            fill: (d) => (d.depth === 2 ? '#ffffff' : d.data.color),
            stroke: (d) => d.data.color,
            radius: 7,
            lineWidth: 1.35,
            labelText: (d) => d.id,
            labelFontSize: (d) => (d.depth === 2 ? 14 : 17),
            labelFill: (d) => (d.depth === 2 ? d.data.color : 'white'),
            labelPlacement: 'center',
            labelFontWeight: 600,
          },
        },
        edge: {
          type: 'polyline',
          style: { stroke: (e) => colors.get(e.target), lineWidth: (e) => (e.source === root ? 3.5 : 1.8) },
        },
        behaviors: [
          'zoom-canvas',
          'drag-canvas',
          'collapse-expand',
          { type: 'hover-activate', degree: 3, direction: 'in', inactiveState: 'inactive' },
        ],
      });
      await demo.render(graph);
      demo.button('展开全部', async () => {
        graph.setData(data);
        await graph.render();
      });
    },
    { params: { direction, root, topics } },
  );
}
for (const [slug, type] of [
  ['radial-compact-tree', 'compact-box'],
  ['radial-dendrogram', 'dendrogram'],
]) {
  example(
    'scene-case/tree-graph/' + slug,
    '移入叶子节点，沿入边追踪到根。双击非叶子节点折叠分支。',
    async () => {
      const data = demo.tree(type === 'compact-box' ? 3 : 4, 3);
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        padding: 28,
        layout: { type, direction: 'RL', radial: true, hGap: 34, vGap: 19, nodeSep: 27, rankSep: 96 },
        node: {
          style: {
            size: (d) => (d.children.length ? 16 : 10),
            fill: (d) => demo.colors[d.depth],
            labelText: (d) => (d.children.length ? '' : d.data.name + ' ' + d.id),
            labelBackground: true,
            labelFontSize: 17,
          },
        },
        edge: {
          type: 'cubic-radial',
          style: { stroke: '#a1bce3', lineWidth: 1.9 },
          state: { active: { stroke: '#2b63bd', lineWidth: 4 } },
        },
        behaviors: [
          'drag-canvas',
          'zoom-canvas',
          'collapse-expand',
          { type: 'hover-activate', degree: 6, direction: 'in', inactiveState: 'inactive' },
        ],
      });
      graph.on('afterlayout', () => {
        const center = graph.getElementPosition('0');
        graph.setTransforms([{ type: 'place-radial-labels', center }]);
        const { edge } = graph.getOptions();
        graph.setEdge({ ...edge, style: { ...edge.style, center } });
      });
      await demo.render(graph);
      demo.button('展开全部', async () => {
        graph.setData(data);
        await graph.render();
      });
    },
    { params: { type } },
  );
}
