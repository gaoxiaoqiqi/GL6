'use strict';
const $ = (id) => document.getElementById(id);
const stations = [
  ['西岸', 75, 276],
  ['竹园', 244, 276],
  ['南川站', 410, 276],
  ['新城', 586, 276],
  ['东港', 812, 276],
  ['湖滨', 244, 60],
  ['文庙', 244, 155],
  ['会展中心', 244, 420],
  ['城南', 244, 559],
  ['博物馆', 410, 155],
  ['体育场', 586, 155],
  ['科技园', 710, 155],
  ['机场', 850, 55],
  ['书院', 410, 420],
  ['中心公园', 586, 420],
  ['大剧院', 710, 420],
  ['江心洲', 710, 559],
  ['天文台', 75, 420],
  ['大学城', 410, 559],
  ['奥体中心', 586, 559],
];
const colors = ['#2770d9', '#169882', '#d98139', '#8659c3', '#c64f7a'];
const lines = [
  [0, 2018, [0, 1, 2, 3, 4], [6, 5, 8, 10]],
  [1, 2018, [5, 6, 1, 7, 8], [3, 4, 6, 4]],
  [2, 2019, [6, 9, 10, 11, 12], [4, 6, 4, 9]],
  [3, 2020, [9, 2, 13, 18], [4, 5, 6]],
  [4, 2021, [17, 7, 13, 14, 15, 16], [5, 6, 6, 5, 7]],
  [1, 2022, [18, 19, 14, 3, 10], [4, 4, 6, 3]],
  [2, 2023, [11, 4, 15], [5, 5]],
  [0, 2024, [0, 6], [5]],
  [3, 2025, [10, 12], [7]],
  [1, 2026, [8, 18], [3]],
];
const edges = [],
  since = stations.map(() => Infinity);
for (const [line, year, stops, cost] of lines) {
  for (const [k, i] of stops.entries()) {
    since[i] = Math.min(since[i], year);
    if (k === 0) continue;
    const source = String(stops[k - 1]),
      target = String(i);
    edges.push({
      id: source + '-' + target,
      source,
      target,
      data: { minutes: cost[k - 1], line, time: year },
      style: {
        stroke: colors[line],
        lineWidth: 3,
        labelText: cost[k - 1] + ' 分',
        labelFontSize: 11,
        labelFill: '#53647c',
        labelBackground: true,
        labelBackgroundFill: '#f9fbfe',
        labelOffsetY: -1,
      },
    });
  }
}
const nodes = stations.map(([name, x, y], i) => ({
  id: String(i),
  data: { name, time: since[i] },
  style: {
    x,
    y,
    size: 19,
    fill: 'white',
    stroke: '#6f83a2',
    lineWidth: 3,
    labelText: name,
    labelFontSize: 14,
    labelBackground: true,
    labelBackgroundFill: '#f9fbfe',
    labelFontWeight: 550,
  },
}));
const nameOf = (id) => stations[id][0];
const format = (year) => year + ' 年';
let members = [];
const basePlugins = [
  { type: 'toolbar', position: 'top-right', items: ['zoom-out', 'zoom-in', 'auto-fit'] },
  { type: 'timebar', min: 2018, max: 2026, interval: 1450, format, onChange: () => refresh() },
  {
    type: 'tooltip',
    getContent: (_, [d]) => (d.data.name ?? d.data.minutes + ' 分钟') + ' · ' + d.data.time + ' 年开通',
  },
];
const graph = (window.graph = new GL6.Graph({
  container: 'graph',
  background: '#f9fbfe',
  autoFit: 'view',
  autoResize: true,
  padding: [94, 62, 110, 62],
  data: { nodes, edges },
  plugins: basePlugins,
  behaviors: ['zoom-canvas', 'drag-canvas', 'drag-element'],
  node: {
    state: {
      highlight: { stroke: '#285cd9', lineWidth: 4 },
      endpoint: {
        fill: '#315fd3',
        stroke: '#fff',
        size: 27,
        halo: true,
        haloStroke: '#315fd3',
        haloLineWidth: 6,
      },
      muted: { opacity: 0.43 },
    },
  },
  edge: {
    state: {
      highlight: { stroke: '#285cd9', lineWidth: 5, labelFontWeight: 700, labelFill: '#234ebb' },
      muted: { opacity: 0.21 },
    },
  },
}));
function choices(select, items, prefer) {
  const original = select.value || prefer;
  select.replaceChildren(...items.map((n) => new Option(nameOf(n.id), n.id)));
  select.value = items.some((n) => n.id === original) ? original : prefer;
}
async function refresh() {
  const data = graph.getVisibleData(),
    a = new GL6.GraphAnalyzer(data),
    scores = a.pageRank();
  const rank = [...scores].sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('counts').textContent =
    data.nodes.length +
    ' 座车站 · ' +
    data.edges.length +
    ' 段线路 · ' +
    a.components().length +
    ' 个连通分量';
  choices($('from'), data.nodes, '0');
  choices($('to'), data.nodes, data.nodes.some((n) => n.id === '12') ? '12' : '4');
  const from = $('from').value,
    to = $('to').value,
    mode = $('mode').value;
  const states = Object.fromEntries([...nodes, ...edges].map((d) => [d.id, ['muted']]));
  let active = [];
  $('from').disabled = mode === 'rank';
  $('to').disabled = mode !== 'route';
  if (mode === 'route') {
    const result = a.shortestPath(from, to, { weight: 'minutes' });
    members = result?.nodes ?? [];
    active = result?.edges ?? [];
    $('cost').textContent = result ? result.distance + ' 分钟' : '暂无可用路线';
    $('heading').textContent = '推荐路线';
    $('note').textContent = result ? '途经 ' + active.length + ' 段线路，不含候车时间。' : '尝试推进时间轴。';
  } else if (mode === 'near') {
    const near = a.neighborhood(from, 2);
    members = near.nodes;
    active = near.edges;
    $('cost').textContent = members.length - 1 + ' 座可达车站';
    $('heading').textContent = '两站内可达';
    $('note').textContent = '按离起点的站数从近到远排列。';
  } else {
    members = rank.map(([id]) => id);
    active = data.edges
      .filter((d) => members.includes(d.source) && members.includes(d.target))
      .map((d) => d.id);
    $('cost').textContent = nameOf(members[0]);
    $('heading').textContent = '中心性最高';
    $('note').textContent = '重点展示排名前五的车站及其直接连线。';
  }
  $('route').textContent = members.map(nameOf).join(mode === 'route' ? ' → ' : '、');
  for (const id of [...members, ...active]) states[id] = ['highlight'];
  if (mode !== 'rank') states[from] = ['endpoint'];
  if (mode === 'route') states[to] = ['endpoint'];
  $('ranking').replaceChildren(
    ...rank.map(([id, score], i) => {
      const button = document.createElement('button'),
        num = document.createElement('span');
      button.textContent = i + 1 + '　' + nameOf(id);
      num.textContent = score.toFixed(3);
      button.append(num);
      button.onclick = () => graph.focusElement(id, true);
      return button;
    }),
  );
  await graph.setElementState(states, false);
  graph.getPluginInstance('outline')?.setMembers(members);
}
function overlays() {
  const list = basePlugins.slice();
  if ($('bundle').checked) list.push({ type: 'edge-bundling', cellSize: 330 });
  if ($('hull').value)
    list.push({
      key: 'outline',
      type: $('hull').value,
      members,
      fill: '#335ed319',
      stroke: '#335ed3',
      padding: 22,
    });
  if ($('lens').value) list.push({ type: $('lens').value, r: 130, nodeType: 'either' });
  graph.setPlugins(list);
  void graph.draw();
}
for (const key of ['mode', 'from', 'to']) $(key).onchange = refresh;
for (const key of ['lens', 'hull', 'bundle']) $(key).onchange = overlays;
$('fit').onclick = () => graph.fitView({}, true);
graph.on('node:click', (e) => {
  $(e.shiftKey ? 'to' : 'from').value = e.target.id;
  void refresh();
});
graph.on('aftersizechange', () => graph.fitView());
graph
  .render()
  .then(refresh)
  .catch((error) => {
    if (!showGL6SetupProblem(error)) throw error;
  });
