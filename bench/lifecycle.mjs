import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { launch } from '../scripts/browser.mjs';
import { serve } from '../scripts/serve.mjs';

const browser = await launch();
const server = await serve();
const output = process.env.OUT || '.temp/lifecycle';
await mkdir(output, { recursive: true });
const p = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
const result = { engine: browser.version(), date: new Date().toISOString(), cycles: [], errors };
try {
  await p.goto(server.origin + '/tests/');
  const cdp = await p
    .context()
    .newCDPSession(p)
    .catch(() => null);
  const heap = async () => {
    if (!cdp) return null;
    await cdp.send('HeapProfiler.collectGarbage');
    const stats = await cdp.send('Runtime.getHeapUsage');
    return { heap: stats.usedSize, external: stats.backingStorageSize };
  };
  await p.evaluate(() => {
    const usage = (window.usage = {});
    const proto = WebGL2RenderingContext.prototype;
    for (const name of ['Buffer', 'Program', 'Shader', 'Texture', 'VertexArray']) {
      usage[name] = 0;
      for (const [prefix, step] of [
        ['create', 1],
        ['delete', -1],
      ]) {
        const key = prefix + name;
        const previous = proto[key];
        proto[key] = function (...args) {
          const value = previous.apply(this, args);
          if (step === 1 ? value : args[0]) usage[name] += step;
          return value;
        };
      }
    }
    const NativeWorker = Worker;
    usage.Worker = 0;
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        usage.Worker++;
      }
      terminate() {
        super.terminate();
        usage.Worker--;
      }
    };
    const RO = ResizeObserver;
    usage.ResizeObserver = 0;
    window.ResizeObserver = class extends RO {
      constructor(...args) {
        super(...args);
        usage.ResizeObserver++;
      }
      disconnect() {
        super.disconnect();
        usage.ResizeObserver--;
      }
    };
    usage.listeners = 0;
    const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
    const registry = new WeakMap();
    EventTarget.prototype.addEventListener = function (type, callback, options) {
      const watch =
        this === window || this === document || this === document.fonts || this instanceof HTMLCanvasElement;
      if (watch && callback) {
        const entries = registry.get(this) || [];
        if (!entries.some((x) => x.type === type && x.callback === callback)) {
          const item = { type, callback };
          entries.push(item);
          usage.listeners++;
          registry.set(this, entries);
          const forget = () => {
            const index = entries.indexOf(item);
            if (index >= 0) {
              entries.splice(index, 1);
              usage.listeners--;
            }
          };
          if (options?.signal) add.call(options.signal, 'abort', forget, { once: true });
        }
      }
      return add.call(this, type, callback, options);
    };
    EventTarget.prototype.removeEventListener = function (type, callback, options) {
      const entries = registry.get(this);
      const i = entries?.findIndex((x) => x.type === type && x.callback === callback);
      if (i >= 0) {
        entries.splice(i, 1);
        usage.listeners--;
      }
      return remove.call(this, type, callback, options);
    };
    window.cycle = async (i) => {
      const data = {
        nodes: Array.from({ length: 1000 }, (_, n) => ({
          id: String(n),
          style: { labelText: n % 10 === 0 ? '设备' + n : undefined, size: 12 },
        })),
        edges: Array.from({ length: 3000 }, (_, n) => ({
          id: 'e' + n,
          source: String(n % 1000),
          target: String((n + 1 + (n % 133)) % 1000),
        })),
      };
      const graph = new GL6.Graph({
        container: 'graph',
        autoResize: true,
        data,
        layout: { type: 'grid' },
        behaviors: ['zoom-canvas', 'drag-element', 'hover-activate'],
        plugins: [
          'history',
          'tooltip',
          'minimap',
          'grid-line',
          'contextmenu',
          'fullscreen',
          'timebar',
          'title',
        ],
      });
      new GL6.GraphEditor(graph);
      await graph.render();
      const stats = graph.getStats();
      graph.updateNodeData([{ id: '7', style: { fill: 'red' } }]);
      await graph.draw();
      await graph.undo();
      graph.resize(810, 555);
      await graph.clear();
      graph.setData(data);
      await graph.draw();
      const interrupted = graph.layout({ type: 'force', iterations: 1000 });
      await new Promise((r) => setTimeout(r, 5));
      graph.destroy();
      await interrupted;
      await new Promise((r) => requestAnimationFrame(r));
      return {
        i,
        objects: { ...usage },
        roots: document.getElementById('graph').childElementCount,
        beforeDestroy: { bufferBytes: stats.bufferBytes, textureBytes: stats.textureBytes },
      };
    };
  });
  await p.evaluate(() => cycle(-1));
  result.start = await heap();
  for (let i = 1; i <= 20; i++) {
    const row = await p.evaluate((i) => cycle(i), i);
    if (i % 5 === 0) row.memory = await heap();
    result.cycles.push(row);
  }
  result.end = await heap();
  await writeFile(output + '/results.json', JSON.stringify(result, null, 2) + '\n');
  console.log(browser.version(), result.start, result.end, result.cycles.at(-1));
  assert.deepEqual(errors, []);
  for (const row of result.cycles) {
    assert.equal(row.roots, 0);
    for (const [k, v] of Object.entries(row.objects))
      assert.equal(v, 0, k + ' remaining after cycle ' + row.i);
  }
} finally {
  await browser.close();
  server.close();
}
