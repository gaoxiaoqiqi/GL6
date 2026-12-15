(() => {
  const $ = (selector) => document.querySelector(selector);
  const { summary: s, sections, items, ui, matrix, packages, units, compat, relativeRoot } = checks;
  const safe = (t) =>
    String(t)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  const names = { chrome: 'Chrome', firefox: 'Firefox', webkit: 'WebKit' };
  const number = (n) => n.toLocaleString('en-US');
  const gallery = relativeRoot + '/examples/gallery/';
  const entry = gallery + 'index.html';
  const ok = (label) => '<span class="good">✓ ' + safe(label) + '</span>';
  const heads = (cells) =>
    '<thead><tr>' + cells.map((c) => '<th scope="col">' + safe(c) + '</th>').join('') + '</tr></thead>';
  const meta = s.compatibility,
    counts = s.gallery;
  const matches = meta.observations - meta.differences.length;
  const summaries = [
    [
      'gallery',
      '图表示例',
      counts.examples,
      '',
      counts.browserRuns.length + ' 种浏览器 · ' + counts.renderChecks + ' 次绘制检查',
    ],
    ['browser', '库与工作台', s.totalScenarios, '', s.matrix.length + ' 组浏览器与分辨率配置'],
    [
      'interactions',
      '专项交互流程',
      counts.interactionChecks,
      '',
      counts.interactionRuns + ' 次执行 · ' + counts.panelActions + ' 次面板操作',
    ],
    ['unit', '单元测试', s.unit.pass, s.unit.tests, '失败 ' + s.unit.fail + ' · 跳过 ' + s.unit.skipped],
    [
      'compat',
      'G6 观察值相同',
      matches,
      meta.observations,
      meta.methods + ' 个方法 · ' + meta.extensionNames + ' 个注册名',
    ],
  ];
  $('#version').textContent = 'v' + s.version;
  $('#home').href = entry;
  $('#performance').href = relativeRoot + '/reports/index.html';
  $('#docs').href = entry + '#/docs/testing';
  $('#env').textContent =
    '验证完成于 ' +
    s.finished.slice(0, 19).replace('T', ' ') +
    ' UTC　 ·　Node ' +
    s.node +
    '　 ·　' +
    counts.browserRuns.map((run) => names[run.browser] + ' ' + run.version).join('　 ·　');
  $('#summary').innerHTML = summaries
    .map(
      ([key, title, n, total, help]) =>
        '<a href="#' +
        key +
        '"><div>' +
        title +
        '</div><strong>' +
        number(n) +
        (total ? '<small> / ' + total + '</small>' : '') +
        '</strong><span>' +
        help +
        '</span></a>',
    )
    .join('');
  if (meta.differences.length) {
    const difference = meta.differences.includes('focusedAfterRotation')
      ? '在缩放、平移并旋转 30° 后聚焦节点，GL6 将节点置于视口中心。'
      : '请检查对应观察值。';
    $('#notice').innerHTML =
      '<strong>' +
      meta.differences.length +
      ' 项行为差异</strong>' +
      difference +
      '<a href="#compat" id="show-diff">对照返回值 →</a>';
  } else $('#notice').hidden = true;
  $('#hashes').innerHTML =
    '运行库 SHA-256　<code>' + s.sha256 + '</code><br>示例库 SHA-256　<code>' + counts.sha256 + '</code>';
  $('#logs').innerHTML = Object.entries(s.runs)
    .map(([key, run]) => '<a href="./' + safe(run.file) + '">' + safe(key) + ' ↗</a>')
    .join('');
  $('#logs').innerHTML += [
    'gallery-ui.json',
    'gallery-ui-firefox.json',
    'gallery-ui-webkit.json',
    'gallery-downloads.json',
  ]
    .map((f) => '<a href="./' + f + '">' + f + ' ↗</a>')
    .join('');
  const groups = {
    gallery: [
      '逐例绘制与操作',
      '桌面用三种浏览器离线打开，窄屏用 Chrome 模拟触屏。另外逐页访问 HTTP 入口，下载并断网重开全部 ' +
        counts.downloads +
        ' 个独立 HTML。',
      'gallery.json',
    ],
    browser: [
      '浏览器与 DPR 矩阵',
      '每个测试项按脚本分组。点开分组查看用例名，DPR 表示设备像素比。',
      'matrix.json',
    ],
    interactions: [
      '示例交互验收',
      '三种浏览器复测相同流程。耗时包含页面启动、鼠标与键盘操作和结果检查，性能指标请查阅独立基准。',
      'gallery-ui.json',
    ],
    compat: [
      'G6 与 GL6 行为对照',
      '以 ' + meta.baseline + ' 的固定输入为基准，二维坐标保留三位小数。这里的结果仅覆盖列出的操作与观察点。',
      '../compat.json',
    ],
    unit: [
      '数据、几何与安装',
      '单元测试覆盖模型、路由、布局、编辑与分析。另核对 npm 包离线安装、文档示例和独立项目。',
      'test-unit.log',
    ],
  };
  const category = $('#category'),
    query = $('#search'),
    difference = $('#diff input');
  category.innerHTML =
    '<option value="">全部分类</option>' +
    sections.map(([key, name]) => '<option value="' + safe(key) + '">' + safe(name) + '</option>').join('');
  const lookup = new Map(sections);
  function example(item) {
    const first = item.runs[0];
    const label = (m) => names[m.browser] + (m.compact ? ' 窄屏' : '');
    const rows = item.runs
      .map(
        (m) =>
          '<tr><td>' +
          ok(label(m)) +
          '</td><td>' +
          (m.renderer === 'three' ? 'Three.js' : 'GL6') +
          (m.backend ? ' · ' + safe(m.backend) : '') +
          '</td><td>' +
          number(m.visible) +
          ' / ' +
          number(m.visibleEdges) +
          '</td><td>' +
          m.calls +
          '</td><td>' +
          m.dom +
          '</td><td>' +
          m.width +
          ' × ' +
          m.height +
          '</td><td>' +
          number(m.changed) +
          ' px</td></tr>',
      )
      .join('');
    const warnings = item.runs
      .filter((r) => r.warnings?.length)
      .flatMap((r) => r.warnings.map((w) => label(r) + ' · ' + w));
    return (
      '<details class="example"><summary>' +
      '<img src="' +
      gallery +
      'thumbs/' +
      item.id.replaceAll('/', '-') +
      '.jpg" loading="lazy" width="92" height="57" alt="">' +
      '<div><b>' +
      safe(item.name) +
      '</b><small>' +
      safe(item.id) +
      '</small></div>' +
      '<div class="amount">' +
      number(first.nodes) +
      ' 节点 · ' +
      number(first.edges) +
      ' 边' +
      (first.combos ? ' · ' + number(first.combos) + ' 组' : '') +
      '</div>' +
      '<small class="actions">' +
      (item.actions.length ? item.actions.length + ' 次面板操作' : '首帧核对') +
      '</small>' +
      '<div class="flags">' +
      item.runs
        .filter((m) => !m.compact)
        .map((m) => ok(names[m.browser]))
        .join('') +
      '</div></summary>' +
      '<div class="detail"><div class="table"><table>' +
      heads(['浏览器', '视图', '可见节点 / 边', '绘制调用', 'DOM 节点', '截图尺寸', '非主色像素']) +
      '<tbody>' +
      rows +
      '</tbody></table></div>' +
      '<p class="download">' +
      ok('HTTP 直达与独立文件离线重开') +
      '　' +
      safe(item.download.filename) +
      ' · ' +
      number(Math.round(item.download.bytes / 1024)) +
      ' KiB · ' +
      number(item.download.screen.changed) +
      ' 非主色像素</p>' +
      (item.actions.length
        ? '<p><b>Chrome 控件操作</b>　' + item.actions.map(safe).join('　·　') + '</p>'
        : '') +
      (warnings.length ? '<p>浏览器警告　' + warnings.map(safe).join('　·　') + '</p>' : '') +
      '<div class="paths"><a class="open" href="' +
      entry +
      '#/' +
      item.id +
      '">打开示例 →</a><a target="_blank" rel="noreferrer" href="' +
      counts.reference.reference +
      item.id +
      '/">G6 原例 ↗</a></div></div></details>'
    );
  }
  const row = (title, note, mark) =>
    '<div class="check"><div><b>' +
    safe(title) +
    '</b>' +
    (note ? '<small>' + safe(note) + '</small>' : '') +
    '</div>' +
    ok(mark) +
    '</div>';
  let route = '';
  function list() {
    const keywords = query.value.toLowerCase().trim().split(/\s+/);
    const match = (...values) => keywords.every((k) => values.join(' ').toLowerCase().includes(k));
    let total = 0,
      count = 0,
      html = '';
    if (route === 'gallery') {
      total = items.length;
      for (const item of items) {
        if (category.value && item.section !== category.value) continue;
        if (!match(item.id, item.name, item.en, lookup.get(item.section), ...item.actions)) continue;
        html += example(item);
        count++;
      }
    }
    if (route === 'interactions') {
      total = ui.length;
      for (const check of ui)
        if (match(check.title)) {
          html += row(
            check.title,
            check.runs.map((run) => names[run.browser] + ' ' + number(run.ms) + ' ms').join('　·　'),
            '通过',
          );
          count++;
        }
    }
    if (route === 'browser') {
      total = s.totalScenarios;
      for (const run of matrix) {
        const text =
          names[run.browser] +
          ' · DPR ' +
          run.dpr +
          ' · ' +
          (run.file === 'browser' ? '图形库' : '工作台与示例');
        const tests = run.tests.filter((test) => match(text, run.file, test));
        if (!tests.length) continue;
        count += tests.length;
        html +=
          '<details class="matrix"><summary><b>' +
          text +
          '</b>' +
          ok(tests.length + ' 项') +
          '</summary>' +
          tests.map((v) => row(v, '', '通过')).join('') +
          '</details>';
      }
    }
    if (route === 'unit') {
      const checks = [
        ...units.map((v) => [v, '单元测试']),
        ...packages.map((v) => [v, '独立消费项目']),
        ['TypeScript · ' + s.docs.typescript + ' 段文档代码', '文档'],
        ['JSON · ' + s.docs.graphData + ' 份图数据', '文档'],
      ];
      total = checks.length;
      for (const [title, source] of checks)
        if (match(title, source)) {
          html += row(title, source, '通过');
          count++;
        }
    }
    if (route === 'compat') {
      total = meta.observations;
      for (const key of Object.keys(compat.g6)) {
        const changed = meta.differences.includes(key);
        const left = JSON.stringify(compat.g6[key]),
          right = JSON.stringify(compat.gl6[key]);
        if ((difference.checked && !changed) || !match(key, left, right)) continue;
        html +=
          '<tr class="' +
          (changed ? 'different' : 'equal') +
          '"><td><b>' +
          safe(key) +
          '</b><small class="dim">' +
          (changed ? '存在差异' : '一致') +
          '</small></td><td><code>' +
          safe(left) +
          '</code></td><td><code>' +
          safe(right) +
          '</code></td></tr>';
        count++;
      }
      if (count)
        html =
          '<div class="table"><table class="compare">' +
          heads(['观察点', 'G6 Canvas', 'GL6']) +
          '<tbody>' +
          html +
          '</tbody></table></div>';
    }
    $('#results').innerHTML = html;
    $('#count').textContent = count + ' / ' + total + ' 项';
  }
  function draw() {
    const id = location.hash.slice(1);
    route = Object.hasOwn(groups, id) ? id : 'gallery';
    for (const link of document.querySelectorAll('#nav a')) {
      if (link.hash === '#' + route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const [title, help, url] = groups[route];
    $('#heading').textContent = title;
    $('#caption').textContent = help;
    $('#raw').href = url;
    query.placeholder = route === 'gallery' ? '搜索名称、路径或操作…' : '搜索测试项…';
    category.hidden = route !== 'gallery';
    $('#diff').hidden = route !== 'compat';
    query.value = '';
    category.value = '';
    difference.checked = false;
    list();
  }
  $('#clear').onclick = () => {
    draw();
    query.focus();
  };
  $('#show-diff')?.addEventListener('click', (e) => {
    e.preventDefault();
    history.pushState(null, '', '#compat');
    draw();
    difference.checked = true;
    list();
    $('#nav').scrollIntoView({ block: 'start' });
  });
  category.onchange = list;
  difference.onchange = list;
  query.oninput = list;
  window.addEventListener('hashchange', draw);
  draw();
})();
