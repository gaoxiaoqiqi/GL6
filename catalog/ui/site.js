(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const { asset, page, sources } = window.GL6Frames;
  const catalog = window.GL6Catalog;
  const main = $('#main'),
    rail = $('#rail'),
    body = $('#body'),
    search = $('#search'),
    info = $('#info');
  // The Neo4j explorer (apps/explorer) is published next to the examples on GitHub Pages; #demo opens
  // its built-in sample graph. The offline zip and local previews do not carry it, so they link to Pages.
  const EXPLORER =
    (location.hostname.endsWith('github.io')
      ? '../../explorer/'
      : 'https://gaoxiaoqiqi.github.io/GL6/explorer/') + '#demo';
  $('#explorer-link').href = EXPLORER;
  const messages = {
    menu: ['切换目录', 'Menu'],
    find: ['搜索示例和文档', 'Search examples & docs'],
    docs: ['文档', 'Docs'],
    examples: ['示例', 'Examples'],
    demos: ['演示', 'Demos'],
    lab: ['交互工作台', 'Workbench'],
    labShort: ['六种场景，邻居、折叠、框选与撤销', 'Six scenes, neighbours, collapse, undo'],
    playground: ['数据试验台', 'Playground'],
    playgroundShort: ['拖入自己的 JSON 试用', 'Try it with your own JSON'],
    analysis: ['路网分析', 'Network analysis'],
    analysisShort: ['最短路径、PageRank 与时间轴', 'Shortest paths, PageRank, timeline'],
    stress: ['大图测试', 'Stress test'],
    stressShort: ['1,000 至 100,000 个节点', '1,000 to 100,000 nodes'],
    explorer: ['Neo4j 图浏览器', 'Neo4j explorer'],
    explorerShort: [
      '搜索、逐跳展开、最短路径与社区发现，内置 3,000 节点示例图，也可连接你自己的 Neo4j',
      'Search, expand hop by hop, find paths and communities. Built-in 3,000-node sample, or connect your own Neo4j',
    ],
    theme: ['切换深浅主题', 'Toggle dark mode'],
    language: ['English', '中文'],
    origin: ['打开 G6 参考目录', 'Open G6 reference'],
    close: ['关闭', 'Close'],
    keys: ['↑ ↓ 选择　Enter 打开　Esc 取消', '↑ ↓ Select　Enter Open　Esc Cancel'],
    empty: ['没有找到匹配的示例', 'No matches'],
    filter: ['搜索名称或路径…', 'Search by name or path…'],
    railFind: ['筛选示例…', 'Filter examples…'],
    loading: ['示例加载中…', 'Loading example…'],
    reset: ['恢复本例全部文件', 'Reset all files'],
    copy: ['复制当前文件', 'Copy file'],
    source: ['源码', 'Source'],
    auto: ['停止输入后自动运行', 'Run after editing'],
    run: ['运行（Ctrl / ⌘ + Enter）', 'Run (Ctrl / ⌘ + Enter)'],
    download: ['下载独立 HTML', 'Download HTML'],
    preview: ['返回预览', 'Preview'],
    code: ['查看源码', 'View source'],
    markdown: ['Markdown', 'Markdown'],
    expand: ['展开或收起源码', 'Toggle source panel'],
    original: ['G6 原例', 'G6 original'],
    all: ['全部示例', 'All examples'],
    collapse: ['收起或展开全部', 'Collapse or expand all'],
    copied: ['已复制', 'Copied'],
    failCopy: ['复制被浏览器阻止，请手动复制选区。', 'Please copy the selected text manually.'],
    modified: ['源码已修改', 'Source modified'],
    saved: ['已恢复示例', 'Restored original'],
    unknown: ['没有找到该页面', 'Page not found'],
    resize: ['调整预览和源码的宽度', 'Resize preview and source'],
    share: ['复制本例链接', 'Copy example link'],
    autoOn: ['自动运行已开启', 'Auto-run on'],
    autoOff: ['自动运行已关闭', 'Auto-run off'],
    prev: ['上一个示例', 'Previous example'],
    next: ['下一个示例', 'Next example'],
    heroBadge: ['WebGL2 渲染 · G6 5.x 风格 API', 'WebGL2 renderer · G6 5.x-style API'],
    heroTitle: ['让关系数据\n流畅地动起来', 'Graphs that stay\nfast and fluid'],
    heroLead: [
      'GL6 用 WebGL2 绘制二维关系图，提供 TypeScript 类型和 G6 风格的数据、配置与方法名。从三个节点到十万节点，同一套 API。',
      'GL6 renders 2D graphs with WebGL2, ships TypeScript types and keeps G6-style data, options and method names. One API from three nodes to a hundred thousand.',
    ],
    quickStart: ['快速开始', 'Get started'],
    browse: ['浏览示例', 'Browse examples'],
    copyInstall: ['复制安装命令', 'Copy install command'],
    liveCaption: [
      '背景是一张实时渲染的 GL6 图，悬停节点查看连接',
      'The background is a live GL6 graph. Hover a node to see its links',
    ],
    featuresTitle: ['一套 API，覆盖从展示到编辑', 'One API from display to editing'],
    f1: ['WebGL2 渲染', 'WebGL2 rendering'],
    f1t: [
      '批量上传、增量更新与视口裁剪。大图测试可在 1,000 至 100,000 个节点之间切换。',
      'Batched uploads, incremental updates and viewport culling. The stress test scales from 1,000 to 100,000 nodes.',
    ],
    f2: ['G6 风格 API', 'G6-style API'],
    f2t: [
      '保留常见的数据、配置和方法名，并提供配置诊断与迁移说明。',
      'Familiar data, options and method names, with option diagnostics and a migration guide.',
    ],
    f3: ['19 种布局', '19 layouts'],
    f3t: [
      '力导向、层次、树、环形、网格、组合等，可在 Worker 中运行。',
      'Force, dagre, trees, circular, grid, combos and more, optionally in a worker.',
    ],
    f4: ['编辑与历史', 'Editing & history'],
    f4t: [
      '撤销重做、对齐吸附、拖动连线、嵌套组合与折叠。',
      'Undo and redo, snapping, edge drawing, nested combos and folding.',
    ],
    f5: ['图分析', 'Graph analysis'],
    f5t: [
      '带权最短路径、PageRank、社区发现与模式匹配。',
      'Weighted shortest paths, PageRank, community detection and pattern matching.',
    ],
    f6: ['插件与导出', 'Plugins & export'],
    f6t: [
      '工具栏、缩略图、提示框、图例、时间轴与 PNG 导出。',
      'Toolbar, minimap, tooltip, legend, timebar and PNG export.',
    ],
    statExamples: ['可编辑示例', 'editable examples'],
    statLayouts: ['内置布局', 'built-in layouts'],
    statNodes: ['节点容量测试', 'node stress test'],
    statDeps: ['运行时依赖 G6', 'G6 needed at runtime'],
    demosTitle: ['完整演示', 'Full demos'],
    demosLead: [
      '离线可用的完整页面，使用本地脚本和模拟数据。',
      'Complete pages that run offline with local scripts and sample data.',
    ],
    catalogTitle: ['示例库', 'Example gallery'],
    catalogLead: [
      '每个示例都可以在线修改源码、立即运行，并下载为独立网页。',
      'Edit any example in the browser, run it instantly and download it as a standalone page.',
    ],
    allTab: ['全部', 'All'],
    filterCards: ['筛选示例', 'Filter examples'],
    noCards: ['没有匹配的示例，换个关键词试试。', 'No examples match. Try another keyword.'],
    onPage: ['本页内容', 'On this page'],
    previous: ['上一篇', 'Previous'],
    following: ['下一篇', 'Next'],
    groupStart: ['入门', 'Get started'],
    groupGuides: ['指南', 'Guides'],
    groupDeep: ['深入', 'In depth'],
    docResults: ['文档', 'Docs'],
    exampleResults: ['示例', 'Examples'],
  };
  const docGroups = [
    ['groupStart', ['README', 'gallery', 'playground']],
    ['groupGuides', ['api', 'extensions', 'migration']],
    ['groupDeep', ['architecture', 'performance', 'performance-dense', 'testing']],
  ];
  const icons = {
    feature: 'M12 2l3.1 6.5 7 1-5.1 5 1.25 7L12 18l-6.25 3.5L7 14.5l-5-5 6.9-1Z',
    layout:
      'M9 9l-4-4m10 4 4-4M9 15l-4 4m10-4 4 4M9 9h6v6H9ZM2 2h4v4H2ZM18 2h4v4h-4ZM2 18h4v4H2ZM18 18h4v4h-4Z',
    element: 'M8 18H3V3h15v5m4 7a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
    behavior: 'M3 12a9 9 0 0 1 16-6l2 2V3m0 5h-5m5 4a9 9 0 0 1-16 6l-2-2v5m0-5h5',
    animation: 'M3 3v18h18M7 7h.1M12 5h.1M14 12h.1M19 10h.1M8 16h.1M17 17h.1M7 4l3 2m4 2 2 2m2 3 2 2',
    plugin:
      'M13 7a5.5 5.5 0 0 1-.3 1.8l8.4 8.4a2.8 2.8 0 1 1-4 4L8.7 13A5.5 5.5 0 0 1 2.6 5L6 8.5l2.5-2.4L5 2.5A5.5 5.5 0 0 1 13 7Z',
    transform:
      'M9 4a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0M2 17a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0m13 0a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0M4 13l4-7m13 7-4-7M9 19h6',
    algorithm: 'M6 3v6m0 6v6M3 6h6m6 12h6M18 3l-6 6m0 0-6 6m6-6 6 6',
    performance: 'M13 2 4 14h7l-1 8 9-12h-7Z',
    'scene-case': 'M3 7l9-4 9 4-9 4ZM3 12l9 4 9-4M3 17l9 4 9-4',
    menu: 'M3 6h18M3 12h18M3 18h18',
    close: 'M6 6l12 12M6 18 18 6',
    down: 'M6 9l6 6 6-6',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
    translate: 'M2 5h13m-7-3v3m4 0c-1 6-5 11-10 13m2-9c2 3 4 5 7 6m1 7 5-13 5 13m-8-4h6',
    external: 'M14 3h7v7M21 3 10 14m0-10H4v16h16v-6',
    collapse: 'M3 4h18M7 14l5-5 5 5m-5-5v12',
    reset: 'M4 4v6h6M4 10a8 8 0 1 1 .6 6',
    copy: 'M8 8h13v13H8ZM4 16H3V3h13v1',
    auto: 'm13 2-9 12h7l-1 8 10-13h-8Z',
    run: 'M7 4v16l13-8Z',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    expand: 'M3 10V3h7M14 3h7v7M3 14v7h7m4 0h7v-7',
    share: 'M9 15l6-6m-5-2 3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 1 1-7-7l3-3',
    code: 'm7 5-6 7 6 7m10-14 6 7-6 7m-3-16-4 18',
    prev: 'm15 5-7 7 7 7',
    next: 'm9 5 7 7-7 7',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
    sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 1v2m0 18v2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4M1 12h2m18 0h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
    doc: 'M14 3H6v18h12V7ZM14 3v4h4M9 13h6m-6 4h6',
    gpu: 'M4 6h16v12H4ZM8 10h8v4H8ZM8 2v4m8-4v4M8 18v4m8-4v4',
    api: 'm7 8-4 4 4 4m10-8 4 4-4 4M14 4l-4 16',
    edit: 'M4 20h4L19 9l-4-4L4 16ZM13 7l4 4',
    chart: 'M4 20V10m6 10V4m6 16v-8m4 8H2',
    puzzle: 'M4 7h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4h-4a2 2 0 1 0-4 0H4v-4a2 2 0 1 0 0-4Z',
  };
  const icon = (type, size = 16) =>
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    (icons[type] || icons.feature) +
    '"/></svg>';
  const safe = (value) =>
    String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  function storage(key, value) {
    try {
      if (value === undefined) return sessionStorage.getItem('gl6:' + key);
      sessionStorage.setItem('gl6:' + key, value);
    } catch {}
  }
  const alias = /^\/(en|zh)\/examples(?:\/|$)/.exec(location.pathname);
  const routePath = () =>
    alias
      ? location.pathname.replace(/^\/(en|zh)\/examples\/?/, '').replace(/\/$/, '')
      : location.hash.replace(/^#\/?/, '').replace(/\/$/, '');
  let english = alias ? alias[1] === 'en' : storage('lang') === 'en';
  let route = '',
    serial = 0,
    edit,
    searchCursor = 0,
    cleanup = () => {},
    listPosition = 0,
    timer,
    splitWidth = 40,
    auto = false;
  const cache = new Map();
  const rows = [],
    paths = new Map();
  for (const section of catalog.sections)
    for (const group of section.groups)
      for (const item of group.items) {
        const id = [section.key, group.key, item.slug].join('/');
        const row = {
          section,
          group,
          item,
          id,
          index: rows.length,
          words: [
            section.name,
            section.en,
            group.name,
            group.en,
            item.title,
            item.referenceTitle || '',
            item.en,
            item.referenceEn || '',
            id,
          ]
            .join(' ')
            .toLowerCase(),
        };
        rows.push(row);
        paths.set(id, row);
      }
  const t = (key) => messages[key][Number(english)];
  const title = (value) => safe(english ? value.en : value.title || value.name);
  const count = (n) => (english ? n + (n === 1 ? ' example' : ' examples') : n + ' 个示例');
  const thumb = (r) => './thumbs/' + r.id.replaceAll('/', '-') + '.jpg';
  const origin = (r) =>
    'https://g6.antv.antgroup.com/' + (english ? 'en' : 'zh') + '/examples/' + (r ? r.id + '/' : '');
  const href = (path) =>
    alias ? '/' + (english ? 'en' : 'zh') + '/examples/' + (path ? path + '/' : '') : '#/' + path;
  const matches = (r, query) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((k) => r.words.includes(k));
  const btn = (name, key = name, extra = '') =>
    '<button type="button" class="icon ' +
    extra +
    '" id="' +
    name +
    '" title="' +
    t(key) +
    '" aria-label="' +
    t(key) +
    '">' +
    icon(key, 16) +
    '</button>';
  function status(s) {
    clearTimeout(timer);
    $('#status').textContent = s;
    $('#status').hidden = false;
    timer = setTimeout(() => {
      $('#status').hidden = true;
    }, 2400);
  }
  const dark = () => document.documentElement.classList.contains('dark');
  function header() {
    document.documentElement.lang = english ? 'en' : 'zh-CN';
    for (const el of $$('[data-t]')) el.textContent = t(el.dataset.t);
    for (const el of $$('[data-tip]')) {
      el.title = t(el.dataset.tip);
      el.setAttribute('aria-label', el.title);
    }
    for (const el of $$('[data-icon]')) el.innerHTML = icon(el.dataset.icon, 17);
    $('#theme').innerHTML = icon(dark() ? 'sun' : 'moon', 17);
    $('#version').textContent = 'v' + catalog.package;
    rail.setAttribute('aria-label', english ? 'Contents' : '目录');
    $('#find').setAttribute('aria-label', t('find'));
    $('#find kbd').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
    $('#backdrop').setAttribute('aria-label', t('close'));
    $('#query').placeholder = t('filter');
    $('#query').setAttribute('aria-label', t('filter'));
    $('#g6-site').href = origin();
    $('#toggle-rail').setAttribute('aria-expanded', String(document.body.classList.contains('rail-open')));
  }
  function toggleRail(open) {
    if (open && innerWidth > 980 && body.dataset.mode !== 'gallery') return;
    const closing = !open && document.body.classList.contains('rail-open');
    document.body.classList.toggle('rail-open', open);
    $('#backdrop').hidden = !open;
    main.inert = open;
    if (open) ($('#rail-query') || $('a,button,summary', rail))?.focus({ preventScroll: true });
    if (closing) $('#toggle-rail').focus({ preventScroll: true });
    $('#toggle-rail').setAttribute('aria-expanded', String(open));
  }
  function mobileNav() {
    return (
      '<div class="mobile-links">' +
      [
        ['#/', t('examples')],
        ['#/docs/README', t('docs')],
        ['#/docs/api', 'API'],
        ['../index.html', t('lab')],
        ['../playground.html', t('playground')],
        ['../analysis.html', t('analysis')],
        ['../stress.html', t('stress')],
        [EXPLORER, t('explorer')],
      ]
        .map(([url, text]) => '<a href="' + url + '" class="navitem">' + text + '</a>')
        .join('') +
      '</div>'
    );
  }
  const arrow = '<span class="arrow">' + icon('down', 14) + '</span>';
  function go(path) {
    if (alias) history.pushState(null, '', href(path));
    else if (location.hash !== href(path)) {
      location.hash = href(path);
      return;
    }
    draw();
  }
  function localLinks(container) {
    if (!alias) return;
    for (const el of $$('a[href^="#/"],a[href^="/zh/examples/"],a[href^="/en/examples/"]', container)) {
      const path = el
        .getAttribute('href')
        .replace(/^#\/|^\/(?:en|zh)\/examples\//, '')
        .replace(/\/$/, '');
      el.setAttribute('href', href(path));
    }
  }
  // Leave room for the catalog's sticky filter bar when it is present.
  function jump(el) {
    if (!el) return;
    const bar = $('.catalog-bar', main);
    const offset = bar && el.closest('.catalog') ? bar.offsetHeight + 24 : 32;
    main.scrollTop =
      el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - offset;
  }
  // The home graph runs the same GL6 bundle as the examples, loaded only when the home page is shown.
  // Pages served under a strict policy may refuse one way of running it, so each way is tried in turn.
  let runtime;
  function runScript(attach) {
    return new Promise((resolve) => {
      const el = document.createElement('script');
      el.onload = el.onerror = () => resolve(window.GL6);
      attach(el);
      document.head.append(el);
      if (!el.src) resolve(window.GL6);
    });
  }
  function loadRuntime() {
    if (window.GL6) return Promise.resolve(window.GL6);
    runtime ||= asset('core').then(async () => {
      const code = window.GL6Sources.core;
      const ways = [
        (el) => (el.textContent = code),
        (el) => (el.src = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))),
        (el) => (el.src = new URL('../../dist/gl6.min.js', document.baseURI).href),
      ];
      for (const way of ways) if (await runScript(way)) return window.GL6;
      throw new Error('GL6 runtime unavailable');
    });
    return runtime;
  }
  // A spiral "galaxy" of communities. Positions are precomputed, so the page never waits for a layout.
  const palette = {
    dark: ['#5b7cff', '#9a5cff', '#22c3a6', '#ff9d42', '#ff5c8a', '#38bdf8'],
    light: ['#3355ff', '#7c3aed', '#0d9e86', '#e9730c', '#e0336b', '#0b8fd8'],
  };
  const heroBackground = { dark: '#05070d', light: '#f6f8fd' };
  function heroData() {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
    const arms = palette.dark.length,
      perArm = innerWidth < 760 ? 140 : 360;
    const nodes = [],
      edges = [];
    nodes.push({ id: 'core', data: { hub: true, arm: -1, size: 16 }, style: { x: 0, y: 0 } });
    for (let a = 0; a < arms; a++) {
      let previous = 'core';
      for (let i = 0; i < perArm; i++) {
        const t = i / perArm;
        const radius = 40 + t * 620 + gauss() * 26;
        const angle = (a / arms) * Math.PI * 2 + t * 3.6 + gauss() * 0.22;
        const id = 'n' + a + '-' + i;
        const hub = i % 60 === 30;
        nodes.push({
          id,
          data: { arm: a, hub, size: hub ? 9 : 1.6 + rand() * 3.2 * (1 - t * 0.6) },
          style: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
        });
        if (i % 4 === 0)
          edges.push({ id: 'e' + edges.length, source: previous, target: id, data: { arm: a } });
        if (hub || i % 4 === 0) previous = id;
        if (rand() < 0.35) {
          const other = 'n' + a + '-' + Math.max(0, i - 1 - Math.floor(rand() * 8));
          if (other !== id)
            edges.push({ id: 'e' + edges.length, source: other, target: id, data: { arm: a } });
        }
      }
    }
    for (let i = 0; i < 40; i++) {
      const a = Math.floor(rand() * arms),
        b = (a + 1 + Math.floor(rand() * (arms - 1))) % arms;
      edges.push({
        id: 'e' + edges.length,
        source: 'n' + a + '-' + Math.floor(rand() * perArm),
        target: 'n' + b + '-' + Math.floor(rand() * perArm),
        data: { arm: -1, cross: true },
      });
    }
    return { nodes, edges };
  }
  // Camera motion shared by the WebGL graph and its 2D stand-in: a steady turn, a slow breath and a
  // little parallax toward the pointer.
  function heroMotion(container) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointer = [0, 0],
      offset = [0, 0];
    const move = (event) => {
      const box = container.getBoundingClientRect();
      pointer[0] = (event.clientX - box.left) / box.width - 0.5;
      pointer[1] = (event.clientY - box.top) / box.height - 0.5;
    };
    const host = container.parentElement;
    if (!still) host.addEventListener('pointermove', move);
    let angle = 0,
      previous = performance.now();
    return {
      still,
      pose(now) {
        const dt = Math.min(64, now - previous);
        previous = now;
        if (still) return { angle: 0, scale: 1, x: 0, y: 0 };
        angle += dt * 0.00009;
        offset[0] += (pointer[0] * 70 - offset[0]) * 0.04;
        offset[1] += (pointer[1] * 70 - offset[1]) * 0.04;
        return { angle, scale: 1 + 0.06 * Math.sin(now / 3200), x: offset[0], y: offset[1] };
      },
      stop: () => host.removeEventListener('pointermove', move),
    };
  }
  // Runs a frame loop that sleeps while the hero is off screen or the tab is hidden.
  function heroLoop(container, draw, onFrame, data) {
    let frame = 0,
      visible = true,
      last = performance.now(),
      frames = 0;
    const observer = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting), { root: main });
    observer.observe(container);
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;
      draw(now);
      frames++;
      if (now - last > 1000) {
        onFrame?.(Math.round((frames * 1000) / (now - last)), data);
        frames = 0;
        last = now;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }
  async function heroGraph(container, ticket, onFrame) {
    const mode = dark() ? 'dark' : 'light';
    const colors = palette[mode];
    const core = mode === 'dark' ? '#ffffff' : '#1c2440';
    const colorOf = (d) =>
      d.data.arm < 0 ? (d.data.cross ? (mode === 'dark' ? '#8ea2ff' : '#6b7cff') : core) : colors[d.data.arm];
    const data = heroData();
    let GL6;
    try {
      GL6 = await loadRuntime();
    } catch (error) {
      console.warn('GL6 home graph', error);
    }
    if (ticket !== serial || !container.isConnected) return null;
    if (!GL6) return heroCanvas(container, data, mode, colorOf, onFrame);
    let graph;
    try {
      graph = new GL6.Graph({
        container,
        autoResize: true,
        background: heroBackground[mode],
        theme: mode,
        animation: false,
        data,
        node: {
          style: {
            size: (d) => d.data.size,
            fill: colorOf,
            stroke: (d) => (d.data.hub ? (mode === 'dark' ? '#ffffff' : '#ffffff') : colorOf(d)),
            lineWidth: (d) => (d.data.hub ? 1.5 : 0),
            halo: (d) => !!d.data.hub,
            haloStroke: colorOf,
            haloLineWidth: 18,
            haloStrokeOpacity: mode === 'dark' ? 0.35 : 0.25,
          },
          state: {
            active: {
              size: 10,
              lineWidth: 2,
              stroke: mode === 'dark' ? '#ffffff' : core,
              halo: true,
              haloLineWidth: 14,
            },
          },
        },
        edge: {
          style: {
            stroke: colorOf,
            strokeOpacity: (d) => (d.data.cross ? 0.18 : mode === 'dark' ? 0.28 : 0.34),
            lineWidth: (d) => (d.data.cross ? 0.6 : 0.8),
          },
          state: { active: { strokeOpacity: 1, lineWidth: 1.6 } },
        },
        behaviors: [{ type: 'hover-activate', degree: 1 }],
      });
      await graph.render();
    } catch (error) {
      console.warn('GL6 home graph', error);
      graph?.destroy();
      if (ticket !== serial || !container.isConnected) return null;
      container.replaceChildren();
      return heroCanvas(container, data, mode, colorOf, onFrame);
    }
    if (ticket !== serial || !container.isConnected) {
      graph.destroy();
      return null;
    }
    const motion = heroMotion(container);
    const draw = (now) => {
      const { angle, scale, x, y } = motion.pose(now);
      const base = Math.max(container.clientWidth, container.clientHeight) / 1180;
      graph.setViewport({ center: [x, y], zoom: base * scale, rotation: angle }, false);
    };
    draw(performance.now());
    container.classList.add('ready');
    onFrame?.(null, data);
    const stop = heroLoop(container, motion.still ? () => {} : draw, onFrame, data);
    const fit = () => draw(performance.now());
    addEventListener('resize', fit);
    return {
      destroy() {
        stop();
        motion.stop();
        removeEventListener('resize', fit);
        graph.destroy();
      },
    };
  }
  // Draws the same galaxy with the 2D canvas when WebGL2 or the bundle cannot run, so the hero is never
  // an empty backdrop.
  function heroCanvas(container, data, mode, colorOf, onFrame) {
    const canvas = document.createElement('canvas');
    canvas.className = 'hero-canvas';
    container.replaceChildren(canvas);
    const context = canvas.getContext('2d');
    data.renderer = 'Canvas 2D';
    const at = new Map(data.nodes.map((n) => [n.id, n]));
    const motion = heroMotion(container);
    const draw = (now) => {
      const ratio = Math.min(2, devicePixelRatio || 1),
        w = container.clientWidth,
        h = container.clientHeight;
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      const { angle, scale, x, y } = motion.pose(now);
      const zoom = (Math.max(w, h) / 1180) * scale;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.fillStyle = heroBackground[mode];
      context.fillRect(0, 0, w, h);
      context.translate(w / 2, h / 2);
      context.scale(zoom, zoom);
      context.rotate(angle);
      context.translate(-x, -y);
      context.lineWidth = 0.8 / zoom;
      for (const e of data.edges) {
        const a = at.get(e.source).style,
          b = at.get(e.target).style;
        context.globalAlpha = e.data.cross ? 0.18 : mode === 'dark' ? 0.28 : 0.34;
        context.strokeStyle = colorOf(e);
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.stroke();
      }
      for (const n of data.nodes) {
        const r = n.data.size / 2 / zoom;
        context.fillStyle = colorOf(n);
        if (n.data.hub) {
          context.globalAlpha = mode === 'dark' ? 0.35 : 0.25;
          context.beginPath();
          context.arc(n.style.x, n.style.y, r + 9 / zoom, 0, Math.PI * 2);
          context.fill();
        }
        context.globalAlpha = 1;
        context.beginPath();
        context.arc(n.style.x, n.style.y, Math.max(r, 0.8 / zoom), 0, Math.PI * 2);
        context.fill();
      }
    };
    draw(performance.now());
    container.classList.add('ready');
    onFrame?.(null, data);
    const stop = heroLoop(container, motion.still ? () => {} : draw, onFrame, data);
    return {
      destroy() {
        stop();
        motion.stop();
      },
    };
  }
  const sample = [
    ["import { Graph } from '@gaoxiaoqiqi/gl6'", ''],
    ['', ''],
    ['const graph = new Graph({', ''],
    ["  container: 'graph',", ''],
    ['  data: { nodes, edges },', ''],
    ["  layout: { type: 'd3-force' },", ''],
    ["  behaviors: ['drag-canvas', 'zoom-canvas'],", ''],
    ["  plugins: ['minimap', 'tooltip'],", ''],
    ['})', ''],
    ['', ''],
    ['await graph.render()', ''],
  ];
  // Minimal highlighting for the fixed sample; no user text passes through here.
  const highlightLine = (line) =>
    safe(line)
      .replace(/(&#39;|')([^']*)\1/g, '<i class="s">\'$2\'</i>')
      .replace(/\b(import|from|const|new|await)\b/g, '<i class="k">$1</i>')
      .replace(/\b(Graph|render)\b/g, '<i class="f">$1</i>');
  function home() {
    const install = 'npm install @gaoxiaoqiqi/gl6';
    const strip = (offset) => {
      const picks = [];
      for (let i = 0; i < 20; i++) picks.push(rows[(offset + i * 9) % rows.length]);
      const items = picks
        .map(
          (r) =>
            '<a class="mq" href="' +
            href(r.id) +
            '" tabindex="-1"><img loading="lazy" src="' +
            thumb(r) +
            '" alt=""><span>' +
            title(r.item) +
            '</span></a>',
        )
        .join('');
      return '<div class="marquee-track">' + items + items + '</div>';
    };
    const cell = (cls, key, iconName, url, extra = '') =>
      '<a class="cell ' +
      cls +
      ' reveal" href="' +
      url +
      '"><span class="cell-icon">' +
      icon(iconName, 20) +
      '</span><strong>' +
      t(key) +
      '</strong><span class="cell-text">' +
      t(key + 't') +
      '</span>' +
      extra +
      '</a>';
    const layoutsArt =
      '<span class="orbit" aria-hidden="true">' +
      [
        [0, 26, '#5b7cff'],
        [14, 18, '#22c3a6'],
        [28, 12, '#ff7aa8'],
      ]
        .map(([r, sp, c]) => '<i style="--r:' + r + ';--s:' + sp + ';--c:' + c + '"></i>')
        .join('') +
      '<b></b></span><span class="cell-art layouts" aria-hidden="true">' +
      ['force', 'dagre', 'circular', 'radial', 'grid', 'tree', 'mds', 'combo']
        .map((n) => '<i>' + n + '</i>')
        .join('') +
      '</span>';
    const code =
      '<span class="cell-art code" aria-hidden="true"><span class="code-bar"><i></i><i></i><i></i>main.ts</span><pre>' +
      sample.map(([line]) => highlightLine(line)).join('\n') +
      '</pre></span>';
    const meter =
      '<span class="cell-art meter" aria-hidden="true">' +
      [18, 34, 26, 52, 41, 68, 57, 80, 72, 96]
        .map((h, i) => '<i style="--h:' + h + '%;--i:' + i + '"></i>')
        .join('') +
      '</span>';
    return (
      '<div class="landing"><div class="stage-hero"><div id="hero-graph"></div><div class="hero-shade" aria-hidden="true"></div><div class="hero-copy"><a class="badge" href="' +
      href('docs/README') +
      '"><span>v' +
      safe(catalog.package) +
      '</span>' +
      t('heroBadge') +
      icon('arrow', 13) +
      '</a><h1>' +
      t('heroTitle')
        .split('\n')
        .map((line, i) => (i ? '<span class="gradient">' + line + '</span>' : line + '<br>'))
        .join('') +
      '</h1><p>' +
      t('heroLead') +
      '</p><div class="hero-actions"><a class="button primary" href="' +
      href('docs/README') +
      '">' +
      t('quickStart') +
      icon('arrow', 16) +
      '</a><button type="button" class="button ghost" data-goto="catalog">' +
      t('browse') +
      '</button></div><button type="button" class="install" id="install" title="' +
      t('copyInstall') +
      '"><span>$</span><code>' +
      safe(install) +
      '</code>' +
      icon('copy', 15) +
      '</button></div><div class="hero-meta"><span class="live"><b></b>LIVE</span><span id="hero-stats">WebGL2</span><span class="hint">' +
      t('liveCaption') +
      '</span></div></div><div class="marquee" aria-hidden="true">' +
      strip(0) +
      strip(4) +
      '</div><dl class="stats reveal"><div><dt>' +
      rows.length +
      '</dt><dd>' +
      t('statExamples') +
      '</dd></div><div><dt>19</dt><dd>' +
      t('statLayouts') +
      '</dd></div><div><dt>100k</dt><dd>' +
      t('statNodes') +
      '</dd></div><div><dt>0</dt><dd>' +
      t('statDeps') +
      '</dd></div></dl><div class="block"><p class="kicker reveal">Features</p><h2 class="block-title reveal">' +
      t('featuresTitle') +
      '</h2><div class="bento">' +
      cell('wide', 'f1', 'gpu', href('docs/architecture'), meter) +
      cell('', 'f2', 'api', href('docs/migration')) +
      cell('tall', 'f3', 'layout', href('docs/extensions'), layoutsArt) +
      cell('wide code-cell', 'f4', 'edit', href('scene-case/tree-graph/mindmap'), code) +
      cell('', 'f5', 'chart', href('algorithm/case/louvain')) +
      cell('', 'f6', 'puzzle', href('plugin/toolbar/custom')) +
      '</div></div><div class="block"><p class="kicker reveal">Demos</p><h2 class="block-title reveal">' +
      t('demosTitle') +
      '</h2><p class="block-lead reveal">' +
      t('demosLead') +
      '</p><div class="demos">' +
      [
        [EXPLORER, 'explorer', '../../docs/explorer.png', 'featured'],
        ['../index.html', 'lab', '../../docs/workbench.png'],
        ['../playground.html', 'playground', '../../docs/playground.png'],
        ['../analysis.html', 'analysis', '../../docs/analysis.png'],
        ['../stress.html', 'stress', './thumbs/performance-massive-data-60000.jpg'],
      ]
        .map(
          ([url, key, image, extra]) =>
            '<a class="demo reveal' +
            (extra ? ' ' + extra : '') +
            '" href="' +
            url +
            '"><span class="demo-shot"><img loading="lazy" src="' +
            image +
            '" alt=""></span><strong>' +
            t(key) +
            icon('arrow', 15) +
            '</strong><span>' +
            t(key + 'Short') +
            '</span></a>',
        )
        .join('') +
      '</div></div></div>'
    );
  }
  // Pointer-following glow on cards and bento cells.
  function spotlight(scope) {
    const move = (e) => {
      const el = e.target.closest('.cell,.card,.demo');
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--x', e.clientX - r.left + 'px');
      el.style.setProperty('--y', e.clientY - r.top + 'px');
    };
    scope.addEventListener('pointermove', move, { passive: true });
    return () => scope.removeEventListener('pointermove', move);
  }
  function reveal(scope) {
    const els = $$('.reveal', scope);
    if (!('IntersectionObserver' in window)) {
      for (const el of els) el.classList.add('in');
      return () => {};
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
      },
      { root: main, rootMargin: '0px 0px -8% 0px' },
    );
    for (const el of els) observer.observe(el);
    return () => observer.disconnect();
  }
  function list() {
    const railHtml = [],
      html = [home()];
    html.push(
      '<div class="catalog" id="catalog"><div class="catalog-head"><h2 class="block-title">' +
        t('catalogTitle') +
        '</h2><p class="block-lead">' +
        t('catalogLead') +
        '</p></div><div class="catalog-bar"><label class="card-filter">' +
        icon('search', 15) +
        '<input id="card-filter" type="search" autocomplete="off" aria-label="' +
        t('filterCards') +
        '" placeholder="' +
        t('filterCards') +
        '"><span id="card-count">' +
        rows.length +
        '</span></label><div class="tabs" role="tablist">' +
        catalog.sections
          .map(
            (section) =>
              '<button type="button" class="tab" data-jump="' +
              section.key +
              '">' +
              icon(section.key, 14) +
              title(section) +
              '</button>',
          )
          .join('') +
        '</div><div class="groups"></div></div>',
    );
    for (const section of catalog.sections) {
      const groups = section.groups,
        items = groups.flatMap((g) => g.items);
      railHtml.push(
        '<div class="rail-section"><button class="navitem" data-rail="' +
          section.key +
          '">' +
          icon(section.key, 16) +
          title(section) +
          '</button></div>',
      );
      html.push(
        '<section id="' +
          section.key +
          '"><h2><span class="section-icon">' +
          icon(section.key, 18) +
          '</span><span>' +
          title(section) +
          '</span><small>' +
          count(items.length) +
          '</small></h2>',
      );
      for (const group of groups) {
        const key = section.key + '-' + group.key;
        html.push(
          '<div class="group" data-group="' +
            key +
            '"><h3 id="' +
            key +
            '">' +
            title(group) +
            '<small>' +
            group.items.length +
            '</small></h3><div class="cards">',
        );
        for (const item of group.items) {
          const row = paths.get([section.key, group.key, item.slug].join('/'));
          html.push(
            '<a class="card" data-index="' +
              row.index +
              '" href="' +
              href(row.id) +
              '"><span class="thumb"><img loading="lazy" width="640" height="400" src="' +
              thumb(row) +
              '" alt=""></span><span class="card-title">' +
              title(item) +
              '<i class="go">' +
              icon('arrow', 15) +
              '</i></span></a>',
          );
        }
        html.push('</div></div>');
      }
      html.push('</section>');
    }
    html.push('<p class="no-cards" hidden>' + t('noCards') + '</p></div>');
    rail.innerHTML = mobileNav() + railHtml.join('');
    main.innerHTML = html.join('');
    main.scrollTop = listPosition;
    document.title = 'GL6 · ' + t('examples');
    const tabs = $$('.tab', main);
    const sections = $$('section', main);
    const groupsBar = $('.groups', main);
    let active;
    const showGroups = (index) => {
      const section = catalog.sections[index];
      groupsBar.innerHTML = section.groups
        .map(
          (group) =>
            '<button type="button" class="pill" data-jump="' +
            section.key +
            '-' +
            group.key +
            '">' +
            title(group) +
            '</button>',
        )
        .join('');
    };
    const track = () => {
      let current = 0;
      const bar = $('.catalog-bar', main);
      const y = bar.getBoundingClientRect().bottom + 40;
      const visible = sections.filter((s) => !s.hidden);
      for (const s of visible) if (s.getBoundingClientRect().top < y) current = sections.indexOf(s);
      if (main.scrollTop + main.clientHeight >= main.scrollHeight - 2 && visible.length)
        current = sections.indexOf(visible[visible.length - 1]);
      bar.classList.toggle('stuck', bar.getBoundingClientRect().top <= main.getBoundingClientRect().top + 1);
      if (current === active) return;
      tabs[active]?.removeAttribute('aria-current');
      tabs[current].setAttribute('aria-current', 'location');
      const strip = tabs[current].parentElement;
      strip.scrollLeft = tabs[current].offsetLeft - strip.offsetLeft - 12;
      active = current;
      showGroups(current);
    };
    track();
    main.addEventListener('scroll', track, { passive: true });
    main.addEventListener('click', (e) => {
      const button = e.target.closest('[data-jump],[data-goto]');
      if (!button || !main.contains(button)) return;
      jump(document.getElementById(button.dataset.jump || button.dataset.goto));
    });
    for (const button of $$('[data-rail]', rail))
      button.onclick = () => {
        toggleRail(false);
        jump(document.getElementById(button.dataset.rail));
      };
    $('#install').onclick = () => copyText($('#install code').textContent);
    const cards = $$('a.card', main);
    $('#card-filter').oninput = (e) => {
      const query = e.target.value;
      let shown = 0;
      for (const card of cards) {
        const hit = !query.trim() || matches(rows[card.dataset.index], query);
        card.hidden = !hit;
        shown += hit;
      }
      for (const group of $$('.group', main)) group.hidden = !$('a.card:not([hidden])', group);
      for (const section of sections) section.hidden = !$('a.card:not([hidden])', section);
      $('#card-count').textContent = shown;
      $('.no-cards', main).hidden = shown > 0;
      active = undefined;
      track();
    };
    const ticket = serial;
    let graph = null,
      gone = false;
    const stats = $('#hero-stats');
    const report = (fps, data) => {
      if (!stats.isConnected) return;
      stats.textContent =
        data.nodes.length.toLocaleString() +
        (english ? ' nodes · ' : ' 个节点 · ') +
        data.edges.length.toLocaleString() +
        (english ? ' edges · ' : ' 条边 · ') +
        (data.renderer || 'WebGL2') +
        (fps ? ' · ' + fps + ' fps' : '');
    };
    let run = 0;
    const start = () => {
      const mine = ++run;
      return heroGraph($('#hero-graph'), ticket, report).then((g) => {
        if (gone || mine !== run) g?.destroy();
        else graph = g;
      });
    };
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 60));
    idle(start);
    // The galaxy is drawn in the page's colors, so a theme switch draws it again.
    const retheme = () => {
      graph?.destroy();
      graph = null;
      const box = $('#hero-graph');
      box.classList.remove('ready', 'failed');
      box.replaceChildren();
      start();
    };
    addEventListener('gl6:theme', retheme);
    const unspot = spotlight(main);
    const unreveal = reveal(main);
    cleanup = () => {
      gone = true;
      graph?.destroy();
      removeEventListener('gl6:theme', retheme);
      unspot();
      unreveal();
      listPosition = main.scrollTop;
      main.removeEventListener('scroll', track);
    };
  }
  function detailRail(current) {
    rail.innerHTML =
      mobileNav() +
      '<div class="rail-filter"><label>' +
      icon('search', 14) +
      '<input id="rail-query" type="search" aria-label="' +
      t('filter') +
      '" placeholder="' +
      t('railFind') +
      '"></label>' +
      btn('collapse') +
      '</div><div id="sections"></div>';
    const target = $('#sections');
    function render(query = '') {
      let result = '';
      for (const section of catalog.sections) {
        let text = '';
        for (const group of section.groups) {
          const hits = group.items
            .map((item) => paths.get([section.key, group.key, item.slug].join('/')))
            .filter((r) => matches(r, query));
          if (!hits.length) continue;
          text +=
            '<details class="sub" ' +
            (query || group === current.group ? 'open' : '') +
            '><summary>' +
            title(group) +
            arrow +
            '</summary>';
          text += hits
            .map(
              (r) =>
                '<a class="minicard" href="' +
                href(r.id) +
                '" aria-label="' +
                title(r.item) +
                '" title="' +
                title(r.item) +
                '" ' +
                (r === current ? 'aria-current="page"' : '') +
                '><img loading="lazy" src="' +
                thumb(r) +
                '" alt=""><span>' +
                title(r.item) +
                '</span></a>',
            )
            .join('');
          text += '</details>';
        }
        if (text)
          result +=
            '<details ' +
            (query || section === current.section ? 'open' : '') +
            '><summary>' +
            icon(section.key, 16) +
            title(section) +
            arrow +
            '</summary>' +
            text +
            '</details>';
      }
      target.innerHTML = result || '<p class="rail-empty">' + t('empty') + '</p>';
      if (!query) {
        const selected = $('[aria-current]', target);
        if (selected) selected.scrollIntoView({ block: 'nearest' });
      } else rail.scrollTop = 0;
    }
    render();
    $('#rail-query').oninput = (e) => render(e.target.value);
    $('#collapse').onclick = () => {
      const sections = $$('details', target),
        open = sections.every((el) => !el.open);
      for (const el of sections) el.open = open;
      rail.scrollTop = 0;
    };
  }
  function docHits(query) {
    const all = window.GL6Docs;
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!all || !words.length) return [];
    const hits = [];
    for (const [id, chapter] of Object.entries(all)) {
      const name = id === 'README' ? 'GL6 · 快速开始' : chapter.title;
      const headings = [...chapter.html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) =>
        m[1].replace(/<[^>]+>/g, ''),
      );
      for (const [i, text] of [name, ...headings].entries()) {
        const haystack = (name + ' ' + text).toLowerCase();
        if (words.every((w) => haystack.includes(w))) hits.push({ id, name, text, i });
      }
    }
    return hits.slice(0, 6);
  }
  function searchResults() {
    const query = $('#query').value;
    const matching = rows.filter((r) => matches(r, query));
    const docsFound = docHits(query);
    $('#results').innerHTML =
      (docsFound.length
        ? '<p class="results-label">' +
          t('docResults') +
          '</p>' +
          docsFound
            .map(
              (d) =>
                '<a tabindex="-1" class="doc-hit" href="' +
                href('docs/' + d.id) +
                '"><span class="doc-icon">' +
                icon('doc', 18) +
                '</span><span>' +
                safe(d.i ? d.text : d.name) +
                '<small>' +
                safe(d.i ? d.name : t('docs')) +
                '</small></span></a>',
            )
            .join('') +
          (matching.length ? '<p class="results-label">' + t('exampleResults') + '</p>' : '')
        : '') +
        matching
          .map(
            (r) =>
              '<a tabindex="-1" href="' +
              href(r.id) +
              '"><img loading="lazy" src="' +
              thumb(r) +
              '" alt=""><span>' +
              title(r.item) +
              '<small>' +
              title(r.section) +
              ' / ' +
              title(r.group) +
              '</small></span></a>',
          )
          .join('') || (docsFound.length ? '' : '<p class="rail-empty">' + t('empty') + '</p>');
    $('#results').scrollTop = 0;
    moveSearch(0, true);
  }
  function moveSearch(i, absolute = false) {
    const els = $$('#results a');
    if (!els.length) return;
    els[searchCursor]?.classList.remove('active');
    searchCursor = ((absolute ? 0 : searchCursor) + i + els.length) % els.length;
    els[searchCursor].classList.add('active');
    els[searchCursor].scrollIntoView({ block: 'nearest' });
  }
  function openSearch() {
    if (search.open) return;
    $('#query').value = '';
    search.showModal();
    searchResults();
    $('#query').focus();
    asset('docs')
      .then(() => {
        if (search.open && $('#query').value) searchResults();
      })
      .catch(() => {});
  }
  $('#find').onclick = openSearch;
  $('#query').oninput = searchResults;
  $('#query').onkeydown = (e) => {
    if (e.isComposing) return;
    if (['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'Enter') $('#results a.active')?.click();
      else moveSearch(e.key === 'ArrowDown' ? 1 : -1);
    }
  };
  for (const dlg of [info, search])
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  async function docs(name, ticket) {
    await asset('docs');
    if (ticket !== serial) return;
    const all = window.GL6Docs;
    const chapter = Object.hasOwn(all, name) ? all[name] : null;
    if (!chapter) return missing();
    document.title = chapter.title + ' · GL6';
    const label = (id) => safe(id === 'README' ? 'GL6 · 快速开始' : all[id].title);
    const grouped = docGroups.map(([, ids]) => ids).flat();
    const groups = [...docGroups, ['docs', Object.keys(all).filter((id) => !grouped.includes(id))]];
    rail.innerHTML =
      mobileNav() +
      groups
        .map(([key, ids]) => [key, ids.filter((id) => Object.hasOwn(all, id))])
        .filter(([, ids]) => ids.length)
        .map(
          ([key, ids]) =>
            '<p class="rail-label">' +
            t(key) +
            '</p>' +
            ids
              .map(
                (id) =>
                  '<a class="navitem" data-doc="' +
                  id +
                  '" href="' +
                  href('docs/' + id) +
                  '" ' +
                  (name === id ? 'aria-current="page"' : '') +
                  '>' +
                  label(id) +
                  '</a>',
              )
              .join(''),
        )
        .join('');
    const order = $$('a[data-doc]', rail).map((a) => a.dataset.doc);
    const at = order.indexOf(name);
    const pagerLink = (id, cls, key) =>
      id
        ? '<a class="' +
          cls +
          '" href="' +
          href('docs/' + id) +
          '"><small>' +
          t(key) +
          '</small>' +
          label(id) +
          '</a>'
        : '';
    main.innerHTML =
      '<div class="doc-column"><nav class="crumbs" aria-label="breadcrumb"><a href="' +
      href('docs/README') +
      '">' +
      t('docs') +
      '</a>/<span>' +
      label(name) +
      '</span></nav><article class="prose">' +
      chapter.html +
      '</article><nav class="doc-pager">' +
      pagerLink(order[at - 1], 'prev', 'previous') +
      pagerLink(order[at + 1], 'next', 'following') +
      '</nav></div><nav class="toc" aria-label="' +
      t('onPage') +
      '"></nav>';
    const headings = $$('.prose h2', main);
    const toc = $('.toc', main);
    if (headings.length < 2) toc.remove();
    else {
      toc.innerHTML =
        '<strong>' +
        t('onPage') +
        '</strong>' +
        headings
          .map((h, i) => {
            h.id = 'section-' + (i + 1);
            return (
              '<a href="' +
              href('docs/' + name) +
              '" data-anchor="' +
              h.id +
              '">' +
              safe(h.textContent) +
              '</a>'
            );
          })
          .join('');
      const links = $$('a', toc);
      for (const a of links)
        a.onclick = (e) => {
          e.preventDefault();
          jump(document.getElementById(a.dataset.anchor));
        };
      let active;
      const spy = () => {
        const y = main.getBoundingClientRect().top + 90;
        let current = 0;
        headings.forEach((h, i) => {
          if (h.getBoundingClientRect().top < y) current = i;
        });
        if (main.scrollTop + main.clientHeight >= main.scrollHeight - 2) current = headings.length - 1;
        if (current === active) return;
        links[active]?.classList.remove('active');
        links[current].classList.add('active');
        active = current;
      };
      spy();
      main.addEventListener('scroll', spy, { passive: true });
      cleanup = () => main.removeEventListener('scroll', spy);
    }
    localLinks(document);
  }
  function missing() {
    main.innerHTML =
      '<article class="prose"><h2>404 · ' +
      t('unknown') +
      '</h2><a href="' +
      href('') +
      '">← ' +
      t('all') +
      '</a></article>';
    rail.innerHTML = mobileNav();
  }
  function showMarkdown(row, entry, codes) {
    const text =
      '# ' +
      (english ? row.item.en : row.item.title) +
      '\n\n' +
      entry.hint +
      '\n\n' +
      (entry.note ? entry.note + '\n\n' : '') +
      '> GL6 ' +
      catalog.package +
      ' · ' +
      row.id +
      '\n\n' +
      Object.entries(codes)
        .map(([name, value]) => '## ' + name + '\n\n~~~js\n' + value.trim() + '\n~~~\n')
        .join('\n') +
      '\n[' +
      t('original') +
      '](' +
      origin(row) +
      ')\n';
    $('strong', info).textContent = english ? 'Example Markdown' : '示例 Markdown';
    $('article', info).innerHTML =
      '<p><a id="save-md" href="#">↓ Markdown</a> · <a href="' +
      origin(row) +
      '" target="_blank" rel="noopener noreferrer">' +
      t('original') +
      ' ↗</a></p><pre></pre>';
    $('pre', info).textContent = text;
    $('#save-md').onclick = (e) => {
      e.preventDefault();
      save(text, 'text/markdown', downloadName(row, 'md'));
    };
    info.showModal();
    $('article', info).scrollTop = 0;
  }
  async function copyText(text) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(text);
    } catch {
      const temp = document.createElement('textarea');
      Object.assign(temp.style, { position: 'fixed', left: '-100vw', top: '0' });
      document.body.append(temp);
      temp.value = text;
      temp.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
      } finally {
        temp.remove();
      }
      if (!ok) {
        $('strong', info).textContent = t('failCopy');
        $('article', info).innerHTML = '<textarea style="width:100%;height:300px"></textarea>';
        const out = $('textarea', info);
        out.value = text;
        info.showModal();
        out.select();
        return;
      }
    }
    status(t('copied'));
  }
  // The same slug occurs in multiple sections, e.g. several 'basic' pages.
  function downloadName(row, ext) {
    return 'gl6-' + row.id.replaceAll('/', '-') + '.' + ext;
  }
  function save(content, type, filename) {
    const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
  }
  function resizeSplit(separator) {
    const set = (pct) => {
      splitWidth = Math.min(68, Math.max(26, pct));
      main.style.setProperty('--code-width', splitWidth + '%');
      separator.setAttribute('aria-valuenow', String(Math.round(100 - splitWidth)));
      edit?.measure?.();
    };
    set(splitWidth);
    const end = () => main.classList.remove('resizing');
    separator.onpointerdown = (e) => {
      if (e.button !== 0) return;
      separator.setPointerCapture(e.pointerId);
      main.classList.add('resizing');
    };
    separator.onpointermove = (e) => {
      if (!separator.hasPointerCapture(e.pointerId)) return;
      const r = main.getBoundingClientRect();
      set(((r.right - e.clientX) * 100) / r.width);
    };
    separator.onlostpointercapture = end;
    separator.onpointercancel = end;
    separator.ondblclick = () => set(40);
    separator.onkeydown = (e) => {
      if (['ArrowLeft', 'ArrowRight'].includes(e.key)) set(splitWidth + (e.key === 'ArrowLeft' ? 2 : -2));
    };
  }
  async function detail(row, ticket) {
    const name = english ? row.item.en : row.item.title;
    const nav = (step, key) =>
      rows[row.index + step]
        ? '<a class="icon desktop-control" href="' +
          href(rows[row.index + step].id) +
          '" title="' +
          t(key) +
          ' · ' +
          title(rows[row.index + step].item) +
          '" aria-label="' +
          t(key) +
          '">' +
          icon(key) +
          '</a>'
        : '';
    document.title = name + ' · ' + t('examples') + ' · GL6';
    detailRail(row);
    main.innerHTML =
      '<section class="preview"><div class="preview-title"><div class="heading"><nav class="crumbs" aria-label="breadcrumb"><a href="' +
      href('') +
      '">' +
      t('examples') +
      '</a>' +
      icon('next', 12) +
      '<span>' +
      title(row.section) +
      '</span>' +
      icon('next', 12) +
      '<span>' +
      title(row.group) +
      '</span></nav><h1>' +
      title(row.item) +
      '</h1></div><div>' +
      '<button class="text-action" id="markdown">' +
      t('markdown') +
      '</button>' +
      btn('expand', 'expand', 'desktop-control') +
      btn('code', 'code', 'mobile-control') +
      '</div></div>' +
      '<div id="stage" aria-busy="true"><div id="loading" role="status"><div class="spinner"></div>' +
      t('loading') +
      '</div><div id="stage-error" hidden role="alert"></div></div>' +
      '<div class="preview-foot"><span id="hint"></span><a target="_blank" rel="noopener noreferrer" href="' +
      origin(row) +
      '">' +
      t('original') +
      icon('external', 13) +
      '</a><div class="pager">' +
      nav(-1, 'prev') +
      nav(1, 'next') +
      '</div></div></section>' +
      '<div role="separator" id="separator" tabindex="0" aria-orientation="vertical" aria-label="' +
      t('resize') +
      '" aria-valuemin="32" aria-valuemax="74"></div>' +
      '<section id="source"><header><strong>' +
      t('source') +
      '</strong><div class="actions">' +
      btn('reset') +
      btn('auto') +
      btn('copy') +
      btn('share') +
      btn('download') +
      btn('run') +
      '<button type="button" id="preview" class="icon mobile-control" title="' +
      t('preview') +
      '" aria-label="' +
      t('preview') +
      '">' +
      icon('close') +
      '</button>' +
      '</div></header><div id="tabs" role="tablist" aria-label="' +
      t('source') +
      '"></div><div id="editor" role="tabpanel"></div></section>';
    const stage = $('#stage'),
      loading = $('#loading'),
      tabs = $('#tabs'),
      editor = $('#editor');
    const showCode = (on) => {
      main.classList.toggle('code-open', on);
      if (on) edit?.measure?.();
    };
    $('#code').onclick = () => showCode(true);
    $('#preview').onclick = () => showCode(false);
    $('#expand').onclick = () => {
      main.classList.toggle('preview-only');
      edit?.measure?.();
    };
    resizeSplit($('#separator'));
    let frame,
      entry,
      files,
      original,
      active = 'index.js',
      pending,
      readyTimer,
      discard = false;
    const onMessage = (event) => {
      if (event.source !== frame?.contentWindow || event.data?.channel !== 'gl6-example') return;
      const { type, msg } = event.data;
      if (type !== 'error' && type !== 'ready') return;
      clearTimeout(readyTimer);
      loading.hidden = true;
      stage.setAttribute('aria-busy', 'false');
      frame.dataset.state = type;
      if (type === 'error') status(msg);
    };
    addEventListener('message', onMessage);
    cleanup = () => {
      discard = true;
      clearTimeout(pending);
      clearTimeout(readyTimer);
      removeEventListener('message', onMessage);
      edit?.destroy?.();
      edit = null;
      frame?.remove();
    };
    const state = (enabled) => {
      for (const el of $$('#source header button:not(#preview),#markdown')) el.disabled = !enabled;
    };
    state(false);
    function createPage() {
      return page({ entry, codes: files, title: name });
    }
    function run(open = true) {
      if (discard || !files) return;
      clearTimeout(pending);
      clearTimeout(readyTimer);
      if (open) showCode(false);
      frame?.remove();
      stage.setAttribute('aria-busy', 'true');
      loading.hidden = false;
      frame = document.createElement('iframe');
      frame.title = name;
      frame.dataset.state = 'loading';
      frame.dataset.example = row.id;
      frame.setAttribute('sandbox', 'allow-scripts allow-downloads allow-modals');
      frame.setAttribute('allow', 'fullscreen');
      frame.srcdoc = createPage();
      stage.prepend(frame);
      readyTimer = setTimeout(() => {
        if (!loading.hidden) {
          loading.hidden = true;
          status(
            english
              ? 'Still running. Check the source if the preview stays empty.'
              : '仍在执行。若持续空白，请检查源码。',
          );
        }
      }, 30000);
    }
    const changed = () => {
      const dirty = Object.keys(files).some((f) => files[f] !== original[f]);
      if (dirty) cache.set(row.id, files);
      else cache.delete(row.id);
      for (const button of $$('button', tabs))
        button.classList.toggle('changed', files[button.dataset.file] !== original[button.dataset.file]);
    };
    function select(file) {
      active = file;
      edit?.destroy?.();
      editor.replaceChildren();
      for (const button of $$('button', tabs)) {
        const current = button.dataset.file === active;
        button.setAttribute('aria-selected', String(current));
        button.tabIndex = current ? 0 : -1;
        if (current) editor.setAttribute('aria-labelledby', button.id);
      }
      const update = (v) => {
        files[active] = v;
        changed();
        clearTimeout(pending);
        if (auto) pending = setTimeout(() => run(false), 620);
      };
      if (window.createGL6Editor) edit = window.createGL6Editor(editor, files[file], update, run);
      else {
        const field = document.createElement('textarea');
        field.spellcheck = false;
        field.setAttribute('aria-label', 'JavaScript');
        field.value = files[file];
        field.oninput = () => update(field.value);
        editor.append(field);
        edit = { destroy: () => field.remove(), focus: () => field.focus() };
      }
    }
    try {
      const editorReady = asset('editor').catch(() => null);
      await asset('cases');
      if (ticket !== serial) return;
      entry = window.GL6Examples[row.id];
      $('#hint').textContent = entry.hint;
      $('#hint').title = entry.note || entry.hint;
      await Promise.all([editorReady, asset('core'), ...entry.libraries.map(asset)]);
      if (ticket !== serial) return;
      original = sources(entry);
      files = cache.get(row.id) || { ...original };
      for (const name of Object.keys(files)) {
        const tab = document.createElement('button');
        tab.setAttribute('role', 'tab');
        tab.id = 'source-' + String(tabs.children.length);
        tab.setAttribute('aria-controls', 'editor');
        tab.dataset.file = name;
        tab.textContent = name === 'index.js' ? t('source') : name;
        tab.onclick = () => {
          if (active !== name) select(name);
        };
        tab.onkeydown = (event) => {
          const list = $$('button', tabs);
          const index = list.indexOf(tab);
          const next = {
            ArrowLeft: (index + list.length - 1) % list.length,
            ArrowRight: (index + 1) % list.length,
            Home: 0,
            End: list.length - 1,
          }[event.key];
          if (next !== undefined) {
            event.preventDefault();
            list[next].focus();
            list[next].click();
          }
        };
        tabs.append(tab);
      }
      select(active);
      changed();
      $('#auto').setAttribute('aria-pressed', String(auto));
      $('#auto').onclick = () => {
        auto = !auto;
        clearTimeout(pending);
        $('#auto').setAttribute('aria-pressed', String(auto));
        status(t(auto ? 'autoOn' : 'autoOff'));
        if (auto) run(false);
      };
      $('#markdown').onclick = () => showMarkdown(row, entry, files);
      $('#share').onclick = () => copyText(location.href);
      $('#copy').onclick = () => copyText(files[active]);
      $('#download').onclick = () => save(createPage(), 'text/html', downloadName(row, 'html'));
      $('#run').onclick = () => run();
      $('#reset').onclick = () => {
        files = { ...original };
        select('index.js');
        changed();
        run();
        status(t('saved'));
      };
      state(true);
      run();
    } catch (error) {
      if (ticket !== serial) return;
      loading.hidden = true;
      stage.setAttribute('aria-busy', 'false');
      $('#stage-error').textContent = error.message;
      $('#stage-error').hidden = false;
      throw error;
    }
  }
  async function draw() {
    const ticket = ++serial;
    if (alias) english = location.pathname.startsWith('/en/');
    cleanup();
    cleanup = () => {};
    toggleRail(false);
    const path = routePath();
    route = path;
    const mode = path.startsWith('docs/') ? 'docs' : !path ? 'gallery' : 'detail';
    body.dataset.mode = mode;
    main.className = mode;
    main.replaceChildren();
    rail.replaceChildren();
    main.scrollTop = rail.scrollTop = 0;
    header();
    for (const a of $$('#top nav a')) {
      const current = mode === 'docs' ? (path === 'docs/api' ? 'api' : 'docs') : 'gallery';
      if (a.dataset.page === current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    if (mode === 'gallery') list();
    else if (mode === 'docs') await docs(path.slice(5), ticket);
    else if (paths.has(path)) await detail(paths.get(path), ticket);
    else missing();
    if (ticket === serial) localLinks(document);
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu summary')) $('.menu').open = false;
    const a = e.target.closest('a[href]');
    if (
      !a ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey ||
      a.download ||
      a.target === '_blank' ||
      e.defaultPrevented
    )
      return;
    const url = a.getAttribute('href');
    const internal = url.startsWith('#/') || (alias && /^\/(zh|en)\/examples\//.test(url));
    if (!internal) return;
    e.preventDefault();
    search.close();
    info.close();
    toggleRail(false);
    const path = url.startsWith('#/')
      ? url.slice(2)
      : url.replace(/^\/(zh|en)\/examples\//, '').replace(/\/$/, '');
    if (!path && !route) {
      main.scrollTop = 0;
      return;
    }
    if (path === route) return;
    go(path);
  });
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      toggleRail(false);
      $('.menu').open = false;
    }
    if (search.open || info.open || e.defaultPrevented) return;
    const typing = e.target.closest('input,textarea,[contenteditable]');
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && $('#run')) {
      e.preventDefault();
      $('#run').click();
      return;
    }
    if (!typing && (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'))) {
      e.preventDefault();
      openSearch();
    }
  });
  matchMedia('(max-width:980px)').addEventListener('change', () => toggleRail(false));
  $('#toggle-rail').onclick = () => toggleRail(!document.body.classList.contains('rail-open'));
  $('#backdrop').onclick = () => toggleRail(false);
  $('#language').onclick = () => {
    english = !english;
    storage('lang', english ? 'en' : 'zh');
    if (alias) history.pushState(null, '', href(route));
    draw();
  };
  $('#theme').onclick = () => {
    const on = !dark();
    document.documentElement.classList.toggle('dark', on);
    try {
      localStorage.setItem('gl6:theme', on ? 'dark' : 'light');
    } catch {}
    $('#theme').innerHTML = icon(on ? 'sun' : 'moon', 17);
    dispatchEvent(new Event('gl6:theme'));
  };
  addEventListener(alias ? 'popstate' : 'hashchange', draw);
  draw();
})();
