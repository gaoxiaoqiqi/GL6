import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, copyFile, cp, rm, readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve, basename } from 'node:path';
import { verifyGalleryReports } from './gallery.mjs';
import assert from 'node:assert/strict';
import { packDemo } from './demo.mjs';
const out = resolve(process.env.PACKAGE_DIR || 'artifacts');
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const dir = 'GL6-' + pkg.version;
const archive = dir + '.zip',
  tarball = pkg.name.replace(/^@/, '').replace('/', '-') + '-' + pkg.version + '.tgz';
const checksum = async (file) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
await mkdir(out, { recursive: true });
const stage = await mkdtemp(join(out, '.pack-'));
const run = (cmd, args, working = stage, env = process.env) =>
  execFileSync(cmd, args, { cwd: working, env, stdio: 'inherit' });
try {
  run(process.execPath, ['tests/consumer.mjs'], process.cwd(), {
    ...process.env,
    PACKAGE_DIR: stage,
    TARBALL: '',
  });
  const hash = await checksum('dist/gl6.min.js');
  const matrix = JSON.parse(await readFile('reports/verification/matrix.json', 'utf8'));
  assert.ok(
    matrix.runs.every((r) => !r.code) && matrix.runs.length === 7,
    'Run the browser matrix before packaging',
  );
  assert.equal(matrix.sha256, hash, 'Browser checks must use this exact bundle');
  const verification = JSON.parse(await readFile('reports/verification/summary.json', 'utf8'));
  assert.equal(verification.sha256, hash, 'Run npm run verify for this build');
  assert.equal(verification.version, pkg.version);
  assert.deepEqual(verification.gallery, await verifyGalleryReports('reports/verification'));
  assert.ok(verification.unit.pass && verification.unit.tests === verification.unit.pass);
  assert.ok(verification.totalScenarios === matrix.runs.reduce((n, r) => n + r.tests.length, 0));
  assert.ok(Object.values(verification.runs).every((r) => r.code === 0));
  const measurements = JSON.parse(await readFile('reports/summary.json', 'utf8'));
  assert.equal(measurements.version, pkg.version);
  assert.deepEqual(measurements.missing, []);
  assert.equal(measurements.environment.hashes['dist/gl6.min.js'], hash, 'Benchmark this exact bundle');
  for (const file of ['bench/data.mjs', 'bench/page.mjs'])
    assert.equal(measurements.environment.hashes[file], await checksum(file));
  run(process.execPath, ['bench/viewport.mjs', '--check'], process.cwd(), {
    ...process.env,
    OUT: 'reports/raw/viewport',
  });
  run(process.execPath, ['tests/report.mjs'], process.cwd());
  run(process.execPath, ['tests/verification-view.mjs'], process.cwd());
  run(process.execPath, ['tests/docs.mjs'], process.cwd());
  const demo = await packDemo(stage, pkg);
  const tree = join(stage, dir);
  await mkdir(tree);
  for (const file of ['src', 'bench', 'examples', 'dist', 'scripts', 'reports', 'tests', 'docs', 'catalog']) {
    await cp(file, join(tree, file), {
      recursive: true,
      filter: (s) => !['.DS_Store', 'node_modules'].includes(basename(s)),
    });
  }
  for (const file of [
    'README.md',
    'THIRD_PARTY.md',
    'G6-INVENTORY.md',
    'GL6-PLAN.md',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    '.gitignore',
    '.prettierrc',
  ]) {
    await copyFile(file, join(tree, file));
  }
  run('zip', ['-X', '-q', '-r', archive, dir]);
  run('unzip', ['-tq', archive]);
  const lines = [];
  const files = [archive, demo, tarball];
  for (const f of files) lines.push((await checksum(join(stage, f))) + '  ' + f);
  await writeFile(join(stage, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
  for (const f of [...files, 'SHA256SUMS.txt']) await rename(join(stage, f), join(out, f));
  console.log(lines.join('\n'));
} finally {
  await rm(stage, { recursive: true, force: true });
}
