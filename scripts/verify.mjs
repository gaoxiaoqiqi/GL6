import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { verifyGalleryReports } from './gallery.mjs';
import { writeVerification } from './verification-view.mjs';

// Collect the checks that belong to the delivered build, independently of long benchmarks.
const root = resolve(process.env.VERIFICATION_DIR || 'reports');
const dir = join(root, 'verification');
await mkdir(dir, { recursive: true });
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const start = new Date().toISOString();
const runs = {};
async function run(script) {
  const begin = Date.now();
  const child = spawn('npm', ['run', script], {
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      OUT: dir,
      FILTER: '',
      BROWSER: 'chrome',
      DPR: '1',
      SERVE: '0',
      TARBALL: '',
      GALLERY_ROOT: '',
      SNIPPETS_ONLY: '',
      NODE_TEST_REPORTER: 'tap',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (part) => {
      log += part;
      process.stdout.write(part);
    });
  }
  const code = await new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', done);
  });
  const file = script.replaceAll(':', '-') + '.log';
  await writeFile(join(dir, file), log.replaceAll(process.cwd(), '.'));
  assert.equal(code, 0, 'Failed ' + script + ' — inspect ' + file);
  runs[script] = { file, elapsedMs: Date.now() - begin, code };
  return log;
}
for (const step of ['format:check', 'check', 'build']) await run(step);
const unit = await run('test:unit');
const counts = Object.fromEntries(
  ['tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo'].map((k) => {
    const match = unit.match(new RegExp('(?:#|ℹ) ' + k + ' (\\d+)'));
    return [k, match ? Number(match[1]) : null];
  }),
);
assert.ok(counts.tests && counts.tests === counts.pass && counts.fail === 0, 'Unexpected unit result');
const docs = await run('test:docs');
const snippets = docs.match(/Typechecked (\d+) snippets and validated (\d+) graph samples/);
assert.ok(snippets);
await run('test:compat');
const compat = await json('.temp/compat.json');
await copyFile('.temp/compat.json', join(root, 'compat.json'));
await run('test:matrix');
const matrix = await json(join(dir, 'matrix.json'));
for (const step of [
  'gallery:check',
  'test:gallery:matrix',
  'test:gallery:ui:matrix',
  'test:gallery:downloads',
])
  await run(step);
const gallery = await verifyGalleryReports(dir);
await run('test:package');
const sha256 = createHash('sha256')
  .update(await readFile('dist/gl6.min.js'))
  .digest('hex');
assert.equal(sha256, matrix.sha256);
const report = {
  version: (await json('package.json')).version,
  started: start,
  finished: new Date().toISOString(),
  node: process.version,
  sha256,
  unit: counts,
  gallery,
  docs: { typescript: Number(snippets[1]), graphData: Number(snippets[2]) },
  compatibility: {
    baseline: compat.baseline,
    methods: compat.methods.length,
    extensionNames: Object.values(compat.registered).flat().length,
    observations: Object.keys(compat.g6).length,
    differences: compat.differences,
  },
  matrix: matrix.runs.map(({ browser, dpr, file, tests, code }) => ({
    browser,
    dpr,
    file,
    scenarios: tests.length,
    code,
  })),
  totalScenarios: matrix.runs.reduce((n, r) => n + r.tests.length, 0),
  runs,
};
await writeFile(join(dir, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
await writeVerification(root);
await run('test:verification');
console.log(
  'Verification complete',
  counts.pass,
  'unit checks,',
  report.totalScenarios,
  'browser executions,',
  gallery.renderChecks,
  'gallery renders,',
  gallery.interactionRuns,
  'gallery interaction runs,',
  gallery.downloads,
  'standalone downloads',
);
