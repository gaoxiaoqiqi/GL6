import {
  Graph,
  GraphEditor,
  NodeEvent,
  register,
  GraphAnalyzer,
  type GraphOptions,
  type GraphStats,
  type Viewport,
  type IPointerEvent,
} from '@gaoxiaoqiqi/gl6';
import { Graph as G6Graph } from '@gaoxiaoqiqi/gl6/g6';
import { GraphAnalyzer as Analyzer } from '@gaoxiaoqiqi/gl6/analysis';

register('node', 'account', (node, style) => ({
  type: 'rect',
  style: { ...style, size: [100, 48] },
  parts: [{ type: 'text', text: node.data?.label ?? node.id, font: '14px sans-serif' }],
}));
const options: GraphOptions = {
  container: 'graph',
  data: {
    nodes: [{ id: 'a', type: 'account', data: { label: '消费项目' } }, { id: 'b' }],
    edges: [{ source: 'a', target: 'b' }],
  },
  node: {
    style: { labelText: (d) => d.data?.label || d.id, fill: (d) => (d.id === 'a' ? '#33bb99' : 'blue') },
  },
  edge: { style: { lineWidth: (e) => (e.source === 'a' ? 2 : 1) } },
  plugins: ['history', { type: 'tooltip', getContent: (e, [d]) => d.data?.label || e.target.id }],
  behaviors: ['drag-element', 'click-select', { type: 'create-edge', onCreate: (edge) => edge }],
  layout: { type: 'dagre', nodeSize: (n) => (n.id === 'a' ? [100, 48] : 32) },
  autoFit: 'view',
  workerURL: '/node_modules/@gaoxiaoqiqi/gl6/dist/layout.worker.js',
};
async function consumer() {
  if (Graph !== G6Graph || GraphAnalyzer !== Analyzer) throw Error('Entry point identity mismatch');
  const graph = new Graph(options);
  const editor = new GraphEditor(graph);
  graph.on<IPointerEvent>(NodeEvent.CLICK, (event) => {
    void editor.select([event.target.id]);
  });
  await graph.render();
  const saved: Viewport = graph.getViewport();
  await graph.setViewport(saved);
  const stats: GraphStats | undefined = graph.getStats();
  graph.updateNodeData([{ id: 'a', data: { label: '更新' } }]);
  await graph.draw();
  const path = new Analyzer(graph.getData()).shortestPath('a', 'b');
  const image = await graph.toDataURL();
  const versionOK =
    !!path &&
    stats?.nodes === 2 &&
    graph.getNodeData('a').data?.label === '更新' &&
    image.startsWith('data:image/png');
  graph.setData({
    nodes: [{ id: 'client' }, { id: 'orders', combo: 'billing' }, { id: 'pay', combo: 'billing' }],
    combos: [{ id: 'billing' }],
    edges: [
      { source: 'client', target: 'orders' },
      { source: 'orders', target: 'pay' },
    ],
  });
  await graph.layout({
    type: 'combo-combined',
    innerLayout: { type: 'grid', cols: 1 },
    outerLayout: { type: 'dagre', rankdir: 'LR', ranksep: 80 },
  });
  const grouped =
    graph.getElementRenderBounds('client').maxX < graph.getElementRenderBounds('billing').minX &&
    graph.getElementPosition('orders')[1] < graph.getElementPosition('pay')[1];
  graph.destroy();
  document.title = versionOK && grouped ? 'passed' : 'failed';
}
consumer().catch((e) => {
  document.title = 'error';
  console.error(e);
  throw e;
});
