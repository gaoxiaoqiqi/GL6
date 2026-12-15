import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function serve(port = 0, root = process.cwd()) {
  const base = resolve(root);
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.mjs': 'text/javascript',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.txt': 'text/plain; charset=utf-8',
    '.log': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
  };
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path === '/') {
        res.writeHead(302, { location: '/examples/' }).end();
        return;
      }
      const gallery = /^\/(zh|en)\/examples(?:\/[a-zA-Z0-9-]+)*\/?$/.test(path);
      let file = resolve(base, gallery ? 'examples/gallery/index.html' : '.' + path);
      if (!file.startsWith(base + sep)) throw Error();
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      // Provide the alias root before the browser's preload scanner discovers relative assets.
      const html = gallery && (await readFile(file, 'utf8'));
      const content = gallery
        ? html.replace('<head>', '<head><base href="/examples/gallery/">')
        : await readFile(file);
      res.writeHead(200, {
        'content-type': types[extname(file)] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(content);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok, fail) => server.on('error', fail).listen(port, '127.0.0.1', ok));
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => server.close() };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await serve(Number(process.env.PORT || 4176));
  console.log('GL6 ' + s.origin);
}
