// End-to-end test against a real Neo4j 5.x loaded with tests/fixtures/sample.cypher
// (`npm run seed`). Starts Vite, drives the app in Chromium and checks each flow
// of the design: connect, search, expand, supernode slices, collapse, undo,
// paths, Cypher, on-canvas analysis and saved views.
//
//   NEO4J_URI=bolt://127.0.0.1:7687 NEO4J_USER=neo4j NEO4J_PASSWORD=secret npm run test:e2e
//
// Set CHROMIUM_PATH to use a specific Chromium build, HEADED=1 to watch.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const uri = process.env.NEO4J_URI ?? 'bolt://127.0.0.1:7687';
const user = process.env.NEO4J_USER ?? 'neo4j';
const password = process.env.NEO4J_PASSWORD ?? 'neo4j';
const root = fileURLToPath(new URL('..', import.meta.url));

const server = await createServer({ root, logLevel: 'warn', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  headless: process.env.HEADED !== '1',
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const tmp = await mkdtemp(join(tmpdir(), 'explorer-e2e-'));
const errors = [];
let passed = 0;

async function step(name, fn) {
  const t0 = Date.now();
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name} (${Date.now() - t0} ms)`);
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on(
    'console',
    (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()),
  );

  const text = (sel) => page.textContent(sel);
  const settle = async () => {
    await page.waitForFunction(() => !document.querySelector('.spinner'));
    await page.evaluate(() => window.__explorer.canvas.idle());
    await page.waitForTimeout(100);
    await page.evaluate(() => window.__explorer.canvas.idle());
  };
  const state = () =>
    page.evaluate(() => {
      const { store } = window.__explorer;
      return {
        nodes: [...store.nodes.values()].map((n) => store.caption(n)).sort(),
        rels: store.rels.size,
      };
    });
  const idOf = (caption) =>
    page.evaluate((c) => {
      const { store } = window.__explorer;
      return [...store.nodes.values()].find((n) => store.caption(n) === c)?.id;
    }, caption);
  const screenPos = (id) =>
    page.evaluate((id) => {
      const { canvas } = window.__explorer;
      const [x, y] = canvas.graph.getViewportByCanvas(canvas.graph.getElementPosition(id));
      const r = document.querySelector('[data-testid=canvas]').getBoundingClientRect();
      return { x: r.left + x, y: r.top + y };
    }, id);
  const select = (ids) => page.evaluate((ids) => window.__explorer.store.select(ids), ids);
  const cypher = async (q) => {
    await page.click('[data-testid=cypher-tab]');
    await page.fill('[data-testid=cypher-input]', q);
    await page.click('[data-testid=cypher-run]');
    await settle();
  };

  await step('connects and discovers the schema', async () => {
    await page.goto(`${origin}?uri=${encodeURIComponent(uri)}&user=${encodeURIComponent(user)}`);
    await page.fill('input[name=password]', password);
    await page.click('button[type=submit]');
    await page.waitForSelector('[data-testid=schema-graph]', { timeout: 20000 });
    const schema = await page.innerText('.schema-panel');
    for (const s of ['Person', 'Film', 'Station', 'Stop', 'ACTED_IN', 'DIRECTED', 'FOLLOWS', 'LINKS', '450'])
      assert.ok(schema.includes(s), s);
    assert.match(await text('[data-testid=status]'), /Connected to Neo4j 5\./);
    const stored = await page.evaluate(() => localStorage.getItem('gl6-explorer.recent'));
    assert.ok(stored.includes(uri), 'recent URI kept');
    assert.ok(
      !/password/i.test(stored) && (password.length < 4 || !stored.includes(password)),
      'password not stored',
    );
  });

  await step('search finds a node and adds it to the canvas', async () => {
    await page.fill('[data-testid=global-search]', 'hana');
    await page.waitForSelector('[data-testid=search-hits] button');
    assert.deepEqual(
      await page.$$eval('[data-testid=search-hits] .caption', (els) => els.map((e) => e.textContent)),
      ['Hana Sato'],
    );
    await page.click('[data-testid=search-hits] button');
    await settle();
    assert.deepEqual((await state()).nodes, ['Hana Sato']);
    await page.waitForSelector('[data-testid=degree-total]');
    assert.match(await text('[data-testid=degree-total]'), /^2 relationships in the database, 0 on canvas/);
  });

  await step('expand loads neighbors and keeps existing positions', async () => {
    const hana = await idOf('Hana Sato');
    const before = await page.evaluate((id) => window.__explorer.canvas.positions()[id], hana);
    await page.click('[data-testid=expand-all]');
    await settle();
    assert.deepEqual(await state(), { nodes: ['Eli Brandt', 'Hana Sato', 'Paper Moon Harbor'], rels: 2 });
    const after = await page.evaluate((id) => window.__explorer.canvas.positions()[id], hana);
    assert.deepEqual(after, before);
  });

  await step('double-click expands a node on the canvas', async () => {
    const film = await idOf('Paper Moon Harbor');
    const { x, y } = await screenPos(film);
    await page.mouse.dblclick(x, y);
    await settle();
    const s = await state();
    assert.deepEqual(s.nodes, ['Ben Okafor', 'Eli Brandt', 'Gus Halloran', 'Hana Sato', 'Paper Moon Harbor']);
    assert.equal(s.rels, 4);
    const stats = await page.evaluate(() => window.__explorer.canvas.graph.getStats());
    assert.equal(stats.nodes, 5);
  });

  await step('collapse removes what the expand brought in, undo restores it', async () => {
    const film = await idOf('Paper Moon Harbor');
    await page.evaluate((id) => window.__explorer.store.collapse(id), film);
    await settle();
    assert.deepEqual((await state()).nodes, ['Eli Brandt', 'Hana Sato', 'Paper Moon Harbor']);
    await page.click('[data-testid=undo]');
    await settle();
    assert.equal((await state()).nodes.length, 5);
    await page.click('[data-testid=redo]');
    await settle();
    assert.equal((await state()).nodes.length, 3);
  });

  await step('relationships to nodes already on canvas appear after an add', async () => {
    // Ada follows Dev; both direct or act in Northern Lights. Adding all three closes the triangle.
    await cypher("MATCH (p:Person) WHERE p.name IN ['Ada Lindqvist', 'Dev Raman'] RETURN p");
    await cypher("MATCH (f:Film {title: 'Northern Lights'}) RETURN f");
    const rels = await page.evaluate(() => {
      const { store } = window.__explorer;
      return [...store.rels.values()].map((r) => r.type).sort();
    });
    assert.deepEqual(rels, ['ACTED_IN', 'ACTED_IN', 'DIRECTED', 'FOLLOWS', 'FOLLOWS']);
  });

  await step('shortest paths come from the whole database', async () => {
    await select([await idOf('Ada Lindqvist'), await idOf('Hana Sato')]);
    await page.click('[data-testid=tab-analyze]');
    await page.click('[data-testid=find-paths]');
    await settle();
    assert.match(
      await text('[data-testid=scope-banner]'),
      /2 shortest path\(s\) of 4 hops, found in the whole database/,
    );
    const rows = await page.$$eval('.results tbody tr', (rs) =>
      rs.map((r) => [...r.cells].map((c) => c.textContent)),
    );
    assert.deepEqual(rows.map((r) => r[2]).sort(), [
      'Ada Lindqvist → Dev Raman → Glass Orchard → Eli Brandt → Hana Sato',
      'Ada Lindqvist → Northern Lights → Ben Okafor → Paper Moon Harbor → Hana Sato',
    ]);
  });

  await step('common neighbors', async () => {
    await select([await idOf('Ben Okafor'), await idOf('Ada Lindqvist')]);
    await page.click('[data-testid=common-neighbors]');
    await settle();
    assert.match(
      await text('[data-testid=scope-banner]'),
      /^Common neighbors · 1 nodes linked to all 2 selected nodes/,
    );
    assert.deepEqual(await page.$$eval('.results tbody td:first-child', (c) => c.map((x) => x.textContent)), [
      'Northern Lights',
    ]);
  });

  await step('on-canvas analysis states its scope', async () => {
    const n = (await state()).nodes.length;
    await page.click('[data-testid=algo-betweenness]');
    await settle();
    assert.equal(
      await text('[data-testid=scope-banner]'),
      `Betweenness · Betweenness over the ${n} nodes on canvas`,
    );
    const top = await page.$$eval('.results tbody tr', (rs) =>
      rs.slice(0, 1).map((r) => r.cells[1].textContent),
    );
    assert.ok(top[0].length > 0);
    await page.click('[data-testid=algo-louvain]');
    await settle();
    assert.match(await text('[data-testid=scope-banner]'), /^Louvain · Louvain over the/);
  });

  await step('the console runs reads and refuses writes', async () => {
    await cypher(
      "MATCH (f:Film {title: 'Glass Orchard'}) RETURN f.title AS title, f.premiered AS premiered, f.location AS location",
    );
    const row = await page.$$eval('.results tbody tr:first-child td', (c) => c.map((x) => x.textContent));
    assert.equal(row[0], 'Glass Orchard');
    assert.equal(row[1], '2010-06-04');
    assert.match(row[2], /"srid":4326/);
    await cypher("CREATE (:Intruder {name: 'x'}) RETURN 1");
    assert.match(await text('[data-testid=status]'), /read-only/);
    await cypher('MATCH (n:Intruder) RETURN count(n) AS c');
    assert.equal(await page.textContent('.results tbody td'), '0');
  });

  await step('a supernode is never expanded in full by a double-click', async () => {
    await page.evaluate(() => window.__explorer.store.clear());
    await page.click('[data-testid=tab-schema]');
    await page.click('[data-testid=sample-Station]');
    await settle();
    const hub = await idOf('Central Station');
    // A sample brings a few neighbors of each node, so it shows connections.
    const sampled = await state();
    assert.deepEqual([sampled.nodes.length, sampled.rels], [7, 6]);
    await page.evaluate(
      (hub) =>
        window.__explorer.store.remove([...window.__explorer.store.nodes.keys()].filter((id) => id !== hub)),
      hub,
    );
    await settle();
    const { x, y } = await screenPos(hub);
    await page.mouse.dblclick(x, y);
    await settle();
    assert.match(
      await text('[data-testid=status]'),
      /This node has 450 relationships, more than the 100-neighbor limit/,
    );
    assert.equal((await state()).nodes.length, 1);
    await page.waitForSelector('.degrees button');
    assert.equal((await text('.degrees button')).trim(), '→ 450');
    await page.click('.degrees button');
    await settle();
    await page.click('.degrees button');
    await settle();
    assert.deepEqual(await state().then((s) => [s.nodes.length, s.rels]), [201, 200]);
    assert.equal(await page.evaluate((id) => window.__explorer.store.hiddenNeighbors(id), hub), 250);
  });

  await step('side and bottom panels float over the canvas and collapse', async () => {
    const canvasBox = await page.locator('[data-testid=canvas]').boundingBox();
    assert.deepEqual([canvasBox.width, canvasBox.height], [1440, 900], 'canvas fills the window');
    await page.click('[data-testid=results-tab]');
    assert.ok(await page.isVisible('.results'), 'drawer open');
    const open = await page.evaluate(() => window.__explorer.canvas.insets);
    assert.ok(
      open[1] > 300 && open[3] > 250 && open[2] > 200,
      'panels reported as covering the canvas: ' + open,
    );
    await page.click('[data-testid=left-toggle]');
    await page.click('[data-testid=right-toggle]');
    await page.click('[data-testid=drawer-toggle]');
    assert.equal(await page.isVisible('[data-testid=left-panel]'), false);
    assert.equal(await page.isVisible('[data-testid=right-panel]'), false);
    assert.equal(await page.isVisible('.results'), false);
    const closed = await page.evaluate(() => window.__explorer.canvas.insets);
    assert.ok(
      closed[1] === 0 && closed[3] < 120 && closed[2] < 60,
      'collapsed panels free the canvas: ' + closed,
    );
    // The collapsed rail opens straight onto a tab; keyboard shortcuts toggle too.
    await page.click('[data-testid=tab-analyze]');
    assert.ok(await page.isVisible('[data-testid=algo-pagerank]'));
    await page.click('[data-testid=right-toggle]');
    assert.ok(await page.isVisible('[data-testid=right-panel]'));
    await page.locator('[data-testid=canvas]').click({ position: { x: 700, y: 450 } });
    await page.keyboard.press('[');
    assert.equal(await page.isVisible('[data-testid=left-panel]'), false);
    await page.keyboard.press('[');
    assert.ok(await page.isVisible('[data-testid=left-panel]'));
  });

  await step('a saved view reloads the same picture', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.selectOption('[data-testid=export]', 'save'),
    ]);
    const file = join(tmp, 'view.json');
    await download.saveAs(file);
    const before = await page.evaluate(() => window.__explorer.canvas.positions());
    await page.reload();
    await page.fill('input[name=password]', password);
    await page.click('button[type=submit]');
    await page.waitForSelector('[data-testid=schema-graph]');
    await page.setInputFiles('[data-testid=view-file]', file);
    await settle();
    assert.deepEqual(await state().then((s) => [s.nodes.length, s.rels]), [201, 200]);
    const after = await page.evaluate(() => window.__explorer.canvas.positions());
    for (const [id, p] of Object.entries(before)) {
      const q = after[id];
      assert.ok(q && Math.abs(q[0] - p[0]) < 0.01 && Math.abs(q[1] - p[1]) < 0.01, `${id}: ${q} vs ${p}`);
    }
  });

  await step('exports PNG, JSON and CSV', async () => {
    for (const kind of ['png', 'json', 'csv']) {
      const [d] = await Promise.all([
        page.waitForEvent('download'),
        page.selectOption('[data-testid=export]', kind),
      ]);
      const out = join(tmp, d.suggestedFilename());
      await d.saveAs(out);
    }
  });

  await step('the whole graph loads when it fits on the canvas', async () => {
    await page.click('[data-testid=tab-schema]');
    await page.click('[data-testid=whole-graph]');
    await settle();
    const st = await state();
    assert.equal(st.nodes.length, 464);
    assert.match(
      await text('[data-testid=status]'),
      new RegExp(`Showing all 464 nodes and ${st.rels} relationships`),
    );
    assert.ok(st.rels >= 450, 'relationships loaded: ' + st.rels);
  });

  await writeFile(join(tmp, 'done'), '');
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`\n${passed} passed`);
} catch (e) {
  console.error(e);
  if (errors.length) console.error('page errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
