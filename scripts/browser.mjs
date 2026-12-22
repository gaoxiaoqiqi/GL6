import { mkdirSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('.temp/browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.temp/browsers');
const playwright = await import('playwright');
export async function launch(engine = process.env.BROWSER || 'chrome') {
  const chrome = engine === 'chrome';
  const type = chrome ? playwright.chromium : playwright[engine];
  // HEADED=1 shows every browser; HEADED=firefox,webkit shows only those. Headless Firefox has no
  // WebGL on a machine without a GPU, such as a CI runner, so CI runs it headed under Xvfb.
  const headed = process.env.HEADED === '1' || (process.env.HEADED || '').split(',').includes(engine);
  const opts = { headless: !headed };
  // CHROME_CHANNEL picks another Chrome build for the chrome engine: a Playwright channel name, or
  // bundled for Playwright's own pinned build. The default is the installed Google Chrome.
  const channel = process.env.CHROME_CHANNEL || 'chrome';
  if (chrome && channel !== 'bundled') opts.channel = channel;
  if (engine === 'firefox' && process.platform === 'darwin') {
    // Keep Firefox's app-data as well as its test profile isolated from the user's home.
    const home = resolve('.temp/playwright-firefox-home');
    mkdirSync(home, { recursive: true });
    opts.env = { ...process.env, CFFIXED_USER_HOME: home };
  }
  if (chrome || engine === 'chromium')
    opts.args = [
      '--enable-precise-memory-info',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      // Playwright's headless build renders in software unless told otherwise, for example with
      // CHROME_ARGS="--use-angle=d3d11 --ignore-gpu-blocklist" on Windows.
      ...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean),
    ];
  return type.launch(opts);
}
export function gpuInfo() {
  let gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const info = {
    renderer: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    texture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    dpr: devicePixelRatio,
  };
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return info;
}
