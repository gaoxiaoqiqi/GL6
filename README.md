# GL6

[![npm](https://img.shields.io/npm/v/@gaoxiaoqiqi/gl6?color=cb3837&logo=npm)](https://www.npmjs.com/package/@gaoxiaoqiqi/gl6)
[![CI](https://github.com/gaoxiaoqiqi/GL6/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gaoxiaoqiqi/GL6/actions/workflows/ci.yml)
[![在线示例](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E7%A4%BA%E4%BE%8B-gaoxiaoqiqi.github.io%2FGL6-1677ff)](https://gaoxiaoqiqi.github.io/GL6/)
[![license](https://img.shields.io/npm/l/@gaoxiaoqiqi/gl6)](./LICENSE)

基于 WebGL2 的二维图可视化库，提供 TypeScript 类型、ESM 包、浏览器独立脚本和 G6 5.x 风格的 Graph API。适用于关系探索、服务依赖、组织树、分组拓扑、实时监控和图编辑。

![GL6 工作台](./docs/workbench.png)

## 直接体验

打开 [在线示例库](https://gaoxiaoqiqi.github.io/GL6/) 即可直接运行和编辑全部示例。也可以在完整项目或解压后的发行目录中双击 [examples/index.html](./examples/index.html)。示例使用本地脚本和模拟数据，无需网络。也可以从 [三个节点的最小示例](./examples/minimal.html) 开始。

- [182 个可编辑的图表示例](./examples/gallery/index.html) 按 [G6 5.1.1](https://g6.antv.antgroup.com/zh/examples/) 的 10 类、61 个分组组织。可搜索、运行、下载独立 HTML，详见[示例指南](./docs/gallery.md)。
- [交互工作台](./examples/index.html) 提供六种场景。点击节点查看一跳邻居，双击树节点或组合切换折叠，按住 Shift 框选，Alt 套索，使用工具栏拖动连线、撤销和导出。
- [数据试验台](./examples/playground.html) 可直接拖入自己的 JSON，试用布局、改色、连线、组合、撤销、保存和导出。这里有[三份可直接导入的样本与说明](./docs/playground.md)。
- [路网分析](./examples/analysis.html) 演示带权最短路径、邻域、PageRank、时间轴和集合轮廓。改变年份后，分析只使用当年已经开通的线路。
- [大图测试](./examples/stress.html) 可在 1,000 至 100,000 个节点之间切换，观察连续缩放和每秒 1,000 个节点更新。页面会显示已绘制边数和上传量。

## 从场景进入

| 阶段 | 可用能力 | 快速验证 |
| --- | --- | --- |
| M0 性能 | GL6、G6 Canvas、G6 WebGL 使用相同数据生成器和交互轨迹。分开记录首帧、命中、帧间隔与更新 | [实测](./docs/performance.md)和[复测](./docs/testing.md) |
| M1 基础 | 批量数据、状态、增量上传、视口、拖放与选择 | [点选与邻居](./examples/gallery/index.html#/behavior/select/click) |
| M2 图形与布局 | 复杂卡片、曲线、19 种布局、树与组合折叠 | [组织结构](./examples/gallery/index.html#/scene-case/default/organization-chart)和[分组布局](./examples/gallery/index.html#/layout/combo-layout/combo-combined) |
| M3 接入 | 插件、导出、TypeScript 声明、G6 风格 API 与迁移说明 | [自定义工具栏](./examples/gallery/index.html#/plugin/toolbar/custom)、[代码示例](./docs/extensions.md) |
| M4 编辑与分析 | 历史、对齐、吸附、嵌套分组、复杂布局、最短路、聚类和模式匹配 | [思维导图编辑](./examples/gallery/index.html#/scene-case/tree-graph/mindmap)和[社区发现](./examples/gallery/index.html#/algorithm/case/louvain) |

## 在项目里安装

在项目中从 npm 安装。包中包含运行所需的依赖和 Worker，安装无需 G6。也可以把 GitHub Release 中的 `gaoxiaoqiqi-gl6-<版本>.tgz` 放进项目，用 `npm install ./gaoxiaoqiqi-gl6-<版本>.tgz` 离线安装。

```sh
npm install @gaoxiaoqiqi/gl6
```

在页面中准备一个有宽高的容器。

```html
<div id="graph" style="width:100%;height:480px"></div>
```

在应用入口导入库。下面的示例可直接在支持顶层 await 的浏览器模块或构建工具中运行。

```ts
import { Graph } from '@gaoxiaoqiqi/gl6'

const graph = new Graph({
  container: 'graph',
  autoResize: true,
  autoFit: 'center',
  data: {
    nodes: [
      { id: 'order', style: { x: 0, y: 0, labelText: '订单' } },
      { id: 'pay', style: { x: 180, y: 0, labelText: '支付', fill: '#159c81' } },
    ],
    edges: [{ id: 'payment', source: 'order', target: 'pay' }],
  },
  edge: { style: { endArrow: true, lineWidth: 2 } },
  behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element', 'click-select'],
  plugins: ['grid-line', 'tooltip'],
})

graph.on('node:click', event => console.log(event.target.id))
await graph.render()

graph.updateNodeData([{ id: 'pay', style: { fill: '#7359cc' } }])
await graph.draw()
```

容器卸载时调用 `graph.destroy()`。只改数据和样式时用 `draw()`，主动重跑布局时用 `layout()`，需要同时执行布局和自动适配时用 `render()`。图片与字体加载完成可等待 `whenReady()`，导出会自动等待。

## 交付内容

| 入口 | 用途 |
| --- | --- |
| `@gaoxiaoqiqi/gl6` | Graph、GraphEditor、GraphAnalyzer、事件、扩展注册、类型和辅助函数 |
| `@gaoxiaoqiqi/gl6/g6` | 指向同一套实现，保留常见 G6 数据、配置和方法名。迁移步骤见[入门指南](./docs/getting-started-from-g6.md)，差异见[兼容说明](./docs/migration.md) |
| `@gaoxiaoqiqi/gl6/analysis` | 可独立在 Node 或浏览器中使用的图分析算法 |
| `dist/gl6.min.js` | 经典脚本，通过 `<script src="...">` 加载后使用全局 `GL6` |
| `@gaoxiaoqiqi/gl6/layout.worker.js` | 需要部署独立 Worker 时，将这个文件复制到站点可访问的位置并设置 `workerURL` |

## 文档和验证

- [API 与数据模型](./docs/api.md) 包含更新时机、样式、坐标、图元、交互和图片导出。
- [布局、编辑、分析和插件](./docs/extensions.md) 包含内置清单、参数、扩展示例和限制。
- [从 G6 迁移入门](./docs/getting-started-from-g6.md) 按步骤把现有 G6 页面改成 GL6，附检查清单。
- [G6 5.1.1 迁移](./docs/migration.md) 列出方法覆盖、行为对照、配置诊断和差异。
- [性能报告](./docs/performance.md) 区分固定画质、可选导航预览和容量探索。[标签密集图的性能](./docs/performance-dense.md)是核显机器上 0.3.0 与 0.2.1 的对比。
- [功能测试与复现](./docs/testing.md) 记录浏览器、测试范围和命令。完整源码包中双击 `reports/verification/index.html` 查看可筛选的功能验收记录，双击 `reports/index.html` 可交互查看基准数据和原图。
- [内核与性能取舍](./docs/architecture.md) 说明更新成本、适用条件和模块边界。
- [第三方声明](./THIRD_PARTY.md) 列出打包进运行文件的库。布局适配采用 @antv/layout 和 @antv/hierarchy，图索引与 WebGL2 渲染由 GL6 实现。

## 从源代码开发

完整源码工程包括构建、测试和基准脚本。交付的 npm 包供应用安装。以下命令在源码根目录执行，验证环境使用 Node.js 22 和 npm。

```sh
npm ci
npm run dev
```

浏览器访问 [本地工作台](http://127.0.0.1:4176/)或[本地示例库](http://127.0.0.1:4176/zh/examples/)。可通过 `PORT` 改端口。`npm test` 执行构建、单元、浏览器、示例、G6 行为对照和文档编译，`npm run test:package` 另做干净安装验证。使用其他浏览器的命令见[测试说明](./docs/testing.md)。

示例库已预构建。修改库代码、示例源码、文档或版本后，先安装示例构建工具 `npm ci --prefix catalog`，再执行 `npm run build`、`npm run gallery:build` 和 `npm run gallery:check`。调整了画面时用 `npm run gallery:thumbs` 更新缩略图。`npm run verify` 包括示例库三浏览器逐页检查和交互验证。

### 发布

先改好 `package.json`、`package-lock.json` 和 `src/index.ts` 中的版本，在 [CHANGELOG.md](./CHANGELOG.md) 中写好该版本的说明并提交，再推送同名标签，例如版本 `0.1.0` 对应标签 `v0.1.0`：

```sh
git tag v0.1.0
git push origin v0.1.0
```

[Release 流水线](./.github/workflows/release.yml)会执行 `npm run release:local`，生成完整源码包 `GL6-<版本>.zip`、离线示例包 `GL6-<版本>-demo.zip`、npm 包 `gaoxiaoqiqi-gl6-<版本>.tgz` 和 `SHA256SUMS.txt`，并发布到同名 GitHub Release，Release 说明开头取自 CHANGELOG.md 中该版本的一节。打包前流水线会在 Chrome、Firefox 和 WebKit 中对本次构建完整运行 `npm run verify`，验证报告随源码包发布，也可在该次运行的构建产物中下载；标签与版本不一致或任何检查失败时，流水线会失败。性能基准在参考硬件上录制，按提交的版本随包发布，Release 说明会注明它测量的是哪个构建。带 `-` 的标签（如 `v0.2.0-rc.1`）发布为预发布版本。在 Actions 页手动运行时只打包并上传为构建产物，不创建 Release；若填写已有的标签（如 `v0.1.0`），则用该标签的库、文档和示例重新打包，并把附件补到这个 Release 上。

同一标签还会单独构建、测试并把 `@gaoxiaoqiqi/gl6` 发布到 npm（带 `-` 的标签发布到 `next`）。这一步需要仓库密钥 `NPM_TOKEN`，即 npm 的 Automation 令牌，不依赖上面的报告检查。

推送到 `main` 后，[Pages 流水线](./.github/workflows/pages.yml)会构建示例库和 [Neo4j 图浏览器](./apps/explorer/)，并发布到 <https://gaoxiaoqiqi.github.io/GL6/>。图浏览器在 <https://gaoxiaoqiqi.github.io/GL6/explorer/#demo>，直接打开内置的 3,000 节点示例图，不需要 Neo4j 服务器；去掉 `#demo` 则显示连接对话框。

## 使用边界

- 绘图需要浏览器提供 WebGL2。没有 WebGL2 时会给出明确错误，宿主应用可显示提示或切换自己的备用视图。纯数据、分析和无容器布局可在 Node 使用。
- 常用 G6 方法有对应入口。G 的 Canvas、DisplayObject、继承式插件和所有细分参数无法直接复用。先运行 `diagnoseOptions` 检查实际配置。
- 三维示例使用随站点提供的 Three.js 插件。G2、React 节点是示例级集成，普通导入 `@gaoxiaoqiqi/gl6` 无需加载这些依赖。
- 默认使用独立的二维渲染层。HTML 节点、表单和工具栏属于 DOM 覆盖层，图片导出有明确限制。
- 大图可用规模取决于图形复杂度、屏幕分辨率、GPU、标签数量和交互方式。10 万节点属于容量测试场景，请依据自己的设备和数据实测。
