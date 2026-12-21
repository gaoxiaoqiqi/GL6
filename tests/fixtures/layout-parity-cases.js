// Cases shared by tests/layout-parity.mjs. Each runs in G6 5.1.1 and in GL6 with the same data and options.
window.makeCases = function () {
  const rng = (
    (s) => () =>
      (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
  )(7);
  // general graph: 3 clusters, 30 nodes
  const gn = [],
    ge = [];
  for (let i = 0; i < 30; i++) gn.push({ id: 'n' + i, data: { cluster: 'c' + (i % 3), value: i % 5 } });
  for (let i = 0; i < 30; i++) {
    const j = (i + 3) % 30;
    ge.push({ id: 'e' + i, source: 'n' + i, target: 'n' + j });
    if (i % 4 === 0) ge.push({ id: 'f' + i, source: 'n' + i, target: 'n' + ((i + 7) % 30) });
  }
  const graph = { nodes: gn, edges: ge };
  // DAG
  const dn = [],
    de = [];
  for (let i = 0; i < 14; i++) dn.push({ id: 'd' + i });
  [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 5],
    [2, 6],
    [3, 7],
    [4, 7],
    [5, 8],
    [6, 8],
    [7, 9],
    [8, 9],
    [9, 10],
    [9, 11],
    [10, 12],
    [11, 13],
    [0, 13],
  ].forEach(([a, b], k) => de.push({ id: 'de' + k, source: 'd' + a, target: 'd' + b }));
  const dag = { nodes: dn, edges: de };
  // tree, depth 3 with branching
  const tn = [{ id: 'root', data: {} }],
    te = [];
  let k = 0;
  for (let a = 0; a < 4; a++) {
    const A = 'a' + a;
    tn.push({ id: A, data: {} });
    te.push({ id: 't' + k++, source: 'root', target: A });
    for (let b = 0; b < (a % 2 ? 3 : 2); b++) {
      const B = A + 'b' + b;
      tn.push({ id: B, data: {} });
      te.push({ id: 't' + k++, source: A, target: B });
      if (b === 0)
        for (let c = 0; c < 2; c++) {
          const C = B + 'c' + c;
          tn.push({ id: C, data: {} });
          te.push({ id: 't' + k++, source: B, target: C });
        }
    }
  }
  for (const e of te) {
    const p = tn.find((n) => n.id === e.source);
    (p.children ||= []).push(e.target);
  }
  for (const n of tn) n.depth = n.id === 'root' ? 0 : (n.id.match(/[abc]\d/g) || []).length;
  const tree = { nodes: tn, edges: te };
  // Uneven tree five levels deep, to exercise every branch of the fishbone placement.
  const fn = [],
    fe = [];
  const grow = (id, depth, parent) => {
    const node = { id, depth, children: [] };
    fn.push(node);
    if (parent) {
      parent.children.push(id);
      fe.push({ id: 'fe' + fe.length, source: parent.id, target: id });
    }
    const n = depth === 0 ? 5 : depth > 3 ? 0 : (id.length * 7 + depth * 3) % 4;
    for (let i = 0; i < n; i++) grow(id + i, depth + 1, node);
  };
  grow('f', 0);
  for (const n of fn) if (!n.children.length) delete n.children;
  const fish = { nodes: fn, edges: fe };
  const sideFn = (d) => (d.id.startsWith('a0') || d.id.startsWith('a1') ? 'left' : 'right');
  const C = [];
  const add = (name, data, layout, opts = {}) => C.push({ name, data, layout, ...opts });
  add('grid', graph, { type: 'grid' });
  add('grid cols=5 sortBy', graph, { type: 'grid', cols: 5, sortBy: 'id' });
  add('circular', graph, { type: 'circular' });
  add('circular ordering=degree', graph, { type: 'circular', ordering: 'degree' });
  add('circular spiral', graph, { type: 'circular', startRadius: 30, endRadius: 200 });
  add('circular divisions', graph, {
    type: 'circular',
    divisions: 5,
    radius: 200,
    startAngle: Math.PI / 4,
    endAngle: Math.PI,
  });
  add('concentric', graph, { type: 'concentric', sortBy: 'degree' });
  add('concentric maxLevelDiff', graph, {
    type: 'concentric',
    maxLevelDiff: 0.5,
    sortBy: 'degree',
    preventOverlap: true,
  });
  add('radial', graph, { type: 'radial', unitRadius: 80, focusNode: 'n0' });
  add('radial strict preventOverlap', graph, {
    type: 'radial',
    unitRadius: 80,
    focusNode: 'n0',
    preventOverlap: true,
    strictRadial: true,
    nodeSize: 32,
    maxPreventOverlapIteration: 100,
  });
  add('radial sortBy cluster', graph, {
    type: 'radial',
    unitRadius: 90,
    focusNode: 'n0',
    sortBy: 'cluster',
    sortStrength: 50,
    preventOverlap: true,
    nodeSize: 20,
  });
  add('mds', graph, { type: 'mds', linkDistance: 100 });
  add('dagre TB', dag, { type: 'dagre', ranksep: 40, nodesep: 20 });
  add('dagre LR', dag, { type: 'dagre', rankdir: 'LR', ranksep: 40, nodesep: 20 });
  add('antv-dagre', dag, { type: 'antv-dagre', ranksep: 40, nodesep: 20 });
  add('antv-dagre LR align UL', dag, {
    type: 'antv-dagre',
    rankdir: 'LR',
    align: 'UL',
    ranksep: 40,
    nodesep: 20,
  });
  add('compact-box LR', tree, {
    type: 'compact-box',
    direction: 'LR',
    getHGap: () => 30,
    getVGap: () => 10,
    getWidth: () => 20,
    getHeight: () => 20,
  });
  add('compact-box TB', tree, {
    type: 'compact-box',
    direction: 'TB',
    getHGap: () => 10,
    getVGap: () => 30,
    getWidth: () => 20,
    getHeight: () => 20,
  });
  add('compact-box H', tree, {
    type: 'compact-box',
    direction: 'H',
    getHGap: () => 30,
    getVGap: () => 10,
    getWidth: () => 20,
    getHeight: () => 20,
  });
  add('compact-box radial', tree, {
    type: 'compact-box',
    direction: 'RL',
    radial: true,
    getHGap: () => 30,
    getVGap: () => 10,
    getWidth: () => 20,
    getHeight: () => 20,
  });
  add('dendrogram LR', tree, { type: 'dendrogram', direction: 'LR', nodeSep: 30, rankSep: 80 });
  add('dendrogram TB', tree, { type: 'dendrogram', direction: 'TB', nodeSep: 30, rankSep: 80 });
  add('dendrogram radial', tree, { type: 'dendrogram', radial: true, nodeSep: 30, rankSep: 80 });
  add('mindmap H', tree, {
    type: 'mindmap',
    direction: 'H',
    getHGap: () => 40,
    getVGap: () => 10,
    getWidth: () => 20,
    getHeight: () => 20,
  });
  add('mindmap getSide', tree, {
    type: 'mindmap',
    direction: 'H',
    getSide: sideFn,
    getHGap: () => 40,
    getVGap: () => 10,
    getWidth: () => 20,
    getHeight: () => 20,
  });
  add('indented LR', tree, {
    type: 'indented',
    direction: 'LR',
    indent: 40,
    getHeight: () => 16,
    getWidth: () => 20,
    getVGap: () => 10,
  });
  add('indented H', tree, {
    type: 'indented',
    direction: 'H',
    indent: 40,
    getHeight: () => 16,
    getWidth: () => 20,
    getVGap: () => 10,
  });
  add('indented getSide', tree, {
    type: 'indented',
    direction: 'H',
    getSide: sideFn,
    indent: 40,
    getHeight: () => 16,
    getWidth: () => 20,
    getVGap: () => 10,
  });
  add('indented dropCap=false', tree, {
    type: 'indented',
    direction: 'LR',
    dropCap: false,
    indent: 40,
    getHeight: () => 16,
    getWidth: () => 20,
    getVGap: () => 10,
  });
  const chain = {
    nodes: Array.from({ length: 17 }, (_, i) => ({ id: 's' + ((i * 7) % 17) })),
    edges: Array.from({ length: 16 }, (_, i) => ({ id: 'se' + i, source: 's' + i, target: 's' + (i + 1) })),
  };
  add('snake', chain, { type: 'snake' });
  add('snake gutter', chain, { type: 'snake', cols: 4, colGap: 40, rowGap: 60 });
  add('snake clockwise=false', chain, { type: 'snake', cols: 4, clockwise: false, padding: 20 });
  const fishOpts = { absolute: true, edgeType: 'polyline' };
  add('fishbone', tree, { type: 'fishbone', hGap: 40, vGap: 40 }, fishOpts);
  add('fishbone LR', tree, { type: 'fishbone', direction: 'LR', hGap: 40, vGap: 40 }, fishOpts);
  add('fishbone default gaps', tree, { type: 'fishbone' }, fishOpts);
  add('fishbone deep', fish, { type: 'fishbone', hGap: 30, vGap: 24 }, fishOpts);
  add('fishbone deep LR', fish, { type: 'fishbone', direction: 'LR' }, fishOpts);
  add(
    'fishbone getRibSep',
    fish,
    { type: 'fishbone', hGap: 30, vGap: 24, getRibSep: (d) => (d.depth === 1 ? 90 : 20) },
    fishOpts,
  );
  add('fishbone nodeSize', tree, { type: 'fishbone', nodeSize: [60, 30] }, fishOpts);
  add('random', graph, { type: 'random' }, { stochastic: true });
  add(
    'force',
    graph,
    { type: 'force', linkDistance: 80, preventOverlap: true, nodeSize: 24 },
    { stochastic: true },
  );
  add(
    'force clustering',
    graph,
    {
      type: 'force',
      clustering: true,
      nodeClusterBy: 'cluster',
      clusterNodeStrength: 70,
      linkDistance: 60,
      preventOverlap: true,
      nodeSize: 24,
    },
    { stochastic: true },
  );
  add(
    'd3-force collide',
    graph,
    { type: 'd3-force', link: { distance: 80 }, collide: { radius: 16 } },
    { stochastic: true },
  );
  add('force-atlas2', graph, { type: 'force-atlas2', preventOverlap: true, kr: 20 }, { stochastic: true });
  add('fruchterman', graph, { type: 'fruchterman', gravity: 5, speed: 5 }, { stochastic: true });
  add(
    'fruchterman clustering',
    graph,
    {
      type: 'fruchterman',
      gravity: 10,
      speed: 5,
      clustering: true,
      nodeClusterBy: 'cluster',
      clusterGravity: 16,
    },
    { stochastic: true },
  );
  add('radial sortBy data.cluster', graph, {
    type: 'radial',
    unitRadius: 90,
    focusNode: 'n0',
    sortBy: 'data.cluster',
    sortStrength: 50,
    preventOverlap: true,
    nodeSize: 20,
  });
  add(
    'force nodeClusterBy expr',
    graph,
    {
      type: 'force',
      clustering: true,
      nodeClusterBy: 'node.data.cluster',
      clusterNodeStrength: 70,
      linkDistance: 60,
      preventOverlap: true,
      nodeSize: 24,
    },
    { stochastic: true, cluster: true },
  );
  add(
    'fruchterman clusterBy expr',
    graph,
    {
      type: 'fruchterman',
      gravity: 10,
      speed: 5,
      clustering: true,
      nodeClusterBy: 'node.data.cluster',
      clusterGravity: 16,
    },
    { stochastic: true, cluster: true },
  );
  add(
    'force nodeStrength fn',
    graph,
    { type: 'force', nodeStrength: (d) => (d.data.value + 1) * 200, linkDistance: 60 },
    { stochastic: true },
  );
  // combos
  const cn = graph.nodes.slice(0, 12).map((n, i) => ({ id: n.id, combo: 'k' + (i % 3), data: {} }));
  const ce = graph.edges.filter((e) => +e.source.slice(1) < 12 && +e.target.slice(1) < 12);
  add(
    'combo-combined',
    { nodes: cn, edges: ce, combos: [{ id: 'k0' }, { id: 'k1' }, { id: 'k2' }] },
    { type: 'combo-combined', comboPadding: 10 },
    { stochastic: true },
  );
  return C;
};
