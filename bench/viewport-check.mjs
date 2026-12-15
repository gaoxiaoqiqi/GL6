import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { workloads } from './data.mjs';

export const cases = ['B', 'E'];
export const order = ['paired', 'combined'];
export const steps = [517, 1480, 3111, 7211, 15003];
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
export async function cameraHashes() {
  const hashes = {};
  for (const file of [
    'dist/gl6.min.js',
    'bench/data.mjs',
    'bench/page.mjs',
    'bench/viewport.mjs',
    'bench/viewport-check.mjs',
  ])
    hashes[file] = digest(await readFile(file));
  return hashes;
}
function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const n = sorted.length;
  return (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2;
}

export async function checkViewport(dir, report, strict = true) {
  assert.deepEqual(report.hashes, await cameraHashes());
  if (strict) {
    assert.equal(report.ms, 30000);
    assert.equal(report.runs, 5);
    assert.equal(report.warmup, 1500);
  }
  assert.deepEqual([report.width, report.height, report.dpr], [1920, 1080, 1]);
  assert.equal(report.results.length, cases.length * report.runs);
  assert.ok(report.finished);
  const summary = { runs: report.runs, ms: report.ms, matched: 0, samples: [] };
  for (const name of cases) {
    const rows = report.results.filter((row) => row.name === name);
    const [nodes, edges, labels] = workloads[name];
    assert.equal(rows.length, report.runs);
    for (const [i, row] of rows.entries()) {
      assert.equal(row.run, i);
      assert.equal(row.t, steps[i % steps.length]);
      assert.match(row.images.paired, /^[a-f0-9]{64}$/);
      assert.equal(row.images.paired, row.images.combined);
      summary.matched++;
      assert.deepEqual(row.order, i % 2 ? order.slice().reverse() : order);
      for (const mode of order) {
        if (!i)
          assert.equal(row.images[mode], digest(await readFile(join(dir, name + '-' + mode + '-0.png'))));
        const sample = row.windows[mode];
        assert.ok(
          Number.isInteger(sample.operations) &&
            sample.operations > 0 &&
            sample.elapsed >= report.ms &&
            sample.p95 > 0,
        );
        assert.ok(sample.median <= sample.p95 && sample.p95 <= sample.max);
        assert.deepEqual(
          [sample.nodes, sample.edges, sample.labels, sample.dropped],
          [nodes, edges, labels, 0],
        );
        assert.equal(sample.draws, sample.operations * (mode === 'combined' ? 1 : 2));
      }
    }
    for (const mode of order) {
      const windows = rows.map((r) => r.windows[mode]);
      const p95 = windows.map((r) => r.p95);
      summary.samples.push({
        name,
        mode,
        method: mode === 'paired' ? 'zoomTo + translateTo' : 'setViewport',
        renders: windows[0].draws / windows[0].operations,
        operations: median(windows.map((w) => w.operations)),
        p95,
        median: median(p95),
        worst: Math.max(...p95),
        image: 'raw/viewport/' + name + '-' + mode + '-0.png',
      });
    }
  }
  return summary;
}
