# AntV G6 功能清单与 GL6 取舍

> 本页保留立项时的优先级划分。实际实现和验证结果见 [迁移说明](./docs/migration.md)、[插件与布局](./docs/extensions.md) 和 [功能测试](./docs/testing.md)。

2026-12-13 · 调研基线 [@antv/g6 5.1.1](https://registry.npmjs.org/@antv%2fg6/5.1.1) · [返回 GL6 设计方案](./GL6-PLAN.md)

按 npm 正式包核对了 [5.1.1 内置注册表](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/registry/build-in.ts) 和 [Graph 源文件](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/runtime/graph.ts)。两处源码与发布包一致。清单分两种口径，注册表有 **11 类、107 个注册项**，Graph 类自身声明 **99 个不同的公开方法名**。两组数字有重叠，不能相加作为功能总数。

- **P0** 为首个可用版，先支持核心用法。**P1** 为常用功能补齐。**P2** 按明确业务需求引入。**另设接口** 表示底层对象模型不同。
- 下表列名按 G6 原名保留，阶段表示 GL6 的建议实现顺序。GL6 0.1.0 已提供对应的 107 个注册名称与 99 个方法名。具体参数、动画与返回对象的支持范围见[迁移说明](./docs/migration.md)和[示例库](./docs/gallery.md)。
- 注册名按类别计数，例如 circle 同时用于节点、组合和图元。自环、箭头、端口等属于样式或行为，单独说明。工具函数、额外包和命名导出另列。

## 1. 内置能力逐项对照

### 图元素和图元

| 分类 | 阶段 | G6 注册名 | GL6 范围 |
| --- | --- | --- | --- |
| 节点 10 | P0 | circle, rect, diamond, image | 圆、矩形含圆角、菱形、图片。可组合图标、标题、副标题、角标与连接点 |
| | P1 | ellipse, hexagon, triangle, star, donut | 椭圆、六边形、三角形、星形和占比环图，补齐边界求交和拾取 |
| | P2 | html | 限量 DOM 覆盖层，按可视区挂载，有独立的导出限制 |
| 边 7 | P0 | line, polyline, quadratic, cubic | 直线、指定折点或简单正交折线、二次和三次曲线 |
| | P1 | cubic-horizontal, cubic-vertical, cubic-radial | 水平、垂直及径向曲线的控制点生成 |
| 组合 2 | P0 | rect | 单层矩形 Combo，自动包围、内边距、标题、整体移动、展开与折叠 |
| | P1 | circle | 圆形组合，同时让两种组合支持嵌套、跨组调整 |
| 基础图元 13 | P0 | circle, rect, image, line, polyline, text, label, badge, group | 用于组合自定义节点与边。group 表示局部坐标和层级 |
| | P1 | ellipse, polygon, path | 先支持有界多边形及常见路径指令，复杂填充需另测 |
| | P2 | html | 与 HTML 节点共用覆盖层 |

容易遗漏的元素能力，参考 [节点](https://g6.antv.antgroup.com/zh/manual/element/node/overview/)、[边](https://g6.antv.antgroup.com/manual/element/edge/overview)、[折线路由](https://g6.antv.antgroup.com/manual/element/edge/polyline)、[自定义节点](https://g6.antv.antgroup.com/zh/manual/element/node/custom-node/)。

| 能力 | P0 | 后续 |
| --- | --- | --- |
| 节点装饰 | 填充、描边、透明度、圆角、选中外圈、图片、角标、端口、标签定位 | P1 渐变、复杂裁剪与多段文本。P2 任意滤镜 |
| 连线 | 端点贴边、指定端口、双端箭头、虚线、自环、反向与同向多重边、边标签、加宽命中区 | P1 避障路由、圆角折线、嵌套多自环、路径跟随标签 |
| 标签 | 中文和拉丁文字混排、换行、省略、背景、按优先级避让、选中强制展示 | P1 多级排版、径向放置和精细旋转 |
| 层级 | 显隐、前置、同层排序、局部包围盒、树和组合各自折叠 | P1 跨层精细顺序、嵌套组合代理端点 |
| 自定义 | 通过图元拼装业务卡片，自定义子区域事件和端口 | P1 扩展几何与拾取。依赖 G 显示对象的扩展须迁移 |

### 布局 19 项

| 阶段 | G6 注册名 | 用途和边界 |
| --- | --- | --- |
| P0 | grid, circular, concentric | 网格、环形、按权重分圈，适合总览和确定性回归 |
| P0 | force | 关系网络，支持初始位置、暂停、取消和回传中间位置 |
| P0 | dagre | 依赖图和流程图，支持方向、间距、节点尺寸、折点 |
| P0 | compact-box | 紧凑树，支持可变节点尺寸和折叠后重新布局 |
| P1 | random, radial, antv-dagre | 随机、中心辐射、AntV 分层布局变体 |
| P1 | d3-force, force-atlas2, combo-combined | 力模拟、社区网络、分组内外复合布局 |
| P1 | dendrogram, indented, mindmap | 谱系树、缩进树、思维导图 |
| P2 | fruchterman, mds, fishbone, snake | 其他力导向、距离映射、鱼骨和蛇形 |

已有坐标直接绘制不计入 19 项。P0 支持外部布局结果和取消，P1 补多阶段布局、节点过滤和局部重排。G6 [布局入口](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/layouts/index.ts) 有 13 项来自 @antv/layout、4 项来自 @antv/hierarchy，另有 fishbone 和 snake。[布局总览](https://g6.antv.antgroup.com/zh/manual/layout/overview/) 中的加速选项须按具体算法和版本验证，不能仅凭渲染后端推断。

### 交互 15 项

| 阶段 | G6 注册名 | 用途 |
| --- | --- | --- |
| P0 | drag-canvas, scroll-canvas, zoom-canvas | 拖动画布、滚动平移、以指针为中心缩放，区分滚轮与触控板 |
| P0 | drag-element, focus-element | 拖动元素和定位目标，联动边、组合与视口 |
| P0 | click-select, brush-select, hover-activate | 单选、多选、框选、邻居高亮和无关项淡化 |
| P0 | collapse-expand | 树与组合的展开折叠 |
| P0 | auto-adapt-label, optimize-viewport-transform | 标签避让和视口运动时的细节管理 |
| P1 | create-edge, drag-element-force | 交互建边、力模拟中固定与释放节点 |
| P1 | lasso-select, fix-element-size | 自由圈选、指定元素固定屏幕尺寸 |

支持行为的启停条件、组合键和实例更新。P0 以桌面指针为主，P1 验证双指缩放和触屏手势冲突。参考 [交互配置](https://g6.antv.antgroup.com/api/behavior)、[视口变换优化](https://g6.antv.antgroup.com/manual/behavior/optimize-viewport-transform) 和 [自定义交互](https://g6.antv.antgroup.com/manual/behavior/custom-behavior)。

### 插件 18 项

| 阶段 | G6 注册名 | 用途 |
| --- | --- | --- |
| P0 | tooltip, contextmenu | 悬浮详情、右键操作 |
| P0 | minimap, legend | 缩略图导航、图例及分类过滤 |
| P0 | toolbar, fullscreen, background, grid-line | 工具栏、全屏、背景和网格 |
| P1 | history, snapline | 撤销重做、编辑对齐 |
| P1 | hull, timebar | 群组轮廓、按时间过滤或播放 |
| P1 | title, watermark | 图标题、水印 |
| P2 | bubble-sets, edge-bundling, edge-filter-lens, fisheye | 复杂集合轮廓、边捆绑、局部边过滤和鱼眼 |

P0 插件走可选入口，核心不强制创建 DOM 控件。[源码导出](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/exports.ts) 还包含 CameraSetting，未列入上述内置注册表。插件开发参见 [自定义插件](https://g6.antv.antgroup.com/manual/plugin/custom-plugin)。

### 数据处理、主题和动画

| 分类 | 阶段 | G6 注册名 | 作用 |
| --- | --- | --- | --- |
| 数据处理 8 | P0 内部 | update-related-edges, collapse-expand-node, collapse-expand-combo, get-edge-actual-ends, arrange-draw-order | 关联边更新、树和组合折叠、显示端点推导、绘制顺序 |
| | P0 可选 | map-node-size, process-parallel-edges | 属性映射大小、平行边分离 |
| | P1 可选 | place-radial-labels | 径向标签排布 |
| 主题 2 | P0 | light, dark | 浅色与深色、运行时切换 |
| 调色板 5 | P0 | tableau, spectral, oranges, greens, blues | 类别色、光谱色、三种单色阶 |
| 动画 8 | P0 | fade, translate | 出入场淡变、位置插值，允许全局关闭 |
| | P1 | node-collapse, node-expand, combo-collapse, combo-expand | 展开折叠过程动画，P0 已有结构变化 |
| | P1 | path-in, path-out | 边路径渐入和退出 |

G6 [TransformController](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/runtime/transform.ts) 内置五项必要处理，用户变换插在端点推导与绘制顺序之间。GL6 应保留相同依赖关系，内部实现可合并遍历。[主题优先级](https://g6.antv.antgroup.com/manual/theme/overview) 和 [状态叠加](https://g6.antv.antgroup.com/zh/manual/element/state/) 也应分别测试。

## 2. Graph 公开方法对照

以 [Graph 类](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/runtime/graph.ts) 的 public 方法名去重，排除构造器、继承项和 rendered、destroyed 两个字段。按首个支持阶段分组。方法名相同仍须逐项验证重载、默认值、事件顺序、异步完成时机和返回类型。

| 分组 | 阶段 | 方法名 |
| --- | --- | --- |
| 配置与尺寸 | P0 | getOptions, setOptions, getSize, setSize, resize, getZoomRange, setZoomRange |
| 元素与主题配置 | P0 | setNode, setEdge, setCombo, getTheme, setTheme |
| 布局 | P0 | setLayout, getLayout, layout, stopLayout |
| 行为 | P0 | setBehaviors, updateBehavior, getBehaviors |
| 插件 | P0 | setPlugins, updatePlugin, getPlugins, getPluginInstance |
| 变换 | P0 | setTransforms, updateTransform, getTransforms |
| 查询 | P0 | getData, hasNode, hasEdge, hasCombo, getElementData, getNodeData, getEdgeData, getComboData |
| 替换和新增 | P0 | setData, addData, addNodeData, addEdgeData, addComboData, addChildrenData |
| 修改 | P0 | updateData, updateNodeData, updateEdgeData, updateComboData |
| 删除 | P0 | removeData, removeNodeData, removeEdgeData, removeComboData |
| 拓扑和层级 | P0 | getElementType, getRelatedEdgesData, getNeighborNodesData, getAncestorsData, getParentData, getChildrenData, getDescendantsData, getElementDataByState |
| 绘制与释放 | P0 | render, draw, clear, destroy |
| 画布对象 | 另设接口 | getCanvas |
| 视口 | P0 | fitView, fitCenter, focusElement, zoomBy, zoomTo, getZoom, translateBy, translateTo, getPosition |
| 旋转 | P1 | rotateBy, rotateTo, getRotation |
| 元素位移和样式 | P0 | translateElementBy, translateElementTo, getElementPosition, getElementRenderStyle, getElementRenderBounds |
| 显隐和顺序 | P0 | setElementVisibility, showElement, hideElement, getElementVisibility, setElementZIndex, frontElement, getElementZIndex |
| 状态和折叠 | P0 | setElementState, getElementState, collapseElement, expandElement |
| 图片导出 | P0 | toDataURL |
| 坐标 | P0 | getCanvasByViewport, getViewportByCanvas, getClientByCanvas, getCanvasByClient, getViewportCenter, getCanvasCenter |
| 事件 | P0 | on, once, off |

### 方法背后的兼容要求

| 维度 | 调研结论与 GL6 验收重点 |
| --- | --- |
| [图配置](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/spec/graph.ts) | 容器和尺寸、自动适配、像素比、视口、元素映射、动画、布局、行为、插件、主题、变换。renderer 和外部 G Canvas 需报告差异 |
| [数据模型](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/spec/data.ts) | nodes、edges、combos 分表。保留 type、data、style、states 及业务扩展字段。children 表达树，combo 表达归属。边的 source、target 引用端点 |
| [数据操作](https://g6.antv.antgroup.com/zh/api/data/) | 区分全量替换、分类型批量增删改、回调更新、按 ID 或 ID 数组读取、按方向查邻居、按层级查祖先。边 ID 可选，[默认拼接规则](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/utils/id.ts) 存在碰撞可能 |
| [渲染](https://g6.antv.antgroup.com/zh/api/render/) | render 负责完整渲染流程，draw 不重排，layout 单独运行布局。clear 清空内容后仍可用，destroy 结束实例生命周期 |
| [视口](https://g6.antv.antgroup.com/zh/api/viewport/) 与 [坐标](https://g6.antv.antgroup.com/manual/further-reading/coordinate/) | 画布、视口、浏览器客户区三个坐标系。相机移动与元素移动分别处理，DPR 仅参与物理像素换算 |
| [事件](https://g6.antv.antgroup.com/zh/api/event/) | 画布、节点、边、组合的指针事件，以及初始化、绘制、布局、元素变化、视口和销毁事件。保留目标 ID 和坐标，依赖 G 内部对象的方法需改写 |
| [导出](https://g6.antv.antgroup.com/en/api/export-image) | 视口与全图分开验收。P0 先提供 PNG，P1 补更多格式、分块和倍率。DOM 控件不计入默认输出 |
| [扩展](https://g6.antv.antgroup.com/en/manual/graph/extension) | 覆盖注册、按类查询、按 key 更新、销毁。保留 treeToGraphData、idOf 等常用辅助能力。G 元素基类、实例上下文、底层绘制对象不保证兼容 |

## 3. 统计以外的边界

- G6 允许分层选择 Canvas、SVG、WebGL，[画布选项](https://github.com/antvis/G6/blob/5.1.1/packages/g6/src/spec/canvas.ts) 有 background、main、label、transient 四种层名。GL6 首先提供一种 WebGL2 主渲染路径。
- [G6 5.0 特性](https://g6.antv.antgroup.com/zh/manual/whats-new/feature/) 涵盖 3D 扩展等生态能力。[发布记录](https://github.com/antvis/G6/releases) 还涉及 SSR。3D、服务端渲染、框架专属节点、独立图分析算法库和 [4.x 迁移](https://g6.antv.antgroup.com/en/manual/whats-new/upgrade) 不纳入首版承诺。
- 这份清单覆盖内置名称及核心语义。逐个样式字段、布局参数、错误行为、第三方插件和视觉像素差异仍需用真实项目样例建立兼容测试集。
