import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { serve } from '../scripts/serve.mjs';
import { launch } from '../scripts/browser.mjs';
const browser = await launch();
const server = await serve();
const output = process.env.OUT || '.temp/layouts';
await mkdir(output, { recursive: true });
const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
const runs = Number(process.env.RUNS || 1);
const size = Number(process.env.N || 127);
try {
  await p.goto(server.origin + '/tests/');
  await p.evaluate((n) => {
    const nodes = [],
      edges = [];
    for (let i = 0; i < n; i++) {
      const children = [2 * i + 1, 2 * i + 2].filter((id) => id < n).map(String);
      nodes.push({
        id: String(i),
        children,
        style: { size: 16, x: 60 + (i % 13) * 142, y: 60 + Math.floor(i / 13) * 110 },
      });
      for (const child of children) edges.push({ id: 'e' + child, source: String(i), target: child });
    }
    window.data = { nodes, edges };
    window.graph = new GL6.Graph({ container: 'graph', width: 1920, height: 1080, data, animation: false });
    window.long = [];
    if (PerformanceObserver.supportedEntryTypes.includes('longtask'))
      new PerformanceObserver((list) =>
        long.push(...list.getEntries().map((e) => [e.startTime, e.duration])),
      ).observe({ type: 'longtask' });
    return graph.render();
  }, size);
  const types = await p.evaluate(() => GL6.builtins.layout);
  const results = [];
  for (let run = 0; run < runs; run++) {
    for (const type of types) {
      const record = await p.evaluate(async (type) => {
        const input = structuredClone(data);
        if (type === 'combo-combined') {
          input.combos = Array.from({ length: 7 }, (_, i) => ({ id: 'g' + i }));
          input.nodes.forEach((n, i) => (n.combo = 'g' + (i % 7)));
        }
        graph.setData(input);
        await graph.draw();
        const start = performance.now();
        let first,
          worker,
          ticks = 0;
        graph.once('beforestagelayout', (e) => (worker = e.data.worker));
        const config = {
          type,
          seed: 42,
          iterations: 100,
          nodeSpacing: 12,
          ranksep: 48,
          nodesep: 28,
          preventOverlap: true,
          direction: 'LR',
          onTick: () => {
            first ??= performance.now();
            ticks++;
          },
        };
        await graph.layout(config);
        const end = performance.now();
        const times = graph.getNodeData().map((n) => graph.getElementPosition(n.id));
        let overlap = 0;
        const displacement = [];
        for (let i = 0; i < times.length; i++) {
          const [x, y] = times[i],
            pos = input.nodes[i].style;
          displacement.push(Math.hypot(pos.x - x, pos.y - y));
          for (let j = 0; j < i; j++)
            if (Math.hypot(x - times[j][0], y - times[j][1]) < 16 - 0.001) overlap++;
        }
        const groups = (input.combos || []).map((g) => graph.getElementRenderBounds(g.id));
        let comboOverlap = 0,
          outside = 0;
        for (let i = 0; i < groups.length; i++) {
          const a = groups[i];
          for (let j = 0; j < i; j++) {
            const b = groups[j];
            if (a.maxX > b.minX && b.maxX > a.minX && a.maxY > b.minY && b.maxY > a.minY) comboOverlap++;
          }
        }
        if (groups.length)
          input.nodes.forEach((node, i) => {
            const b = graph.getElementRenderBounds(node.id),
              a = groups[i % groups.length];
            if (b.minX < a.minX || b.maxX > a.maxX || b.minY < a.minY || b.maxY > a.maxY) outside++;
          });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const blocked = long.filter(([s]) => s >= start && s <= end);
        return {
          type,
          worker,
          firstMs: (first ?? end) - start,
          totalMs: end - start,
          ticks,
          overlap,
          ...(groups.length ? { groups: groups.length, comboOverlap, outside } : {}),
          distinct: new Set(times.map((p) => p.map((n) => n.toFixed(4)).join(','))).size,
          medianMovement: displacement.sort((a, b) => a - b)[Math.floor(times.length / 2)],
          finite: times.flat().every(Number.isFinite),
          longTasks: blocked.length,
          maxLongTask: Math.max(0, ...blocked.map((x) => x[1])),
        };
      }, type);
      results.push({ ...record, run });
      console.log(
        type,
        run,
        record.distinct,
        record.overlap,
        Math.round(record.firstMs),
        Math.round(record.totalMs),
        record.ticks,
        record.longTasks,
      );
    }
  }
  const cancellation = await p.evaluate(async () => {
    graph.setData(data);
    await graph.draw();
    const task = graph.layout({ type: 'force', iterations: 50000, enableWorker: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const start = performance.now();
    graph.stopLayout();
    await task;
    const ms = performance.now() - start;
    graph.updateNodeData([{ id: '0', style: { x: -7, y: 81 } }]);
    await graph.draw();
    await new Promise((r) => setTimeout(r, 100));
    const position = graph.getElementPosition('0');
    graph.destroy();
    return { ms, position };
  });
  const report = {
    browser: browser.version(),
    date: new Date().toISOString(),
    runs,
    size,
    results,
    errors,
    cancellation,
  };
  await writeFile(output + '/results.json', JSON.stringify(report, null, 2) + '\n');
  assert.deepEqual(errors, []);
  assert.deepEqual(cancellation.position, [-7, 81]);
  assert.ok(results.every((r) => r.finite && r.worker && r.distinct === size && r.overlap === 0));
  if (size === 127)
    assert.ok(
      results.every((r) => r.medianMovement > 0.001),
      'A layout left the fixture in its original grid',
    );
  assert.ok(
    results
      .filter((r) => r.type === 'combo-combined')
      .every((r) => r.groups === 7 && r.comboOverlap === 0 && r.outside === 0),
    'Combo bounds intersect or exclude a child',
  );
} finally {
  await browser.close();
  server.close();
}
