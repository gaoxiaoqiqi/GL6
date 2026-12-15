import { example } from '../record.mjs';

for (const type of ['compact-box', 'dendrogram']) {
  for (const [slug, direction, radial] of [
    ['basic', 'LR', false],
    ['vertical', 'TB', false],
    ['radial', 'LR', true],
  ]) {
    example(
      'layout/' + type + '/' + slug,
      '双击有子节点的分支可折叠或展开。滚轮缩放，拖动空白处平移。',
      async () => {
        const data = demo.tree(3, 3);
        const vertical = direction === 'TB';
        const layout = {
          type,
          direction,
          radial,
          hGap: vertical ? 11 : radial ? 31 : 45,
          vGap: vertical ? 45 : radial ? 24 : 9,
          nodeSep: vertical ? 44 : 30,
          rankSep: vertical ? 100 : 135,
          subTreeSep: 15,
        };
        const graph = new GL6.Graph({
          ...demo.base,
          data,
          layout,
          padding: radial ? 36 : 48,
          node: {
            style: {
              size: (d) => (d.depth === 0 ? 28 : d.children.length ? 16 : 10),
              fill: (d) => demo.colors[d.depth],
              stroke: '#fff',
              lineWidth: 1.1,
              labelText: (d) => (d.children.length ? (d.style?.collapsed ? '＋' : '') : d.data.name),
              labelPlacement: vertical ? 'bottom' : radial ? 'center' : 'right',
              labelFontSize: 12,
              labelOffsetX: radial || vertical ? 0 : 4,
            },
          },
          edge: {
            type: radial ? 'line' : vertical ? 'cubic-vertical' : 'cubic-horizontal',
            style: { stroke: '#94abd2', lineWidth: 1.65 },
          },
          behaviors: ['zoom-canvas', 'drag-canvas', 'collapse-expand'],
        });
        await demo.render(graph);
        if (radial) {
          const align = async () => {
            graph.setTransforms([{ type: 'place-radial-labels', center: graph.getElementPosition('0') }]);
            await graph.draw();
          };
          await align();
          graph.on('afterlayout', align);
        }
        demo.button('展开全部', async () => {
          graph.setData(data);
          await graph.render();
        });
      },
      { params: { type, direction, radial } },
    );
  }
}
for (const type of ['mindmap', 'indented']) {
  for (const [slug, direction, hint] of [
    ['auto-side', 'H', '一级分支由布局自动分配到左右两侧。'],
    ['right-side', 'LR', '子节点统一出现在父节点右侧。'],
    ['left-side', 'RL', '子节点统一出现在父节点左侧。'],
    ['custom-side', 'H', '通过 getSide 指定只有第一个一级分支留在左侧。'],
    ['no-drop-cap', 'LR', '每一级的第一个子节点与父节点同一行。'],
  ]) {
    if (type === 'mindmap' && slug === 'no-drop-cap') continue;
    example(
      'layout/' + type + '/' + slug,
      hint + ' 双击分支折叠。',
      async () => {
        const raw = {
          id: '数据科学',
          children: [
            { id: '数据', children: [{ id: '采集' }, { id: '清洗' }, { id: '存储' }] },
            { id: '探索', children: [{ id: '统计' }, { id: '图谱' }] },
            { id: '建模', children: [{ id: '分类' }, { id: '回归' }, { id: '聚类' }] },
            { id: '发布', children: [{ id: '部署' }, { id: '监控' }] },
          ],
        };
        const data = GL6.treeToGraphData(raw);
        const tree = type === 'indented';
        const layout = {
          type,
          direction,
          hGap: tree ? 4 : 19,
          vGap: tree ? 6 : 8,
          indent: 104,
          dropCap: !noDropCap,
        };
        if (custom) {
          layout.enableWorker = false;
          layout.getSide = (child, index) => (index === 0 ? 'left' : 'right');
        }
        const graph = new GL6.Graph({
          ...demo.base,
          data,
          layout,
          padding: 40,
          node: {
            type: 'rect',
            style: {
              size: (d) => (d.depth === 0 ? [92, 36] : [65, 26]),
              radius: tree ? 4 : 13,
              fill: (d) => ['#236df4', '#dbeaff', '#f1f6ff'][d.depth],
              labelText: (d) => (d.style?.collapsed ? '＋ ' : '') + d.id,
              labelPlacement: 'center',
              labelFontSize: 13,
              labelFill: (d) => (d.depth ? '#275594' : 'white'),
            },
          },
          edge: {
            type: tree ? 'polyline' : 'cubic-horizontal',
            style: {
              stroke: '#8fb2e6',
              lineWidth: 1.5,
              radius: 5,
              router: tree ? { type: 'orth' } : undefined,
            },
          },
          behaviors: ['drag-canvas', 'zoom-canvas', 'collapse-expand'],
        });
        await demo.render(graph);
        demo.button('复位', async () => {
          graph.setData(data);
          await graph.render();
        });
      },
      { params: { type, direction, custom: slug === 'custom-side', noDropCap: slug === 'no-drop-cap' } },
    );
  }
}
example(
  'layout/fishbone/basic',
  '切换骨架方向。双击分支收起或展开，连线按鱼骨布局提供的折点重绘。',
  async () => {
    const data = demo.tree(2, 4);
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      padding: 50,
      layout: { type: 'fishbone', direction: 'RL', categoryDistance: 184, itemGap: 11, categoryGap: 148 },
      node: {
        type: 'rect',
        style: {
          size: (d) => (d.depth === 0 ? [62, 38] : [36, 30]),
          radius: 6,
          fill: (d) => ['#2379ff', '#6f9bf4', '#e7efff'][d.depth],
          labelText: (d) => d.id,
          labelPlacement: 'center',
          labelFill: (d) => (d.depth < 2 ? 'white' : '#3563a4'),
        },
      },
      edge: { type: 'polyline', style: { stroke: '#6593d3', lineWidth: 2 } },
      behaviors: ['drag-canvas', 'zoom-canvas', 'collapse-expand'],
    });
    await demo.render(graph);
    demo.choose('方向', ['RL', 'LR'], async (direction) => {
      graph.setLayout({ ...graph.getLayout(), direction });
      await graph.render();
    });
  },
);
