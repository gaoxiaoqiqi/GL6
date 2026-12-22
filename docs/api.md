# GL6 使用手册

[快速开始](../README.md) · [扩展和布局](./extensions.md) · [从 G6 迁移](./migration.md)

## 实例与生命周期

使用 `new Graph(options)` 创建独立实例。渲染器延迟到第一次绘制或调用需要画布的 API 时创建。一个实例拥有自己的数据索引、视口、事件、扩展和资源。不要在同一容器重复创建实例而不销毁旧实例。

| GraphOptions 字段 | 约定 |
| --- | --- |
| `container` | DOM 元素或元素 ID，字符串无需 `#`。不传时只使用模型、布局、几何查询和无界面扩展 |
| `width`、`height` | CSS 像素，默认取容器尺寸。不可测量时使用 800 × 600 |
| `autoResize` | 开启后用 ResizeObserver 监听容器尺寸。容器需要明确高度，调整尺寸本身不会自动重排 |
| `devicePixelRatio` | 默认取浏览器 DPR。高分屏大图可显式设置 1，需自行权衡文字锐度和填充量 |
| `background`、`cursor`、`theme` | 背景色、指针、主题。可选 `light`、`dark` 或主题对象 |
| `x`、`y`、`zoom`、`rotation`、`zoomRange` | 初始平移、比例、相机角度及缩放范围。比例默认为 1，默认范围 0.01 至 100 |
| `autoFit`、`padding` | `'view'` 缩放并居中，`'center'` 只居中。边距可为数字、上下与左右两个数、上右下左四个数 |
| `data` | `nodes`、`edges`、`combos` 数组均可省略 |
| `node`、`edge`、`combo` | 分别设置 `type`、`style`、`state`、`palette` 及初始动画开关 |
| `layout` | 布局对象或顺序执行的对象数组。省略时保留业务坐标 |
| `plugins`、`behaviors`、`transforms` | 字符串或配置对象的数组，同类型多个实例需指定不同的 `key` |
| `animation` | 默认关闭。`true` 使用 250 ms，或传 `{ duration, easing }`。相机动画由每次操作的动画参数控制 |
| `labelBudget`、`atlasSize`、`maxAtlasPages` | 默认最多 2,000 个普通标签，每页 1,024 × 1,024，最多 8 页。实际容纳数还取决于内容尺寸和缩放。外观相同的图标共用一格。图集满时先淘汰最久没有显示的内容，当前画面仍放不下时舍弃优先级低的标签，并在控制台警告一次 |
| `maxDOMNodes`、`allowHTML` | 默认最多挂载 200 个可见 DOM 项，字符串默认当纯文本 |
| `workerURL` | 自行部署时使用的布局 Worker 文件路径。省略时使用内置源码创建 Blob Worker |
| `strict`、`extensions` | 可选严格配置检查和实例局部扩展 |

| 方法 | 何时使用 |
| --- | --- |
| `await graph.render()` | 首次显示，或需要按当前配置执行布局、绘制和自动适配 |
| `await graph.draw()` | 数据已改，只提交当前图形和状态。不会主动触发布局 |
| `await graph.refresh()` | 外部变量改变，映射函数需要对整图重新求值 |
| `await graph.layout(config?)` | 手动重排。传入临时配置不替换保存的配置 |
| `await graph.whenReady()` | 等待已请求的字体、图片和当前画面重绘，需要 DOM 容器 |
| `await graph.clear()` | 清空数据并绘制空图，实例仍可用 |
| `graph.destroy()` | 取消动画与布局，卸载插件与事件，释放 GPU 资源并移除根容器。可重复调用。销毁后请创建新实例 |

`rendered` 表示完成了渲染流程，`destroyed` 表示已销毁。`draw()` 的 Promise 代表 CPU 侧绘制调用已提交。浏览器合成和屏幕显示另有时序。

`getOptions()` 返回带当前数据的配置快照，涉及整图复制。`setOptions(partial)` 在顶层合并，传入的 `node` 或 `edge` 会整体替换原配置。也可调用 `setNode`、`setEdge`、`setCombo`、`setTheme`、`setLayout`、`setPlugins`、`setBehaviors`、`setTransforms`。更换样式或配置后显式 `await graph.draw()`，更换布局后 `await graph.layout()`。挂载后更换容器请销毁再建。

## 数据和批量写入

ID 必须是非空字符串，在节点、边和 Combo 之间全局唯一。无 ID 的边推导为 `source + '-' + target`。存在多重边或 ID 拼接冲突时，给每条边指定显式 ID。边的两端可以是节点或 Combo。普通图允许环和自环。树和 Combo 归属分别校验，不允许循环。

```ts
import { Graph, type GraphData } from '@gaoxiaoqiqi/gl6'

const data: GraphData = {
  nodes: [
    { id: 'api', combo: 'services', data: { name: '网关' }, style: { x: 0, y: 0 } },
    { id: 'db', data: { name: '数据库' }, style: { x: 250, y: 0 } },
  ],
  edges: [{ id: 'query', source: 'api', target: 'db', data: { cost: 12 } }],
  combos: [{ id: 'services', style: { labelText: '入口服务', padding: 28 } }],
}
const graph = new Graph({ container: 'graph', autoFit: 'center', data })
await graph.render()
graph.updateNodeData([{ id: 'api', style: { fill: '#007e72' } }])
graph.addData({
  nodes: [{ id: 'cache', style: { x: 250, y: 100 } }],
  edges: [{ source: 'api', target: 'cache' }],
})
await graph.draw()
```

| 操作 | 方法 |
| --- | --- |
| 整图 | `getData`、`setData`、`addData`、`updateData`、`removeData` |
| 节点 | `getNodeData`、`hasNode`、`addNodeData`、`updateNodeData`、`removeNodeData`、`addChildrenData` |
| 边 | `getEdgeData`、`hasEdge`、`addEdgeData`、`updateEdgeData`、`removeEdgeData` |
| 组合 | `getComboData`、`hasCombo`、`addComboData`、`updateComboData`、`removeComboData` |
| 通用查询 | `getElementData(id)`、`getElementType(id)`、`getElementDataByState(kind, state)` |
| 邻接关系 | `getRelatedEdgesData(id, direction)`、`getNeighborNodesData(id, direction)`，方向为 `in`、`out` 或默认的 `both` |
| 层级 | `getParentData(id, hierarchy)`、`getAncestorsData(id, hierarchy)` 中 `hierarchy` 为 `tree` 或 `combo`。`getChildrenData` 和 `getDescendantsData` 按目标类型读取 |
| 当前可见子图 | `getVisibleData()` 返回当前可绘制的子图，包括屏幕外元素，折叠的跨组边使用可见代理端点。`getData()` 保留原始关系 |

- 分类查询不传 ID 返回全部，传单个 ID 返回一条，传 ID 数组按输入顺序返回。查询不存在的单个元素会报错，可先用 `hasNode` 等检查。
- 增改方法接收记录数组，删除方法接收 ID 数组。整图写入接收含相应字段的对象。支持通过回调读取上一次数据。`updateData` 浅合并 `style` 和 `data`，嵌套数组整体替换。已提交写入立刻可查询。
- 拓扑写入先构造候选索引并校验。删除方法会检查 ID 数组的类型和成员归属。把节点 ID 传入 `removeComboData` 等错误分类会拒绝整批删除。已经不存在的 ID 和重复的 ID 会被忽略。删除节点级联删除关联边。删除 Combo 保留其成员并提升至父组。树中删除中间节点会提升其子级，业务边不会自动补建。
- 返回的记录、状态、子 ID 和普通嵌套样式均有复制。业务 `data` 只做一层复制，深层业务对象、DOM 引用和回调应当视为只读。直接改它们无法触发更新，也会影响历史记录。
- 一次 `updateNodeData([...])` 通常优于循环写入再频繁绘制。多个相关操作需要统一撤销时使用 `await graph.batch(async g => { ... })`。回调抛错会回滚数据。视口、外部副作用和插件配置不属于数据事务。

## 图形与样式

节点位置读取 `style.x` 和 `style.y`，坐标原点没有自动居中。节点尺寸支持数字或 `[width, height]`。样式优先级从低到高为主题、调色板、数据样式、图配置样式、主题状态和图配置状态。同层多个状态按数组顺序叠加。配置中的 `type`、整个 `style` 或其中的单个字段均可映射数据。不要在访问器内修改图数据。

```ts
graph.setNode({
  type: d => d.data?.kind === 'store' ? 'diamond' : 'circle',
  style: {
    labelText: d => d.data?.name ?? d.id,
    size: d => d.data?.important ? 48 : 32,
    labelFontSize: 13,
    labelBackground: true,
  },
  palette: { type: 'group', field: 'category', color: 'tableau' },
  state: {
    selected: { stroke: '#235bd8', lineWidth: 3, halo: true },
    alert: { fill: '#df405f' },
  },
})
await graph.draw()
await graph.setElementState('api', ['selected', 'alert'])
```

| 主题与元素 | 支持项 |
| --- | --- |
| 主题和调色板 | `light`、`dark`。内置 `tableau`、`spectral`、`oranges`、`greens`、`blues`。分类按遇到的顺序循环取色，也可提供颜色数组 |
| 节点 | `circle`、`rect`、`diamond`、`ellipse`、`image`、`hexagon`、`triangle`、`star`、`donut`、`html` |
| Combo | `rect`、`circle`，支持 `padding`、`collapsedSize`、`collapsed` 和子组合嵌套 |
| 边 | `line`、`polyline`、`quadratic`、`cubic`、`cubic-horizontal`、`cubic-vertical`、`cubic-radial`。同端点自动生成自环 |
| 基础样式 | `fill`、`stroke`、`lineWidth`、`radius`、`opacity`、`fillOpacity`、`strokeOpacity`、`visibility`、`pointerEvents`、`zIndex`。圆角取数组中第一项。节点的 `draggable: false` 可禁用拖动 |
| 节点装饰 | `halo`、`haloStroke`、`haloLineWidth`、`haloStrokeOpacity`、`src`、`iconSrc`、`iconText`、`iconFill`、`iconWidth`、`iconHeight`、`iconFontSize`、`badges`、`ports`、`parts` |
| 文字 | `labelText`、`labelFill`、`labelFontSize`、`labelFontFamily`、`labelFontWeight`、`labelPlacement`、`labelOffsetX/Y`、`labelRotation`、`labelBackground`、`labelBackgroundFill`、`labelPadding`、`labelWordWrap`、`labelMaxWidth`、`labelMaxLines`、`labelLineHeight`、`labelPriority`。`label: false` 可隐藏 |
| 路径 | `controlPoints`、`curvePosition`、`curveOffset`、`loopPlacement`、`loopDist`、`sourcePort`、`targetPort`、`startArrow`、`endArrow`、`startArrowType`、`endArrowType`、`startArrowSize`、`endArrowSize`、`lineDash`、`lineDashOffset`、`increasedLineWidthForHitTesting`、`labelAutoRotate`、`pathFraction` |

渐变节点填充支持 `linear-gradient(90deg, #2470e8 0%, #8844cc 100%)` 和 `radial-gradient(circle at 50% 50%, #fff, #3567dd)` 这样的常见形式。角度用 deg，色标用百分比，省略时按序均分。径向按圆形处理。`clipPath` 使用以节点中心为原点的 SVG 路径字符串，裁剪图片、图标和局部绘图部件。DOM 元素独立挂载。环图用 `donutAttrs: [{ value: 3, color: '#36b58b' }, { value: 2, color: '#7378db' }]` 和 `innerR: '60%'`。

边的虚线使用第一个实线长度和间隔，可用 `lineDashOffset` 移动沿路径的起始位置。自环边在 `polyline` 下按折线路径绘制，其他内置类型采用曲线。折线可传 `router: { type: 'orth' }` 或 `router: { type: 'shortest-path', padding: 12 }`。后者比较附近障碍物的水平和竖直候选通道，复杂迷宫中可能仍有交叠。给定 `controlPoints` 可精确指定折点。曲线转换为分段几何，文字可跟随切线。`process-parallel-edges` 用于区分同向及反向关系。

### 箭头和径向曲线

设置 `startArrow` 或 `endArrow` 后，`startArrowType`、`endArrowType` 可取 `triangle`、`simple`、`vee`、`circle`、`rect`、`diamond`、`triangleRect`。GL6 默认使用三角形，`default` 与 `triangle` 相同。大小可用一个数或 `[长度, 高度]`，随画布缩放。箭头颜色跟随边的 `stroke`，参与 PNG、JPEG 与 WebP 导出。示例中的[内置箭头](../examples/gallery/index.html#/element/edge/arrows)可调节大小与方向。[自定义图片和符号](../examples/gallery/index.html#/element/custom-edge/custom-arrow)另用 SVG 插件演示，导出图片时不含 DOM 覆盖层。

```ts
graph.setEdge({
  type: 'cubic-horizontal',
  style: {
    stroke: '#387ae0',
    lineWidth: 2,
    startArrow: true,
    startArrowType: 'circle',
    startArrowSize: 8,
    endArrow: true,
    endArrowType: 'vee',
    endArrowSize: [15, 12],
  },
})
await graph.draw()
```

`cubic-radial` 使用 `style.center` 指定极点，默认 `[0, 0]`。可在 `afterlayout` 中读取根节点的最新位置，作为曲线和 `place-radial-labels` 共用的中心。完整配置见[径向紧凑树](../examples/gallery/index.html#/scene-case/tree-graph/radial-compact-tree)。

## 选择、过滤与层级

```ts
await graph.setElementState({ api: ['selected'], db: [] }, false)
await graph.hideElement(['cache'])
await graph.showElement('cache')
await graph.setFilter('region', (d, type) => type !== 'node' || d.data?.region !== 'east')
await graph.setFilter('region') // 移除这一条过滤条件
await graph.collapseElement('services', { animation: true })
await graph.expandElement('services')
```

`setElementState` 替换指定元素的状态列表。自定义告警需把要保留的状态一起传入。悬停状态单独维护，退出悬停时保留持久状态。`getElementState` 读取当前有效状态，`getElementDataByState` 按状态筛选。`setElementVisibility` 可用 `visible` 或 `hidden` 对多个 ID 写入。多个命名过滤条件取交集，移除一个条件不会清掉主动隐藏或其他过滤。

`getElementVisibility` 反映逻辑可见性，含筛选和折叠。画布外与导航预览期间暂时不绘制的元素仍属于逻辑可见图。`getElementPosition`、`getElementRenderStyle` 和 `getElementRenderBounds` 面向当前存在的渲染图元，对隐藏元素请改查数据。`setElementZIndex` 和 `frontElement` 在各自层内排序，整体层序为底板、边、节点、装饰与标签、界面反馈。透明图元、图集与 DOM 之间没有任意跨层排序。

## 相机、坐标和事件

| 方法 | 约定 |
| --- | --- |
| `getSize()`、`setSize(w,h)`、`resize(w?,h?)` | CSS 像素，不传参的 resize 读取容器尺寸 |
| `getZoom()`、`zoomTo(k,animation?,origin?)`、`zoomBy(k,animation?,origin?)` | 绝对比例或倍率，origin 为视口 CSS 坐标。`setZoomRange`、`getZoomRange` 控制上下限 |
| `getRotation()`、`rotateTo`、`rotateBy` | 相机角度按度数计量，正值令屏幕上的图逆时针旋转 |
| `getPosition()`、`translateTo`、`translateBy` | 移动视口。相机缩放后，`getPosition()` 表示视口原点的世界坐标取负值 |
| `getViewport()`、`setViewport(view, animation?)` | GL6 增加的相机快照接口。视口中心的世界坐标 `center`、缩放比 `zoom` 和旋转角 `rotation` 均可只更新一项 |
| `translateElementTo`、`translateElementBy` | 移动元素，使用世界坐标。支持 ID 加坐标或 ID 到坐标的映射。组合整体移动，边跟随端点。两个端点在一次操作中同向等距移动时，随边数据保存的折点、曲线控制点和自环折点一起平移。仅移动一端时，手工折点保留原位 |
| `fitView({padding,direction,when},animation?)` | direction 取 `both`、`x` 或 `y`，when 取 `always` 或 `overflow` |
| `fitCenter(animation?)`、`focusElement(idOrIds, animation?)` | 保持缩放，只调整中心 |
| `getCanvasCenter()`、`getViewportCenter()` | 前者为 CSS 画布的半宽半高，后者是该中心对应的世界坐标 |
| `getCanvasByViewport`、`getViewportByCanvas` | 在容器局部 CSS 像素与世界坐标间转换 |
| `getClientByCanvas`、`getCanvasByClient` | 在浏览器 client 坐标与世界坐标间转换，考虑容器偏移及 CSS 缩放 |
| `pick([x,y])` | 输入视口 CSS 像素。返回 `{id,type,part?,port?}` 或 undefined。细线有额外的点击容差 |

保存视角后，容器尺寸改变也能恢复到同一焦点。`setViewport` 在关闭动画时把中心、比例和角度合并成一次绘制。动画时中心沿世界坐标直线移动，旋转和缩放围绕该中心进行。`zoom` 必须是有限正数，并受 `zoomRange` 限制。

```ts
const previous = graph.getViewport()
await graph.setViewport({ center: [120, 80], zoom: 2, rotation: 15 })
// 返回原先的视角
await graph.setViewport(previous, { duration: 200 })
```

```ts
import { NodeEvent, type IPointerEvent } from '@gaoxiaoqiqi/gl6'

function inspect(e: IPointerEvent) {
  console.log(e.target.id, e.part, e.port, e.canvas.x, e.viewport.x, e.client.x)
}
graph.on<IPointerEvent>(NodeEvent.CLICK, inspect)
graph.once('afterlayout', e => console.log(e.data.cancelled))
graph.off('node:click', inspect)
```

支持 `on`、`once`、`off`、`emit`。可用 `node:click`、`edge:pointerenter`、`combo:drop`、`canvas:click` 等分类型事件，或监听无前缀的事件。目标包含业务 ID 和类型，`originalEvent` 为原始输入。`GraphEvent` 提供生命周期常量。常用通知包括 `afterdraw`、`afterrender`、`beforelayout`、`afterlayout`、`aftertransform`、`viewportchange`、`datachange`、`selectionchange`、`contextlost` 与 `contextrestored`。使用 `off(name, callback)` 只移除自己注册的监听器。`off(name)` 和 `off()` 清除相应的公开订阅，内置历史、布局调度和编辑器仍然工作。定制插件如果通过 `on` 注册回调，也属于公开订阅。

`aftertransform` 在一次相机动画或手势结束时触发一次。需要逐帧跟随画布的外部 HTML 请监听 `viewportchange`：每当画出的一帧用了新的相机就触发，平移、缩放、旋转、动画和改变尺寸都算，`data` 含 `zoom`、`position`、`rotation`、`width`、`height`。只改数据或状态不会触发。

## 覆盖层

`addOverlay` 在图的下方、上方或独立的实时层上用 Canvas 2D 自由绘制，适合时间标记、选区提示、流动高亮这类应用自己的图形。

```ts
const pulse = graph.addOverlay((ctx, camera) => {
  const [x, y] = camera.toScreen([120, 80])
  ctx.strokeStyle = '#f5222d'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(x, y, 12 + 6 * Math.sin(performance.now() / 200), 0, Math.PI * 2)
  ctx.stroke()
}, { layer: 'live' })
const timer = setInterval(() => pulse.redraw(), 50)
// 不再需要时
clearInterval(timer)
pulse.remove()
```

| `layer` | 位置 | `redraw()` 的开销 | 导出 |
| --- | --- | --- | --- |
| `under` | 图的下方 | 重绘一帧主图 | 包含 |
| `over`（默认） | 图的上方 | 重绘一帧主图 | 包含 |
| `live` | 最上方的独立画布 | 只重绘实时层，主图不重绘 | 不包含 |

绘制函数使用 CSS 像素，每次调用前画布已清空，调用后恢复画布状态。`camera` 是只读快照，提供 `width`、`height`、`zoom`、`rotation`、`toScreen` 和 `toWorld`。图或相机变化时三种层都在同一帧更新，同一帧内多次 `redraw()` 只画一次。覆盖层不参与拾取。`live` 层每次重绘整张画布，绘制内容越多越慢。

## 动画与导出

```ts
await graph.animateElement('api', 'translate', { offset: [20, 8], duration: 180 })
await graph.animateElement('query', 'path-out', { duration: 250 })
await graph.animateElement('query', 'path-in', { duration: 250 })
await graph.animateElement('api', 'fade', { direction: 'out' })
await graph.showElement('api', true)
const png = await graph.toDataURL({ mode: 'overall', pixelRatio: 2, padding: 24 })
```

命名动画还有 `node-collapse`、`node-expand`、`combo-collapse` 和 `combo-expand`。`setElementState` 支持数值与颜色过渡。`beforeanimate`、`animationframe`、`afteranimate` 报告元素动画。`stopAnimation()` 停止当前动画。新的元素写入会取消旧元素过渡，元素和相机各有一条独立的动画通道。

`toDataURL` 支持默认 `viewport` 和全图 `overall` 或 `full`。全图按未旋转的世界坐标、缩放 1 计算，`pixelRatio` 控制输出分辨率。可指定 `type` 为 `image/png`、`image/jpeg`、`image/webp`，也可省略 `image/` 前缀，其他类型会报错。有损格式使用 `quality`。浏览器不能编码 WebP 时返回 PNG，请以返回的 data URL 前缀为准。`background` 可覆盖默认背景。网格、水印、标题等绘制层可包含在输出中，菜单、工具栏、缩略图、反馈框等界面不会导出。

- 浏览器需要能以匿名 CORS 方式访问图片。不可用资源会在导出时报告，移除对应图片后可重试。
- WebGL 按最长 4,096 像素分块重绘，最终合成为一张 Canvas。默认上限为 32 × 1,024² 像素，单边不超过 32,767 像素，实际限制视设备而定。减小 `pixelRatio`、导出当前视口或限制 `maxPixels` 可控制内存。
- 全图导出解除数量预算，仍受图集容量和显式避让行为影响。图集溢出会报错。HTML 节点会提示无法栅格化，显式设 `html: 'omit'` 可省略 DOM 内容。使用 PNG 获得跨浏览器可用的无损输出。

## 性能诊断

`getStats()` 在绘制后返回最近一帧的副本。`nodes`、`edges`、`combos` 表示逻辑可见数量，`renderedEdges` 和 `renderedSegments` 为已提交边和线段。`labels`、`labelCandidates` 与 `droppedSprites` 区分显示数、候选数、图集无法容纳的项。`domMounted` 和 `domTotal` 报告 DOM 项。

`sceneMs`、`atlasMs`、`submitMs`、`overlayMs` 和 `frameMs` 是 CPU 侧时长。`drawCalls` 统计 WebGL 实例化绘制，`uploadedBytes` 是本帧新传输的数据量。`bufferBytes` 和 `textureBytes` 只覆盖自有 GPU 缓冲和纹理，未统计浏览器帧缓冲、驱动缓存或 JS 堆。`fullBuilds`、`partialUpdates` 和 `renderedFrames` 是累计计数。过滤器、折叠、聚合样式和全局样式变换等场景允许整图刷新。
