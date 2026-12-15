import { spawn } from 'node:child_process';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';

const out = process.env.OUT || '.temp/verification';
await mkdir(out, { recursive: true });
const report = {
  date: new Date().toISOString(),
  node: process.version,
  sha256: createHash('sha256')
    .update(await readFile('dist/gl6.min.js'))
    .digest('hex'),
  runs: [],
};
async function run(file, browser, dpr) {
  const start = Date.now();
  const env = { ...process.env, BROWSER: browser, DPR: String(dpr), FILTER: '' };
  const child = spawn(process.execPath, ['tests/' + file + '.mjs'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (s) => {
      log += s;
      process.stdout.write(s);
    });
  }
  const code = await new Promise((ok, fail) => {
    child.once('error', fail);
    child.once('exit', ok);
  });
  const tests = log
    .split('\n')
    .filter((s) => /^(PASS|✓) /.test(s))
    .map((s) => s.replace(/^(PASS|✓) /, ''));
  await writeFile(out + '/' + browser + '-' + dpr + '-' + file + '.log', log);
  const row = { browser, dpr, file, code, elapsedMs: Date.now() - start, tests };
  report.runs.push(row);
  await writeFile(out + '/matrix.json', JSON.stringify(report, null, 2) + '\n');
}
for (const [browser, dpr] of [
  ['chrome', 1],
  ['chrome', 2],
  ['firefox', 1],
  ['webkit', 2],
]) {
  console.log('Checking', browser, 'DPR', dpr);
  await run('browser', browser, dpr);
  if (dpr === 1 || browser === 'webkit') await run('examples', browser, 1);
}
for (const row of report.runs) {
  assert.equal(row.code, 0, row.browser + ' ' + row.file);
  assert.ok(row.tests.length, row.browser + ' no tests');
  assert.deepEqual(row.tests, report.runs.find((r) => r.file === row.file).tests);
}
console.log(
  'Cross-browser matrix passed',
  report.runs.reduce((n, r) => n + r.tests.length, 0),
  'scenarios',
);
