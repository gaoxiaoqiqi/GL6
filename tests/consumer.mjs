import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, copyFile, rm, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, relative } from 'node:path';
import { readdir } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { build } from 'esbuild';
import { serve } from '../scripts/serve.mjs';
import { launch } from '../scripts/browser.mjs';
import { waitForExample, measureGraph } from './gallery-helpers.mjs';
const cwd = await mkdtemp(join(tmpdir(), 'gl6-install-'));
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const packageName = pkg.name.replace(/^@/, '').replace('/', '-') + '-' + pkg.version + '.tgz';
const output = resolve(process.env.PACKAGE_DIR || '.temp');
const run = (executable, args, dir = cwd) =>
  execFileSync(executable, args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'inherit', 'inherit'] });
try {
  await mkdir(output, { recursive: true });
  if (!process.env.TARBALL) run('npm', ['pack', '--pack-destination', output, '--silent'], process.cwd());
  const archive = resolve(process.env.TARBALL || join(output, packageName));
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ type: 'module', private: true }));
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', archive]);
  const installed = join(cwd, 'node_modules', pkg.name);
  const actualPackage = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
  assert.equal(actualPackage.version, pkg.version);
  assert.ok(!Object.keys(actualPackage.dependencies || {}).length);
  const compared = [];
  async function verifyContent(directory) {
    for (const child of await readdir(directory, { withFileTypes: true })) {
      if (child.name === '.DS_Store') continue;
      const local = join(directory, child.name);
      if (child.isDirectory()) await verifyContent(local);
      else {
        const path = relative(process.cwd(), local);
        assert.ok(
          (await readFile(local)).equals(await readFile(join(installed, path))),
          path + ' differs from packed file',
        );
        compared.push(path);
      }
    }
  }
  for (const folder of ['dist', 'examples', 'docs']) await verifyContent(resolve(folder));
  for (const file of ['README.md', 'THIRD_PARTY.md'])
    assert.ok(
      (await readFile(file)).equals(await readFile(join(installed, file))),
      file + ' differs from packed file',
    );
  console.log('OK packaged runtime, examples and documentation match', compared.length + 2, 'files');
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `
  import assert from 'node:assert/strict'
  import {Graph} from '@gaoxiaoqiqi/gl6'
  import {Graph as Alias} from '@gaoxiaoqiqi/gl6/g6'
  import {GraphAnalyzer} from '@gaoxiaoqiqi/gl6/analysis'
  assert.equal(Graph,Alias)
  const graph=new Graph({data:{nodes:[{id:'x'},{id:'y'}]},layout:{type:'grid'}})
  await graph.render()
  assert.equal(new GraphAnalyzer(graph.getData()).components().length,2)
  assert.ok(Number.isFinite(graph.getElementPosition('x')[0]))
  graph.destroy()
  console.log('OK Node ESM and layout in isolation')
 `,
  ]);
  await copyFile('tests/consumer.ts', join(cwd, 'app.ts'));
  run(process.execPath, [
    resolve('node_modules/typescript/bin/tsc'),
    'app.ts',
    '--outDir',
    'app',
    '--strict',
    '--module',
    'NodeNext',
    '--target',
    'ES2022',
    '--lib',
    'ES2022,DOM,DOM.Iterable',
  ]);
  console.log('OK TypeScript strict, skipLibCheck=false');
  await build({
    absWorkingDir: cwd,
    entryPoints: ['app.ts'],
    format: 'esm',
    platform: 'browser',
    target: 'es2021',
    splitting: true,
    bundle: true,
    outdir: 'bundled',
  });
  const imports = JSON.stringify({
    imports: {
      '@gaoxiaoqiqi/gl6': '/node_modules/@gaoxiaoqiqi/gl6/dist/index.js',
      '@gaoxiaoqiqi/gl6/g6': '/node_modules/@gaoxiaoqiqi/gl6/dist/index.js',
      '@gaoxiaoqiqi/gl6/analysis': '/node_modules/@gaoxiaoqiqi/gl6/dist/analysis.js',
    },
  });
  for (const dir of ['app', 'bundled']) {
    const policy =
      dir === 'bundled'
        ? '<meta http-equiv="Content-Security-Policy" content="script-src \'self\'; worker-src \'self\'">'
        : '<script type="importmap">' + imports + '</script>';
    await writeFile(
      join(cwd, dir + '.html'),
      '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">' +
        policy +
        '<div id="graph" style="width:600px;height:420px"></div><script type="module" src="/' +
        dir +
        '/app.js"></script>',
    );
  }
  const server = await serve(0, cwd);
  const browser = await launch();
  try {
    for (const name of [
      'app',
      'bundled',
      'node_modules/@gaoxiaoqiqi/gl6/examples/index',
      'node_modules/@gaoxiaoqiqi/gl6/examples/playground',
      'node_modules/@gaoxiaoqiqi/gl6/examples/gallery/index',
    ]) {
      const p = await browser.newPage();
      const errors = [];
      p.on('pageerror', (e) => {
        console.error(e.message);
        errors.push(e.message);
      });
      p.on('console', (m) => {
        if (m.type() === 'error') {
          console.error(m.text());
          errors.push(m.text());
        }
      });
      const workers = [];
      p.on('worker', (w) => workers.push(w.url()));
      const gallery = name.endsWith('/gallery/index');
      await p.goto(
        server.origin + '/' + name + '.html' + (gallery ? '#/layout/fruchterman/run-in-web-worker' : ''),
      );
      if (gallery) {
        const preview = await waitForExample(p);
        const result = await preview.evaluate(measureGraph);
        assert.equal(result.nodes, 212);
        assert.match(result.panel, /Worker/);
        assert.ok(workers.some((url) => url.startsWith('blob:')));
      } else if (name.endsWith('/playground')) {
        await p.waitForFunction(() => window.playgroundReady, undefined, { timeout: 10000 });
        await p.selectOption('#layout', 'dagre');
        await p.click('#arrange');
        await p.waitForFunction(() => document.getElementById('busy').hidden, undefined, { timeout: 10000 });
        assert.equal(await p.evaluate(() => graph.getStats().nodes), 7);
        assert.equal(await p.evaluate(() => document.getElementById('message').dataset.error), 'false');
        assert.ok(workers.some((url) => url.startsWith('blob:')));
      } else if (name.includes('examples'))
        await p.waitForFunction(() => window.graph?.rendered, undefined, { timeout: 10000 });
      else {
        await p.waitForFunction(() => document.title !== '', undefined, { timeout: 10000 });
        assert.equal(await p.title(), 'passed');
        // Both layouts run in the external script; the second reuses the first one's worker.
        assert.ok(workers.length >= 1);
        assert.ok(workers.every((url) => url.endsWith('/dist/layout.worker.js')));
      }
      assert.deepEqual(errors, []);
      await p.close();
      console.log('OK browser ' + name);
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log('Installed and checked ' + archive);
} finally {
  await rm(cwd, { recursive: true, force: true });
}
