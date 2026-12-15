import { build } from 'esbuild';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const read = (path) => readFile(path, 'utf8');
const sources = {
  editor: await read('catalog/ui/editor.js'),
  react:
    "import * as React from 'react';import {createRoot} from 'react-dom/client';Object.assign(window,{React,createRoot});",
  chart: "import {Chart} from '@antv/g2';window.Chart=Chart;",
  space:
    "import * as THREE from 'three';import {OrbitControls} from 'three/addons/controls/OrbitControls.js';import * as force3d from 'd3-force-3d';Object.assign(window,{THREE,OrbitControls,force3d});",
};
async function notice(directory) {
  const pkg = JSON.parse(await read(directory + '/package.json'));
  const files = (await readdir(directory))
    .filter((f) => /^(?:licen[sc]e|notice|copyright|copying)/i.test(f))
    .sort();
  const texts = await Promise.all(files.map((f) => read(directory + '/' + f)));
  if (!files.length) {
    if (['@antv/event-emitter', '@antv/g-lite'].includes(pkg.name) && pkg.license === 'MIT') {
      texts.push(
        'Part of the AntV project. This npm package declares MIT. The MIT terms follow.\n' +
          (await read('catalog/node_modules/@antv/g/LICENSE')).trim(),
      );
    } else if (pkg.name === '@antv/util' && pkg.license === 'ISC') {
      texts.push(
        'AntV project · https://github.com/antvis/util\nThe package manifest declares ISC.\n\nPermission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.',
      );
    } else throw Error('Missing notice: ' + directory);
  }
  return [pkg.name + '@' + pkg.version + ' (' + pkg.license + ')', ...texts].join('\n\n').trim();
}
export function withNotices(source, text) {
  return source + '\n/*!\n' + text.replaceAll('*/', '* /') + '\n*/\n';
}
export async function vendors() {
  const all = [];
  for (const [name, contents] of Object.entries(sources)) {
    const output = await build({
      stdin: { contents, resolveDir: resolve('catalog') },
      write: false,
      bundle: true,
      format: 'iife',
      target: 'es2021',
      platform: 'browser',
      metafile: true,
      minify: true,
      define: { 'process.env.NODE_ENV': '"production"' },
    });
    const pkgDirs = new Set();
    for (const input of Object.keys(output.metafile.inputs)) {
      const match = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
      if (match) pkgDirs.add(match[1]);
    }
    const notices = (await Promise.all([...pkgDirs].sort().map(notice))).join('\n\n');
    all.push({ name, notices, source: withNotices(output.outputFiles[0].text, notices) });
  }
  return all;
}
