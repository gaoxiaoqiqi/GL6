import { example } from '../record.mjs';

example(
  'scene-case/default/battle-array',
  '用球衣表示场上位置。选择阵型或拖动球衣重新排阵。',
  async () => {
    const bands = Array.from(
      { length: 12 },
      (_, i) =>
        '<rect y="' + i * 52 + '" width="610" height="52" fill="' + (i % 2 ? '#3b823f' : '#37783a') + '"/>',
    ).join('');
    const pitch = demo.svg(
      '<defs><clipPath id="field"><path d="M122 12H488L592 602H18Z"/></clipPath></defs><g clip-path="url(#field)">' +
        bands +
        '<g fill="none" stroke="#e3f4cf" stroke-width="2" opacity=".8"><path d="M134 26H476L575 585H35ZM86 278H524M214 26l-6 66H402l-6-66M178 585l10-100H422l10 100M254 26v26h102V26M236 585l3-38h132l3 38"/><ellipse cx="305" cy="278" rx="62" ry="55"/><circle cx="305" cy="278" r="3" fill="#fff"/></g></g>',
      610,
      615,
    );
    const shirt = (keeper) =>
      demo.svg(
        '<path fill="' +
          (keeper ? '#ffb22d' : '#c4273d') +
          '" stroke="#8c2436" stroke-width="2" d="M30 6 3 19 8 43 20 38 19 95 81 95 80 38 92 43 97 19 70 6Q50 20 30 6"/><path fill="none" stroke="#ffe7ce" stroke-width="4" d="M29 5Q50 35 71 5M6 36 20 30M94 36 80 30"/><path fill="#fff" d="M64 30h9v8h-9Z"/>',
      );
    function squad(shape) {
      const lines = shape.split('-').map(Number).reverse();
      lines.push(1);
      const numbers = [9, 11, 7, 10, 8, 4, 3, 6, 5, 2, 1];
      const nodes = [
        {
          type: 'image',
          ...demo.node('ground', 305, 307.5, {
            src: pitch,
            size: [610, 615],
            fill: 'transparent',
            pointerEvents: 'none',
            draggable: false,
            zIndex: -1,
          }),
        },
      ];
      lines.forEach((count, row) => {
        const y = 65 + (row * 460) / (lines.length - 1);
        const spread = (265 + y * 0.31) / Math.max(1, count - 1);
        for (let j = 0; j < count; j++) {
          const number = numbers[nodes.length - 1],
            role =
              row === lines.length - 1
                ? '门将'
                : row === 0
                  ? '前锋'
                  : row === lines.length - 2
                    ? '后卫'
                    : '中场';
          const x = 305 + Math.min(spread, 145) * (j - (count - 1) / 2);
          nodes.push({
            type: 'image',
            ...demo.node(number, x, y, {
              size: 58,
              fill: 'transparent',
              src: shirt(number === 1),
              parts: [
                { type: 'text', text: String(number), fill: 'white', font: 'bold 17px sans-serif', y: 6 },
              ],
              labelText: number + ' 号 · ' + role,
              labelFontSize: 13,
              labelBackground: true,
              labelBackgroundFill: '#142744',
              labelFill: '#fff',
              labelPadding: [3, 8],
            }),
          });
        }
      });
      return { nodes };
    }
    const graph = new GL6.Graph({
      ...demo.base,
      atlasSize: 2048,
      padding: 23,
      data: squad('4-2-3-1'),
      node: {},
      behaviors: ['drag-element', 'zoom-canvas'],
    });
    await demo.render(graph);
    demo.choose('阵型', ['4-2-3-1', '4-3-3', '4-4-2', '3-5-2'], async (value) => {
      graph.setData(squad(value));
      await graph.render();
    });
  },
  { note: '使用示意球衣和位置编号，不对应实时参赛名单。' },
);
example(
  'scene-case/default/music-festival',
  '按巡演城市数排列表演者。上下滚动或选择城市，查看对应的节目。',
  async () => {
    const bands =
      '银色河流 橙子汽水 潮汐线 走失电台 秋日幻想 谷雨 拾光 云图漫游 晚风计划 留声机 山谷来信 萤火 失重飞行 焦糖海岸 航行者 风筝 春日列车 桥下 蓝鲸 纸飞机 盐湖 折叠人 微光 白日诗人 草莓夜 空山 鹿岛公园 夏末故事 原野 明日鲸鱼 钢琴海 鸟群 雾灯 温度计 一刻钟'.split(
        ' ',
      );
    const cities = '北京 上海 广州 西安 杭州 武汉 南京 成都 厦门 苏州 重庆 深圳'.split(' ');
    const palette = ['#edbbfc', '#ffc3d4', '#ffccb1', '#ffe4a4', '#fee095', '#ffd789'];
    const nodes = bands.map((name, i) => {
      const count = 7 - Math.floor(i / 6);
      const list = Array.from({ length: count }, (_, j) => cities[(i * 7 + 5 * j) % cities.length]);
      return demo.node(
        i,
        (i % 5) * 123,
        Math.floor(i / 5) * 144,
        { fill: palette[7 - count], iconText: name, labelText: list.join('\n') },
        { list, name },
      );
    });
    const graph = new GL6.Graph({
      ...demo.base,
      background: '#080809',
      theme: 'dark',
      padding: [44, 18],
      data: { nodes },
      node: {
        type: 'rect',
        style: {
          size: [103, 24],
          radius: 5,
          iconFontSize: 14,
          iconFontWeight: 650,
          iconFill: '#19111b',
          labelFontSize: 12,
          labelFill: '#fff',
          labelLineHeight: 15,
          labelMaxLines: 8,
        },
      },
      behaviors: [{ type: 'scroll-canvas', direction: 'y' }, 'drag-canvas', 'zoom-canvas'],
    });
    await demo.render(graph);
    async function position(items) {
      const rows = Math.ceil(items.length / 5);
      const [width, height] = graph.getSize(),
        scale = Math.min(1.32, (width - 30) / 598);
      await graph.zoomTo(scale);
      const [u, v] = graph.getViewportByCanvas([246, 0]);
      await graph.translateBy([width * 0.5 - u, Math.max(66, (height - rows * 144 * scale) / 2 + 30) - v]);
    }
    await position(nodes);
    demo.choose('城市', ['全部', ...cities], async (city) => {
      const shown = nodes
        .filter((d) => city === '全部' || d.data.list.includes(city))
        .map((n, i) => ({ ...n, style: { ...n.style, x: (i % 5) * 123, y: Math.floor(i / 5) * 144 } }));
      graph.setData({ nodes: shown });
      await graph.draw();
      await position(shown);
    });
  },
  { note: '用虚构乐队和城市组合演示排期展示，非实际演出日历。' },
);
example(
  'scene-case/default/fund-flow',
  '点击卡片右侧的 + / − 折叠或展开资金分支。数据为模拟值。',
  async () => {
    const totals = [
      [
        '制造',
        36,
        4.6,
        [
          ['智能装备', 19, 7.2],
          ['精密器件', 17, 2.1],
        ],
      ],
      [
        '服务',
        27,
        -1.8,
        [
          ['商旅', 9, -3.5],
          ['零售', 12, 0.7],
          ['物流', 6, -1.4],
        ],
      ],
      [
        '科技',
        37,
        6.1,
        [
          ['基础软件', 21, 3.8],
          ['云计算', 16, 9.3],
        ],
      ],
    ];
    const category = ([id, value, change, children]) => ({
      id,
      data: { value, change },
      children: children?.map(category),
    });
    const data = GL6.treeToGraphData(category(['基金组合', 100, 3.4, totals]));
    GL6.register('node', 'fund-card', ({ id, data, style, children }) => {
      const color = data.change >= 0 ? '#28ac85' : '#ea6351';
      const parts = [
        { type: 'rect', x: 0, y: 30, width: 174, height: 4, fill: color },
        { type: 'text', x: -76, y: -14, align: 'left', text: id, font: '600 13px sans-serif' },
        {
          type: 'text',
          x: -76,
          y: 11,
          align: 'left',
          text: '¥ ' + data.value + '.00 万',
          font: '12px sans-serif',
        },
        {
          type: 'text',
          x: 76,
          y: 11,
          align: 'right',
          text: (data.change > 0 ? '▲ ' : '▼ ') + Math.abs(data.change).toFixed(1) + '%',
          fill: color,
          font: '600 11px sans-serif',
        },
      ];
      if (children.length)
        parts.push(
          { type: 'circle', key: 'toggle', x: 72, y: -13, r: 10, fill: '#eaf2ff' },
          {
            type: 'text',
            x: 72,
            y: -13,
            text: style?.collapsed ? '+' : '−',
            font: 'bold 14px sans-serif',
            fill: '#4682e8',
          },
        );
      return {
        type: 'rect',
        style: { size: [176, 64], fill: '#fff', stroke: '#c6d4e7', lineWidth: 1.2, radius: 3 },
        parts,
      };
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data,
      padding: 35,
      node: { type: 'fund-card' },
      edge: { type: 'cubic-horizontal', style: { stroke: '#c3d2e8', lineWidth: 1.5 } },
      layout: { type: 'compact-box', direction: 'LR', hGap: 32, vGap: 13 },
      behaviors: ['drag-canvas', 'zoom-canvas'],
    });
    graph.on('node:click', async (e) => {
      if (e.part !== 'toggle') return;
      const id = e.target.id;
      if (graph.getNodeData(id).style?.collapsed) await graph.expandElement(id);
      else await graph.collapseElement(id);
      await demo.refit(graph, 1.3);
    });
    await demo.render(graph, 1.3);
  },
);
example(
  'scene-case/default/organization-chart',
  '缩小时只显示姓名，放大后出现头像、部门和职位。双击管理节点折叠下属。',
  async () => {
    const records = [
      ['0', '陈远', '负责人', '管理层'],
      ['1', '贺静', '产品经理', '产品'],
      ['2', '吴逸', '技术经理', '研发'],
      ['3', '周夏', '运营经理', '运营'],
      ['4', '郑明', '交互设计', '产品'],
      ['5', '许可', '内容设计', '产品'],
      ['6', '于晴', '前端工程', '研发'],
      ['7', '江洺', '服务端', '研发'],
      ['8', '曾妍', '用户增长', '运营'],
      ['9', '祁林', '渠道合作', '运营'],
    ];
    const children = [
      [1, 2, 3],
      [4, 5],
      [6, 7],
      [8, 9],
    ];
    const nodes = records.map(([id, name, position, team]) => ({
      id,
      data: { name, position, team },
      children: (children[Number(id)] || []).map(String),
    }));
    const edges = nodes.flatMap((d) => d.children.map((id) => demo.edge(d.id, id)));
    const colors = { 管理层: '#9d785b', 产品: '#327ed6', 研发: '#15a698', 运营: '#e25683' };
    let detail = true;
    GL6.register('node', 'org-member', ({ data, id }) => {
      const color = colors[data.team];
      const parts = detail
        ? [
            { type: 'image', src: demo.avatar(Number(id)), x: -58, y: 0, width: 35, height: 35 },
            { type: 'text', text: data.name, x: -32, y: -11, align: 'left', font: '600 15px sans-serif' },
            { type: 'rect', x: 53, y: -11, width: 46, height: 18, radius: 9, fill: color + '20' },
            { type: 'text', x: 53, y: -11, text: data.team, font: '11px sans-serif', fill: color },
            {
              type: 'text',
              x: -32,
              y: 13,
              text: data.position,
              align: 'left',
              font: '12px sans-serif',
              fill: '#70819b',
            },
          ]
        : [{ type: 'text', text: data.name, font: 'bold 21px sans-serif', fill: color }];
      return {
        type: 'rect',
        style: { size: [172, 68], radius: 7, fill: '#fff', lineWidth: 1.2, stroke: '#c8d4e1' },
        parts,
      };
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes, edges },
      background: '#fbfafb',
      padding: 32,
      node: { type: 'org-member' },
      edge: {
        type: 'polyline',
        style: { router: { type: 'orth' }, radius: 5, stroke: '#a4b7ce', lineWidth: 1.8 },
      },
      layout: { type: 'dagre', rankdir: 'TB', ranksep: 85, nodesep: 23, controlPoints: true },
      behaviors: ['drag-canvas', 'zoom-canvas', 'collapse-expand'],
    });
    graph.on('aftertransform', () => {
      const next = graph.getZoom() > 0.32;
      if (next === detail) return;
      detail = next;
      graph.refresh();
    });
    await demo.render(graph);
    demo.button('查看详情', async () => {
      await graph.zoomTo(1, { duration: 300 });
      await graph.focusElement('2', { duration: 300 });
    });
    demo.button('全图', () => demo.refit(graph));
  },
);
example(
  'scene-case/default/performance-diagnosis-flowchart',
  '悬停问题或检查项，高亮通向该项的诊断路径。点击节点查看提示。',
  async () => {
    const levels = [
      ['系统响应变慢'],
      ['检查客户端', '检查服务端'],
      ['首屏慢', '交互卡顿', '计算耗时', '网络排队'],
      ['资源瀑布', '长任务', 'CPU 采样', '请求分布'],
      ['拆分资源', '分批更新', '定位热点', '缓存复用'],
    ];
    const colors = ['#32bec5', '#32bec5', '#8982f4', '#ed86ad', '#fb9a53'];
    const nodes = [],
      edges = [];
    levels.forEach((names, depth) =>
      names.forEach((name, i) => {
        const id = depth + '-' + i;
        nodes.push({ id, data: { name, depth } });
        if (depth)
          edges.push({
            id: 'path-' + id,
            ...demo.edge(depth - 1 + '-' + (depth <= 2 ? Math.floor(i / 2) : i), id),
          });
      }),
    );
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes, edges },
      padding: 36,
      layout: { type: 'antv-dagre', rankdir: 'TB', nodesep: 34, ranksep: 52, controlPoints: true },
      node: {
        type: 'rect',
        style: {
          size: (d) => (d.data.depth < 2 ? [132, 42] : [106, 40]),
          radius: 8,
          fill: (d) => colors[d.data.depth],
          labelText: (d) => d.data.name,
          labelFill: '#fff',
          labelFontWeight: 600,
          labelFontSize: 14,
          labelPlacement: 'center',
        },
        state: { active: { stroke: '#e9a332', lineWidth: 3, halo: true, haloStroke: '#ffbf44' } },
      },
      edge: {
        type: 'polyline',
        style: { endArrow: true, radius: 6, stroke: '#9faec5', lineWidth: 1.7 },
        state: { active: { stroke: '#e99d19', lineWidth: 3 } },
      },
      behaviors: [
        'drag-canvas',
        'zoom-canvas',
        {
          type: 'hover-activate',
          enable: (e) => e.targetType === 'node',
          degree: 5,
          direction: 'in',
          inactiveState: 'inactive',
        },
      ],
    });
    await demo.render(graph);
    graph.on('node:click', (e) => {
      const node = graph.getNodeData(e.target.id);
      demo.tell(
        node.data.name +
          ' · ' +
          ['选择诊断分支', '按现象缩小范围', '确认具体症状', '检查监控指标', '验证优化效果'][node.data.depth],
      );
    });
  },
);
example(
  'scene-case/default/sub-graph',
  '卡片里是可单独缩放的小图。双击分组边框或使用右键菜单展开、折叠。',
  async () => {
    const hosts = [],
      children = [];
    const combos = ['A', 'B', 'C', 'D'].map((id, i) => ({
      id,
      style: {
        fill: '#f3f7ff',
        stroke: '#8cacdc',
        padding: [33, 15, 16, 15],
        labelText: 'Group ' + id + '  ·  ' + [50, 45, 60, 80][i] + '%',
        labelPlacement: 'top',
        collapsed: i === 3,
      },
    }));
    const nodes = combos.map((c, i) => {
      const host = document.createElement('div');
      hosts.push(host);
      host.style.cssText = 'height:144px;width:216px;border-radius:6px;overflow:hidden;background:#fff';
      return {
        ...demo.node('inner-' + i, (i % 2) * 316, Math.floor(i / 2) * 265, { innerHTML: host }),
        combo: c.id,
      };
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes,
        combos,
        edges: demo.link([
          ['A', 'B'],
          ['A', 'C'],
          ['B', 'D'],
          ['C', 'D'],
        ]),
      },
      padding: [65, 30, 40, 30],
      combo: {
        type: 'rect',
        style: { radius: 12, collapsedSize: [215, 80], labelFontWeight: 600, labelFill: '#345eac' },
      },
      node: { type: 'html', style: { size: [216, 144], interactive: true } },
      edge: { style: { endArrow: true, stroke: '#6988b0', lineWidth: 1.7 } },
      behaviors: ['drag-canvas', 'drag-element', 'zoom-canvas', 'collapse-expand'],
      plugins: [
        {
          type: 'contextmenu',
          enable: (e) => e.targetType === 'combo',
          getItems: (e) => [
            { name: graph.getComboData(e.target.id).style.collapsed ? '展开' : '收起', value: e.target.id },
          ],
          onClick: (id) => toggle(id),
        },
      ],
    });
    function toggle(id) {
      return graph.getComboData(id).style.collapsed ? graph.expandElement(id) : graph.collapseElement(id);
    }
    async function mount(i) {
      if (children[i] || !hosts[i].isConnected) return;
      const data = demo.network(8 + 3 * i, 31 + i, 3);
      const g = new GL6.Graph({
        container: hosts[i],
        width: 216,
        height: 144,
        padding: 17,
        autoFit: 'view',
        data,
        node: { style: { size: 36 } },
        edge: { style: { lineWidth: 5.5 } },
        behaviors: ['zoom-canvas', 'drag-canvas', 'drag-element', 'click-select'],
      });
      children[i] = g;
      await g.render();
    }
    await demo.render(graph);
    for (let i = 0; i < 4; i++) await mount(i);
    graph.on('afterdraw', () => {
      for (let i = 0; i < 4; i++) mount(i);
    });
    graph.on('expand', () => {
      for (let i = 0; i < 4; i++) mount(i);
    });
    graph.once('beforedestroy', () => children.forEach((g) => g.destroy()));
    demo.button('切换 D', () => toggle('D'));
  },
);
example(
  'scene-case/default/why-do-cats',
  '悬停气泡查看猫咪的喜好主题和模拟热度。圆面积与分值成正比。',
  async () => {
    const topics = [
      ['喜欢', '纸箱', '晒太阳', '毛球', '鱼干', '窗口', '靠垫'],
      ['害怕', '吸尘器', '打雷', '洗澡', '陌生人', '汽笛'],
      ['想要', '陪伴', '探索', '逗猫棒', '攀爬', '睡觉'],
      ['好奇', '纸袋', '落叶', '光点', '水滴', '键盘'],
      ['休息', '沙发', '地毯', '被窝', '腿上', '书架'],
      ['游戏', '捉迷藏', '追逐', '隧道', '猫爬架', '绳结'],
    ];
    const colors = ['#ff8670', '#719fdd', '#58baa2', '#f2ad57', '#986cbf', '#8ebd59'];
    const nodes = [];
    const rng = demo.rnd(13);
    // Fit each circle on the first non-intersecting point of an outward spiral.
    function pack(items) {
      const placed = [];
      for (const item of items) {
        let x = 0,
          y = 0;
        for (let i = 0; i < 5000; i++) {
          const angle = i * 2.39996,
            r = Math.sqrt(i) * 3;
          x = r * Math.cos(angle);
          y = r * Math.sin(angle);
          if (placed.every((p) => Math.hypot(x - p.x, y - p.y) > p.r + item.r + 2)) break;
        }
        placed.push({ ...item, x, y });
      }
      return placed;
    }
    const centers = [
      [0, -231],
      [256, -93],
      [195, 173],
      [-103, 208],
      [-264, -65],
      [0, 0],
    ];
    topics.forEach(([topic, ...labels], i) => {
      const items = labels
        .map((text) => ({ text, score: 12 + Math.floor(88 * rng()) }))
        .sort((a, b) => b.score - a.score);
      const circles = pack(items.map((d) => ({ ...d, r: Math.sqrt(d.score) * 3.6 })));
      const [x, y] = centers[i];
      const scale = 1;
      const boundary = Math.max(...circles.map((c) => Math.hypot(c.x, c.y) + c.r)) * scale + 5;
      nodes.push(
        demo.node(
          'topic-' + i,
          x,
          y,
          {
            size: boundary * 2,
            stroke: colors[i],
            lineWidth: 1.6,
            fill: colors[i] + '0e',
            zIndex: -1,
            labelText: topic,
            labelFontSize: 13,
            labelBackground: true,
            labelFill: colors[i],
          },
          { topic },
        ),
      );
      for (const c of circles)
        nodes.push(
          demo.node(
            i + '-' + c.text,
            x + c.x * scale,
            y + c.y * scale,
            {
              size: c.r * 2 * scale,
              fill: colors[i] + 'bf',
              iconText: c.text,
              iconFontSize: Math.min((c.r * scale * 1.4) / c.text.length, 14),
              iconFontWeight: 600,
            },
            { topic, ...c },
          ),
        );
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes },
      node: {},
      behaviors: ['drag-canvas', 'zoom-canvas'],
      plugins: [
        {
          type: 'tooltip',
          getContent: (_, [n]) =>
            n.data.text ? n.data.topic + ' · ' + n.data.text + '　热度 ' + n.data.score : n.data.topic,
        },
      ],
    });
    await demo.render(graph);
  },
  { note: '本例展示离线圆形装填法，使用虚构偏好分值。' },
);
example(
  'scene-case/default/snake-flow-diagram',
  '点击任意里程碑设置当前进度，也可以用按钮逐步推进。已完成的连线显示为蓝色。',
  async () => {
    const names = [
      '项目启动',
      '需求评审',
      '方案设计',
      '原型验证',
      '技术评审',
      '开发',
      '单测',
      '集成',
      '联调',
      '性能测试',
      '产品验收',
      '灰度',
      '观察',
      '全量',
      '归档',
      '完成',
    ];
    const nodes = names.map((name, i) => ({
      id: String(i),
      data: { name, time: '17:' + String(i * 3).padStart(2, '0') },
    }));
    const edges = nodes.slice(1).map((_, i) => demo.edge(i, i + 1));
    GL6.register('edge', 'turn', (_, style, [x, y], [u, v]) => {
      if (y === v)
        return [
          [x, y],
          [u, v],
        ];
      const side = style.right ? 1 : -1;
      const path = [[x, y]],
        r = Math.abs(v - y) / 2;
      for (let i = 0; i <= 24; i++) {
        const a = (Math.PI * i) / 24;
        path.push([x + side * (62 + Math.sin(a) * r), y + ((v - y) * (1 - Math.cos(a))) / 2]);
      }
      return [...path, [u, v]];
    });
    let done = 10;
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes, edges },
      padding: 34,
      background: '#fafbfd',
      layout: { type: 'snake', cols: 5, nodeSize: [141, 127], nodeSpacing: 0 },
      node: {
        style: {
          size: (d) => (Number(d.id) === done ? 17 : 10),
          fill: (d) => (Number(d.id) <= done ? '#3988ff' : '#adbccb'),
          halo: (d) => Number(d.id) === done,
          haloStroke: '#358afa',
          haloLineWidth: 6,
          labelText: (d) => d.data.name + '\n' + (Number(d.id) <= done ? d.data.time : '待执行'),
          labelOffsetY: 6,
          labelFontSize: 13,
          labelLineHeight: 19,
          labelFontWeight: 500,
        },
      },
      edge: {
        type: 'turn',
        style: {
          right: (d) => Math.floor(Number(d.source) / 5) % 2 === 0,
          stroke: (d) => (Number(d.target) <= done ? '#3788fb' : '#cbd7e6'),
          lineWidth: 2.8,
        },
      },
      behaviors: ['drag-canvas', 'zoom-canvas'],
    });
    await demo.render(graph);
    function progress(value) {
      done = Math.min(Math.max(value, 0), nodes.length - 1);
      return graph.refresh();
    }
    graph.on('node:click', (e) => progress(Number(e.target.id)));
    demo.button('上一步', () => progress(done - 1));
    demo.button('下一步', () => progress(done + 1));
  },
);
