import { example } from '../record.mjs';

for (const [slug, type, size, radius] of [
  ['circle', 'circle', 46, 0],
  ['rect', 'rect', [54, 44], 0],
  ['rounded-rect', 'rect', [54, 44], 10],
  ['diamond', 'diamond', [64, 54], 0],
  ['hexagon', 'hexagon', 60, 0],
  ['triangle', 'triangle', 62, 0],
  ['ellipse', 'ellipse', [68, 42], 0],
  ['star', 'star', 66, 0],
]) {
  example(
    'element/node/' + slug,
    '对照默认外观、光晕、徽标、连接桩和五种状态。单击节点切换选中态。',
    async () => {
      const icon = demo.svg(
        '<path fill="white" d="M6 40 50 7l44 33v8H6ZM15 51h12v24H15zm29 0h12v24H44zm29 0h12v24H73zM6 80h88v11H6z"/>',
      );
      const variants = [
        'default',
        'halo',
        'badges',
        'ports',
        'active',
        'selected',
        'highlight',
        'inactive',
        'disabled',
      ];
      const nodes = variants.map((id, i) => {
        const style = {};
        if (id === 'halo')
          Object.assign(style, {
            halo: true,
            haloStroke: '#177fff',
            haloLineWidth: 7,
            haloStrokeOpacity: 0.24,
          });
        if (id === 'badges')
          style.badges = [
            { text: 'A', placement: 'right-top', backgroundFill: '#8095b8' },
            { text: 'Important', placement: 'right', offsetX: 2, backgroundFill: '#f67546', fontSize: 8 },
            {
              text: 'Notice',
              placement: 'right-bottom',
              offsetX: 10,
              backgroundFill: '#ffb840',
              fontSize: 9,
            },
          ];
        if (id === 'ports')
          style.ports = ['top', 'right', 'bottom', 'left'].map((key) => ({
            key,
            placement: key,
            r: 3,
            stroke: '#1b365c',
            fill: '#1784ff',
          }));
        return {
          ...demo.node(id, 80 + (i % 3) * 178, 62 + Math.floor(i / 3) * 139, style),
          states: i < 4 ? [] : [id],
        };
      });
      const graph = new GL6.Graph({
        ...demo.base,
        data: { nodes },
        padding: [56, 80],
        node: {
          type,
          style: {
            size,
            radius,
            fill: '#1784ff',
            iconSrc: icon,
            iconWidth: 20,
            iconHeight: 20,
            labelText: (d) => d.id,
            labelOffsetY: 3,
            labelFill: '#202736',
            labelFontSize: 12,
          },
          state: {
            active: { halo: true, haloStroke: '#2188fa', haloLineWidth: 7, stroke: '#1784ff' },
            selected: { stroke: '#122237', lineWidth: 4, haloStroke: '#1784ff', labelFontWeight: 700 },
            highlight: { lineWidth: 4, stroke: '#101b29', labelFontWeight: 700 },
            inactive: { opacity: 0.28 },
            disabled: { fill: '#a3b4cb', opacity: 0.4 },
          },
        },
        behaviors: [...demo.base.behaviors, 'click-select'],
      });
      await demo.render(graph, 1.3);
    },
    { params: { type, size, radius } },
  );
}
example(
  'element/node/image',
  '图片来自本地生成的 SVG。点击头像查看状态，试试圆形裁剪和方形原图。',
  async () => {
    const nodes = Array.from({ length: 6 }, (_, i) =>
      demo.node('user-' + i, 95 + (i % 3) * 150, 90 + Math.floor(i / 3) * 150, {
        src: demo.avatar(i),
        labelText: ['Mina', 'Bonnie', 'Aaron', 'Lily', 'Morgan', 'Leon'][i],
        halo: i === 2,
        badges: i === 1 ? [{ text: '新', backgroundFill: '#f47750' }] : [],
      }),
    );
    const graph = new GL6.Graph({
      ...demo.base,
      data: { nodes },
      node: { type: 'image', style: { size: 80, fill: '#e3ebfa', radius: 12, labelOffsetY: 5 } },
      behaviors: [...demo.base.behaviors, 'click-select'],
    });
    await demo.render(graph);
    demo.choose('裁剪', ['圆角', '圆形', '原图'], async (value) => {
      graph.setNode({
        type: 'image',
        style: {
          size: 80,
          fill: '#e3ebfa',
          radius: value === '圆角' ? 12 : value === '圆形' ? 40 : 0,
          labelOffsetY: 5,
        },
      });
      await graph.draw();
    });
  },
);
example(
  'element/node/html',
  '每个 HTML 节点中都有独立的按钮和计数。拖动卡片或用滚轮缩放。',
  async () => {
    function createCard(id) {
      const box = document.createElement('article');
      const color = demo.colors[id];
      Object.assign(box.style, {
        background: 'white',
        height: '100%',
        display: 'grid',
        placeItems: 'center',
        border: '1px solid ' + color,
        borderRadius: '8px',
        padding: '10px',
        boxShadow: '0 3px 12px #496aa61a',
      });
      const text = document.createElement('strong');
      text.textContent = ['本地服务', '任务队列', '内容缓存', '数据库'][id];
      const button = document.createElement('button');
      let count = 0;
      button.textContent = '调用 · 0';
      Object.assign(button.style, {
        border: 'none',
        padding: '6px 14px',
        background: color,
        color: 'white',
        borderRadius: '5px',
        cursor: 'pointer',
      });
      button.onclick = () => {
        button.textContent = '调用 · ' + ++count;
      };
      box.append(text, button);
      return box;
    }
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes: [0, 1, 2, 3].map((i) =>
          demo.node(i, (i % 2) * 218, Math.floor(i / 2) * 154, { innerHTML: createCard(i) }),
        ),
        edges: demo.link([
          [0, 1],
          [0, 2],
          [1, 3],
          [2, 3],
        ]),
      },
      node: { type: 'html', style: { interactive: true, size: [144, 88] } },
      edge: { style: { endArrow: true, stroke: '#7897c7', lineWidth: 1.5 } },
      behaviors: ['zoom-canvas', 'drag-canvas'],
    });
    await demo.render(graph);
    draggableCards(graph);
  },
  { files: ['drag-html.js'] },
);
example('element/node/donut', '每个节点按三个指标绘制扇区。拖动滑块调节内半径。', async () => {
  const rng = demo.rnd(2026);
  const nodes = Array.from({ length: 9 }, (_, i) => {
    const metrics = [rng() * 24 + 22, rng() * 32 + 20, rng() * 50 + 4];
    return demo.node(i, 90 + (i % 3) * 155, 90 + Math.floor(i / 3) * 121, {
      iconText: Math.round((metrics[0] / metrics.reduce((a, b) => a + b)) * 100) + '%',
      donutAttrs: metrics.map((value, k) => ({
        value,
        color: demo.colors[(k + 3 * Math.floor(i / 3)) % 10],
      })),
      labelText: demo.names[i],
    });
  });
  const graph = new GL6.Graph({
    ...demo.base,
    data: { nodes },
    node: {
      type: 'donut',
      style: { size: 72, iconFontSize: 13, iconFill: '#334662', innerR: '64%', labelOffsetY: 3 },
    },
  });
  await demo.render(graph);
  demo.slider('内半径 %', 0, 90, 64, 2, (value) => {
    graph.setNode({
      type: 'donut',
      style: {
        size: 72,
        iconFontSize: 13,
        iconFill: value < 45 ? 'transparent' : '#334662',
        innerR: value + '%',
        labelOffsetY: 3,
      },
    });
    graph.draw();
  });
});
example('element/node/port', '切换箭头指向连接桩的中心或轮廓，调节位置、开关标记或拖动元素。', async () => {
  const ports = [0.15, 0.5, 0.85].map((y, i) => ({
    key: 'in' + i,
    placement: [0, y],
    r: 7,
    stroke: '#1856bd',
    fill: '#fff',
  }));
  // The native line ends at the port center. This custom edge trims it to the port outline.
  GL6.register('edge', 'outline-link', ({ target }, style, [x, y], [tx, ty], graph) => {
    const card = graph.getNodeData(target).style;
    const port = card.ports.find((p) => p.key === style.targetPort);
    const [w, h] = card.size;
    const cx = tx + (port.placement[0] - 0.5) * w,
      cy = ty + (port.placement[1] - 0.5) * h;
    const distance = Math.hypot(cx - x, cy - y) || 1;
    const dx = (cx - x) / distance,
      dy = (cy - y) / distance;
    const r = card.port === false ? 0 : port.r;
    return [
      [x + 23 * dx, y + 23 * dy],
      [cx - r * dx, cy - r * dy],
    ];
  });
  const graph = new GL6.Graph({
    ...demo.base,
    data: {
      nodes: [
        demo.node('source', 90, 160, { size: 46, fill: '#1786ff', labelText: 'source' }),
        {
          ...demo.node('target', 355, 160, {
            size: [92, 132],
            fill: '#c9deff',
            stroke: '#4388f4',
            lineWidth: 1.5,
            radius: 6,
            ports,
            labelText: 'target',
          }),
          type: 'rect',
        },
      ],
      edges: ports.map(({ key }, i) => ({
        id: key,
        ...demo.edge('source', 'target', {
          targetPort: key,
          stroke: demo.colors[i],
          endArrow: true,
          lineWidth: 2,
        }),
      })),
    },
    node: {},
    edge: { type: 'outline-link' },
  });
  await demo.render(graph);
  demo.choose(
    '端点',
    [
      ['outline', '轮廓'],
      ['center', '中心'],
    ],
    (mode) => {
      graph.setEdge({ type: mode === 'outline' ? 'outline-link' : 'line' });
      return graph.draw();
    },
  );
  let visible = true;
  demo.button('隐藏连接桩', async (button) => {
    visible = !visible;
    button.textContent = visible ? '隐藏连接桩' : '显示连接桩';
    graph.updateNodeData([{ id: 'target', style: { port: visible } }]);
    await graph.draw();
  });
  demo.choose('位置', ['左侧', '顶侧', '右侧'], (side) => {
    const updated = ports.map(({ placement: [, t], ...port }) => ({
      ...port,
      placement: side === '顶侧' ? [t, 0] : [side === '左侧' ? 0 : 1, t],
    }));
    graph.updateNodeData([{ id: 'target', style: { ports: updated } }]);
    graph.draw();
  });
});
for (const type of ['circle', 'rect']) {
  example(
    'element/combo/' + type,
    '双击组合展开或收起。拖动空白区域平移，拖动组内节点查看边界自动变化。',
    async () => {
      const data = demo.groups();
      const graph = new GL6.Graph({
        ...demo.base,
        data,
        combo: {
          type,
          style: {
            padding: 26,
            radius: 10,
            labelPlacement: 'top',
            labelOffsetY: -6,
            collapsedSize: type === 'circle' ? 74 : [100, 56],
          },
        },
        node: { style: { size: 36, fill: '#448dfa', iconText: (d) => d.id, iconFontSize: 14 } },
        behaviors: [...demo.base.behaviors, 'collapse-expand', 'click-select'],
      });
      await demo.render(graph);
      demo.button('全部收起', async () => {
        for (const { id } of data.combos) await graph.collapseElement(id);
      });
      demo.button('全部展开', async () => {
        for (const { id } of data.combos) await graph.expandElement(id);
        await demo.refit(graph);
      });
    },
    { params: { type } },
  );
}
example(
  'element/custom-combo/extra-button',
  '点击组合下方的 − / + 按钮控制折叠。按钮通过图坐标换算，跟随拖动和缩放。',
  async () => {
    GL6.register('combo', 'button-group', (_, style) => ({
      type: 'circle',
      style: { ...style, padding: 30, collapsedSize: 72 },
    }));
    GL6.register('plugin', 'combo-controls', (graph) => {
      const buttons = new Map();
      function update() {
        for (const { id, style } of graph.getComboData()) {
          let button = buttons.get(id);
          if (!button) {
            button = document.createElement('button');
            Object.assign(button.style, {
              position: 'absolute',
              border: '1.5px solid #2879ff',
              color: '#1564fa',
              background: 'white',
              font: '18px/18px sans-serif',
              textAlign: 'center',
              borderRadius: '50%',
              width: '24px',
              height: '24px',
              padding: 0,
              transform: 'translate(-50%,-50%)',
              cursor: 'pointer',
              zIndex: 3,
            });
            button.onclick = () =>
              graph.getComboData(id).style.collapsed ? graph.expandElement(id) : graph.collapseElement(id);
            demo.container.append(button);
            buttons.set(id, button);
          }
          const bounds = graph.getElementRenderBounds(id);
          const [x, y] = graph.getViewportByCanvas([(bounds.minX + bounds.maxX) / 2, bounds.maxY]);
          button.style.left = x + 'px';
          button.style.top = y + 'px';
          button.textContent = style.collapsed ? '+' : '−';
          button.title = (style.collapsed ? '展开 ' : '收起 ') + id;
        }
      }
      const events = [
        'afterdraw',
        'aftertransform',
        'afterelementtranslate',
        'aftersizechange',
        'afterlayout',
        'drag',
      ];
      for (const name of events) graph.on(name, update);
      return {
        destroy() {
          for (const name of events) graph.off(name, update);
          for (const b of buttons.values()) b.remove();
        },
      };
    });
    const graph = new GL6.Graph({
      ...demo.base,
      data: demo.groups(),
      combo: { type: 'button-group' },
      plugins: ['combo-controls'],
    });
    await demo.render(graph);
  },
);
example(
  'element/label/copy',
  '移入查看完整文字，点击节点复制标签。如浏览器限制剪贴板，会显示已选中的文字。',
  async () => {
    const values = ['GL6 · Graph Visualization', '关系图可视化引擎', '数据分析 / 连接洞察'];
    const nodes = values.map((text, i) =>
      demo.node(i, [40, 320, 180][i], [50, 50, 228][i], {
        labelText: text,
        fill: demo.colors[i],
        size: 48,
        iconText: '⧉',
      }),
    );
    const graph = new GL6.Graph({
      ...demo.base,
      data: {
        nodes,
        edges: demo.link([
          [0, 1],
          [1, 2],
          [2, 0],
        ]),
      },
      padding: [64, 100],
      node: { style: { labelBackground: true, labelPadding: 5, labelOffsetY: 5 } },
      plugins: [{ type: 'tooltip', getContent: (e) => '点击复制 · ' + (values[e.target.id] || '') }],
      behaviors: [...demo.base.behaviors, 'hover-activate'],
    });
    await demo.render(graph);
    graph.on('node:click', async ({ target }) => {
      const text = values[target.id];
      const copy = document.createElement('input');
      copy.readOnly = true;
      copy.value = text;
      Object.assign(copy.style, {
        position: 'absolute',
        bottom: '66px',
        left: '50%',
        padding: '8px',
        border: '1px solid #6093fa',
        width: '235px',
        transform: 'translateX(-50%)',
        zIndex: 12,
        borderRadius: '5px',
      });
      document.body.append(copy);
      copy.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {}
      if (ok) {
        copy.remove();
        demo.tell('已复制 ' + text);
      } else {
        copy.addEventListener('blur', () => copy.remove());
        demo.tell('请按 Ctrl / ⌘ + C 复制');
      }
    });
  },
);
for (const [slug, wrap] of [
  ['ellipsis', false],
  ['word-wrap', true],
]) {
  example(
    'element/label/' + slug,
    wrap ? '调节宽度，观察节点和边标签的多行排版。' : '拖动滑块，观察超长文字按最大宽度自动省略。',
    async () => {
      const text = '这是一段需要调整宽度才能完整显示的节点与连线说明';
      const label = {
        labelText: text,
        labelMaxWidth: 110,
        labelWordWrap: wrap,
        labelMaxLines: wrap ? 4 : 1,
        labelFontSize: 13,
        labelBackground: true,
        labelBackgroundFill: '#f0f5ff',
        labelPadding: 5,
      };
      const graph = new GL6.Graph({
        ...demo.base,
        padding: [88, 74],
        data: { nodes: [demo.node(0, 60, 40), demo.node(1, 362, 182)], edges: [demo.edge(0, 1)] },
        node: {
          type: wrap ? 'rect' : 'circle',
          style: { ...label, fill: '#358bff', size: wrap ? [88, 42] : 46, radius: 7, labelOffsetY: 5 },
        },
        edge: {
          type: 'cubic-horizontal',
          style: {
            ...label,
            labelBackgroundFill: '#fff1dc',
            stroke: '#8299bd',
            lineWidth: 2,
            endArrow: true,
          },
        },
      });
      await demo.render(graph, 1.25);
      demo.slider('文字宽度', 40, 230, 110, 5, (width) => {
        const { node, edge } = graph.getOptions();
        graph.setNode({ ...node, style: { ...node.style, labelMaxWidth: width } });
        graph.setEdge({ ...edge, style: { ...edge.style, labelMaxWidth: width } });
        graph.draw();
      });
    },
    { params: { wrap } },
  );
}
example('element/label/background', '切换颜色，对比节点和边文字在复杂关系图上的可读性。', async () => {
  const data = demo.network(16);
  const graph = new GL6.Graph({
    ...demo.base,
    data,
    padding: 68,
    node: {
      style: {
        size: 24,
        labelText: (d) => d.data.name,
        labelBackground: true,
        labelPadding: [3, 6],
        labelBackgroundFill: '#eeefff',
      },
    },
    edge: {
      style: {
        stroke: '#a0b1c5',
        labelText: (d) => d.id,
        labelFontSize: 10,
        labelFill: '#274462',
        labelBackground: true,
        labelBackgroundFill: '#fff2da',
        labelAutoRotate: true,
      },
    },
  });
  await demo.render(graph);
  demo.choose('背景', ['双色', '白色', '透明'], (v) => {
    const { node, edge } = graph.getOptions();
    for (const [kind, options, color] of [
      ['node', node, '#eeefff'],
      ['edge', edge, '#fff2da'],
    ]) {
      options.style.labelBackground = v !== '透明';
      options.style.labelBackgroundFill = v === '白色' ? '#fff' : color;
      graph.setOptions({ [kind]: options });
    }
    graph.draw();
  });
});
