# 从 AntV G6 5.1.1 迁移

[迁移入门](./getting-started-from-g6.md) · [使用手册](./api.md) · [扩展和布局](./extensions.md) · [验收记录](./testing.md)

GL6 用独立的图模型、场景、拾取和 WebGL2 后端提供 G6 风格接口。`@gaoxiaoqiqi/gl6/g6` 与 `@gaoxiaoqiqi/gl6` 导出同一个 Graph 构造器，应用中所有实例共用同一个全局注册表。没有把 `@antv/g6` 和 `@antv/g-webgl` 作为产品运行依赖。

## 迁移步骤

1. 在消费项目安装发行包。将 `Graph` 和通用类型的导入改为 `@gaoxiaoqiqi/gl6/g6`，先保留现有的节点、边、组合、布局和交互配置。
2. 移除 G 的 `renderer`、`canvas` 等选项，保留具备明确尺寸的 DOM 容器。根据屏幕和数据量指定 `devicePixelRatio`。
3. 运行配置诊断，再尝试 `strict: true`。动态回调的返回值、第三方扩展内部行为、所有插件或算法参数没有静态检查保证。
4. 对自定义节点、快捷键、菜单、布局、导出各录一组业务操作。分别核对 ID、端点、状态、坐标转换、事件以及截图。逐个恢复需要的插件。
5. 若消费项目依赖 G 的显示对象，使用 `parts`、局部命中函数或 HTML 部件重新表达，参见[自定义节点](./extensions.md)。

```ts
import { Graph, diagnoseOptions, type GraphOptions } from '@gaoxiaoqiqi/gl6/g6'

const config: GraphOptions = {
  container: 'graph',
  data: { nodes: [{ id: 'a', style: { x: 120, y: 80 } }] },
  behaviors: ['drag-element', 'zoom-canvas'],
}
const findings = diagnoseOptions(config)
for (const { path, message } of findings) console.warn(path, message)
const graph = new Graph({ ...config, strict: true })
await graph.render()
```

## 已核对的接口范围

基线使用 [Graph 5.1.1 源文件](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/runtime/graph.ts) 和 [G6 默认注册表](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/registry/build-in.ts)。`tests/compat.mjs` 从安装的基线包抽取 Graph 自身声明的公开方法，对重载去重，逐个检查 GL6 实例原型链。**99 个不同的公开方法名均可调用**。这个数字只表示入口存在，行为以实际对照和文档为准。

| 分组 | 对应方法 |
| --- | --- |
| 配置 | `getOptions`、`setOptions`、`getSize`、`setSize`、`setZoomRange`、`getZoomRange`、`setNode`、`setEdge`、`setCombo`、`getTheme`、`setTheme`、`getLayout`、`setLayout` |
| 行为与插件 | `setBehaviors`、`updateBehavior`、`getBehaviors`、`setPlugins`、`updatePlugin`、`getPlugins`、`getPluginInstance`、`setTransforms`、`updateTransform`、`getTransforms` |
| 数据读取 | `getData`、`hasNode`、`hasEdge`、`hasCombo`、`getElementData`、`getNodeData`、`getEdgeData`、`getComboData`、`getElementType`、`getElementDataByState` |
| 数据写入 | `setData`、`addData`、`addNodeData`、`addEdgeData`、`addComboData`、`addChildrenData`、`updateData`、`updateNodeData`、`updateEdgeData`、`updateComboData`、`removeData`、`removeNodeData`、`removeEdgeData`、`removeComboData` |
| 拓扑 | `getRelatedEdgesData`、`getNeighborNodesData`、`getAncestorsData`、`getParentData`、`getChildrenData`、`getDescendantsData` |
| 生命周期 | `render`、`draw`、`layout`、`stopLayout`、`clear`、`destroy`、`getCanvas`、`resize` |
| 视口 | `fitView`、`fitCenter`、`focusElement`、`zoomBy`、`zoomTo`、`getZoom`、`rotateBy`、`rotateTo`、`getRotation`、`translateBy`、`translateTo`、`getPosition` |
| 元素 | `translateElementBy`、`translateElementTo`、`getElementPosition`、`getElementRenderStyle`、`setElementVisibility`、`showElement`、`hideElement`、`getElementVisibility`、`setElementZIndex`、`frontElement`、`getElementZIndex`、`setElementState`、`getElementState`、`getElementRenderBounds`、`collapseElement`、`expandElement` |
| 图像与坐标 | `toDataURL`、`getCanvasByViewport`、`getViewportByCanvas`、`getClientByCanvas`、`getCanvasByClient`、`getViewportCenter`、`getCanvasCenter` |
| 事件 | `on`、`once`、`off` |

`builtins` 还按 11 类列出了 107 个相应注册名称，包括 10 种节点、7 种边、2 种组合、13 种图元、19 种布局、15 种行为、18 种插件、8 种变换、2 种主题、5 种调色板和 8 种动画。5 项内部变换由场景直接完成。名称可识别不等于实现、所有事件、配置参数和视觉输出完全相同。

### 同操作对照

在 Chrome 的 800 × 600 容器上，分别渲染相同的三个节点、两条边和一个 Combo。依序读取数据、应用状态、改变显隐和层级、移动和旋转、添加子项、改写边端点、折叠展开、导出并清空。比较二维坐标时保留三位小数，关系集合按 ID 排序。共 60 个观察值，59 个相同。

| 观察 | G6 5.1.1 Canvas | GL6 |
| --- | --- | --- |
| 初始阶段 | beforerender → beforedraw → afterdraw → afterrender | 一致 |
| 指定节点状态样式 | `#882266` | 一致 |
| 批量可见性、节点移动、树和组合父级、删除级联 | 在脚本断言中逐项记录 | 一致 |
| 未旋转时聚焦目标的视口位置 | `[400, 300]` | 一致 |
| 在指定缩放与平移后旋转 30°，再聚焦节点 | `[309.226, 111.131]` | `[400, 300]`。GL6 保持目标居中 |

上述结果针对 `tests/compat.mjs` 的固定样本，不能外推为业务兼容率。原始值保存在完整源码发行目录的 `reports/compat.json` 中。

## 需主动适配的差异

| 使用方式 | GL6 约定 |
| --- | --- |
| `getCanvas()` | 返回实际的 HTMLCanvasElement。`getContainer()` 返回 GL6 自己的根元素。G 的 document、相机、渲染图层和扩展实例不在其中 |
| `getElementRenderBounds()` | 返回包含 min、max、center、halfExtents 和二维极值的普通对象。主要按主体或线段几何计算，不包含所有 HTML、阴影和装饰范围 |
| 自定义元素 | 不继承 G6 BaseNode、BaseEdge 或 G DisplayObject。用工厂和局部图元，必要时提供 `hitTest` |
| `event.target` | 包含 id 和 type。可以读 part、port、canvas、viewport、client、originalEvent。G 的事件冒泡链、图形对象方法及完整的拖放事件矩阵需要适配 |
| 状态和图元生命周期 | 悬停为临时层，数据保存持久状态。元素增改删通知围绕模型提交发出，时机与按显示对象创建的生命周期不同。首次构造数据不会逐个触发对象创建事件 |
| 布局 | 公开 19 种适配入口。力布局的实现与参数取决于固定算法版本。不同布局和版本的具体像素坐标没有等同保证 |
| 插件 | 工厂注册和面板生命周期为 GL6 协议。Timebar 为区间过滤与播放，边捆绑采用分桶曲线，局部透镜重画满足条件的边。G6 插件实例不能直接装入 |
| 绘制层与 CSS | 采用实例化主体、分段线和纹理图集。箭头、虚线、渐变、文字路径、遮罩和圆角支持范围见 API。任意 SVG 滤镜、每角不同圆角、多段虚线和原生 3D 不在内置渲染范围内。四个[三维示例](./gallery.md)通过自定义插件调用 Three.js |
| 标签 | 使用浏览器排版的离屏 Canvas 纹理。默认有数量与图集预算，需监测 `droppedSprites`，调整字号、分页容量或可见子图 |
| HTML 节点 | 默认字符串按文本处理，布局原点为节点中心。内嵌交互需显式设置 `interactive: true`。没有框架组件自动挂载、卸载协议 |
| 动画 | 内置命名效果通过 `animateElement` 调用，支持状态、显隐、视口和折叠过渡。G6 的细粒度关键帧配置需重新编排 |
| 导出 | 支持 PNG、JPEG、WebP 与分块重绘。DOM 层不参加导出，HTML 需显式同意忽略。跨域资源需可被浏览器读取 |
| 大图 | 绘制、布局和分析是独立成本。十万级样本使用预置坐标和简单样式。复杂文本、路由、组合、滤镜和用户函数都可能影响帧率 |

## 工程接入

使用框架时，在容器挂载且具有有效尺寸后初始化一次 Graph。接收业务变更时合并为 `updateData` 和一次 `draw`。组件卸载时移除向外订阅的业务回调并调用 `destroy`。异步请求返回后检查实例是否仍存在，以及请求是否属于当前图。避免给每个节点创建一个组件实例。针对可编辑实体，优先使用选中后才挂载的表单。
