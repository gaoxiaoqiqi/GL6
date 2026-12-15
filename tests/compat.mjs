import assert from 'node:assert/strict';
import ts from 'typescript';
import { isDeepStrictEqual } from 'node:util';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { launch } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';
import { Graph, builtins } from '../dist/index.js';

await mkdir('.temp', { recursive: true });
async function source(name) {
  const file = 'node_modules/@antv/g6/src/' + name + '.ts';
  return ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true);
}
const graphClass = (await source('runtime/graph')).statements.find(
  (s) => ts.isClassDeclaration(s) && s.name?.text === 'Graph',
);
const methods = [
  ...new Set(
    graphClass.members
      .filter(
        (m) =>
          ts.isMethodDeclaration(m) && m.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.PublicKeyword),
      )
      .map((m) => m.name.text),
  ),
];
assert.equal(methods.length, 99);
const declarations = (await source('registry/build-in')).statements
  .filter(ts.isVariableStatement)
  .flatMap((s) => s.declarationList.declarations);
const builtIn = declarations.find((d) => d.name.text === 'BUILT_IN_EXTENSIONS');
const registered = Object.fromEntries(
  builtIn.initializer.properties.map((p) => [
    p.name.text,
    p.initializer.properties.map((v) => v.name.text).sort(),
  ]),
);
assert.equal(Object.values(registered).flat().length, 107);
assert.deepEqual(
  Object.fromEntries(Object.entries(builtins).map(([k, v]) => [k, [...v].sort()])),
  registered,
);
console.log(
  'Verified',
  methods.length,
  'Graph methods and',
  Object.values(registered).flat().length,
  'built-in names against @antv/g6',
);
assert.deepEqual(
  methods.filter((n) => typeof Graph.prototype[n] !== 'function'),
  [],
);
await build({
  entryPoints: ['bench/g6-entry.mjs'],
  outfile: '.temp/compat-g6.js',
  bundle: true,
  target: 'es2021',
  minify: true,
});
const browser = await launch();
const server = await serve();
async function check(name) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 740 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(server.origin + '/tests/');
    if (name === 'G6') await page.addScriptTag({ url: server.origin + '/.temp/compat-g6.js' });
    const result = await page.evaluate(async (name) => {
      const ids = (list) => list.map((n) => n.id).sort();
      const point = (v) => [+v[0].toFixed(3), +v[1].toFixed(3)];
      const Graph = window[name].Graph;
      const graph = new Graph({
        container: 'graph',
        animation: false,
        width: 800,
        height: 600,
        devicePixelRatio: 1,
        node: {
          style: { fill: (d) => d.data?.fill || '#ee6600', size: 32 },
          state: { selected: { fill: '#882266' } },
        },
        data: {
          nodes: [
            {
              id: 'a',
              style: { x: 100, y: 80, fill: '#ff7788' },
              data: { fill: '#059999', name: '甲' },
              children: ['b'],
            },
            { id: 'b', style: { x: 240, y: 80 }, combo: 'g' },
            { id: 'c', style: { x: 240, y: 200 }, combo: 'g' },
          ],
          edges: [
            { id: 'ab', source: 'a', target: 'b' },
            { id: 'ac', source: 'a', target: 'c' },
          ],
          combos: [{ id: 'g' }],
        },
        behaviors: ['drag-canvas', { type: 'zoom-canvas', key: 'wheel' }],
      });
      const order = [];
      const out = {};
      for (const key of ['beforerender', 'beforedraw', 'afterdraw', 'afterrender'])
        graph.on(key, () => order.push(key));
      await graph.render();
      out.lifecycle = order.slice();
      out.size = graph.getSize();
      out.ids = ids(graph.getData().nodes);
      out.contains = [graph.hasNode('a'), graph.hasEdge('ac'), graph.hasCombo('g'), graph.hasNode('z')];
      out.selectedData = ids(graph.getNodeData(['c', 'a']));
      out.types = ['a', 'ac', 'g'].map((id) => graph.getElementType(id));
      out.nodePoint = point(graph.getElementPosition('a'));
      out.nodeStyle = graph.getElementRenderStyle('a').fill;
      out.comboType = graph.getElementType('g');
      out.comboChildren = ids(graph.getChildrenData('g'));
      out.treeChildren = ids(graph.getChildrenData('a'));
      out.treeParent = graph.getParentData('b', 'tree')?.id;
      out.comboParent = graph.getParentData('b', 'combo')?.id;
      out.descendants = ids(graph.getDescendantsData('a'));
      out.ancestors = ids(graph.getAncestorsData('b', 'tree'));
      out.outgoing = ids(graph.getRelatedEdgesData('a', 'out'));
      out.neighbors = ids(graph.getNeighborNodesData('a'));
      out.neighborsIn = ids(graph.getNeighborNodesData('b', 'in'));
      out.edges = ids(graph.getEdgeData());
      out.combos = ids(graph.getComboData());
      out.nodeBounds = point(graph.getElementRenderBounds('a').center);
      await graph.setElementState('a', ['selected'], false);
      out.state = graph.getElementState('a');
      out.stateStyle = graph.getElementRenderStyle('a').fill;
      out.stateQuery = ids(graph.getElementDataByState('node', 'selected'));
      await graph.setElementVisibility({ c: 'hidden' }, false);
      out.hidden = graph.getElementVisibility('c');
      await graph.showElement('c', false);
      out.visible = graph.getElementVisibility('c');
      await graph.setElementZIndex('a', 130);
      out.zIndex = graph.getElementZIndex('a');
      await graph.frontElement('a');
      out.front = graph.getElementZIndex('a') >= graph.getElementZIndex('b');
      await graph.translateElementBy('a', [20, 40], false);
      out.moved = point(graph.getElementPosition('a'));
      await graph.translateElementTo('a', [184, 213], false);
      out.positioned = point(graph.getElementPosition('a'));
      graph.setZoomRange([0.5, 3]);
      out.zoomRange = graph.getZoomRange();
      await graph.zoomBy(2, false, [400, 300]);
      out.zoom = graph.getZoom();
      out.zoomPosition = point(graph.getPosition());
      out.zoomOrigin = point(graph.getViewportByCanvas([120, 160]));
      await graph.translateTo([30, 50], false);
      out.translated = [point(graph.getPosition()), point(graph.getCanvasByViewport([0, 0]))];
      await graph.translateBy([20, -10], false);
      out.translatedBy = [point(graph.getPosition()), point(graph.getViewportByCanvas([0, 0]))];
      out.centers = [point(graph.getViewportCenter()), point(graph.getCanvasCenter())];
      out.canvasToClient = point(graph.getClientByCanvas([200, 140]));
      out.clientToCanvas = point(graph.getCanvasByClient([150, 180]));
      await graph.rotateTo(20, false, [400, 300]);
      out.rotate = graph.getRotation();
      out.rotatedPoint = point(graph.getViewportByCanvas([320, 265]));
      await graph.rotateBy(10, false);
      out.rotatedBy = graph.getRotation();
      await graph.focusElement('a', false);
      out.focusedAfterRotation = point(graph.getViewportByCanvas(graph.getElementPosition('a')));
      await graph.rotateTo(0, false);
      await graph.zoomTo(1, false);
      await graph.translateTo([0, 0], false);
      await graph.focusElement('a', false);
      out.focused = point(graph.getViewportByCanvas(graph.getElementPosition('a')));
      graph.updateBehavior({ key: 'wheel', sensitivity: 1.4 });
      out.behavior = graph.getBehaviors().find((o) => o.key === 'wheel').sensitivity;
      graph.addNodeData([{ id: 'd', style: { x: 345, y: 245 }, data: { x: 1 } }]);
      graph.addEdgeData([{ id: 'dc', source: 'd', target: 'c' }]);
      graph.updateNodeData([{ id: 'd', data: { y: 2 }, style: { x: 333 } }]);
      out.update = [graph.getNodeData('d').data, graph.getNodeData('d').style.y];
      await graph.draw();
      out.incremental = point(graph.getElementPosition('d'));
      graph.removeNodeData(['d']);
      out.cascade = [graph.hasEdge('dc'), graph.hasNode('d')];
      await graph.draw();
      await graph.collapseElement('g', false);
      out.fold = [graph.getComboData('g').style?.collapsed, graph.getEdgeData('ac').target];
      await graph.expandElement('g', false);
      out.unfold = [graph.getComboData('g').style?.collapsed, graph.getEdgeData('ab').target];
      graph.addChildrenData('c', [{ id: 'child', style: { x: 378, y: 120 } }]);
      await graph.draw();
      out.addedChildren = ids(graph.getChildrenData('c'));
      out.addedParent = graph.getParentData('child', 'tree')?.id;
      out.addedEdge = graph.hasEdge('c-child');
      graph.updateEdgeData([{ id: 'ac', target: 'child' }]);
      out.redirect = graph.getEdgeData('ac').target;
      graph.removeEdgeData(['ac']);
      out.edgeRemoved = graph.hasEdge('ac');
      graph.addComboData([{ id: 'g2', style: { x: 150, y: 95 } }]);
      graph.updateComboData([{ id: 'g2', style: { x: 111 } }]);
      out.comboAdded = graph.getComboData('g2').style.x;
      graph.removeComboData(['g2']);
      out.comboRemoved = graph.hasCombo('g2');
      await graph.draw();
      out.png = (await graph.toDataURL()).startsWith('data:image/png');
      await graph.clear();
      out.clear = [graph.getNodeData().length, graph.getEdgeData().length, graph.getComboData().length];
      graph.destroy();
      out.destroyed = graph.destroyed;
      return JSON.parse(JSON.stringify(out));
    }, name);
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await page.close();
  }
}
try {
  const g6 = await check('G6');
  const gl6 = await check('GL6');
  const differences = [...new Set([...Object.keys(g6), ...Object.keys(gl6)])].filter(
    (k) => !isDeepStrictEqual(g6[k], gl6[k]),
  );
  const report = {
    engine: browser.version(),
    baseline: '@antv/g6@5.1.1',
    methods,
    builtins,
    registered,
    g6,
    gl6,
    differences,
  };
  await writeFile('.temp/compat.json', JSON.stringify(report, null, 2) + '\n');
  console.log('API', methods.length, 'checks', Object.keys(g6).length, 'differences', differences.length);
  for (const k of differences) console.log(k, g6[k], gl6[k]);
  // Deliberate contract: focus on a rotated canvas remains centered.
  assert.deepEqual(gl6.focusedAfterRotation, [400, 300]);
  assert.deepEqual(
    differences.filter((k) => k !== 'focusedAfterRotation'),
    [],
  );
} finally {
  await browser.close();
  server.close();
}
