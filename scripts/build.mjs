import { build } from 'esbuild';
import { mkdir, writeFile, rm } from 'node:fs/promises';
await rm('dist/chunks', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
const common = { bundle: true, target: 'es2021', platform: 'browser', legalComments: 'eof', metafile: true };
const worker = await build({
  ...common,
  entryPoints: ['src/layout/worker.ts'],
  minify: true,
  format: 'iife',
  outfile: 'dist/layout.worker.js',
});
const source = await (await import('node:fs/promises')).readFile('dist/layout.worker.js', 'utf8');
const base = {
  ...common,
  entryPoints: ['src/index.ts'],
  define: { __GL6_WORKER__: JSON.stringify(source) },
  logLevel: 'info',
};
const esm = await build({
  ...base,
  entryPoints: ['src/index.ts', 'src/analysis.ts'],
  format: 'esm',
  splitting: true,
  outdir: 'dist',
  chunkNames: 'chunks/[name]-[hash]',
  minifySyntax: true,
});
await build({ ...base, format: 'iife', globalName: 'GL6', minify: true, outfile: 'dist/gl6.min.js' });
await mkdir('.temp', { recursive: true });
await writeFile(
  '.temp/bundled.json',
  JSON.stringify(
    [
      ...new Set(
        [esm, worker].flatMap((result) =>
          Object.values(result.metafile.outputs).flatMap((output) =>
            Object.keys(output.inputs).filter((key) => output.inputs[key].bytesInOutput > 0),
          ),
        ),
      ),
    ],
    null,
    2,
  ),
);
