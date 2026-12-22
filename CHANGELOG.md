# 更新记录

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
