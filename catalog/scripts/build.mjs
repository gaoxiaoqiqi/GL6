import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { format } from 'prettier';
import { marked } from 'marked';
import { readExamples } from '../src/record.mjs';
import { authorDigest } from '../../scripts/gallery.mjs';
import { vendors, withNotices } from './vendors.mjs';

const base = 'examples/gallery/',
  assets = base + 'assets/';
const read = (file) => readFile(file, 'utf8');
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const pretty = (source) => format(source, { parser: 'babel', singleQuote: true, printWidth: 82 });
const assign = (key, src) =>
  'window.GL6Sources[' + JSON.stringify(key) + '] = ' + JSON.stringify(src) + ';\n';
const pkg = JSON.parse(await read('package.json'));
const manifest = JSON.parse(await read('catalog/manifest.json'));
const runtime = await read('dist/gl6.min.js');
const fast = process.argv.includes('--fast');
await mkdir(assets, { recursive: true });
await mkdir(base + 'thumbs', { recursive: true });

for (const file of (await readdir('catalog/src/cases')).sort()) {
  if (file.endsWith('.mjs')) await import('../src/cases/' + file);
}
const programs = readExamples(manifest);
const cases = {},
  extras = new Set(),
  seenSources = new Set();
for (const item of programs) {
  const src = await pretty(item.source);
  if (seenSources.has(src)) throw Error('Repeated example source ' + item.id);
  seenSources.add(src);
  const AsyncFunction = (async () => {}).constructor;
  new AsyncFunction('demo', 'GL6', src); // parse under the same syntax allowed in the live runner
  cases[item.id] = { ...item, source: src };
  for (const file of item.files) extras.add(file);
  for (const name of item.libraries) if (!['react', 'chart', 'space'].includes(name)) throw Error(name);
}
const scripts = [
  assign('demo-runtime.js', await pretty(await read('catalog/src/runtime.js'))),
  assign('style', await read('catalog/ui/frame.css')),
];
for (const name of extras) scripts.push(assign(name, await pretty(await read('catalog/src/extra/' + name))));
await writeFile(
  assets + 'cases.js',
  scripts.join('') + 'window.GL6Examples = ' + JSON.stringify(cases) + ';\n',
);
await writeFile(
  assets + 'index.js',
  'window.GL6Catalog = ' +
    JSON.stringify({
      ...manifest,
      package: pkg.version,
      sha256: sha256(runtime),
      source: await authorDigest(),
    }) +
    ';\n',
);
const coreNotice = await read('THIRD_PARTY.md');
await writeFile(assets + 'core.js', assign('core', withNotices(runtime, coreNotice)));
if (!fast) {
  const notices = [
    'GL6 examples • Third-party software',
    'These add-ons are loaded by the example site. GL6 library notices follow separately.',
  ];
  for (const { name, notices: text, source } of await vendors()) {
    await writeFile(assets + name + '.js', name === 'editor' ? source : assign(name, source));
    notices.push('=== ' + name + ' ===', text);
  }
  await writeFile(base + 'THIRD_PARTY.txt', [...notices, coreNotice].join('\n\n'));
}

const chapters = [
  'README',
  'api',
  'extensions',
  'architecture',
  'playground',
  'gallery',
  'migration',
  'performance',
  'performance-dense',
  'testing',
];
const docs = {};
for (const name of chapters) {
  const file = name === 'README' ? 'README.md' : 'docs/' + name + '.md';
  const markdown = await read(file);
  // Project documentation is trusted, generated locally. No remote Markdown is fetched by the site.
  const html = marked
    .parse(markdown)
    // The offline docs make no outbound requests, so remote images such as the README badges
    // (with the link around them) are left out.
    .replace(/(?:<a href="[^"]*"[^>]*>)?<img src="https?:[^"]*"[^>]*>(?:<\/a>)?\s*/g, '')
    .replace(/<p>\s*<\/p>\n?/g, '')
    .replace(/src="(?:\.\/)?(?:docs\/)?([^"]+\.png)"/g, 'src="../../docs/$1"')
    .replace(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (all, url, inner) => {
      const key = url.split('/').pop().split('.md')[0];
      if (url === 'http://127.0.0.1:4176/') return '<a href="../index.html">' + inner + '</a>';
      if (url === 'http://127.0.0.1:4176/zh/examples/') return '<a href="#/">' + inner + '</a>';
      if (url.endsWith('THIRD_PARTY.md')) return '<a href="./THIRD_PARTY.txt">' + inner + '</a>';
      if (chapters.includes(key)) return '<a href="#/docs/' + key + '">' + inner + '</a>';
      if (/^https?:/.test(url))
        return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>';
      if (/examples\/gallery\//.test(url))
        return '<a href="#/' + (url.split('#/')[1] || '') + '">' + inner + '</a>';
      if (/examples\/[^/]+\.html$/.test(url))
        return '<a href="../' + url.split('/').pop() + '">' + inner + '</a>';
      return inner;
    });
  docs[name] = { html, title: markdown.match(/^# (.+)$/m)?.[1] || name };
}
await writeFile(assets + 'docs.js', 'window.GL6Docs=' + JSON.stringify(docs) + ';\n');
for (const name of ['index.html', 'style.css', 'site.js', 'frame.js'])
  await copyFile('catalog/ui/' + name, base + name);
console.log(
  'GL6 gallery',
  programs.length,
  'examples,',
  Object.keys(docs).length,
  'guides,',
  extras.size,
  'additional modules. Built against',
  sha256(runtime),
);
