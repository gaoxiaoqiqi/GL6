import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';

export async function exercisePlayground(page, test) {
  const wait = (fn) => page.waitForFunction(fn, undefined, { timeout: 7000 });
  const get = (fn) => page.evaluate(fn);
  const click = (sel) => page.locator(sel).click();
  const contents = () => get(() => graph.getData());
  const json = (payload) =>
    page.locator('#source').fill(typeof payload === 'string' ? payload : JSON.stringify(payload));
  const desktop = { width: 1440, height: 900 };
  const sample = {
    nodes: [
      { id: 'a', data: { name: '入口', custom: 42 }, style: { x: 180, y: 200 } },
      { id: 'b', style: { x: 560, y: 200 } },
    ],
    edges: [{ source: 'a', target: 'b' }],
  };
  async function download(selector) {
    const [file] = await Promise.all([page.waitForEvent('download'), click(selector)]);
    return readFile(await file.path());
  }
  await test('JSON playground rejects invalid data and leaves the current scene unchanged', async () => {
    await page.setViewportSize(desktop);
    await page.goto(pathToFileURL('examples/index.html').href);
    await click('a[href="playground.html"]');
    await wait(() => window.playgroundReady);
    const original = await contents();
    assert.equal(original.nodes.length, 7);
    assert.equal(original.edges.length, 7);
    for (const [data, expected] of [
      ['{', /./],
      [{ nodes: [{ id: 'dup' }, { id: 'dup' }] }, /Duplicate/],
      [{ edges: [{ source: 'x', target: 'y' }] }, /endpoint/],
      [{ nodes: [{ id: 'x', type: 'custom-missing' }] }, /Unknown node/],
      [{ nodes: [{ id: 'x', style: { iconSrc: 'https://example.invalid/icon.png' } }] }, /外部图片/],
    ]) {
      await json(data);
      await click('#apply');
      await wait(
        () =>
          document.getElementById('message').dataset.error === 'true' &&
          !document.getElementById('message').hidden,
      );
      assert.match(await page.locator('#message').innerText(), expected);
      assert.deepEqual(await contents(), original);
      assert.ok(await get(() => !graph.getPluginInstance('history').canUndo()));
    }
    await json(sample);
    await click('#format');
    assert.deepEqual(JSON.parse(await page.locator('#source').inputValue()), sample);
    await page.locator('#source').press('Control+Enter');
    await wait(() => graph.getStats().nodes === 2 && document.getElementById('busy').hidden);
    assert.ok(await get(() => graph.hasEdge('a-b')));
    await click('#undo');
    await wait(() => graph.getStats().nodes === 7);
    await click('#redo');
    await wait(() => graph.getStats().nodes === 2);
  });
  await test('playground editor, JSON round trip and PNG export', async () => {
    await click('#fit');
    const point = (id) => page.evaluate((id) => graph.getClientByCanvas(graph.getElementPosition(id)), id);
    await page.mouse.click(...(await point('a')));
    await page.locator('#label').fill('改名');
    await page.locator('#color').evaluate((el) => (el.value = '#cb492b'));
    await click('#change');
    assert.deepEqual(
      await get(() => [graph.getNodeData('a').style.labelText, graph.getNodeData('a').style.fill]),
      ['改名', '#cb492b'],
    );
    await click('#add');
    await wait(() => graph.getStats().nodes === 3);
    await click('#duplicate');
    await wait(() => graph.getStats().nodes === 4);
    await click('#delete');
    await wait(() => graph.getStats().nodes === 3);
    await click('#link');
    await page.mouse.move(...(await point('a')));
    await page.mouse.down();
    await page.mouse.move(...(await point('b')), { steps: 12 });
    await page.mouse.up();
    await wait(() => graph.getStats().edges === 2);
    await click('#link');
    await click('#read');
    const saved = await download('#save');
    const data = JSON.parse(saved.toString());
    assert.equal(data.nodes[0].data.custom, 42);
    assert.deepEqual(data, JSON.parse(await page.locator('#source').inputValue()));
    await click('#sample');
    await wait(() => graph.getStats().nodes === 7);
    await page
      .locator('#file')
      .setInputFiles({ name: 'saved.json', mimeType: 'application/json', buffer: saved });
    await wait(() => graph.getStats().nodes === 3 && document.getElementById('busy').hidden);
    assert.deepEqual(JSON.parse(JSON.stringify(await contents())), data);
    const image = PNG.sync.read(await download('#png'));
    assert.ok(image.width > 100 && image.height > 100 && image.data.some((v, i) => i % 4 === 0 && v < 140));
  });
  await test('tree input, recomputing the layout, cancellation and narrow-screen editing', async () => {
    await json({ id: 'root', children: [{ id: 'left' }, { id: 'right' }] });
    await click('#apply');
    await wait(() => graph.hasNode('root') && document.getElementById('busy').hidden);
    assert.equal(await get(() => graph.getChildrenData('root').length), 2);
    assert.ok(await get(() => graph.getElementPosition('left')[0] > graph.getElementPosition('root')[0]));
    await page.selectOption('#layout', 'grid');
    await click('#arrange');
    await wait(() => document.getElementById('busy').hidden);
    const before = await contents();
    await page.selectOption('#layout', 'force');
    await page.evaluate(() => {
      graph.once('beforestagelayout', () => document.getElementById('cancel').click());
    });
    await click('#arrange');
    await wait(() => document.getElementById('message').textContent.includes('已取消布局'));
    assert.deepEqual(await contents(), before);
    await page.selectOption('#layout', 'preset');
    await page.setViewportSize({ width: 390, height: 844 });
    await click('#show');
    await json(sample);
    await click('#apply');
    await wait(() => graph.getStats().nodes === 2 && document.getElementById('busy').hidden);
    assert.equal(await get(() => document.documentElement.scrollWidth), 390);
    assert.ok(await page.locator('#sourcePanel').isHidden());
    await click('#show');
    await click('#sample');
    await wait(
      () =>
        graph.getStats().nodes === 7 && !document.getElementById('sourcePanel').classList.contains('open'),
    );
    await click('#add');
    await wait(() => graph.getStats().nodes === 8);
    assert.ok(
      await get(() => {
        const added = graph.getNodeData().find((d) => d.id.startsWith('node-'));
        const b = graph.getElementRenderBounds(added.id);
        return graph
          .getNodeData()
          .filter((d) => d.id !== added.id)
          .every((d) => {
            const a = graph.getElementRenderBounds(d.id);
            return a.maxX <= b.minX || a.minX >= b.maxX || a.maxY <= b.minY || a.minY >= b.maxY;
          });
      }),
    );
    assert.ok(await page.locator('#message').isHidden());
  });
  await test('local JSON fixtures, nested combos, tree collapse and file drop', async () => {
    await page.setViewportSize(desktop);
    await page.selectOption('#layout', 'auto');
    const open = (name) => page.locator('#file').setInputFiles('examples/data/' + name + '.json');
    await open('services');
    await wait(() => graph.hasNode('gateway') && document.getElementById('busy').hidden);
    assert.deepEqual(
      await get(() => [graph.getStats().nodes, graph.getStats().combos, graph.getStats().edges]),
      [5, 3, 5],
    );
    assert.equal(await get(() => graph.getParentData('core', 'combo').id), 'zone');
    const network = await contents();
    await get(() => graph.collapseElement('zone', false));
    assert.deepEqual(
      await get(() => [graph.getStats().nodes, graph.getStats().combos, graph.getStats().edges]),
      [2, 1, 3],
    );
    assert.deepEqual((await contents()).edges, network.edges);
    await get(() => graph.expandElement('zone', false));
    assert.deepEqual((await contents()).edges, network.edges);
    const previousCenter = await get(() => graph.getElementPosition('core'));
    await page.selectOption('#layout', 'combo-combined');
    await click('#arrange');
    await wait(() => document.getElementById('busy').hidden);
    assert.notDeepEqual(await get(() => graph.getElementPosition('core')), previousCenter);
    assert.ok(
      await get(() => {
        const a = graph.getElementRenderBounds('edge'),
          b = graph.getElementRenderBounds('core');
        return a.maxX < b.minX || a.maxY < b.minY || b.maxX < a.minX || b.maxY < a.minY;
      }),
    );
    await page.selectOption('#layout', 'auto');
    await open('organization');
    await wait(() => graph.hasNode('org') && document.getElementById('busy').hidden);
    assert.equal(await get(() => graph.getStats().nodes), 11);
    const point = () => get(() => graph.getClientByCanvas(graph.getElementPosition('engineering')));
    await page.mouse.dblclick(...(await point()));
    await wait(() => graph.getStats().nodes === 8);
    await page.mouse.dblclick(...(await point()));
    await wait(() => graph.getStats().nodes === 11);
    const text = await readFile('examples/data/relations.json', 'utf8');
    await page.evaluate((text) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], 'relations.json', { type: 'application/json' }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer }));
    }, text);
    await wait(() => graph.hasNode('hub') && document.getElementById('busy').hidden);
    assert.deepEqual(await get(() => [graph.getStats().nodes, graph.getStats().edges]), [4, 7]);
    assert.deepEqual((await contents()).edges, JSON.parse(text).edges);
  });
}
