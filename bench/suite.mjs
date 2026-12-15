import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const out = resolve(process.env.OUT || '.temp/measurements');
const filter = process.argv.slice(2);
const small = { ENGINES: 'canvas,webgl,gl6' };
const gl = { ENGINES: 'gl6' };
const canvas = { ENGINES: 'canvas' };
const warm = { ENGINES: 'canvas,gl6', RUNS: 1, REPLAYS: 5 };
const webgl = { ...warm, ENGINES: 'webgl', TIMEOUT: 7200000, SHOT_TIMEOUT: 600000 };
const adaptive = { ...gl, ADAPTIVE: 1 };
const entries = [
  ['A', { ...small, CASES: 'A' }],
  ['BC', { ...canvas, CASES: 'B,C' }],
  ['D', { ...canvas, CASES: 'D', MS: 60000, TRACE_BATCHES: 60 }],
  ['GL', { ...gl, CASES: 'A,B,C,E' }],
  ['GL-D', { ...gl, CASES: 'D', MS: 60000, TRACE_BATCHES: 60 }],
  ['small-BC', { ...small, CASES: 'B1,C1' }],
  ['small-D', { ...small, CASES: 'D1', MS: 60000 }],
  ['adaptive', { ...adaptive, CASES: 'A,B,C,E' }],
  ['adaptive-D', { ...adaptive, CASES: 'D', MS: 60000 }],
  ['capacity', { ...gl, CASES: 'E25,E50,E75', RUNS: 3, MS: 10000 }],
  ['chrome-2', { ...gl, CASES: 'A,B,C,D', RUNS: 1, MS: 5000, DPR: 2 }],
  ['firefox-1', { ...gl, CASES: 'A,B,C,D', RUNS: 1, MS: 5000, BROWSER: 'firefox' }],
  ['webkit-2', { ...gl, CASES: 'A,B,C,D', RUNS: 1, MS: 5000, BROWSER: 'webkit', DPR: 2 }],
  ['feedback', { MOVES: 100 }, 'feedback'],
  ['layouts', { N: 127 }, 'layouts'],
  ['lifecycle', {}, 'lifecycle'],
  ['presentation', { SAMPLES: 600, TRACE_BLOCK: 120 }, 'presentation'],
  ['phases', { MS: 8000 }, 'phases'],
  ['viewport', {}, 'viewport'],
  ['warm-BC', { ...warm, CASES: 'B,C' }],
  ['warm-D', { ...warm, CASES: 'D', MS: 60000, TRACE_BATCHES: 60, TRACE_BLOCK: 6 }],
  ['B-webgl', { ...webgl, CASES: 'B' }],
  ['D-webgl', { ...webgl, CASES: 'D', MS: 60000, TRACE_BATCHES: 60, TRACE_BLOCK: 6, TIMEOUT: 15000000 }],
  ['C-webgl', { ...webgl, CASES: 'C', TIMEOUT: 43200000 }],
];
const jobs = filter.length
  ? filter.map((name) => {
      const found = entries.find(([key]) => key === name);
      if (!found) throw new Error('Unknown measurement ' + name);
      return found;
    })
  : entries;
if (process.env.LIST) {
  for (const [name, env, file = 'run'] of jobs) console.log(name, file, JSON.stringify(env));
  process.exit(0);
}
const failures = [];
for (const [name, cfg, file = 'run'] of jobs) {
  const dir = resolve(out, name);
  const env = {
    BROWSER: 'chrome',
    DPR: 1,
    RUNS: 5,
    MS: 30000,
    WARMUP: 1500,
    REPLAYS: 1,
    ADAPTIVE: 0,
    TIMEOUT: 90000,
    TRACE_BATCHES: 0,
    TRACE_BLOCK: 0,
    ALLOW_FAILURES: '',
    ...cfg,
    OUT: dir,
  };
  const gl6Sha256 =
    file !== 'run' || env.ENGINES?.split(',').includes('gl6')
      ? createHash('sha256')
          .update(await readFile('dist/gl6.min.js'))
          .digest('hex')
      : undefined;
  const start = Date.now();
  console.log(new Date(start).toISOString(), name, JSON.stringify(cfg));
  await mkdir(dir, { recursive: true });
  const child = spawn(process.execPath, ['bench/' + file + '.mjs'], {
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  const code = await new Promise((ok, fail) => {
    child.once('error', fail);
    child.once('exit', ok);
  });
  let complete = false;
  try {
    const result = JSON.parse(await readFile(dir + '/results.json', 'utf8'));
    complete =
      file !== 'run' ||
      result.results.length === env.RUNS * env.ENGINES.split(',').length * env.CASES.split(',').length;
  } catch {}
  const status = {
    name,
    gl6Sha256,
    env: { ...env, OUT: name },
    started: new Date(start).toISOString(),
    elapsedMs: Date.now() - start,
    code,
    complete,
  };
  await writeFile(dir + '/run.json', JSON.stringify(status, null, 2) + '\n');
  console.log(name, code === 0 && complete ? 'complete' : 'CHECK', Math.round(status.elapsedMs / 1000) + 's');
  if (code !== 0 || !complete) failures.push(name);
}
if (failures.length) {
  console.error('Measurements requiring review', failures);
  process.exitCode = 1;
}
