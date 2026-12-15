import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const out = resolve(process.env.OUT || '.temp/verification');
const successful = [];
let expected;
for (const engine of ['chrome', 'firefox', 'webkit']) {
  console.log('Checking gallery interactions in', engine);
  const child = spawn(process.execPath, ['tests/gallery-ui.mjs'], {
    env: { ...process.env, BROWSER: engine, FILTER: '', OUT: out },
    stdio: 'inherit',
  });
  const code = await new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', done);
  });
  if (code !== 0) continue;
  const name = engine === 'chrome' ? 'gallery-ui.json' : 'gallery-ui-' + engine + '.json';
  const report = JSON.parse(await readFile(join(out, name), 'utf8'));
  const names = report.checks.map((r) => r.title);
  if (!expected) expected = names;
  assert.deepEqual(names, expected, engine + ' interaction selection');
  assert.equal(report.browser, engine);
  assert.deepEqual(report.failed, []);
  successful.push(engine);
}
assert.deepEqual(successful, ['chrome', 'firefox', 'webkit']);
console.log(
  'Gallery UI matrix passed',
  successful.length * expected.length,
  'executions in',
  successful.length,
  'browsers',
);
