import assert from 'node:assert/strict';
import { launch } from '../scripts/browser.mjs';

// Runs every case through G6 5.1.1 and GL6 in one page and compares node positions.
// Deterministic layouts must match to 1% of the drawing's diagonal. Force and random
// layouts are only checked for finite, distinct positions, because their seeds differ.
// GL6 centres dagre and the indented trees in the canvas, so positions are compared
// relative to each drawing's bounding-box centre.
const intentional = {
  'compact-box radial':
    'GL6 projects radial trees itself, avoiding the in-place projection of @antv/hierarchy',
  'dendrogram radial': 'same as compact-box radial',
  fishbone: 'GL6 has its own fishbone placement with categoryGap and itemGap options',
  'fishbone LR': 'same as fishbone',
};
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 700 } });
page.on('pageerror', (e) => console.error('page error', e.message));
await page.setContent(
  '<div id="a" style="width:640px;height:640px"></div><div id="b" style="width:640px;height:640px"></div>',
);
await page.addScriptTag({ path: 'node_modules/@antv/g6/dist/g6.min.js' });
await page.addScriptTag({ path: 'dist/gl6.min.js' });
await page.addScriptTag({ path: 'tests/fixtures/layout-parity-cases.js' });
const count = await page.evaluate(() => makeCases().length);
const failures = [];
for (let i = 0; i < count; i++) {
  const r = await page.evaluate(async (i) => {
    const c = makeCases()[i];
    const ids = c.data.nodes.map((n) => n.id);
    const out = { name: c.name, stochastic: !!c.stochastic };
    const run = async (Lib, container) => {
      const g = new Lib.Graph({
        container,
        width: 640,
        height: 640,
        animation: false,
        data: JSON.parse(JSON.stringify(c.data)),
        layout: { ...c.layout },
        node: { style: { size: 20 } },
      });
      try {
        await g.render();
        return Object.fromEntries(ids.map((id) => [id, g.getElementPosition(id).slice(0, 2)]));
      } finally {
        g.destroy();
      }
    };
    out.g6 = await run(G6, 'a');
    out.gl6 = await run(GL6, 'b');
    return out;
  }, i);
  const box = (P) => {
    const v = Object.values(P);
    const xs = v.map((p) => p[0]),
      ys = v.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, diag: Math.hypot(x1 - x0, y1 - y0) || 1 };
  };
  const points = Object.values(r.gl6);
  assert.ok(points.flat().every(Number.isFinite), r.name + ': non-finite GL6 position');
  let line;
  if (r.stochastic) {
    assert.equal(new Set(points.map((p) => p.join())).size, points.length, r.name + ': coincident nodes');
    line = 'finite';
  } else {
    const a = box(r.g6),
      b = box(r.gl6);
    let worst = 0;
    for (const id of Object.keys(r.g6))
      worst = Math.max(
        worst,
        Math.hypot(r.g6[id][0] - a.cx - (r.gl6[id][0] - b.cx), r.g6[id][1] - a.cy - (r.gl6[id][1] - b.cy)),
      );
    const share = worst / a.diag;
    line = (share * 100).toFixed(2) + '%';
    if (intentional[r.name]) line += ' (intentional: ' + intentional[r.name] + ')';
    else if (share > 0.01) failures.push(r.name + ' differs from G6 by ' + line);
  }
  console.log(r.name.padEnd(32), line);
}
await browser.close();
assert.deepEqual(failures, []);
console.log('Layout parity: ' + count + ' cases');
