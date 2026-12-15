import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { inspectGallery } from './gallery.mjs';

export async function verificationPage(root) {
  const output = join(root, 'verification');
  const load = (file) => readFile(file, 'utf8');
  const json = async (file) => JSON.parse(await load(join(output, file)));
  const { rows, hash, contentHash } = await inspectGallery();
  const summary = await json('summary.json');
  const gallery = await json('gallery.json');
  const downloads = await json('gallery-downloads.json');
  const interactions = await Promise.all(
    ['gallery-ui.json', 'gallery-ui-firefox.json', 'gallery-ui-webkit.json'].map(json),
  );
  const compat = await json('../compat.json');
  const matrix = await json('matrix.json');
  const manifest = JSON.parse(await load('catalog/manifest.json'));
  for (const value of [summary.sha256, gallery.packageSha256, downloads.packageSha256, matrix.sha256])
    assert.equal(value, hash);
  for (const value of [
    summary.gallery.sha256,
    gallery.contentSha256,
    downloads.contentSha256,
    ...interactions.map((r) => r.contentSha256),
  ])
    assert.equal(value, contentHash);
  assert.equal(
    summary.totalScenarios,
    matrix.runs.reduce((n, r) => n + r.tests.length, 0),
  );
  assert.equal(summary.gallery.renderChecks, gallery.passed);
  assert.equal(summary.gallery.downloads, rows.length);
  assert.equal(downloads.results.length, rows.length);
  assert.deepEqual(downloads.failed, []);
  for (const report of interactions) assert.equal(summary.gallery.interactionChecks, report.checks.length);
  const ui = interactions[0].checks.map((item, index) => ({
    title: item.title,
    runs: interactions.map((report) => {
      const check = report.checks[index];
      assert.equal(check.title, item.title);
      assert.ok(!check.error);
      return { browser: report.browser, ms: check.ms, warnings: check.warnings };
    }),
  }));
  assert.deepEqual(compat.differences, summary.compatibility.differences);
  const sections = manifest.sections.map((s) => [s.key, s.name]);
  const unitLog = await load(join(output, summary.runs['test:unit'].file));
  const units = Array.from(unitLog.matchAll(/^ok \d+ - (.+)$/gm), (m) => m[1]);
  assert.equal(units.length, summary.unit.pass);
  const packages = (await load(join(output, summary.runs['test:package'].file)))
    .split('\n')
    .filter((l) => l.startsWith('OK '))
    .map((l) => l.slice(3));
  assert.ok(packages.length > 0);
  const items = rows.map((r, i) => {
    const runs = gallery.runs.map(({ browser, results, compact, dpr }) => {
      const item = results[i];
      assert.equal(item.id, r.id);
      const { renderer, nodes, edges, combos, visible, visibleEdges, dom, calls } = item.metrics;
      const { width, height, colors, changed } = item.screen;
      return {
        browser,
        compact,
        dpr,
        renderer,
        nodes,
        edges,
        combos,
        visible,
        visibleEdges,
        dom,
        calls,
        colors,
        changed,
        width,
        height,
        backend: item.backend,
        warnings: item.warnings,
      };
    });
    const download = downloads.results[i];
    assert.ok(download.offline && download.id === r.id && download.screen.changed > 110);
    return {
      download,
      id: r.id,
      section: r.section,
      name: r.title,
      en: r.en,
      runs,
      actions: gallery.runs[0].results[i].actions || [],
    };
  });
  const relativeRoot = relative(output, process.cwd()).replaceAll('\\', '/') || '.';
  const data = { summary, sections, units, packages, items, matrix: matrix.runs, ui, compat, relativeRoot };
  const css = await load('scripts/checks/style.css');
  const viewer = await load('scripts/checks/viewer.js');
  return (await load('scripts/checks/template.html'))
    .replace('/* STYLE */', () => css)
    .replace('/* RECORDS */', () => 'const checks = ' + JSON.stringify(data).replaceAll('<', '\\u003c') + ';')
    .replace('/* VIEWER */', () => viewer);
}
export async function writeVerification(root) {
  const html = await verificationPage(root);
  const file = join(root, 'verification', 'index.html');
  await writeFile(file, html);
  console.log('Verification report', relative(process.cwd(), file));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await writeVerification(resolve(process.env.VERIFICATION_DIR || 'reports'));
