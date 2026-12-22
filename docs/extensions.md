# 布局、插件、编辑与分析

[快速开始](../README.md) · [API](./api.md) · [兼容说明](./migration.md)

## 布局

将布局传给构造配置，或调用 `await graph.layout({ type: 'dagre', rankdir: 'LR' })`。省略布局会原样使用节点坐标。`getLayout()` 和 `setLayout(valueOrUpdater)` 读写持久化配置。传数组可串行执行多个阶段，`nodeFilter` 用于限制每一阶段参与的节点。分阶段重排保留两端都未参与该阶段的独立折线路由。Dagre 自动生成的控制点会在端点再次参加无路由布局时清除。通过 `updateEdgeData` 手动改写的控制点可保留到下一次显式设置路由。

| type | 推荐场景与常用参数 |
| --- | --- |
| `grid` | 网格。`rows`、`cols`、`nodeSize`、`nodeSpacing` |
| `circular`、`concentric` | 等距圆、同心圆。`center`、`radius`、`startAngle`、`nodeSpacing` |
| `random` | 使用 `seed` 的均匀随机初始分布，受 `width`、`height`、`center` 约束 |
| `snake` | 蛇形折返网格。单链数据按边的方向排序，其他数据按数据顺序。`cols` 默认 5，`colGap`、`rowGap` 设定间距，未设定时铺满 `width`、`height`；显式 `nodeSpacing` 作为间距。另有 `clockwise`、`padding` |
| `dagre`、`antv-dagre` | 有向层次图。`rankdir` 取 `LR`、`RL`、`TB` 或 `BT`，另有 `nodesep`、`ranksep`。默认对 polyline 写入布局折点，`controlPoints: false` 可以关闭 |
| `force`、`d3-force`、`force-atlas2`、`fruchterman` | 力导向布局。`iterations` 控制迭代上限。已有坐标作为起始值，缺失或重合时用种子初始化。引擎参数不同，`linkDistance`、`link`、`prune` 仅用于相应引擎 |
| `radial` | 根据图距离围绕 `focusNode` 排列。适合局部网络。热点循环使用 WebAssembly，内容安全策略未放行 `wasm-unsafe-eval` 时自动改用 JavaScript，坐标不变但较慢，浏览器可能在控制台记录一条策略提示 |
| `mds` | 以节点间图距离做二维投影。可传 `linkDistance`，对称结构建议打开 `preventOverlap` |
| `compact-box`、`dendrogram`、`mindmap`、`indented` | 紧凑树、谱系树、思维导图、缩进树。可传 `direction`、`hGap`、`vGap`、`getWidth`、`getHeight` 等 |
| `fishbone` | 鱼骨图，移植自 G6 5.1.1，节点坐标和折线控制点与 G6 一致。`RL`（默认）鱼头在右，`LR` 鱼头在左。`hGap`、`vGap` 默认取最大节点宽高，`getRibSep(node)` 控制相邻主骨间距（默认 60），推荐搭配折线边。G6 只排第一棵树，GL6 把其余树依次排在下方 |
| `combo-combined` | 分别按 `innerLayout` 和 `outerLayout` 布置组内、组间节点，默认采用内部网格和外部圆形 |

`nodeSize`、`nodeSpacing` 可直接给值或给函数。尺寸、过滤器及树图间距函数在主线程先求值。未传 `nodeSpacing` 时使用各算法自身的默认值，与 G6 相同。其他回调（如 `getSide`、`nodeStrength`）无法传入 Worker，该阶段自动改在主线程计算。回调和 `'node.data.cluster'` 这类表达式可以读到节点的 `data`。`preventOverlap: true` 对 `concentric`、`radial`、`grid` 和力导向布局交给算法自身处理，对其余没有显式路由折点的输出增加碰撞处理，用实际节点宽高和间距检查，不保证标签、复杂端口、组合和锁定坐标也无重叠。MDS 和径向布局需要计算距离，避免直接对十万级数据使用。大图应当预置坐标或先聚合、筛选。

组合布局先按成员尺寸布置最内层组合，再向上计算每个组合的包围盒。它采用实际的 `padding` 和圆形外接范围。`comboSpacing` 设定组间留白，`comboPadding` 设定布局时预留的最小内边距，不改变画出的底板样式。`innerLayout` 和 `outerLayout` 可传内置布局名或布局对象。外层例如使用 `{ type: 'dagre', rankdir: 'LR' }` 时，组间连线会影响排序。分层投影仅用于计算位置，原边的 ID、端点、控制点和分组成员不因投影而改写。折叠后的组合以当前显示尺寸参加布局，展开后如需重新分配空间，可再执行布局。

下面的依赖图没有给定坐标。两个服务在同一个组合内从上到下排列。左侧的网关连向组内服务，布局时将其视为网关到整组的连线。

```ts
import { Graph } from '@gaoxiaoqiqi/gl6'

const graph = new Graph({
  container: 'graph',
  autoFit: 'view',
  data: {
    combos: [{ id: 'billing', style: { labelText: '结算' } }],
    nodes: [
      { id: 'gateway' },
      { id: 'orders', combo: 'billing' },
      { id: 'pay', combo: 'billing' },
    ],
    edges: [{ source: 'gateway', target: 'orders' }, { source: 'orders', target: 'pay' }],
  },
  node: { type: 'rect', style: { size: [100, 36], labelText: d => d.id, labelPlacement: 'center' } },
  edge: { style: { endArrow: true } },
  layout: {
    type: 'combo-combined',
    innerLayout: { type: 'grid', cols: 1 },
    outerLayout: { type: 'dagre', rankdir: 'LR', ranksep: 80 },
    nodeSpacing: 24,
  },
  behaviors: ['drag-element', 'collapse-expand', 'zoom-canvas', 'drag-canvas'],
})
await graph.render()
```

### Worker 与取消

浏览器内置布局默认在独立 Worker 计算，按需加载。Node 或显式 `enableWorker: false` 在主线程执行。配置如包含函数（例如 `collide.radius`、`ranksepFunc`）或 DOM 对象，该阶段自动改在主线程执行，回调收到的是布局节点（`id`、`width`、`height`、`data` 等）。默认 Worker 源由包内代码创建，限制 Blob Worker 的站点可以复制 `dist/layout.worker.js` 并指定 `workerURL: '/assets/layout.worker.js'`。

```ts
graph.setLayout({
  type: 'force',
  iterations: 160,
  seed: 42,
  enableWorker: true,
  onTick: result => console.log(result.nodes.length),
})
await graph.layout()
```

`onTick` 仅对支持进度的力算法有效。传 `layout.animation: true` 时会按约 30 毫秒的最小间隔抽样应用中间位置。布局算完后 Worker 不会立即销毁，同一页面的下一次布局直接复用，省去重新加载和预热的时间，空闲 30 秒后自动释放。`stopLayout()` 终止正在计算的 Worker，`pauseLayout()` 取消并记住布局配置，`await resumeLayout()` 使用当前坐标重新开始，算法内部动量不会保留。新任务、数据变更、拖动和销毁会使旧结果失效。自定义布局接收 AbortSignal，需要自行响应取消。主线程同步计算无法被强行中断。

### 树图和组合

紧凑树和谱系树可设置 `radial: true`。GL6 按原有子树顺序分配角度，根据层间距、节点尺寸及 `nodeSpacing` 计算各层半径。紧凑树中同层节点位于同一圆环，谱系树将长短不同的分支末端放在最外圈。方向可选 `LR`、`RL`、`TB`、`BT`、`H` 或 `V`。多棵树的外接范围沿横轴或纵轴排开。这个选项与按图距离排列的 `type: 'radial'` 用途不同，可分别体验[径向谱系树](../examples/gallery/index.html#/layout/dendrogram/radial)和[可切换中心的辐射图](../examples/gallery/index.html#/layout/radial/basic)。

```ts
import { Graph, treeToGraphData } from '@gaoxiaoqiqi/gl6'

const data = treeToGraphData({
  id: 'team',
  children: [{ id: 'frontend' }, { id: 'backend' }],
})
const graph = new Graph({
  container: 'graph',
  data,
  node: { style: { labelText: d => d.id } },
  edge: { type: 'cubic-horizontal' },
  layout: { type: 'compact-box', direction: 'LR' },
  behaviors: ['collapse-expand', 'zoom-canvas', 'drag-canvas'],
  autoFit: 'view',
})
await graph.render()
await graph.collapseElement('frontend')
graph.addChildrenData('frontend', [{ id: 'member' }])
await graph.draw() // 晚到的数据仍留在折叠分支中
await graph.expandElement('frontend', { align: true })
```

`treeToGraphData` 接受根节点或根数组，支持 `getChildren`、`getNodeData`、`getEdgeData`。节点数据的 `children` 为子节点 ID 数组，业务边单独存储。树布局优先读取 children，缺省时按有向边推导层级。存在多父级和循环时请先转成树。若要使用树的展开折叠，请显式准备 children。

组合用节点或子组合的 `combo` 指向父组。`combo: null` 移出组合。树和组合可共存。折叠树会隐藏后代。折叠组合会将外连边引到可见祖先并隐藏组内边，展开时根据最新数据恢复端点。树图重新布局后默认将操作节点固定在原屏幕位置，可传 `align: false`。组合不会修改业务边。

## 交互行为

```ts
graph.setBehaviors([
  'drag-canvas',
  { type: 'zoom-canvas', key: 'wheel', sensitivity: 1.1 },
  { type: 'drag-element', dropEffect: 'move' },
  'click-select',
  { type: 'brush-select', trigger: 'shift' },
  { type: 'lasso-select', trigger: 'alt' },
  { type: 'hover-activate', degree: 1, inactiveState: 'inactive' },
])
graph.updateBehavior({ key: 'wheel', sensitivity: 0.8 })
await graph.draw()
```

| 行为 | 说明 |
| --- | --- |
| `drag-canvas`、`scroll-canvas`、`zoom-canvas` | 空白拖动、滚动平移、滚轮与双指缩放。滚动平移与缩放同时开启时 Ctrl 或 Cmd 加滚轮缩放，普通滚轮平移。`direction` 可分别限制拖动与滚动的方向，取 `x` 或 `y` |
| `drag-element` | 拖动节点或整组，支持多选联动、`multi: false`、`dropEffect: 'move'`。按 Esc 取消。可监听 `combo:dragenter`、`combo:drop` 等 |
| `drag-element-force` | 拖动期间取消正在算的力布局，释放时用当前坐标重新计算 |
| `click-select` | 点击单选，Shift、Ctrl 或 Cmd 多选，点击空白清空。`multiple`、`unselected`、`state`、`onSelect` 可配置 |
| `brush-select`、`lasso-select` | 框选与套索默认只选节点。`enableElements` 可指定 `['node','combo','edge']`，节点与组合按中心判断，边需两个可见端点都在范围内。`trigger` 可指定修饰键或 `drag`，`mode` 支持默认替换、并集和差异选择 |
| `hover-activate` | `degree` 控制扩展跳数，`direction` 控制方向。`inactiveState` 指定其他元素的状态。移出后保留原有选中与告警 |
| `focus-element`、`collapse-expand` | 前者默认点击聚焦，可设 `trigger: 'dblclick'`。后者默认双击，可设 `trigger: 'click'` |
| `create-edge` | 从端口或节点拖出连线，或设 `trigger: 'click'` 连点两端。`allowLoop` 允许自环。`onCreate` 可改写边或返回 false 取消，`onFinish` 接收创建结果 |
| `auto-adapt-label` | 标签按优先级避让，`minZoom` 控制最低缩放。选中项优先保留 |
| `optimize-viewport-transform` | 显式开启后，视口运动期间暂停绘制边和普通标签，`debounce` 默认为 200 ms，静止时恢复。`hideEdges: false` 可保留边。手动开启后需同时关注 `renderedEdges`、`labels` |
| `fix-element-size` | 抵消缩放对节点主体和标签字号的影响。`node: {shape: 'label'}` 仅锁定标签，`edge: {shape: 'label'}` 可一起固定边标签字号。`state` 可限制到某个状态，开销高于仅更新相机 |

事件型行为可用 `enable` 布尔值或事件判断函数。`Shift` 与 `Alt` 等修饰键触发选择。拖动节点、画布、端口连线和区域选择互斥。双指缩放在浏览器合成 PointerEvent 中测试过，真实移动设备需要单独验收。
## 插件

`getPlugins()` 返回配置列表，`setPlugins(listOrUpdater)` 增删插件，`updatePlugin({ key, ...patch })` 更新实例。`getPluginInstance(key)` 按实例键取对象，默认键是类型名。相同配置对象会复用原实例，提供 `update` 的扩展可以原地更新。移除插件会执行 `destroy`。

| 插件 | 常用配置或实例方法 |
| --- | --- |
| `tooltip` | `getContent(event, items)` 返回文本、DOM 或 Promise。默认移入显示，可设 `trigger: 'click'`。字符串按纯文本显示 |
| `contextmenu` | `items` 或 `getItems(event)` 返回菜单项。`onClick(value, item, target, event)` 处理点击，默认提供定位、隐藏和适配 |
| `minimap` | `size: [width, height]`、`position`、`fill`。缩略图绘制节点和当前视口四边形，点击或拖动导航 |
| `legend` | 按 `field` 或 `nodeField` 分类，点击图例筛选。实例方法 `toggle(category)`。与主动隐藏和其他过滤条件独立 |
| `toolbar` | `items` 取 `zoom-in`、`zoom-out`、`auto-fit`、`reset`、`undo`、`redo`、`fullscreen` 等。支持 `orientation: 'vertical'` 和 `onClick` |
| `fullscreen` | 实例方法 `request()`、`exit()`、`toggle()`，或配置 `trigger` 键名。需要浏览器允许并由用户手势触发 |
| `background` | `fill` 或 `image`、`opacity`。绘制在图形下方，可参加图片导出 |
| `grid-line` | `size`、`lineWidth`、`stroke`、`dot`。网格跟随平移和缩放 |
| `history` | `maxStackSize` 默认 50，`keyboard: false` 关闭快捷键，`beforeAddCommand` 返回 false 可排除命令。实例方法 `undo`、`redo`、`clear`、`canUndo`、`canRedo`、`getUndoStack`、`getRedoStack` |
| `snapline` | 拖动时吸附其他元素中心线，`tolerance` 以 CSS 像素设置容差。`autoSnap: false` 只显示对齐线 |
| `hull`、`bubble-sets` | `members`、`padding`、`fill`、`stroke`、`labelText`。使用凸包或 Bubble Sets 轮廓。实例提供 `getMembers`、`setMembers`、`addMember`、`removeMember` |
| `timebar` | `min`、`max`、`field`、`step`、`interval`、`getTime`、`format`、`onChange`。`filter(end)` 或 `filter([start,end])`、`play()`、`pause()`。缺少时间的元素保留 |
| `title` | `text`、`subtitle`、`align`、`fontSize`、`fill`。绘制标题及副标题 |
| `watermark` | `text` 或 `image`，`width`、`height`、`rotate`、`opacity` 控制重复间距、旋转和透明度 |
| `edge-bundling` | 按起终点网格分桶，用共享三次曲线控制点形成束。`cellSize` 默认 160。适合宏观走向观察，启用时替换受影响边的渲染路径 |
| `edge-filter-lens` | `r` 为屏幕半径。`nodeType` 取 `source`、`target`、`either` 或默认两端在内。可追加 `filter(edge)`。镜内重绘符合条件的边 |
| `fisheye` | `r` 控制半径，`d` 控制形变。默认跟随指针，`trigger: 'click'` 可切换为点击。移出时恢复原始位置，数据坐标不变 |

DOM 面板类插件支持 `position`、`container` 和 CSS `style`。画布覆盖层会增加合成和命中成本。边捆绑、鱼眼和气泡集合适合已筛选的子图。缩略图、图例和吸附有遍历开销，大图上应按需启用。

### 编辑命令

```ts
import { GraphEditor } from '@gaoxiaoqiqi/gl6'

graph.setPlugins(items => [...items, 'history', 'snapline'])
const editor = new GraphEditor(graph)
await editor.select(['api', 'db'])
await editor.align('top')
const group = await editor.group()
if (group) await editor.duplicate([group], [60, 48])
await graph.undo()
await graph.redo()
editor.destroy()
```

`selected()`、`select(ids)`、`selectAll()` 管理选择。`move([dx,dy])`、`align(mode)`、`distribute('x' | 'y')` 操作当前选择或显式指定的 ID。对齐可取 `left`、`right`、`top`、`bottom`、`center-x`、`center-y`。`copy()`、`paste()`、`duplicate()` 复制节点与选区内部边，并重新映射 ID 和折点。剪贴板只在编辑器实例内使用。`group()`、`ungroup()` 支持嵌套分组，`delete()` 删除当前选择。

画布获得焦点后，Ctrl 或 Cmd 配合 A、C、V、D、G 执行全选、复制、粘贴、副本、分组，Shift + G 配合主修饰键解组。方向键移动，Shift 加速，Delete 或 Backspace 删除。History 负责 Ctrl 或 Cmd + Z、Shift + Z、Y。每次拖动合并为一条命令。历史按数据快照回放，未变化元素在内部共享记录。`getUndoStack()`、`getRedoStack()` 和 `beforeAddCommand` 读取 `before`、`after` 时才复制快照。可读取栈长度判断可用步数。业务 `data` 只做浅复制，嵌套对象应视为只读。高频监控建议关闭 history 或缩小栈深度，避免堆积无意义快照。

## 分析

![路网分析示例](./analysis.png)

```ts
import { GraphAnalyzer } from '@gaoxiaoqiqi/gl6/analysis'

const analysis = new GraphAnalyzer(graph.getVisibleData())
const path = analysis.shortestPath('api', 'db', { directed: true, weight: 'cost' })
if (path) {
  const ids = [...path.nodes, ...path.edges]
  await graph.setElementState(Object.fromEntries(ids.map(id => [id, ['highlight']])))
}
const { nodes, edges, depth } = analysis.neighborhood('api', 2, 'out')
const components = analysis.components()
const ranks = analysis.pageRank({ damping: 0.85, iterations: 100 })
const groups = analysis.louvain({ weight: 'volume', resolution: 1, seed: 42 })
const labels = analysis.labelPropagation({ iterations: 50, seed: 42 })
const cycles = analysis.matchPattern({
  nodes: [{ id: 'x' }, { id: 'y' }, { id: 'z' }],
  edges: [
    { source: 'x', target: 'y' },
    { source: 'y', target: 'z' },
    { source: 'z', target: 'x' },
  ],
}, { directed: true, limit: 20 })
```

- 输入为一次拓扑快照。需要分析原始关系时传 `getData()`，需要跟随折叠和时间过滤时传 `getVisibleData()`。节点与 Combo 都是顶点，不会自动添加成员归属边。数据改变后重新构造分析器。
- `shortestPath` 使用 Dijkstra，默认双向、每边长度 1。权重可传 `edge.data` 的字段名或函数。权重必须有限且非负。结果包含 `nodes`、`edges` 和 `distance`，不可达返回 null。
- `neighborhood` 返回指定跳数内的节点、诱导子图内的所有边和深度 Map。`components` 返回弱连通分量，保留孤立点。
- `labelPropagation` 和 `louvain` 返回节点 ID 分组。前者按带权邻居投票更新标签，后者按模块度增益移动节点并逐层收缩社区。二者按无向图计算，孤立点各自成组。`weight` 可为 `data` 字段名或非负权重函数，缺省为 1。`seed` 固定访问顺序，`iterations` 限制每层迭代次数。Louvain 的 `resolution` 为正数，较大的值通常会分出更多社区。
- `matchPattern(pattern, options)` 在允许额外关系的图中查找子图。可设 `directed`、`nodeField`、`edgeField`，字段优先从 `data` 读取，再查记录顶层。每个结果含 `mapping`（模式 ID 到业务 ID 的 Map）、按输入顺序列出的 `nodes` 和 `edges`。不同顶点映射分别计数，同一映射有多种平行边组合时取首个满足条件的组合。`limit` 默认 100。模式匹配最坏耗时随模式规模呈组合增长，建议预先筛选子图。
- `pageRank` 在有向图上等权迭代，悬挂点权重均匀分配。返回 ID 到分数的 Map。分析 API 为同步计算，大规模分析建议使用应用自己的 Worker 和独立 `@gaoxiaoqiqi/gl6/analysis` 入口。

## 定制节点、变换和插件

```ts
import { register } from '@gaoxiaoqiqi/gl6'

register('node', 'service-card', (d, style) => ({
  type: 'rect',
  style: {
    ...style, size: [164, 68], radius: 10, fill: '#ffffff', stroke: '#88a3e0', lineWidth: 1,
    ports: [{ key: 'in', placement: 'left' }, { key: 'out', placement: 'right' }],
  },
  parts: [
    { type: 'text', x: -10, y: -9, width: 110, text: d.data?.name ?? d.id, font: '600 14px sans-serif' },
    { type: 'text', x: -10, y: 12, width: 110, text: d.data?.note ?? '', font: '11px sans-serif' },
    { type: 'circle', key: 'details', x: 58, r: 10, fill: '#4974cc' },
    { type: 'text', x: 58, text: '+', fill: 'white' },
  ],
}))

graph.setNode({ type: 'service-card' })
graph.on('node:click', e => {
  if (e.part === 'details') console.log(graph.getNodeData(e.target.id))
})
await graph.draw()
```

局部原点是节点中心。可组合 `circle`、`rect`、`image`、`line`、`polyline`、`text`、`label`、`badge`、`group`、`ellipse`、`polygon`、`path`、`html`。`group.children` 继承局部平移。`path.path` 接受 SVG 路径字符串。可点击部件提供 `key` 及明确尺寸或几何点集。命中优先端口，再按局部绘制逆序取带键部件。工厂还可以返回 `hitTest([localX,localY], style)`，以布尔值决定是否接收点击，或返回部件键。自定义区域需在主体包围盒内。图集为节点装饰预留了有限边距，超出主体很远的内容应改成独立元素或标签。

HTML 节点使用 `type: 'html'`、`style.innerHTML` 和 `style.size`。也可在 parts 中放 `{ type: 'html', key: 'edit', width: 140, height: 34, innerHTML: input, interactive: true }`。优先传 HTMLElement，实例挂载时会把它移动到图中，多个节点请各自创建不同的元素。字符串默认显示为文本，只有可信内容才可使用 `allowHTML: true`。`interactive: true` 让内部控件直接接收输入。`graph.getElementDOM(id, partKey?)` 可以读取已挂载的容器。移出视口或超过 `maxDOMNodes` 限额时 DOM 不挂载。

```ts
import { register } from '@gaoxiaoqiqi/gl6'

register('plugin', 'selection-log', (graph, options) => {
  const log = (e: { data: { ids: string[] } }) => console.log(options.key, e.data.ids)
  graph.on('selectionchange', log)
  return { destroy() { graph.off('selectionchange', log) } }
})
graph.setPlugins(current => [...current, { type: 'selection-log', key: 'log' }])
```

`register(category, name, factory)` 注册全局实现，`unregister` 取消，`extensions` 可为单个图覆盖。`builtins` 列出内置名称，`hasExtension` 检查内置或注册名称，`getExtension` 和 `getExtensions` 读取工厂表。直接内置在渲染或交互管线里的功能不一定有可调用的注册工厂。只需在图上叠加绘制时不必写插件，见[覆盖层](./api.md#覆盖层)。

| category | 工厂或定义 |
| --- | --- |
| `node`、`combo` | 数据、已解析样式、图实例 → 主体类型、额外样式、部件和命中函数 |
| `edge` | 数据、样式、源坐标、目标坐标、图实例 → 至少两点的路径，工厂负责端点 |
| `shape` | Canvas 2D 上下文和局部部件，绘制到图集 |
| `plugin`、`behavior` | 图实例和配置 → 可选 `update`、`destroy` 或释放函数 |
| `layout` | 数据快照、配置、AbortSignal → 位置与折点或 Promise |
| `transform` | 数据快照、配置、图实例 → 渲染数据快照。保持业务 ID，避免为可交互元素产生模型中不存在的 ID |
| `theme`、`palette` | 主题对象或颜色数组 |
| `animation` | 输入 0 至 1 的进度，返回缓动进度，在 `easing` 中指定名字 |

内置可选变换为 `map-node-size`、`process-parallel-edges` 和 `place-radial-labels`。前者按度数或 `field` 做 `minSize` 到 `maxSize` 的线性映射，平行边的 `bundle` 模式可设 `distance`。`mode: 'merge'` 将可见的同端点关系画成一条，保留首条边的 ID，方向由各边的箭头合成，`style` 可为对象或接收该组边数据的函数。原始关系仍可由 `getEdgeData()` 读取。径向标签可设 `center`。关联边更新、树折叠、组合折叠、代理端点和同层排序由内核自动执行。
