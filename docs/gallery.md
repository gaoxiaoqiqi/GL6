# GL6 图表示例

[全部示例](../examples/gallery/index.html) · [API 手册](./api.md) · [扩展](./extensions.md) · [从 G6 迁移](./migration.md)

解压后打开 `examples/gallery/index.html`。目录沿用 [G6 5.1.1 的中文示例](https://g6.antv.antgroup.com/zh/examples/)和[英文示例](https://g6.antv.antgroup.com/en/examples/)的层级与路径，共 10 类、61 组、182 项。每张预览图对应一个可以修改、运行和下载的 GL6 程序。图数据、图库、编辑器和示例用到的扩展都在本地。只有主动点击参考站点等外部链接时才需要网络。

![GL6 图表示例目录](./gallery.png)

## 先试这四项

- 打开[主题切换](../examples/gallery/index.html#/feature/default/theme)，先滚轮放大，再切换到 Dark。数据和当前视角会保留。
- 在[思维导图](../examples/gallery/index.html#/scene-case/tree-graph/mindmap)点右侧的加号，输入主题并按 Enter。把新节点拖到另一个分支，右击可重命名或删除，点“撤销编辑”回退。
- 在[拖拽连线](../examples/gallery/index.html#/behavior/create-edge/by-drag)从一个节点拖到另一个节点，试试撤销、重做和按 Esc 取消。若要用自己的 JSON，请打开[数据试验台](../examples/playground.html)。
- 在[最短路径](../examples/gallery/index.html#/algorithm/case/shortest-path)选两个节点观察总权重，再进入[模式匹配](../examples/gallery/index.html#/algorithm/case/pattern-matching)逐个查看满足方向与属性约束的三角形。

## 查找和编辑

首页下方是示例库。顶部的分类标签和分组按钮可跳转到对应位置，筛选框即时过滤卡片，点击卡片打开详情。按 `/` 或 `Ctrl / ⌘ + K` 搜索中英文标题、分组名、路径和文档章节，支持以空格分开多个关键词。按方向键选择，Enter 打开，Esc 退出。全局语言按钮切换导航、标题和参考链接，月亮按钮切换深浅主题。示例内部的操作提示、业务数据和手册以中文为主。

详情页中间是实时预览，右侧是 CodeMirror 源码编辑器。拖动分隔线调节宽度，双击恢复。也可聚焦分隔线后用左右方向键调整。窄屏下点右上角的源码按钮。点“运行”或按 `Ctrl / ⌘ + Enter` 用当前代码重建预览，闪电按钮启用停止输入后的自动运行。

![主题切换的预览和源码](./example-editor.png)

- **源码**对应 `index.js`。图数据、样式、布局和交互逻辑在这里。可直接使用全局的 `GL6`。`demo-runtime.js` 提供 `demo.base`、模拟数据、视口适配和控件。三维、GPU 示例还有对应的辅助文件。
- **切换示例**会保留本页会话内已编辑的内容。刷新或关闭页面前请先下载。复制链接只会指向原始示例。恢复按钮重置本例全部文件。
- **下载 HTML**保存的是当前编辑版本，包含所用依赖、样式、第三方声明和程序。用浏览器打开即可重跑。拖拽后的临时位置和运行时选择不会随源码一起保存。下载文件按分类、分组、示例完整命名，例如 `gl6-layout-compact-box-radial.html`。
- **查看 Markdown**可以下载当前版本的代码和操作说明。复制单个文件到自己的工程时，请一并迁移用到的辅助函数与第三方依赖。预览中可在对应的子页面上下文使用 `window.graph` 查询图实例。
- **运行报错**会显示在预览区，修复后可以重试。预览在没有同源权限的 iframe 中运行，默认关闭外部网络请求。自行粘贴的程序仍会消耗当前设备资源，请只执行可信代码。下载的 HTML 在独立页面中运行。

## 目录对应关系

| 分类 | 组数 | 数量 | 示例入口 |
| --- | ---: | ---: | --- |
| 特性 | 1 | 4 | [精简太阳系](../examples/gallery/index.html#/feature/default/lite-solar-system)、[信息密度](../examples/gallery/index.html#/feature/default/unicorns-investors) |
| 场景案例 | 2 | 14 | [资金流向](../examples/gallery/index.html#/scene-case/default/fund-flow)、[子图](../examples/gallery/index.html#/scene-case/default/sub-graph)、[组织架构](../examples/gallery/index.html#/scene-case/default/organization-chart) |
| 图布局 | 18 | 52 | [组合布局](../examples/gallery/index.html#/layout/combo-layout/combo-combined)、[固定拖动节点](../examples/gallery/index.html#/layout/force-directed/drag-fixed)、[局部布局](../examples/gallery/index.html#/layout/sub-graph/basic) |
| 元素 | 7 | 39 | [端口](../examples/gallery/index.html#/element/node/port)、[正交折线](../examples/gallery/index.html#/element/edge/polyline-orth)、[嵌入图表](../examples/gallery/index.html#/element/custom-node/g2-bar-chart) |
| 交互 | 10 | 26 | [组合框选](../examples/gallery/index.html#/behavior/select/brush-combo)、[子图元事件](../examples/gallery/index.html#/behavior/inner-event/basic) |
| 动画 | 3 | 12 | [元素过渡](../examples/gallery/index.html#/animation/basic/update)、[飞线](../examples/gallery/index.html#/animation/persistence/fly-marker) |
| 插件 | 17 | 26 | [吸附](../examples/gallery/index.html#/plugin/snapline/autosnap)、[时间轴](../examples/gallery/index.html#/plugin/timebar/chart)、[鱼眼](../examples/gallery/index.html#/plugin/fisheye/custom) |
| 数据处理 | 1 | 2 | [分离平行边](../examples/gallery/index.html#/transform/process-parallel-edges/bundle)、[合并平行边](../examples/gallery/index.html#/transform/process-parallel-edges/merge) |
| 算法 | 1 | 4 | [Louvain](../examples/gallery/index.html#/algorithm/case/louvain)、[标签传播](../examples/gallery/index.html#/algorithm/case/label-propagation) |
| 性能 | 1 | 3 | [5 千](../examples/gallery/index.html#/performance/massive-data/5000)、[2 万](../examples/gallery/index.html#/performance/massive-data/20000)、[6 万](../examples/gallery/index.html#/performance/massive-data/60000) |

## 实现与范围

GL6 重新实现各例的核心用途。详情页右下角可以打开对应 G6 原例。界面采用 GL6 标识，卡片来自本地实跑截图。示例使用合成数据、程序化纹理、矢量图标和自绘卡片。字体、图形细节、交互参数、实际位置和控制面板会与原站有差异。示例逐项对应不代表 G6 实现或它所依赖的 G 图形对象可以直接移植。

| 例子 | 实现 |
| --- | --- |
| [Worker 计算](../examples/gallery/index.html#/layout/fruchterman/run-in-web-worker) | 使用 GL6 的异步布局与内置 Worker，显示计算耗时和进度回调数 |
| [GPU 计算](../examples/gallery/index.html#/layout/fruchterman/run-in-gpu) | 通过自定义布局将位置写入两张浮点纹理，交替迭代并读回。WebGL2 缺少 `EXT_color_buffer_float` 时使用 Worker，界面注明实际后端。这里的 GPU 布局是示例扩展 |
| [React 卡片](../examples/gallery/index.html#/element/custom-node/reactnode-idcard)和 [G2 图表](../examples/gallery/index.html#/element/custom-node/g2-activity-chart) | 在 GL6 的 HTML 节点挂载 React 18 或 G2 5，交互状态由对应组件管理。GL6 图片导出不捕获 DOM，保留整个示例可用下载 HTML |
| [三维节点](../examples/gallery/index.html#/element/node/3d-node)、[大图](../examples/gallery/index.html#/feature/default/3d-massive)、[三维力导向](../examples/gallery/index.html#/layout/force-directed/3d-force)和太阳系 | GL6 管理图模型、选择与插件生命周期。可编辑的 Three.js 视图插件负责三维相机、投射拾取、光照与网格，三维力导向使用 d3-force-3d。GL6 内置渲染器专注二维图 |
| 大数据与信息密度 | 以固定种子生成网络。信息密度例为 1,086 个节点和 1,247 条边，三维大图为 7,167 个节点和 5,421 条边。业务名称和关系均为模拟值 |

三个性能示例中的“目录”按节点和边的总数构建图。“参考”使用原站各自数据文件的节点与边数量，拓扑仍在本地生成。每例的绘制次数来自当前帧。等条件三方对比、交互时延和单独的 10 万节点容量测试请看[性能报告](./performance.md)。

| 入口 | 目录节点 | 目录边 | 参考节点 | 参考边 |
| --- | ---: | ---: | ---: | ---: |
| [5 千](https://assets.antv.antgroup.com/g6/5000.json) | 1,900 | 3,450 | 1,589 | 2,742 |
| [2 万](https://assets.antv.antgroup.com/g6/20000.json) | 8,750 | 11,250 | 7,167 | 5,421 |
| [6 万](https://assets.antv.antgroup.com/g6/60000.json) | 55,001 | 5,030 | 55,001 | 4,862 |

浏览器需要 WebGL2。全屏、剪贴板和下载可能受浏览器策略限制。单例中用到的第三方代码随页面本地按需加载，这些扩展不进入 GL6 的运行时依赖。源码目录的 `catalog/package.json` 和锁文件固定了依赖版本。第三方声明在 `examples/gallery/THIRD_PARTY.txt`。

## 构建和验收

源码包、npm 包与离线 ZIP 已包含预构建目录。直接查看无需安装依赖。本地服务器运行时，`/zh/examples/` 和 `/en/examples/` 分别使用中英文导航，后面可追加原例路径。普通静态服务器或直接打开文件时使用 `examples/gallery/index.html#/分类/分组/示例`。

若要修改示例，请修改 `catalog/src/cases` 中的定义。`catalog/ui` 存放页面和编辑器，`catalog/src/extra` 存放扩展。修改示例、库版本、文档或静态资源后，在项目根目录重新生成目录。

```sh
npm ci
npm ci --prefix catalog
npm run build
npm run gallery:build
npm run gallery:thumbs
npm run gallery:check
npm run test:gallery:matrix
npm run test:gallery:ui:matrix
npm run test:gallery:downloads
```

- `npm run gallery:build` 从 182 个定义生成编辑器可运行的脚本，打包附加依赖、声明和本地手册。已生成依赖且依赖版本和编辑器未改时可以追加 `-- --fast`。
- `npm run gallery:thumbs` 用 Chrome 在 640 × 400 的独立画面中逐例截图。需要悬停、拖拽或选择的效果通过鼠标与视口 API 触发。可以用 `FILTER="^layout/dagre/" npm run gallery:thumbs` 只更新部分条目。
- `npm run gallery:check` 校验中英文目录的路径、标题、顺序，以及运行库、生成源文件和 182 张 JPEG。归一处理过空格或错别字的标题在清单里另存原名。`npm run gallery:reference` 是可选的联网复核，会比对原站中英文目录指纹。若网站更新，需先审查差异。
- `npm run test:gallery` 用 Chrome 离线打开所有示例。`npm run test:gallery:matrix` 另覆盖 Firefox、Playwright WebKit 和 Chrome 窄屏触摸模拟。`npm run test:gallery:ui` 检查编辑、下载和多种交互，`npm run test:gallery:ui:matrix` 在三个浏览器中依次执行相同流程。`npm run test:gallery:downloads` 逐个打开本机 HTTP 地址、点击下载按钮，再在断网的独立浏览器环境中载入生成的 HTML。详见[功能测试](./testing.md)。
