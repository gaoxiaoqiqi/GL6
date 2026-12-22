// Both functions are serialized into the page under test.
export function denseData(n, m) {
  let seed = 7;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const nodes = [],
    edges = [];
  for (let i = 0; i < n; i++)
    nodes.push({
      id: 'n' + i,
      data: { kind: i % 5, time: i },
      style: { x: random() * 4000, y: random() * 3000 },
    });
  for (let i = 1; i <= m; i++) {
    // The first edges form a tree with hubs, the rest are uniformly random.
    const tree = i < n;
    const source = Math.floor(random() * (tree ? Math.min(i, 60 + i / 8) : n));
    const target = tree ? i : Math.floor(random() * n);
    edges.push({
      id: 'e' + i,
      source: 'n' + source,
      target: 'n' + target,
      data: { time: tree ? i : Math.floor(random() * n) },
    });
  }
  return { nodes, edges };
}
export function install() {
  const colors = ['#3366cc', '#cc6633', '#33aa66', '#888888', '#aa33cc'];
  const icons = colors.map(
    (c) =>
      'data:image/svg+xml,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8" fill="${c}"/></svg>`,
      ),
  );
  let cursor = 0;
  const frame = () => new Promise((ok) => requestAnimationFrame(ok));
  const options = (data) => ({
    container: 'graph',
    width: 1280,
    height: 800,
    data,
    background: '#ffffff',
    animation: false,
    zoomRange: [0.03, 5],
    node: {
      type: 'circle',
      style: {
        size: 34,
        fill: (d) => (cursor >= d.data.time + 200 ? '#dde8ff' : '#ffffff'),
        stroke: (d) => colors[d.data.kind],
        lineWidth: 1.6,
        iconSrc: (d) => icons[d.data.kind],
        iconWidth: 18,
        iconHeight: 18,
        labelText: (d) => 'entity ' + d.id,
        labelFontSize: 11,
        labelMaxWidth: 150,
        labelBackground: true,
      },
    },
    edge: {
      type: 'line',
      style: {
        stroke: '#9999aa',
        lineWidth: 1.2,
        endArrow: true,
        endArrowType: 'vee',
        endArrowSize: 7,
        labelText: (d) => ['owns', 'uses', 'links to'][d.data.time % 3],
        labelFontSize: 9,
        labelAutoRotate: true,
        labelBackground: true,
      },
    },
    transforms: [{ type: 'process-parallel-edges', distance: 18 }],
    behaviors: ['drag-canvas', 'zoom-canvas', 'auto-adapt-label'],
  });
  async function measure(count, action) {
    const list = [];
    for (let i = 0; i < count; i++) {
      await frame();
      const start = performance.now();
      await action(i);
      list.push(performance.now() - start);
    }
    // The first call after switching operations pays for caches of the previous one.
    return list.slice(1);
  }
  const median = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];
  window.dense = {
    async interactions(n, count) {
      const data = denseData(n, Math.round((n * 5) / 3));
      const g = (window.graph = new GL6.Graph(options(data)));
      await g.render();
      await g.whenReady();
      await g.fitView();
      const counts = {};
      const inspect = () => {
        const s = g.getStats();
        // Call this only while the whole graph is in view: icons outside it are culled, not lost.
        // Sprites on the pages are icons plus labels, in every build measured so far.
        const drawn = g.scene.pages.reduce(
          (sum, p) => sum + (p.sprites?.count ?? p.icons.count + p.labels.count),
          0,
        );
        const icons = Math.max(0, n - (drawn - s.labels));
        const now = {
          droppedIcons: icons,
          droppedLabels: s.droppedSprites - icons,
          labels: s.labels,
          textureMiB: Math.round(s.textureBytes / 1048576),
        };
        for (const k in now) counts[k] = Math.max(counts[k] ?? 0, now[k]);
      };
      inspect();
      const times = {};
      times.pan = await measure(count, (i) => g.translateBy([i % 6 < 3 ? 7 : -7, i % 4 < 2 ? 4 : -4]));
      await g.fitView();
      inspect();
      const at = data.nodes[9].style;
      const drag = (i) => {
        g.updateNodeData([{ id: 'n9', style: { x: at.x + i * 4, y: at.y } }]);
        return g.draw();
      };
      times.drag = await measure(count, drag);
      times.select = await measure(count, (i) =>
        g.setElementState({ ['n' + i]: ['selected'], ['n' + (i - 1 < 0 ? n - 1 : i - 1)]: [] }, false),
      );
      times.moveAll = await measure(count, (i) => {
        g.updateNodeData(
          data.nodes.map(({ id, style: { x, y } }, k) => ({
            id,
            style: { x: x + i * (k % 2 ? 3 : -3), y: y + i * 2 },
          })),
        );
        return g.draw();
      });
      await g.setFilter('time', (d) => d.data.time <= cursor);
      times.playback = await measure(count, (i) => {
        cursor = ((i + 1) * n) / count;
        return g.refresh();
      });
      cursor = 0;
      await g.setFilter('time');
      await g.fitView();
      inspect();
      g.addData({ combos: [{ id: 'group' }] });
      g.updateNodeData(['n1', 'n2', 'n9'].map((id) => ({ id, combo: 'group' })));
      await g.draw();
      times.dragWithCombo = await measure(count, drag);
      times.panZoomedIn =
        (await g.zoomTo(1), await measure(count, (i) => g.translateBy([i % 20 < 10 ? 25 : -25, 12])));
      g.destroy();
      return {
        times,
        counts,
        summary: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, +median(v).toFixed(1)])),
      };
    },
    async layouts() {
      const configs = {
        dagre: { type: 'dagre', rankdir: 'TB', nodesep: 24, ranksep: 90, controlPoints: false },
        dagreLR: { type: 'dagre', rankdir: 'LR', nodesep: 24, ranksep: 100, controlPoints: false },
        radial: {
          type: 'radial',
          focusNode: 'n0',
          unitRadius: 160,
          preventOverlap: true,
          nodeSize: 34,
          nodeSpacing: 14,
        },
        force: {
          type: 'force',
          iterations: 300,
          linkDistance: 120,
          nodeSpacing: 22,
          preventOverlap: true,
          seed: 7,
        },
        circular: { type: 'circular' },
      };
      const ms = {},
        positions = {};
      for (const [name, config] of Object.entries(configs)) {
        const g = new GL6.Graph(options(denseData(600, 900)));
        await g.render();
        const start = performance.now();
        await g.layout(config);
        ms[name] = Math.round(performance.now() - start);
        positions[name] = JSON.stringify(g.getNodeData().map((d) => [d.style.x, d.style.y]));
        g.destroy();
      }
      return { ms, positions };
    },
  };
}
