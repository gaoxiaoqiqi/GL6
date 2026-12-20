import { mkdir, readFile, readdir, access, writeFile } from 'node:fs/promises';
import { resolve, dirname, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { Graph, treeToGraphData } from '../dist/index.js';
const dir = '.temp/doc-check';
await mkdir(dir, { recursive: true });
const docs = [
  'README.md',
  ...(await readdir('docs')).filter((f) => f.endsWith('.md')).map((f) => 'docs/' + f),
];
let samples = 0;
function validateData(text) {
  const data = JSON.parse(text);
  const graph = new Graph({ data: data.id ? treeToGraphData(data) : data });
  assert.ok(graph.getNodeData().length);
  graph.destroy();
  samples++;
}
for (const name of await readdir('examples/data')) {
  if (name.endsWith('.json')) validateData(await readFile('examples/data/' + name, 'utf8'));
}
const names = [],
  missing = [];
for (const file of docs) {
  let serial = 0;
  const source = await readFile(file, 'utf8');
  for (const [, snippet] of source.matchAll(/```ts\n([\s\S]*?)```/g)) {
    const types = /\b(?:const|let) graph\s*=/.test(snippet)
      ? ''
      : 'declare const graph: import("@gaoxiaoqiqi/gl6").Graph\n';
    const path = dir + '/' + basename(file, '.md') + '-' + ++serial + '.ts';
    await writeFile(path, 'export {}\n' + types + snippet);
    names.push(path);
  }
  for (const [, json] of source.matchAll(/```json\n([\s\S]*?)```/g)) validateData(json);
  for (const [, href] of source.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:[a-z]+:|#)/i.test(href)) continue;
    const path = resolve(dirname(file), href.split('#')[0]);
    try {
      await access(path);
    } catch {
      missing.push([file, href]);
    }
  }
}
execFileSync(
  process.execPath,
  [
    'node_modules/typescript/bin/tsc',
    '--strict',
    '--target',
    'ES2022',
    '--module',
    'NodeNext',
    '--noEmit',
    ...names,
  ],
  { stdio: 'inherit' },
);
console.log('Typechecked', names.length, 'snippets and validated', samples, 'graph samples');
if (!process.env.SNIPPETS_ONLY) assert.deepEqual(missing, []);
