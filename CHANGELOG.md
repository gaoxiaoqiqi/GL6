# 更新记录

## 0.3.0-beta.1

这一版主要提升图标和标签全开时的交互速度。3,000 节点、5,000 边的前后数据见[标签密集图的性能](./docs/performance-dense.md)。

### 行为变更

- **`toDataURL` 遇到不支持的类型会报错。** 以前传入 `image/svg+xml` 等类型时，浏览器会悄悄返回 PNG。现在只接受 `image/png`、`image/jpeg`、`image/webp`，可省略 `image/` 前缀。
- **含 Combo 的图不再每次改动都重算整图。** 样式函数如果读取图外的变量，变量改变后请调用 `graph.refresh()`，与没有 Combo 的图一致。

### 新增

- `graph.addOverlay(paint, { layer })`：在图的下方、上方或独立的实时层上用 Canvas 2D 绘制。刷新实时层不会重绘主图。见[覆盖层](./docs/api.md#覆盖层)。
- `viewportchange` 事件：相机每变化一帧就触发一次，便于外部 HTML 跟随画布。`aftertransform` 仍只在结束时触发一次。

### 改进

- 外观相同的图标共用一格图集，不再因为标签不同而各存一份。
- 图集满时淘汰最久没有显示的内容，只上传有变化的区域。当前画面仍放不下时舍弃优先级低的标签，并在控制台警告一次。
- 拖动、选中和更新数据时，只重新排版有变化的图标和标签。标签避让改用均匀网格。
- 拖动 Combo 内的节点时只更新相关的 Combo 和边。
- `dagre` 和 `radial` 更快，坐标与 0.2.1 逐位一致。`radial` 使用 WebAssembly，不可用或被内容安全策略禁止时改用 JavaScript，坐标不变但较慢，Firefox 还会在控制台记录一条错误。使用严格策略的页面可在 `script-src` 中加入 `'wasm-unsafe-eval'`，它不会放行 `eval`。
- `dagre` 遇到某些小数边权重不再抛出异常。

## 0.2.1

### 修复

- 示例库的离线文档不再加载 README 顶部的徽章图片。0.2.0 的 README 加了指向 shields.io 和 GitHub 的徽章，示例库把它们原样带进离线文档，离线打开时会向外网发请求，Release 流水线的离线检查因此失败，0.2.0 的 GitHub Release 没有生成附件。这一版补上源码包、离线示例包、npm 包和校验文件。除版本号外，库本身的代码与 0.2.0 相同。

## 0.2.0

### 破坏性变更

- **`fishbone` 布局改为移植 G6 5.1.1 的算法**，节点坐标和折线边的控制点与 G6 一致，包括画布绝对坐标（根节点位于 `height / 2`，`RL` 按画布宽度镜像）。GL6 0.1.0 专有的 `categoryGap`、`categoryDistance`、`itemGap`、`itemHStep` 不再生效，传入后会被忽略。

  迁移方式：改用与 G6 相同的参数。`hGap`、`vGap` 控制水平和垂直间距，默认取最大节点宽高；`getRibSep(node)` 控制相邻主骨间距，默认 60。G6 只排第一棵树，GL6 把其余的树依次排在下方。

  ```ts
  // 0.1.0
  layout: { type: 'fishbone', categoryGap: 40, itemGap: 20 }
  // 0.2.0
  layout: { type: 'fishbone', hGap: 40, vGap: 20, getRibSep: () => 60 }
  ```

  升级后鱼骨图的位置会与 0.1.0 不同，依赖旧坐标的截图或测试需要更新。

### 改进

- **布局更快。** 布局 Worker 算完后保留复用，空闲 30 秒后释放，同一页面的后续布局省去加载和预热时间。`mds`、`radial`、`fruchterman`、`force-atlas2` 的热点循环改写为扁平类型数组，输出坐标与之前逐位一致。`radial` 开启 `preventOverlap` 时只比较同一环上的节点。
- **新增[从 G6 迁移入门](./docs/getting-started-from-g6.md)**：安装、替换导入、用 `diagnoseOptions` 排查配置、改写自定义节点、恢复插件、React 和 `<script>` 用法，附迁移检查清单。README 增加 npm、CI、在线示例和许可证徽章。
- **Neo4j 浏览器上线 GitHub Pages**，可在 [explorer/#demo](https://gaoxiaoqiqi.github.io/GL6/explorer/#demo) 直接打开内置示例数据。修复了改名为 `@gaoxiaoqiqi/gl6` 后 explorer 无法构建的问题。

### 发布流程

- Release 流水线在打包前对本次构建完整运行 Chrome、Firefox、WebKit 三浏览器验证，验证报告随包发布。
- 手动运行时可填写已有标签，为该 Release 补传附件，打包内容与标签完全一致。
- 性能基准仍为参考硬件上录制的 0.1.0 数据，Release 说明会注明测量的是哪个构建。

## 0.1.0

首个公开版本。
