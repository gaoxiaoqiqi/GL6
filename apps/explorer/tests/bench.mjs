// Opens bench.html in Chromium and prints the timings. No database needed.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, logLevel: 'warn', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({
  headless: process.env.HEADED !== '1',
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: process.env.GPU ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => console.error(e));
  await page.goto(
    server.resolvedUrls.local[0] + 'bench.html?sizes=' + (process.env.SIZES ?? '1000,10000,50000'),
  );
  const results = await page
    .waitForFunction(() => window.benchResults, null, { timeout: 600000, polling: 500 })
    .then((h) => h.jsonValue());
  console.table(results);
} finally {
  await browser.close();
  await server.close();
}
