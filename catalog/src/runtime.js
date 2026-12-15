// GL6 示例共用工具。图形配置与交互逻辑在「源码」中。
const demo = (() => {
  const container = document.getElementById('container');
  const panel = document.getElementById('panel');
  const message = document.getElementById('message');
  const colors = [
    '#5B8FF9',
    '#5AD8A6',
    '#F6BD16',
    '#E8684A',
    '#6DC8EC',
    '#9270CA',
    '#FF9D4D',
    '#269A99',
    '#FF99C3',
    '#5D7092',
  ];
  const names =
    '产品 设计 运营 研发 服务 支付 内容 财务 品牌 开发 数据 账户 订单 客服 分析 质量 安全 渠道 平台 业务 搜索 计算 策略'.split(
      ' ',
    );
  const base = {
    container: 'container',
    autoResize: true,
    autoFit: 'view',
    padding: 48,
    animation: false,
    behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element'],
    node: { style: { size: 24, fill: '#C6DAFF', stroke: '#5B8FF9', lineWidth: 1.4 } },
    edge: { style: { stroke: '#b7c6dc', lineWidth: 1.3 } },
  };
  const rnd =
    (seed = 23) =>
    () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const node = (id, x, y, style = {}, data = {}) => ({ id: String(id), data, style: { x, y, ...style } });
  const edge = (a, b, style = {}, data = {}) => ({ source: String(a), target: String(b), data, style });
  const link = (pairs, style = {}) => pairs.map(([a, b], i) => ({ id: 'e' + i, ...edge(a, b, style) }));
  function network(count = 28, seed = 6, groups = 4) {
    const rng = rnd(seed),
      nodes = [],
      edges = [];
    for (let i = 0; i < count; i++) {
      const cluster = i % groups,
        angle = (cluster * 2 * Math.PI) / groups - Math.PI / 4;
      const local = Math.floor(i / groups);
      const r = local ? 38 + Math.sqrt(local) * 20 : 0;
      const theta = local * 2.39996 + angle;
      const x = 330 + Math.cos(angle) * 184 + Math.cos(theta) * r;
      const y = 226 + Math.sin(angle) * 120 + Math.sin(theta) * r;
      nodes.push(
        node(
          i,
          x,
          y,
          { fill: colors[cluster % colors.length], size: local ? 14 + rng() * 14 : 36 },
          {
            name: names[i % names.length] + (i >= names.length ? String(i + 1) : ''),
            group: cluster,
            category: ['服务', '业务', '资源', '平台', '监控', '渠道'][cluster % 6],
            score: 10 + Math.floor(90 * rng()),
            time: 2017 + Math.floor(rng() * 8),
          },
        ),
      );
      if (local) {
        const other = cluster + Math.floor(rng() * local) * groups;
        edges.push(edge(i, other));
        if (local > 1 && other !== cluster && rng() > 0.4) edges.push(edge(i, cluster));
      } else if (i) edges.push(edge(i - 1, i));
    }
    if (groups > 2 && count >= groups) edges.push(edge(groups - 1, 0));
    return { nodes, edges: edges.map((e, i) => ({ ...e, id: 'e' + i })) };
  }
  function lattice(cols = 6, rows = 5, dx = 80, dy = 74) {
    const nodes = [],
      edges = [];
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        nodes.push(node(i, 64 + x * dx, 58 + y * dy, { fill: colors[(x + y) % 4] }, { row: y, col: x }));
        if (x) edges.push(edge(i - 1, i));
        if (y) edges.push(edge(i - cols, i));
      }
    return { nodes, edges };
  }
  function tree(levels = 3, breadth = 3) {
    let id = 0;
    function branch(depth) {
      const key = String(id++);
      const children = [];
      if (depth < levels)
        for (let j = 0; j < (depth === 0 ? breadth + 1 : Math.max(2, breadth - depth)); j++)
          children.push(branch(depth + 1));
      return {
        id: key,
        data: { name: depth === 0 ? '项目' : names[Number(key) % names.length], level: depth },
        children,
      };
    }
    return GL6.treeToGraphData(branch(0));
  }
  function groups() {
    const nodes = [
      node('a', 80, 85),
      node('b', 198, 95),
      node('c', 130, 200),
      node('d', 426, 103),
      node('e', 522, 169),
      node('f', 426, 226),
      node('g', 316, 345),
    ];
    for (let i = 0; i < 6; i++) nodes[i].combo = i < 3 ? 'A' : 'B';
    return {
      nodes,
      edges: link([
        ['a', 'b'],
        ['a', 'c'],
        ['b', 'c'],
        ['b', 'd'],
        ['c', 'f'],
        ['d', 'e'],
        ['e', 'f'],
        ['g', 'f'],
        ['c', 'g'],
      ]),
      combos: [
        { id: 'A', style: { fill: '#eef4ff', stroke: '#85a9f3', labelText: '组合 A' } },
        { id: 'B', style: { fill: '#e6fbf4', stroke: '#55c49a', labelText: '组合 B' } },
      ],
    };
  }
  function svg(content, w = 100, h = w) {
    return (
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
          w +
          '" height="' +
          h +
          '" viewBox="0 0 ' +
          w +
          ' ' +
          h +
          '">' +
          content +
          '</svg>',
      )
    );
  }
  function avatar(index = 0) {
    const color = colors[index % colors.length];
    return svg(
      '<circle cx="50" cy="50" r="49" fill="' +
        color +
        '"/><path d="M15 91Q50 42 85 91" fill="#fff" /><circle cx="50" cy="40" r="21" fill="#fff"/><path d="M29 39Q30 12 52 16Q74 17 73 41L47 28Z" fill="#273957"/><circle cx="42" cy="43" r="2"/><circle cx="59" cy="43" r="2"/><path d="M45 52Q50 57 56 52" stroke="#273957" fill="none" stroke-width="2" stroke-linecap="round"/>',
    );
  }
  let messageTimer = 0;
  function tell(text, sticky = false) {
    clearTimeout(messageTimer);
    message.textContent = String(text);
    message.hidden = !text;
    if (!sticky)
      messageTimer = setTimeout(() => {
        message.hidden = true;
      }, 2200);
  }
  function button(text, action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await action(btn);
      } finally {
        btn.disabled = false;
      }
    };
    panel.append(btn);
    return btn;
  }
  function choose(label, values, action, initial) {
    const field = document.createElement('label'),
      list = document.createElement('select');
    field.append(label, list);
    list.setAttribute('aria-label', label);
    for (const item of values)
      list.add(Array.isArray(item) ? new Option(item[1], item[0]) : new Option(item, item));
    if (initial !== undefined) list.value = String(initial);
    list.onchange = async () => {
      list.disabled = true;
      list.setAttribute('aria-busy', 'true');
      try {
        await action(list.value, list);
      } finally {
        list.disabled = false;
        list.removeAttribute('aria-busy');
      }
    };
    panel.append(field);
    return list;
  }
  function slider(label, min, max, value, step, action) {
    const field = document.createElement('label'),
      input = document.createElement('input'),
      output = document.createElement('output');
    input.type = 'range';
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = value;
    output.value = value;
    input.setAttribute('aria-label', label);
    field.append(label, input, output);
    panel.append(field);
    let version = 0;
    input.oninput = async () => {
      output.value = input.value;
      const ticket = ++version;
      input.setAttribute('aria-busy', 'true');
      try {
        await action(Number(input.value));
      } finally {
        if (ticket === version) input.removeAttribute('aria-busy');
      }
    };
    return input;
  }
  function nextFrame() {
    return new Promise((r) => requestAnimationFrame(r));
  }
  async function render(graph, maxZoom = 1.65) {
    window.graph = graph;
    await graph.render();
    if (maxZoom && graph.getZoom() > maxZoom) await graph.zoomTo(maxZoom, false);
    await graph.whenReady();
    // Keep a complete initial view when the split pane or device orientation changes.
    let timer;
    graph.on('aftersizechange', () => {
      clearTimeout(timer);
      if (maxZoom)
        timer = setTimeout(() => {
          if (!graph.destroyed) refit(graph, maxZoom);
        }, 110);
    });
    graph.once('beforedestroy', () => clearTimeout(timer));
    return graph;
  }
  async function refit(graph, limit = 1.65) {
    await graph.fitView();
    if (limit && graph.getZoom() > limit) await graph.zoomTo(limit, false);
  }
  function animate(graph, action) {
    let raf = 0,
      start;
    function update(now) {
      if (graph.destroyed) return;
      if (start == null) start = now;
      if (!document.hidden) action((now - start) / 1000);
      raf = requestAnimationFrame(update);
    }
    raf = requestAnimationFrame(update);
    const stop = () => cancelAnimationFrame(raf);
    graph.once('beforedestroy', stop);
    return stop;
  }
  return {
    container,
    panel,
    colors,
    names,
    base,
    rnd,
    node,
    edge,
    link,
    network,
    lattice,
    tree,
    groups,
    svg,
    avatar,
    tell,
    button,
    choose,
    slider,
    nextFrame,
    render,
    refit,
    animate,
  };
})();
