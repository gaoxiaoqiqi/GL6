import { readFile, writeFile, readdir } from 'node:fs/promises';
const inputs = JSON.parse(await readFile('.temp/bundled.json', 'utf8'));
const packages = new Set();
const vendored = new Set();
for (const input of inputs) {
  for (const match of input.matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)/g)) {
    const name = match[1];
    packages.add(name);
    if (match.index > 0) vendored.add(name);
  }
}
const lines = [
  '# GL6 third-party notices',
  '',
  'The distribution bundles these libraries. Algorithm packages in @antv/layout include their own vendored code. For those components, the version listed is the installed reference used for notices. The exact vendored revisions are determined by @antv/layout itself. G6 and @antv/g-webgl are only benchmark and test dependencies.',
  '',
  '| Package | Version | License | Source |',
  '| --- | --- | --- | --- |',
];
const notices = [];
for (const name of [...packages].sort()) {
  const path = 'node_modules/' + name;
  const pkg = JSON.parse(await readFile(path + '/package.json', 'utf8'));
  lines.push(
    '| ' +
      name +
      ' | ' +
      pkg.version +
      ' | ' +
      pkg.license +
      ' | ' +
      (vendored.has(name) ? 'Included by @antv/layout' : 'Bundled directly') +
      ' |',
  );
  const files = (await readdir(path)).filter((f) => /^(?:license|notice|copyright)/i.test(f));
  notices.push('', '## ' + name, '');
  if (!files.length) {
    if (name !== '@antv/event-emitter' || pkg.license !== 'MIT')
      throw Error('Review missing notices for ' + name);
    const mit = await readFile('node_modules/@antv/util/LICENSE', 'utf8');
    notices.push(
      'AntV · https://github.com/antvis/event-emitter',
      '',
      'The package declares MIT in its manifest and ships no standalone license file. The MIT permission terms follow.',
      '',
      mit.slice(mit.indexOf('Permission is hereby granted')).trim(),
    );
  }
  for (const file of files) {
    const license = await readFile(path + '/' + file, 'utf8');
    notices.push('```text', license.trim(), '```', '');
  }
}
await writeFile('THIRD_PARTY.md', [...lines, ...notices].join('\n').trimEnd() + '\n');
