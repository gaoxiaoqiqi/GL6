// Build the same self-contained page for preview and for downloaded HTML.
(() => {
  const loads = new Map();
  function asset(name) {
    if (!loads.has(name)) {
      const p = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = './assets/' + name + '.js';
        el.onload = resolve;
        el.onerror = () => {
          loads.delete(name);
          el.remove();
          reject(new Error('无法读取 ' + name + '.js，请确认已完整解压示例包。'));
        };
        document.head.append(el);
      });
      loads.set(name, p);
    }
    return loads.get(name);
  }
  // No HTML interpolation of user text. Each editable file gets a distinct script tag and source name.
  const inline = (src, name) =>
    '<script>\n' +
    src.replace(/<\/script/gi, (match) => '<\\/' + match.slice(2)).replace(/<!--/g, '<\\!--') +
    '\n//# sourceURL=gl6-' +
    name +
    '.js\n<\/script>\n';
  const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  function bootstrap() {
    window.exampleReady = false;
    // An iframe can execute srcdoc scripts before it has its first nonzero layout.
    // Wait for the real viewport before any example reads a size or fits its camera.
    window.runExample = async (start) => {
      const root = document.getElementById('container');
      do {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      } while (!root.clientWidth || !root.clientHeight || !innerWidth || !innerHeight);
      return start();
    };
    const inform = (type, msg = '') => {
      if (parent !== window) parent.postMessage({ channel: 'gl6-example', type, msg }, '*');
    };
    let failed = false;
    window.reportExampleError = (error) => {
      failed = true;
      const message = String(error?.message ?? error);
      const details = error?.stack;
      const out = document.getElementById('failure');
      out.textContent =
        details && details.includes(message) ? details : message + (details ? '\n' + details : '');
      out.hidden = false;
      window.exampleError = message;
      inform('error', message);
    };
    window.addEventListener('error', (e) => {
      if (e.message) window.reportExampleError(e.error || e.message);
    });
    window.addEventListener('unhandledrejection', (e) => window.reportExampleError(e.reason));
    window.onExampleReady = () => {
      if (failed) return;
      window.exampleReady = true;
      inform('ready');
    };
    window.addEventListener('pagehide', () => {
      window.graph?.destroy?.();
    });
  }
  function page({ entry, codes, title, thumbnail = false }) {
    const registry = window.GL6Sources;
    const resources = ['core', ...entry.libraries].map((n) => inline(registry[n], n)).join('');
    const utilities = ['demo-runtime.js', ...entry.files]
      .map((f) => inline(codes[f], f.slice(0, -3)))
      .join('');
    const main =
      'window.runExample(async () => {\n"use strict";\n' +
      codes['index.js'] +
      '\n}).then(window.onExampleReady,window.reportExampleError);';
    return (
      '<!doctype html>\n<html lang="zh-CN"' +
      (thumbnail ? ' data-thumbnail' : '') +
      '><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'\">" +
      '<title>GL6 · ' +
      escape(title) +
      '</title><link rel="icon" href="data:,"><style>' +
      registry.style +
      '</style></head>' +
      '<body><div id="container"></div><div id="panel"></div><div id="message" hidden role="status"></div><div id="failure" hidden role="alert"></div>\n' +
      inline('(' + bootstrap.toString() + ')();', 'init') +
      resources +
      utilities +
      inline(main, 'index') +
      '</body></html>'
    );
  }
  function sources(entry) {
    const original = { 'index.js': entry.source, 'demo-runtime.js': window.GL6Sources['demo-runtime.js'] };
    for (const file of entry.files) original[file] = window.GL6Sources[file];
    return original;
  }
  window.GL6Sources = {};
  window.GL6Frames = { page, asset, sources };
})();
