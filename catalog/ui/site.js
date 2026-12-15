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
  const messages = {
    announcement: [
      'GL6 图可视化示例库 · 直接修改源码，运行并下载独立网页。',
      'GL6 graph examples · Edit, run and download a standalone page.',
    ],
    start: ['使用指南 →', 'Get started →'],
    dismiss: ['关闭公告', 'Dismiss'],
    menu: ['切换目录', 'Menu'],
    find: ['搜索…', 'Search…'],
    docs: ['文档', 'Docs'],
    examples: ['图表示例', 'Examples'],
    lab: ['工作台', 'Workbench'],
    playground: ['数据试验台', 'Playground'],
    migration: ['兼容说明', 'Migration'],
    performance: ['性能报告', 'Performance'],
    testing: ['验收记录', 'Tests'],
    licenses: ['第三方声明', 'Third-party licenses'],
    language: ['English', '中文'],
    origin: ['打开 G6 参考目录', 'Open G6 reference'],
    close: ['关闭', 'Close'],
    keys: ['↑ ↓ 选择　Enter 打开　Esc 取消', '↑ ↓ Select　Enter Open　Esc Cancel'],
    empty: ['没有找到匹配的示例', 'No matches'],
    filter: ['搜索名称或路径…', 'Search by name or path…'],
    loading: ['示例加载中…', 'Loading example…'],
    reset: ['恢复本例全部文件', 'Reset all files'],
    copy: ['复制当前文件', 'Copy file'],
    source: ['源码', 'Source'],
    auto: ['停止输入后自动运行', 'Run after editing'],
    run: ['运行（Ctrl / ⌘ + Enter）', 'Run (Ctrl / ⌘ + Enter)'],
    download: ['下载独立 HTML', 'Download HTML'],
    preview: ['返回预览', 'Preview'],
    code: ['查看源码', 'View source'],
    markdown: ['查看 Markdown', 'View Markdown'],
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
    heroEyebrow: ['WebGL2 · TypeScript · G6 5.x 风格 API', 'WebGL2 · TypeScript · G6 5.x-style API'],
    heroTitle: ['在浏览器里流畅地画关系图', 'Fast, interactive graphs in the browser'],
    heroLead: [
      'GL6 用 WebGL2 绘制二维图，沿用 G6 的数据、配置和方法名。下面每个示例都能在线修改、运行，并下载为独立网页。',
      'GL6 draws 2D graphs with WebGL2 and keeps G6’s data, options and method names. Every example below can be edited, run and downloaded as a standalone page.',
    ],
    quickStart: ['快速开始', 'Get started'],
    browse: ['浏览示例', 'Browse examples'],
    copyInstall: ['复制安装命令', 'Copy install command'],
    statExamples: ['可编辑示例', 'editable examples'],
    statSections: ['分类', 'categories'],
    statGroups: ['分组', 'groups'],
    statLayouts: ['内置布局', 'built-in layouts'],
    demos: ['完整演示', 'Full demos'],
    labText: [
      '六种场景的交互工作台：邻居、折叠、框选、连线与撤销。',
      'Six scenes with neighbours, collapse, selection, linking and undo.',
    ],
    playgroundText: [
      '拖入自己的 JSON，试用布局、改色、组合与导出。',
      'Drop in your own JSON to try layouts, styling, combos and export.',
    ],
    analysis: ['路网分析', 'Network analysis'],
    analysisText: [
      '带权最短路径、PageRank、时间轴和集合轮廓。',
      'Weighted shortest paths, PageRank, a timeline and set outlines.',
    ],
    stress: ['大图测试', 'Stress test'],
    stressText: [
      '在 1,000 至 100,000 个节点之间切换并实时更新。',
      'Switch between 1,000 and 100,000 nodes with live updates.',
    ],
    categories: ['按分类浏览', 'Browse by category'],
    onPage: ['本页内容', 'On this page'],
    previous: ['上一篇', 'Previous'],
    following: ['下一篇', 'Next'],
    groupStart: ['入门', 'Get started'],
    groupGuides: ['指南', 'Guides'],
    groupDeep: ['深入', 'In depth'],
  };
  const docGroups = [
    ['groupStart', ['README', 'gallery', 'playground']],
    ['groupGuides', ['api', 'extensions', 'migration']],
    ['groupDeep', ['architecture', 'performance', 'testing']],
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
    menu: 'M3 6h18M3 12h18M3 18h18',
    close: 'M6 6l12 12M6 18 18 6',
    down: 'M5 9l7 7 7-7',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
    translate: 'M2 5h13m-7-3v3m4 0c-1 6-5 11-10 13m2-9c2 3 4 5 7 6m1 7 5-13 5 13m-8-4h6',
    external: 'M14 3h7v7M21 3 10 14m0-10H4v16h16v-6',
    collapse: 'M3 4h18M7 14l5-5 5 5m-5-5v12',
    reset: 'M4 4v6h6M4 10a8 8 0 1 1 .6 6',
    copy: 'M8 8h13v13H8ZM4 16H3V3h13v1',
    auto: 'm13 2-9 12h7l-1 8 10-13h-8Z',
    run: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 8l6 4-6 4Z',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    expand: 'M3 10V3h7M14 3h7v7M3 14v7h7m4 0h7v-7',
    share: 'M9 15l6-6m-5-2 3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 1 1-7-7l3-3',
    code: 'm7 5-6 7 6 7m10-14 6 7-6 7m-3-16-4 18',
    prev: 'm15 5-7 7 7 7',
    next: 'm9 5 7 7-7 7',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    lab: 'M3 4h18v12H3ZM8 20h8m-4-4v4M7 12l3-3 3 2 4-4',
    playground: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
    analysis: 'M5 16V9m7 7V4m7 12v-5M3 20h18',
    stress: 'M12 14l4-4M3.3 19a10 10 0 1 1 17.4 0',
  };
  icons['scene-case'] = icons.algorithm = icons.feature;
  icons.performance = icons.layout;
  const icon = (type, size = 16) =>
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[type] +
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
  function header() {
    document.documentElement.lang = english ? 'en' : 'zh-CN';
    for (const el of $$('[data-t]')) el.textContent = t(el.dataset.t);
    for (const el of $$('[data-tip]')) {
      el.title = t(el.dataset.tip);
      el.setAttribute('aria-label', el.title);
    }
    for (const el of $$('[data-icon]'))
      el.innerHTML = icon(el.dataset.icon, el.closest('header,.dialog-title') ? 18 : 16);
    $('#version').textContent = catalog.package;
    $('#notice').hidden = storage('notice') === '0';
    rail.setAttribute('aria-label', english ? 'Contents' : '目录');
    $('#find').setAttribute('aria-label', t('find'));
    $('#backdrop').setAttribute('aria-label', t('close'));
    $('#query').placeholder = t('filter');
    $('#query').setAttribute('aria-label', t('filter'));
    $('#g6-site').href = origin();
    $('#toggle-rail').setAttribute('aria-expanded', String(document.body.classList.contains('rail-open')));
  }
  function toggleRail(open) {
    if (open && innerWidth > 980) return;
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
  function jump(el) {
    main.scrollTop = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 32;
  }
  // Decorative network drawn once per render; seeded so the picture is stable between visits.
  function heroArt() {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const hubs = [
      [250, 170, '#305dd6'],
      [120, 92, '#159c81'],
      [390, 88, '#7359cc'],
      [110, 270, '#e08a2c'],
      [392, 272, '#d0587e'],
    ];
    const nodes = [],
      edges = [];
    hubs.forEach(([x, y, color], h) => {
      nodes.push({ x, y, r: h ? 11 : 16, color, hub: true });
      if (h) edges.push([0, nodes.length - 1, color]);
      const n = h ? 5 : 0;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand() * 0.8 + h;
        const d = 46 + rand() * 26;
        nodes.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.85, r: 4 + rand() * 2.5, color });
        edges.push([nodes.findIndex((p) => p.x === x && p.y === y), nodes.length - 1, color]);
      }
    });
    for (let i = 0; i < 6; i++) {
      const a = 1 + Math.floor(rand() * (nodes.length - 1)),
        b = 1 + Math.floor(rand() * (nodes.length - 1));
      if (nodes[a].color !== nodes[b].color) edges.push([a, b, '#9fb0cc', true]);
    }
    return (
      '<svg class="hero-art" viewBox="0 0 500 350" aria-hidden="true">' +
      edges
        .map(
          ([a, b, color, dashed], i) =>
            '<line x1="' +
            nodes[a].x.toFixed(1) +
            '" y1="' +
            nodes[a].y.toFixed(1) +
            '" x2="' +
            nodes[b].x.toFixed(1) +
            '" y2="' +
            nodes[b].y.toFixed(1) +
            '" stroke="' +
            color +
            '"' +
            (dashed ? ' class="dashed"' : ' style="--d:' + ((i * 0.37) % 3).toFixed(2) + 's"') +
            '/>',
        )
        .join('') +
      nodes
        .map(
          (n, i) =>
            '<circle cx="' +
            n.x.toFixed(1) +
            '" cy="' +
            n.y.toFixed(1) +
            '" r="' +
            n.r.toFixed(1) +
            '" fill="' +
            (n.hub ? n.color : 'white') +
            '" stroke="' +
            n.color +
            '"' +
            (n.hub ? ' class="hub" style="--d:' + (i * 0.4).toFixed(1) + 's"' : '') +
            '/>',
        )
        .join('') +
      '</svg>'
    );
  }
  function hero() {
    const sections = catalog.sections.length,
      groups = catalog.sections.reduce((n, s) => n + s.groups.length, 0),
      layouts = catalog.sections.find((s) => s.key === 'layout');
    const install = 'npm install ./gl6-' + catalog.package + '.tgz';
    const tile = (url, key, text, iconName) =>
      '<a class="tile" href="' +
      url +
      '"><span class="tile-icon">' +
      icon(iconName, 20) +
      '</span><strong>' +
      t(key) +
      '</strong><span>' +
      t(text) +
      '</span></a>';
    return (
      '<div class="hero"><div class="hero-copy"><span class="eyebrow">' +
      t('heroEyebrow') +
      '</span><h1>' +
      t('heroTitle') +
      '</h1><p>' +
      t('heroLead') +
      '</p><div class="hero-actions"><a class="button primary" href="' +
      href('docs/README') +
      '">' +
      t('quickStart') +
      icon('arrow', 16) +
      '</a><button type="button" class="button" data-goto="' +
      catalog.sections[0].key +
      '">' +
      t('browse') +
      '</button></div><button type="button" class="install" id="install" title="' +
      t('copyInstall') +
      '"><span>$</span><code>' +
      safe(install) +
      '</code>' +
      icon('copy', 15) +
      '</button></div>' +
      heroArt() +
      '</div><dl class="stats"><div><dt>' +
      rows.length +
      '</dt><dd>' +
      t('statExamples') +
      '</dd></div><div><dt>' +
      sections +
      '</dt><dd>' +
      t('statSections') +
      '</dd></div><div><dt>' +
      groups +
      '</dt><dd>' +
      t('statGroups') +
      '</dd></div><div><dt>' +
      (layouts ? 19 : '—') +
      '</dt><dd>' +
      t('statLayouts') +
      '</dd></div></dl><div class="tiles" aria-label="' +
      t('demos') +
      '">' +
      tile('../index.html', 'lab', 'labText', 'lab') +
      tile('../playground.html', 'playground', 'playgroundText', 'playground') +
      tile('../analysis.html', 'analysis', 'analysisText', 'analysis') +
      tile('../stress.html', 'stress', 'stressText', 'stress') +
      '</div><div class="chips"><span>' +
      t('categories') +
      '</span>' +
      catalog.sections
        .map(
          (section) =>
            '<button type="button" data-goto="' +
            section.key +
            '">' +
            icon(section.key, 14) +
            title(section) +
            '</button>',
        )
        .join('') +
      '</div>'
    );
  }
  function list() {
    const railHtml = [],
      html = [hero()];
    for (const section of catalog.sections) {
      const groups = section.groups,
        items = groups.flatMap((g) => g.items);
      railHtml.push(
        '<div class="rail-section"><button class="navitem" data-jump="' +
          section.key +
          '" aria-expanded="false">' +
          icon(section.key, 16) +
          title(section) +
          arrow +
          '</button><div class="sub" hidden>',
      );
      html.push(
        '<section id="' +
          section.key +
          '"><h2>' +
          icon(section.key, 22) +
          '<span>' +
          title(section) +
          '</span>' +
          '<small>' +
          count(items.length) +
          '</small></h2>',
      );
      for (const group of groups) {
        const key = section.key + '-' + group.key;
        railHtml.push('<button class="navitem" data-jump="' + key + '">' + title(group) + '</button>');
        html.push(
          '<h3 id="' +
            key +
            '">' +
            title(group) +
            '<small>' +
            count(group.items.length) +
            '</small></h3><div class="cards">',
        );
        for (const item of group.items) {
          const row = paths.get([section.key, group.key, item.slug].join('/'));
          html.push(
            '<a class="card" href="' +
              href(row.id) +
              '"><span class="thumb"><img loading="lazy" width="640" height="400" src="' +
              thumb(row) +
              '" alt=""></span><span>' +
              title(item) +
              '<i class="go">' +
              icon('arrow', 15) +
              '</i></span></a>',
          );
        }
        html.push('</div>');
      }
      railHtml.push('</div></div>');
      html.push('</section>');
    }
    rail.innerHTML = mobileNav() + railHtml.join('');
    main.innerHTML = html.join('');
    main.scrollTop = listPosition;
    document.title = t('examples') + ' · GL6';
    const links = $$('.rail-section>button', rail);
    const sections = $$('section', main);
    let active;
    const track = () => {
      let current = 0;
      const y = main.getBoundingClientRect().top + 80;
      for (let i = 1; i < sections.length; i++) if (sections[i].getBoundingClientRect().top < y) current = i;
      if (main.scrollTop + main.clientHeight >= main.scrollHeight - 2) current = sections.length - 1;
      if (current === active) return;
      links[active]?.removeAttribute('aria-current');
      links[current].setAttribute('aria-current', 'location');
      active = current;
      if (
        links[current].offsetTop > rail.scrollTop + rail.clientHeight - 20 ||
        links[current].offsetTop < rail.scrollTop
      )
        rail.scrollTop = links[current].offsetTop - 36;
    };
    track();
    main.addEventListener('scroll', track, { passive: true });
    for (const button of $$('[data-goto]', main))
      button.onclick = () => jump(document.getElementById(button.dataset.goto));
    $('#install').onclick = () => copyText($('#install code').textContent);
    for (const button of $$('[data-jump]', rail))
      button.onclick = () => {
        const sub = button.nextElementSibling;
        if (sub?.classList.contains('sub')) {
          button.setAttribute('aria-expanded', String(sub.hidden));
          sub.hidden = !sub.hidden;
          if (sub.hidden || innerWidth > 980) toggleRail(false);
        } else toggleRail(false);
        jump(document.getElementById(button.dataset.jump));
      };
    cleanup = () => {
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
      t('find') +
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
                '" alt=""></a>',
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
  function searchResults() {
    const query = $('#query').value;
    const matching = rows.filter((r) => matches(r, query));
    $('#results').innerHTML =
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
        .join('') || '<p class="rail-empty">' + t('empty') + '</p>';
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
      '<section class="preview"><div class="preview-title"><h1>' +
      title(row.item) +
      '</h1><div>' +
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
    if (!e.target.closest('.versions summary')) $('.versions').open = false;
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
      $('.versions').open = false;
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
  $('#dismiss').onclick = () => {
    storage('notice', '0');
    $('#notice').hidden = true;
  };
  addEventListener(alias ? 'popstate' : 'hashchange', draw);
  draw();
})();
