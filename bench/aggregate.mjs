import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { checkImage } from './quality.mjs';
import { digestBytes } from './wall.mjs';
import { workloads } from './data.mjs';
import { checkViewport } from './viewport-check.mjs';

export const digest = async (file) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
export const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
export const engines = { gl6: 'GL6', canvas: 'G6 Canvas', webgl: 'G6 WebGL' };
const descriptions = {
  A: '业务细节',
  B: '平移缩放',
  C: '中心点拖动',
  D: '连续更新',
  E: '十万节点',
  E25: '2.5 万节点',
  E50: '5 万节点',
  E75: '7.5 万节点',
  B1: '平移缩放 · 小图',
  C1: '中心点拖动 · 小图',
  D1: '连续更新 · 小图',
};
export const actions = {
  A: '含图标、角标、虚线和曲线的平移缩放',
  B: '连续缩放和双轴平移',
  C: '沿固定轨迹移动与一半节点相连的中心点',
  D: '计划每 100 毫秒更新 100 个节点的填色',
  E: '简单线点、预置坐标、30 个焦点标签',
};
export function describe(name) {
  const [nodes, edges, labels] = workloads[name];
  return { id: name, title: descriptions[name], nodes, edges, labels, action: actions[name[0]] };
}
export function series(values) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const n = v.length;
  return { n, min: v[0], median: (v[(n - 1) >> 1] + v[n >> 1]) / 2, max: v[n - 1] };
}
function histogram(rows, key) {
  return series(rows.map((r) => r[key]));
}
function reduceFrames(rows, key) {
  return {
    median: series(rows.map((r) => r[key].median)),
    p95: series(rows.map((r) => r[key].p95)),
    max: series(rows.map((r) => r[key].max)),
  };
}
const abbreviateTrace = (probe) =>
  probe && {
    mode: probe.mode,
    requested: probe.requested,
    dataLoss: probe.dataLoss,
    inputs: probe.inputs,
    display: probe.display,
    capture: probe.capture,
  };
export const comparisonGroups = [
  'A',
  'BC',
  'D',
  'GL',
  'GL-D',
  'small-BC',
  'small-D',
  'adaptive',
  'adaptive-D',
  'capacity',
  'chrome-2',
  'firefox-1',
  'webkit-2',
  'warm-BC',
  'warm-D',
  'B-webgl',
  'C-webgl',
  'D-webgl',
];
export const extraGroups = ['presentation', 'lifecycle', 'layouts', 'feedback', 'phases', 'viewport'];
export const groups = [...comparisonGroups, ...extraGroups];
export function reduceRows(source, report, rows) {
  assert.ok(rows.length, 'No rows from ' + source);
  const { case: name, engine } = rows[0];
  const windows = rows.flatMap((row) => [row, ...(row.additionalWindows || [])]);
  const initial = rows.map((row) => row.initial);
  const last = windows.map((row) => row.stats).filter(Boolean);
  const path = 'raw/' + source + '/';
  const probe = rows.find((row) => row.batchProbe)?.batchProbe;
  const frames = windows.map((w) => w.frame.samples);
  return {
    id: name,
    engine,
    name: engines[engine],
    source,
    pageCount: rows.length,
    windowCount: windows.length,
    ms: report.ms,
    adaptive: report.adaptive,
    dpr: report.dpr,
    raw: path + 'results.json',
    image: path + name + '-' + engine + '-0.png',
    ...(report.adaptive
      ? {
          moving: path + name + '-' + engine + '-moving.png',
          settled: path + name + '-' + engine + '-settled.png',
        }
      : {}),
    layers: initial[0].layers,
    constructorMs: histogram(initial, 'constructorMs'),
    renderMs: histogram(initial, 'renderMs'),
    paintMs: histogram(initial, 'paintMs'),
    hitMs: histogram(rows, 'hostMsToProbe'),
    time: reduceFrames(windows, 'frame'),
    api: reduceFrames(windows, 'api'),
    next: reduceFrames(windows, 'toNextRAF'),
    totalSamples: frames.reduce((a, b) => a + b, 0),
    samples: series(frames),
    probe: abbreviateTrace(probe),
    heapMiB: series(windows.map((w) => w.heapMiB || undefined)),
    heapDeltaMiB: series(initial.map((i) => i.heapDeltaMiB || undefined)),
    stats: last.length
      ? Object.fromEntries(
          [
            'renderedEdges',
            'renderedSegments',
            'labels',
            'labelCandidates',
            'droppedSprites',
            'drawCalls',
            'bufferBytes',
            'textureBytes',
            'uploadedBytes',
            'frameMs',
            'fullBuilds',
            'partialUpdates',
          ].map((key) => [key, histogram(last, key)]),
        )
      : undefined,
    restored: rows[0].restored,
    windows: windows.map((w) => ({
      frameP95: w.frame.p95,
      apiP95: w.api.p95,
      nextP95: w.toNextRAF.p95,
      samples: w.frame.samples,
    })),
    starts: rows.map((w) => ({ paint: w.initial.paintMs, hit: w.hostMsToProbe })),
  };
}
function summarizeExtras(raw) {
  const extras = {};
  const feedback = raw.feedback;
  if (feedback)
    extras.feedback = ['hover', 'dim', 'drag'].map((type) => {
      const runs = feedback.results.filter((r) => r.type === type);
      const r = runs[0];
      assert.ok(runs.every((r) => r.valid));
      if (type === 'drag') return r;
      return {
        type,
        moves: runs.reduce((n, row) => n + row.first.n, 0),
        bad: runs.reduce((n, row) => n + row.bad, 0),
        first: series(runs.map((r) => r.first.p95)),
        second: series(runs.map((r) => r.second.p95)),
        cpu: series(runs.map((r) => r.cpu.p95)),
      };
    });
  const life = raw.lifecycle;
  if (life)
    extras.lifecycle = {
      cycles: life.cycles.length,
      delta: life.end?.heap - life.start?.heap,
      externalDelta: life.end?.external - life.start?.external,
      remaining: life.cycles.reduce(
        (n, row) => n + row.roots + Object.values(row.objects).reduce((s, x) => s + Math.abs(x), 0),
        0,
      ),
    };
  const layouts = raw.layouts;
  if (layouts) {
    const rows = layouts.results;
    extras.layouts = {
      size: layouts.size,
      cancellation: layouts.cancellation,
      runs: layouts.runs,
      total: rows.length,
      worker: rows.filter((r) => r.worker).length,
      finite: rows.filter((r) => r.finite).length,
      comboOverlap: histogram(rows, 'comboOverlap'),
      outside: histogram(rows, 'outside'),
      results: Array.from(new Set(rows.map((r) => r.type)), (type) => {
        const group = rows.filter((r) => r.type === type);
        return {
          type,
          first: histogram(group, 'firstMs'),
          total: histogram(group, 'totalMs'),
          movement: histogram(group, 'medianMovement'),
          distinct: Math.min(...group.map((r) => r.distinct)),
          overlap: Math.max(...group.map((r) => r.overlap)),
          ticks: histogram(group, 'ticks'),
          longTasks: group.reduce((n, r) => n + r.longTasks, 0),
        };
      }),
    };
  }
  if (raw.presentation) extras.presentation = raw.presentation.results.map(abbreviateTrace);
  if (raw.phases)
    extras.phases = raw.phases.results.map(({ name, initial, passes, operations, layouts, summary }) => ({
      name,
      initial,
      passes,
      operations,
      layouts,
      summary,
    }));
  return extras;
}
export async function collect(input, { draft = false } = {}) {
  const available = new Set(await readdir(input));
  const reference = await json('package.json');
  const benchmarkHashes = {};
  for (const file of ['dist/gl6.min.js', 'bench/page.mjs', 'bench/data.mjs'])
    benchmarkHashes[file] = await digest(file);
  const contents = {};
  const missing = [];
  for (const source of groups) {
    if (!available.has(source)) {
      if (!draft) throw Error('Missing benchmark group ' + source);
      missing.push(source);
      continue;
    }
    try {
      contents[source] = await json(join(input, source, 'results.json'));
    } catch (error) {
      if (!draft) throw error;
      missing.push(source);
    }
  }
  const environment = contents.GL ?? contents.A;
  assert.ok(environment, 'Run GL or A first');
  const hashKeys = new Set();
  const rows = [];
  for (const source of comparisonGroups) {
    const r = contents[source];
    if (!r) continue;
    if (!draft) {
      const status = await json(join(input, source, 'run.json'));
      assert.ok(status.complete && status.code === 0, source + ' was interrupted or failed');
      if (r.results.some((row) => row.engine === 'gl6'))
        assert.equal(
          status.gl6Sha256,
          benchmarkHashes['dist/gl6.min.js'],
          source + ' launched with a different bundle',
        );
      for (const [path, h] of Object.entries(benchmarkHashes)) {
        if (path.startsWith('dist/') && !r.results.some((x) => x.engine === 'gl6')) continue;
        assert.equal(r.sha256?.[path], h, source + ' inconsistent ' + path);
      }
      if (r.sha256['.temp/g6.js']) hashKeys.add(r.sha256['.temp/g6.js']);
      if (!/^(?:chrome|webkit|firefox)-/.test(source)) {
        assert.equal(r.dpr, 1);
        assert.equal(r.cpu, environment.cpu);
        assert.equal(r.browser, environment.browser);
        assert.equal(r.gpu.renderer, environment.gpu.renderer);
      }
      assert.equal(r.warmupMs, 1500);
    }
    const keys = new Set(r.results.map((row) => row.case + ':' + row.engine));
    for (const key of keys) {
      const [name, engine] = key.split(':');
      const sample = r.results.filter((row) => row.case === name && row.engine === engine);
      if (draft && sample.some((row) => !row.valid)) continue;
      if (!draft) assert.equal(sample.length, r.runs, source + ' missing trials');
      for (const record of sample) {
        assert.ok(record.valid, source + ' ' + key + ' ' + (record.failure || record.errors.join(',')));
        assert.equal(record.hit.lastHit, 'n0');
        assert.equal(record.pixels.width, 1920 * r.dpr);
        assert.equal(record.pixels.height, 1080 * r.dpr);
        assert.ok(record.pixels.red > 0 && record.pixels.ink > 1000);
        const windows = [record, ...(record.additionalWindows || [])];
        if (!draft) assert.equal(windows.length, r.replays);
        for (const window of windows) {
          assert.ok(window.frame.samples > 0 && window.toNextRAF.samples === window.frame.samples);
          if (engine === 'gl6' && !r.adaptive) {
            assert.equal(window.stats.nodes, workloads[name][0]);
            assert.equal(window.stats.renderedEdges, workloads[name][1]);
            assert.equal(window.stats.labels, workloads[name][2]);
            assert.equal(window.stats.droppedSprites, 0);
          }
        }
      }
      const group = reduceRows(source, r, sample);
      if (source.endsWith('-webgl')) {
        const wall = await json(join(input, source, 'window-time.json'));
        assert.equal(wall.scene, name);
        assert.equal(wall.windows, group.windowCount);
        assert.equal(wall.imageSha256, await digest(join(input, source, wall.image)));
        const { batchProbe: _trace, ...checkpoint } = sample[0];
        assert.equal(
          wall.checkpointSha256,
          digestBytes(JSON.stringify(checkpoint, null, 2) + '\n'),
          'Window checkpoint changed for ' + source,
        );
        assert.ok(
          Math.abs(Date.parse(wall.afterWindows) - Date.parse(wall.beforeWindows) - wall.elapsedMs) <= 1,
        );
        group.wall = wall;
      }
      if (!/^(?:chrome|webkit|firefox)-/.test(source) && !r.adaptive) {
        const file = join(input, source, name + '-' + engine + '-0.png');
        group.imageStats = await checkImage(file, name);
      }
      rows.push(group);
    }
  }
  if (!draft) assert.equal(hashKeys.size, 1, 'more than one G6 bundle');
  const fixed = (name, engine) =>
    rows.find(
      (r) =>
        r.id === name &&
        r.engine === engine &&
        ['A', 'GL', 'GL-D', 'BC', 'D', 'small-BC', 'small-D', 'capacity'].includes(r.source),
    );
  const hot = (name, engine) =>
    rows.find(
      (r) =>
        r.id === name &&
        r.engine === engine &&
        ['warm-BC', 'warm-D', 'B-webgl', 'C-webgl', 'D-webgl'].includes(r.source),
    );
  const compare = (name, useHot) =>
    Object.keys(engines)
      .map((engine) => (useHot ? hot : fixed)(name, engine))
      .filter(Boolean);
  const cases = ['A', 'B', 'C', 'D', 'E', 'B1', 'C1', 'D1'].map((id) => {
    const useHot = ['B', 'C', 'D'].includes(id);
    return {
      ...describe(id),
      results: compare(id, useHot),
      independent: useHot ? compare(id, false) : [],
      adaptive: rows.find((r) => r.id === id && r.adaptive),
    };
  });
  const capacity = ['E25', 'E50', 'E75', 'E']
    .map((name) => fixed(name, 'gl6'))
    .filter(Boolean)
    .map((r) => ({ ...describe(r.id), ...r }));
  const secondary = ['chrome-2', 'firefox-1', 'webkit-2']
    .map((source) => ({
      source,
      browser: contents[source]?.browser,
      gpu: contents[source]?.gpu,
      results: rows.filter((r) => r.source === source),
    }))
    .filter((group) => group.results.length);
  const extras = summarizeExtras(contents);
  if (contents.viewport?.finished) {
    extras.viewport = await checkViewport(join(input, 'viewport'), contents.viewport, !draft);
    if (!draft) {
      assert.equal(contents.viewport.browser, environment.browser);
      assert.equal(contents.viewport.gpu.renderer, environment.gpu.renderer);
    }
  } else if (!draft) throw Error('Incomplete viewport comparison');
  if (!draft) {
    for (const c of cases) {
      assert.equal(c.results.length, c.id === 'E' ? 1 : 3, c.id + ' engines');
      for (const row of [...c.results, ...c.independent]) {
        assert.equal(row.windowCount, 5, c.id + ' windows');
        assert.equal(row.ms, c.id.startsWith('D') ? 60000 : 30000, c.id + ' duration');
      }
      if (['B', 'C', 'D'].includes(c.id)) assert.equal(c.independent.length, 2);
      if (['A', 'B', 'C', 'D', 'E'].includes(c.id)) {
        assert.equal(c.adaptive.windowCount, 5);
        assert.equal(c.adaptive.restored.renderedEdges, c.edges);
      }
    }
    assert.equal(capacity.length, 4);
    assert.ok(secondary.length === 3 && secondary.every((r) => r.results.length === 4));
    for (const source of extraGroups) {
      const status = await json(join(input, source, 'run.json'));
      assert.ok(status.complete && status.code === 0, source + ' was interrupted or failed');
      assert.equal(
        status.gl6Sha256,
        benchmarkHashes['dist/gl6.min.js'],
        source + ' launched with a different bundle',
      );
    }
    assert.equal(extras.layouts.results.length, 19);
    assert.equal(extras.layouts.total, 95);
    assert.equal(extras.layouts.worker, extras.layouts.total);
    assert.equal(extras.layouts.finite, extras.layouts.total);
    assert.equal(extras.layouts.comboOverlap.n, 5);
    assert.equal(extras.layouts.comboOverlap.max, 0);
    assert.equal(extras.layouts.outside.max, 0);
    assert.ok(
      extras.layouts.results.every((r) => r.movement.min > 0.001 && r.distinct === 127 && r.overlap === 0),
    );
    assert.equal(extras.presentation.length, 2);
    for (const trace of extras.presentation) {
      assert.equal(trace.requested, 600);
      assert.equal(trace.inputs, trace.requested);
      assert.equal(trace.dataLoss, false);
    }
    for (const row of cases.find((c) => c.id === 'D').results) {
      assert.equal(row.probe.requested, 60);
      assert.equal(row.probe.inputs, row.probe.requested);
      assert.equal(row.probe.dataLoss, false);
      assert.ok(row.probe.capture.samples >= 0.95 * row.probe.requested);
      const original = contents[row.source].results.find(
        (r) => r.engine === row.engine && r.case === 'D',
      ).batchProbe;
      assert.deepEqual(
        original.rows.map((r) => r.key),
        Array.from({ length: 60 }, (_, i) => i + 6),
      );
      assert.equal(original.blocks.length, 10);
      assert.equal(
        original.blocks.reduce((n, part) => n + part.warmup, 0),
        6,
      );
    }
    assert.equal(extras.lifecycle.remaining, 0);
  }
  return {
    version: reference.version,
    g6: reference.devDependencies['@antv/g6'],
    gWebgl: reference.devDependencies['@antv/g-webgl'],
    environment: {
      date: environment.date,
      platform: environment.platform,
      cpu: environment.cpu,
      ram: environment.memory,
      browser: environment.browser,
      gpu: environment.gpu,
      hashes: { ...benchmarkHashes, 'g6.js': [...hashKeys][0] },
    },
    missing,
    cases,
    capacity,
    secondary,
    ...extras,
  };
}
