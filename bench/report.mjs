import { existsSync } from 'node:fs';
import { mkdir, copyFile, writeFile, readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { collect, groups } from './aggregate.mjs';
import { markdown } from './markdown.mjs';
import { checkBudgets } from './budgets.mjs';
import { windowTable } from './windows.mjs';

const draft = process.argv.includes('--draft');
const out = resolve(process.env.REPORT_OUTPUT || (draft ? '.temp/report' : 'reports'));
const input = resolve(process.env.REPORT_INPUT || (draft ? '.temp/official' : 'reports/raw'));
const raw = join(out, 'raw');
const data = await collect(input, { draft });
data.checks = checkBudgets(data);
await mkdir(out, { recursive: true });
if (input !== raw) {
  for (const source of groups) {
    if (data.missing.includes(source)) continue;
    const from = join(input, source),
      to = join(raw, source);
    await mkdir(to, { recursive: true });
    for (const file of await readdir(from)) {
      if (
        file === 'results.json' ||
        file === 'run.json' ||
        file === 'window-time.json' ||
        file === 'cleanup.json' ||
        file.endsWith('.png')
      )
        await copyFile(join(from, file), join(to, file));
    }
  }
}
const load = async (path) => readFile(path, 'utf8');
const css = await load('bench/viewer.css');
const app = await load('bench/viewer.js');
const hasVerification = !draft && existsSync(join(out, 'verification/index.html'));
const hasGallery = !draft && existsSync(join(out, '../examples/gallery/index.html'));
const html = (await load('bench/viewer.html'))
  .replace('<!-- VERIFICATION -->', hasVerification ? '<a href="verification/index.html">功能验收 ↗</a>' : '')
  .replace(
    '<!-- RELATED -->',
    [
      hasVerification ? '<a href="verification/index.html">功能验收 ↗</a>' : '',
      hasGallery ? '<a href="../examples/gallery/index.html">全部示例 ↗</a>' : '',
    ].join(''),
  )
  .replace('/* STYLE */', () => css)
  .replace('<!-- MEASUREMENTS -->', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
  .replace('/* SCRIPT */', () => app);
await writeFile(join(out, 'summary.json'), JSON.stringify(data, null, 2) + '\n');
await writeFile(join(out, 'index.html'), html);
await writeFile(join(out, 'windows.csv'), await windowTable(input, data.missing));
const target = draft || process.env.REPORT_OUTPUT ? join(out, 'performance.md') : 'docs/performance.md';
await writeFile(target, markdown(data));
console.log(
  target,
  data.checks.filter((r) => r.passed).length + '/' + data.checks.length,
  'budget checks',
  draft ? 'DRAFT' : '',
);
