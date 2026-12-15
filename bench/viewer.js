(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const report = JSON.parse($('data').textContent);
  const env = report.environment;
  const num = (v, precision = 1) =>
    Number.isFinite(v)
      ? v.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
      : '—';
  const count = (n) => num(n, 0);
  const colors = { gl6: '#087e68', canvas: '#506fa9', webgl: '#c67243' };
  const cell = (text, kind) => {
    const el = document.createElement('td');
    el.textContent = text;
    if (kind) el.className = kind;
    return el;
  };
  const link = (text, url) => {
    const el = document.createElement('a');
    el.href = url;
    el.target = '_blank';
    el.rel = 'noopener';
    el.textContent = text;
    return el;
  };
  const row = (id, cells) => {
    const tr = document.createElement('tr');
    for (const item of cells) tr.append(item instanceof HTMLElement ? item : cell(item));
    $(id).append(tr);
  };
  const btn = (caption, selected, click) => {
    const b = document.createElement('button');
    b.setAttribute('aria-pressed', String(selected));
    b.type = 'button';
    b.textContent = caption;
    b.onclick = click;
    return b;
  };
  const entry = (id) => report.cases.find((s) => s.id === id);
  let current = entry('B')?.results.length ? entry('B') : entry('A'),
    independent = false,
    metric = 'primary';
  const updateMetric = () => current.id.startsWith('D');
  const capacity = () => current.id === 'E';
  const duration = (r) => r.ms / 1000;
  function metricMap() {
    return {
      primary: {
        title: updateMetric() ? '提交至下帧 P95' : '帧间隔 P95',
        unit: 'ms',
        get: (r) => (updateMetric() ? r.next : r.time).p95,
      },
      hit: { title: '首次命中', unit: 'ms', get: (r) => r.hitMs, places: 0 },
      samples: {
        title: updateMetric() ? '完成批数' : '操作数',
        unit: updateMetric() ? '批' : '次',
        get: (r) => r.samples,
        places: 0,
      },
      memory: { title: 'JS 堆', unit: 'MiB', get: (r) => r.heapMiB, places: 0 },
    };
  }
  function menu() {
    const menu = $('scenes');
    menu.replaceChildren();
    for (const scene of report.cases) {
      if (!scene.results.length && !scene.independent.length) continue;
      if (scene.id === 'B1') {
        const tag = document.createElement('h3');
        tag.textContent = '小样本复测';
        menu.append(tag);
      }
      const b = btn('', current === scene, () => {
        current = scene;
        metric = 'primary';
        independent = !current.results.length;
        render();
        if (window.scrollY > $('overview').offsetTop) window.scrollTo(0, $('overview').offsetTop);
      });
      const letter = document.createElement('span'),
        title = document.createElement('span'),
        subtitle = document.createElement('small');
      letter.className = 'letter';
      letter.textContent = scene.id;
      title.textContent = scene.title.split(' ·')[0];
      subtitle.textContent = count(scene.nodes) + ' / ' + count(scene.edges);
      title.append(subtitle);
      b.append(letter, title);
      menu.append(b);
    }
  }
  function showImages(group) {
    $('picture-title').textContent = current.id + ' · ' + (capacity() ? '固定画质和导航预览' : '首屏截图');
    const gallery = $('gallery');
    const picture = (src, title, note) => {
      const img = new Image();
      img.src = src;
      img.alt = current.title + ' · ' + title;
      const a = link(title, src);
      const hint = document.createElement('small');
      hint.textContent = note;
      a.prepend(img);
      a.append(hint);
      gallery.append(a);
    };
    gallery.replaceChildren();
    if (capacity() && current.adaptive) {
      const preview = current.adaptive;
      const fixed = current.results[0];
      picture(fixed.image, '固定画质', count(fixed.stats.renderedEdges.median) + ' 条边');
      picture(preview.moving, '导航预览 · 运动中', count(preview.stats.renderedEdges.median) + ' 条边');
      picture(preview.settled, '导航预览 · 停止后', count(preview.restored.renderedEdges) + ' 条边');
      $('image-caption').textContent =
        '10 万节点导航预览的帧间隔 P95 为 ' +
        num(preview.time.p95.median) +
        ' ms。此模式在相机运动时隐藏边与普通标签，停止后恢复。上方容量图只包含固定画质测试。';
    } else {
      for (const r of group) {
        const q = r.imageStats;
        picture(
          r.image,
          r.name,
          q ? '节点色块 ' + count(q.centers) + ' · 文字区域 ' + count(q.darkWindows) : '查看原始图片',
        );
      }
      $('image-caption').textContent =
        '截图保留原始分辨率。按坐标核对节点颜色和文字区域的深色笔画，重叠元素会影响计数。曲线、角标和抗锯齿存在实现差异。';
    }
  }
  function chart() {
    const metrics = metricMap();
    const setting = metrics[metric],
      places = setting.places ?? 1;
    const rows = capacity() ? report.capacity : independent ? current.independent : current.results;
    const title = (r) => (capacity() ? count(r.nodes) + ' 节点' : r.name);
    const map = (v) => ($('log').checked ? Math.log10(1 + v) : v);
    const max = Math.max(...rows.map((r) => map(setting.get(r)?.median ?? 0)), 0.001);
    $('metrics').replaceChildren(
      ...Object.entries(metrics).map(([key, info]) =>
        btn(info.title, key === metric, () => {
          metric = key;
          chart();
        }),
      ),
    );
    $('chart').replaceChildren();
    for (const r of rows) {
      const value = setting.get(r)?.median;
      const line = document.createElement('div'),
        label = document.createElement('b'),
        track = document.createElement('div'),
        bar = document.createElement('i'),
        text = document.createElement('span'),
        unit = document.createElement('small');
      line.className = 'series';
      label.textContent = title(r);
      track.className = 'track';
      bar.style.width = (map(value ?? 0) * 100) / max + '%';
      bar.style.setProperty('--paint', colors[r.engine]);
      track.append(bar);
      text.className = 'value';
      text.textContent = num(value, places) + ' ';
      unit.textContent = setting.unit;
      text.append(unit);
      line.append(label, track, text);
      $('chart').append(line);
    }
    const varies = capacity() ? '容量组采用不同测试时长。操作次数只在相同时长内可比。' : '';
    const intro =
      metric === 'primary'
        ? '按窗口取 P95，再取各轮中位数。'
        : metric === 'hit'
          ? '从页面准备数据到鼠标移动首次命中目标。'
          : metric === 'memory'
            ? '测量窗口结束时记录的页面 JS 堆总量，不含显存。'
            : '每个窗口实际完成的操作次数中位数。';
    const sparse =
      metric === 'primary'
        ? rows
            .filter((r) => r.samples.min < 20)
            .map((r) => r.name + ' 最少每轮 ' + count(r.samples.min) + ' 次')
        : [];
    const warning = sparse.length ? sparse.join('，') + '。少于 20 次时，P95 等于该轮最大值。' : '';
    const measured = rows.find((r) => r.wall);
    const elapsed =
      measured && (metric === 'primary' || metric === 'samples')
        ? 'G6 WebGL 五轮含预热共用 ' + num(measured.wall.elapsedMs / 1000) + ' 秒，超时的操作计入次数。'
        : '';
    $('note').textContent =
      intro +
      elapsed +
      warning +
      varies +
      ($('log').checked ? '条长使用 log₁₀(1 + 数值)，右侧为原始单位。' : '条长按实际数值线性缩放。');
    const head = document.createElement('tr');
    const samplesTitle =
      metric === 'hit'
        ? '各页首次命中 / ms'
        : metric === 'samples'
          ? '各轮次数'
          : metric === 'memory'
            ? '堆范围 / MiB'
            : '各轮 P95 / ms';
    for (const text of [
      capacity() ? '规模' : '实现',
      '目标窗口',
      samplesTitle,
      metric === 'samples' ? '最少' : '最大',
      '数据',
    ]) {
      const th = document.createElement('th');
      th.textContent = text;
      head.append(th);
    }
    $('rawhead').replaceChildren(head);
    $('rawbody').replaceChildren();
    for (const r of rows) {
      const series =
        metric === 'primary'
          ? r.windows.map((w) => (updateMetric() ? w.nextP95 : w.frameP95))
          : metric === 'hit'
            ? r.starts.map((w) => w.hit)
            : metric === 'samples'
              ? r.windows.map((w) => w.samples)
              : [r.heapMiB?.min, r.heapMiB?.max];
      const stat = setting.get(r);
      const last = cell('');
      last.append(link('JSON ↗', r.raw));
      row('rawbody', [
        title(r),
        r.windowCount + ' × ' + duration(r) + ' s',
        cell(series.map((v) => num(v, places)).join('  /  '), 'numeric'),
        cell(num(metric === 'samples' ? stat?.min : stat?.max, places), 'numeric'),
        last,
      ]);
    }
  }
  function render() {
    menu();
    $('title').textContent = current.title;
    $('kind').textContent = current.id + '   /   ' + (capacity() ? 'GL6 容量探索' : '固定画质');
    $('stats').replaceChildren();
    for (const [tag, v] of [
      ['节点', current.nodes],
      ['边', current.edges],
      ['中文标签', current.labels],
    ]) {
      const p = document.createElement('span'),
        b = document.createElement('b');
      b.textContent = count(v);
      p.append(b, tag);
      $('stats').append(p);
    }
    $('trials').replaceChildren();
    if (current.independent.length && current.results.length) {
      for (const [ind, label] of [
        [false, '同页重测'],
        [true, '独立页面'],
      ]) {
        $('trials').append(
          btn(label, independent === ind, () => {
            independent = ind;
            render();
          }),
        );
      }
    }
    const group = independent ? current.independent : current.results;
    const method = capacity()
      ? '各档只绘制 30 个焦点标签，使用相同的简单线条。'
      : group[0]?.pageCount === 1
        ? '每种实现初始化一次，在同一个页面测量五个窗口。首屏只有一个样本。'
        : '每轮新建页面。同一浏览器进程可能保留缓存。';
    $('caption').textContent = current.action + '。' + method + '每个窗口预热 1.5 秒。';
    if (report.viewport && (current.id === 'B' || capacity())) {
      const jump = document.createElement('a');
      jump.href = '#viewport';
      jump.textContent = '查看 GL6 合并绘制对照 ↓';
      $('caption').append(' ', jump);
    }
    chart();
    showImages(group);
  }
  if (report.missing.length) {
    document.title = 'GL6 · 阶段性测量';
    const notice = document.createElement('p');
    notice.className = 'draft';
    notice.textContent = '阶段性结果，尚未计入的测试组为 ' + report.missing.join('、') + '。';
    $('env').after(notice);
  }
  $('version').textContent = 'v' + report.version;
  const versions = document.createElement('b');
  versions.textContent =
    'GL6 ' + report.version + '   /   G6 ' + report.g6 + '   /   G-WebGL ' + report.gWebgl;
  $('env').append(versions);
  for (const text of [
    env.cpu + ' · ' + count(env.ram / 1073741824) + ' GiB',
    'Chrome ' + env.browser,
    '1920 × 1080 · DPR 1',
  ]) {
    const tag = document.createElement('span');
    tag.textContent = text;
    $('env').append(tag);
  }
  $('log').onchange = chart;
  const traceNames = { pointer: '悬停 / 移开', changes: '连续更新', isolated: '间隔更新' };
  const probes = [
    ...(report.presentation || []).map((t) => ['GL6', t]),
    ...entry('D').results.map((r) => [r.name, r.probe]),
  ];
  for (const [engine, t] of probes) {
    if (!t) continue;
    row('tracebody', [
      traceNames[t.mode],
      engine,
      t.capture.samples + ' / ' + t.inputs,
      num(t.capture.p95, 2) + ' ms',
      t.display.samples + ' / ' + t.inputs,
      t.display.samples ? num(t.display.p95, 2) + ' ms' : '—',
    ]);
  }
  if (report.viewport) {
    const { samples, runs, ms, matched } = report.viewport;
    $('viewport').hidden = false;
    $('viewport-source').href = 'raw/viewport/results.json';
    $('viewport-note').textContent =
      'B 和 E 各开 ' +
      runs +
      ' 个页面，每页交替安排两种调用方式的先后顺序，各测 ' +
      ms / 1000 +
      ' 秒。保留所有边和标签，' +
      matched +
      ' 对定点截图的 SHA-256 一致。';
    for (const item of samples) {
      const shot = cell('');
      shot.append(link('截图 ↗', item.image));
      row('viewport-body', [
        item.name + ' · ' + count(entry(item.name).nodes) + ' 节点',
        item.method,
        item.renders + ' 次',
        count(item.operations),
        num(item.median) + ' ms',
        num(item.worst) + ' ms',
        shot,
      ]);
    }
  }
  $('check-title').textContent =
    '预设验收门槛 · ' + report.checks.filter((r) => r.passed).length + ' / ' + report.checks.length + ' 通过';
  for (const r of report.checks) {
    row('checkbody', [
      r.id,
      r.description,
      num(r.value, r.unit === 'ms' || r.unit === '%' ? 2 : 0) + ' ' + r.unit,
      '≤ ' + r.limit + ' ' + r.unit,
      cell(r.passed ? '通过' : '复查', r.passed ? 'good' : 'review'),
    ]);
  }
  for (const [name, directory] of [
    ['布局测试', 'layouts'],
    ['资源释放', 'lifecycle'],
    ['鼠标交互', 'feedback'],
    ['绘制阶段', 'phases'],
  ]) {
    if (!report.missing.includes(directory))
      $('resources').append(link(name + ' ↗', 'raw/' + directory + '/results.json'));
  }
  render();
})();
