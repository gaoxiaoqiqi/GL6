import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
export const sha256 = (input) => createHash('sha256').update(input).digest('hex');
// Releasing a stale gallery should fail even if old generated programs still execute.
// The digest deliberately excludes timestamps, machine paths and generated output.
export async function authorDigest() {
  const paths = [
    'README.md',
    'THIRD_PARTY.md',
    'catalog/manifest.json',
    'catalog/reference.json',
    'catalog/package.json',
    'catalog/package-lock.json',
  ];
  for (const base of ['catalog/src', 'catalog/ui', 'catalog/scripts', 'docs']) {
    for (const file of await readdir(base, { recursive: true, withFileTypes: true })) {
      if (!file.isFile() || file.name.startsWith('.')) continue;
      paths.push(join(file.parentPath, file.name).replaceAll('\\', '/'));
    }
  }
  const hash = createHash('sha256');
  for (const path of paths.sort()) hash.update(path + '\n' + sha256(await readFile(path)) + '\n');
  return hash.digest('hex');
}
export function records(manifest) {
  return manifest.sections.flatMap((s) =>
    s.groups.flatMap((g) =>
      g.items.map((t) => ({
        ...t,
        id: [s.key, g.key, t.slug].join('/'),
        section: s.key,
        group: g.key,
      })),
    ),
  );
}
export function picture(row) {
  return row.id.replaceAll('/', '-') + '.jpg';
}
export async function inspectGallery({ root = process.cwd(), thumbs = true } = {}) {
  const dir = resolve(root, 'examples/gallery');
  const file = (p) => readFile(join(dir, p), 'utf8');
  const script = (src, start) => {
    const i = src.lastIndexOf('\n' + start);
    const line = i < 0 && src.startsWith(start) ? src : src.slice(i + 1);
    assert.ok(line.startsWith(start), start);
    return JSON.parse(line.slice(start.length).trim().replace(/;$/, ''));
  };
  const manifest = JSON.parse(await readFile('catalog/manifest.json', 'utf8'));
  const baseline = JSON.parse(await readFile('catalog/reference.json', 'utf8'));
  const packageVersion = JSON.parse(
    await readFile(join(root, 'package.json'), 'utf8').catch(() => readFile('package.json', 'utf8')),
  ).version;
  const index = script(await file('assets/index.js'), 'window.GL6Catalog = ');
  const core = await readFile(join(root, 'dist/gl6.min.js'), 'utf8');
  const hash = sha256(core);
  assert.deepEqual(
    index,
    { ...manifest, package: packageVersion, sha256: hash, source: await authorDigest() },
    'Gallery inputs changed. Rebuild with npm run gallery:build',
  );
  const runtime = script(await file('assets/core.js'), 'window.GL6Sources["core"] = ');
  assert.ok(runtime.startsWith(core + '\n/*!'), 'Gallery core must match the packaged library');
  const rows = records(index);
  assert.equal(index.version, baseline.version);
  assert.equal(index.sections.length, baseline.sections);
  assert.equal(index.sections.flatMap((s) => s.groups).length, baseline.groups);
  assert.equal(rows.length, baseline.items);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.equal(new Set(rows.map(picture)).size, rows.length);
  for (const lang of ['zh', 'en']) {
    const pairs = rows.map((t) => [
      t.id,
      lang === 'zh' ? t.referenceTitle || t.title : t.referenceEn || t.en,
    ]);
    assert.equal(
      sha256(JSON.stringify(pairs)),
      baseline[lang + 'SHA256'],
      'reference order or titles differ',
    );
  }
  const source = await file('assets/cases.js');
  const examples = script(source, 'window.GL6Examples = ');
  assert.deepEqual(
    Object.keys(examples),
    rows.map((r) => r.id),
  );
  const sources = new Set();
  for (const row of rows) {
    const entry = examples[row.id];
    assert.ok(entry.hint.length >= 6 && entry.source.length >= 60, row.id);
    assert.ok(!sources.has(entry.source), 'Duplicate program ' + row.id);
    sources.add(entry.source);
    assert.ok(
      !/(?:fetch|XMLHttpRequest)\s*\(|https?:\/\/(?!www.w3.org\/)/.test(entry.source),
      'External resource in ' + row.id,
    );
    new (async () => {}).constructor('demo', 'GL6', entry.source);
    for (const f of entry.files) assert.ok(source.includes('window.GL6Sources["' + f + '"] = '), f);
  }
  const assets = ['index.html', 'site.js', 'style.css', 'frame.js', 'THIRD_PARTY.txt'];
  for (const filename of (await readdir(join(dir, 'assets'))).sort())
    if (filename.endsWith('.js')) assets.push('assets/' + filename);
  const sum = createHash('sha256');
  for (const path of assets) {
    const content = await file(path);
    assert.ok(content.length > 80);
    sum.update(path + '\n' + content);
  }
  const codeHash = sum.copy().digest('hex');
  if (thumbs) {
    const files = (await readdir(join(dir, 'thumbs'))).filter((f) => f.endsWith('.jpg')).sort();
    assert.deepEqual(files, rows.map(picture).sort());
    const seen = new Map();
    for (const filename of files) {
      const bytes = await readFile(join(dir, 'thumbs', filename));
      assert.ok(bytes.length > 1200 && bytes.readUInt16BE(0) === 0xffd8, 'Invalid JPEG ' + filename);
      const h = sha256(bytes);
      assert.ok(!seen.has(h), 'Identical thumbnails ' + filename + ' and ' + seen.get(h));
      seen.set(h, filename);
      sum.update(filename).update(bytes);
    }
  }
  return { dir, hash, codeHash, contentHash: sum.digest('hex'), baseline, rows, examples, thumbs };
}
export async function verifyGalleryReports(directory) {
  const { rows, hash, contentHash, baseline } = await inspectGallery();
  const load = async (name) => JSON.parse(await readFile(join(directory, name + '.json'), 'utf8'));
  const matrix = await load('gallery');
  const downloads = await load('gallery-downloads');
  const interactions = await Promise.all(['gallery-ui', 'gallery-ui-firefox', 'gallery-ui-webkit'].map(load));
  const ui = interactions[0];
  for (const report of [matrix, downloads, ...interactions]) {
    assert.deepEqual(report.failed, []);
    assert.equal(report.contentSha256, contentHash, 'Run the gallery suite on this exact build');
  }
  assert.equal(matrix.packageSha256, hash);
  assert.equal(matrix.examples, rows.length);
  assert.equal(matrix.passed, rows.length * 4);
  assert.deepEqual(matrix.reference, baseline);
  const desktop = matrix.runs.filter((r) => !r.compact);
  const compact = matrix.runs.filter((r) => r.compact);
  assert.deepEqual(
    desktop.map((r) => r.browser),
    ['chrome', 'firefox', 'webkit'],
  );
  assert.ok(desktop.every((r) => r.dpr === 1 && r.viewport.join(',') === '1440,940'));
  assert.equal(compact.length, 1);
  const narrow = compact[0];
  assert.equal(narrow.browser, 'chrome');
  assert.equal(narrow.version, desktop[0].version);
  assert.deepEqual(narrow.viewport, [390, 844]);
  assert.equal(narrow.dpr, 2);
  assert.ok(
    narrow.results.every((r) => r.compactTabs && r.metrics.stage[0] === 390 && r.screen.width === 780),
  );
  for (const run of matrix.runs) {
    assert.equal(run.protocol, 'file');
    assert.deepEqual(
      run.results.map((r) => r.id),
      rows.map((r) => r.id),
    );
    assert.ok(run.results.every((r) => r.metrics?.nodes > 0 && r.screen?.changed > 110 && !r.error));
  }
  assert.equal(downloads.packageSha256, hash);
  assert.equal(downloads.browser, 'chrome');
  assert.equal(downloads.version, desktop[0].version);
  assert.deepEqual(
    downloads.results.map((r) => r.id),
    rows.map((r) => r.id),
  );
  assert.equal(new Set(downloads.results.map((r) => r.sha256)).size, rows.length);
  for (const [i, r] of downloads.results.entries()) {
    assert.ok(r.offline && r.bytes > 0 && r.screen.changed > 110 && !r.error);
    assert.match(r.sha256, /^[a-f0-9]{64}$/);
    assert.equal(r.route, '/zh/examples/' + r.id + '/');
    assert.equal(r.filename, 'gl6-' + r.id.replaceAll('/', '-') + '.html');
    const expected = desktop[0].results[i].metrics;
    for (const field of ['renderer', 'nodes', 'edges', 'combos'])
      assert.equal(r[field], expected[field], r.id + ' ' + field + ' differs in download');
  }
  const controls = matrix.runs[0].results.reduce((n, r) => n + r.metrics.controls, 0);
  assert.ok(controls > 0 && matrix.actions >= controls);
  assert.equal(
    matrix.actions,
    matrix.runs[0].results.reduce((n, r) => n + (r.actions?.length || 0), 0),
  );
  assert.deepEqual(
    interactions.map((r) => r.browser),
    desktop.map((r) => r.browser),
  );
  for (const report of interactions) {
    assert.equal(report.version, matrix.runs.find((r) => r.browser === report.browser).version);
    assert.deepEqual(
      report.checks.map((r) => r.title),
      ui.checks.map((r) => r.title),
    );
    assert.ok(report.checks.length >= 32 && report.checks.every((r) => !r.error));
  }
  return {
    sha256: contentHash,
    reference: baseline,
    examples: rows.length,
    renderChecks: matrix.passed,
    downloads: downloads.results.length,
    compactChecks: narrow.results.length,
    browserRuns: desktop.map(({ browser, version, protocol, results }) => ({
      browser,
      version,
      protocol,
      count: results.length,
    })),
    interactionChecks: ui.checks.length,
    interactionRuns: interactions.reduce((sum, r) => sum + r.checks.length, 0),
    controls,
    panelActions: matrix.actions,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { baseline, rows, contentHash } = await inspectGallery();
  console.log(
    'Verified G6 ' +
      baseline.version +
      ' reference, ' +
      baseline.sections +
      ' categories, ' +
      baseline.groups +
      ' groups, ' +
      rows.length +
      ' programs and ' +
      rows.length +
      ' live screenshots. Gallery SHA-256 ' +
      contentHash,
  );
}
