// Phase 0 timing from the design: cost of adding to the canvas and of one expand
// at 1,000, 10,000 and 50,000 elements, measured through the explorer's own store
// and GL6 binding with synthetic data. Run with `npm run bench`.
import { ExplorerStore } from './store/store';
import { CanvasController } from './canvas/controller';
import type { GNode, GRel } from './neo4j/convert';

const node = (i: number): GNode => ({
  id: 'n:' + i,
  eid: String(i),
  labels: [i % 3 ? 'Person' : 'Film'],
  props: { name: 'N' + i },
});
const rel = (i: number, a: number, b: number): GRel => ({
  id: 'r:' + i,
  eid: String(i),
  type: 'LINK',
  source: 'n:' + a,
  target: 'n:' + b,
  props: {},
});

async function measure(elements: number) {
  const host = document.getElementById('c')!;
  host.innerHTML = '';
  const div = document.createElement('div');
  div.style.cssText = 'position:absolute;inset:0';
  host.appendChild(div);
  const store = new ExplorerStore();
  const canvas = new CanvasController(div, store, { onExpand() {}, onContextMenu() {} });
  canvas.autoLayout = false;
  // Roughly one relationship per node, as in a sparse explored subgraph.
  const n = Math.round(elements / 2);
  const nodes = Array.from({ length: n }, (_, i) => node(i));
  const rels = Array.from({ length: elements - n }, (_, i) => rel(i, i % n, (i * 7919 + 1) % n));
  await canvas.idle();
  let t0 = performance.now();
  store.add({ nodes, rels });
  await canvas.idle();
  const initial = performance.now() - t0;

  const anchor = 'n:0';
  const fresh = Array.from({ length: 100 }, (_, i) => node(n + i));
  const freshRels = fresh.map((_, i) => rel(elements + i, 0, n + i));
  t0 = performance.now();
  store.add({ nodes: fresh, rels: freshRels }, { anchor });
  await canvas.idle();
  const expand = performance.now() - t0;
  const expandSync = canvas.lastSyncMs;

  t0 = performance.now();
  store.undo();
  await canvas.idle();
  void (performance.now() - t0);
  const removeSync = canvas.lastSyncMs;

  let layout = NaN;
  if (elements <= 10000) {
    t0 = performance.now();
    await canvas.runLayout('force', false);
    layout = performance.now() - t0;
  }
  const stats = canvas.graph.getStats();
  canvas.destroy();
  return {
    elements,
    nodes: n,
    initialMs: Math.round(initial),
    expand100Ms: Math.round(expandSync),
    expand100WithCameraMs: Math.round(expand),
    remove100Ms: Math.round(removeSync),
    forceLayoutMs: Math.round(layout),
    fullBuilds: stats?.fullBuilds,
  };
}

(async () => {
  const sizes = (new URLSearchParams(location.search).get('sizes') ?? '1000,10000,50000')
    .split(',')
    .map(Number);
  const results = [];
  for (const s of sizes) {
    results.push(await measure(s));
    console.log(JSON.stringify(results.at(-1)));
  }
  (window as unknown as { benchResults: unknown }).benchResults = results;
})();
