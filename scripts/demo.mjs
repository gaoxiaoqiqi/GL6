import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, copyFile, cp, rm, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export async function packDemo(stage, pkg) {
  const demo = 'GL6-' + pkg.version + '-demo';
  const run = (cmd, args) => execFileSync(cmd, args, { cwd: stage, stdio: 'inherit' });
  const offline = join(stage, demo);
  await mkdir(join(offline, 'dist'), { recursive: true });
  await cp('examples', join(offline, 'examples'), {
    recursive: true,
    filter: (s) => !s.endsWith('.DS_Store'),
  });
  await mkdir(join(offline, 'docs'));
  for (const file of await readdir('docs')) {
    if (file.endsWith('.png')) await copyFile(join('docs', file), join(offline, 'docs', file));
  }
  await copyFile('dist/gl6.min.js', join(offline, 'dist/gl6.min.js'));
  await copyFile('THIRD_PARTY.md', join(offline, 'THIRD_PARTY.md'));
  await writeFile(
    join(offline, 'index.html'),
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>GL6</title><meta http-equiv="refresh" content="0;url=examples/gallery/index.html"><a href="./examples/gallery/index.html">打开 GL6 图表示例</a> <a href="./examples/index.html">工作台</a></html>\n',
  );
  await writeFile(
    join(offline, 'README.txt'),
    'GL6 ' +
      pkg.version +
      '\n\n完整解压后打开 index.html 进入示例库。浏览器需要提供 WebGL2。\n库中有 182 个可运行的示例。进入详情可修改源码、运行并下载独立 HTML。\n在导航栏点击工作台，或直接打开 examples/index.html，可体验六个完整场景。\n要加载自己的数据，打开 examples/playground.html。可直接拖入 examples/data 里的 JSON 文件。\n使用本地模拟数据，无需安装或联网。\n',
  );
  run('zip', ['-X', '-q', '-r', demo + '.zip', demo]);
  run('unzip', ['-tq', demo + '.zip']);
  return demo + '.zip';
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const out = resolve(process.env.PACKAGE_DIR || 'artifacts');
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  await mkdir(out, { recursive: true });
  const stage = await mkdtemp(join(out, '.demo-'));
  try {
    const name = await packDemo(stage, pkg);
    await rename(join(stage, name), join(out, name));
    console.log('Offline workbench', join(out, name));
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
