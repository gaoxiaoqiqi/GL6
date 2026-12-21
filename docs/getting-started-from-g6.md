# 入门：把 AntV G6 项目迁到 GL6

[快速开始](../README.md) · [使用手册](./api.md) · [兼容说明](./migration.md) · [在线示例](https://gaoxiaoqiqi.github.io/GL6/)

这篇指南面向已经在用 [AntV G6 5.x](https://g6.antv.antgroup.com/) 的项目，按实际改动顺序带你把一张图换成 GL6 绘制。大多数只用内置节点、布局、交互和插件的页面，改完前三步即可运行。每一步都可以单独提交，出问题时容易回退。

想先看效果，可以打开[在线示例库](https://gaoxiaoqiqi.github.io/GL6/)。它按 G6 5.1.1 官网示例的分类组织，同名示例可以与 G6 版本并排对比。完整的方法覆盖、行为对照和差异清单见[兼容说明](./migration.md)。

## 开始前

- 浏览器需要支持 WebGL2。当前主流桌面和移动浏览器都已支持。
- 记下迁移前的几张截图和一两条关键业务操作，例如点击节点打开详情、折叠分支、导出图片。迁移后逐条核对。
- GL6 不依赖 `@antv/g6`，两者可以在同一个项目里共存，适合逐页替换。

## 第 1 步：安装

```sh
npm install @gaoxiaoqiqi/gl6
```

所有页面都迁完后，再移除 `@antv/g6`、`@antv/g-webgl` 等不再使用的依赖。

## 第 2 步：替换导入

`@gaoxiaoqiqi/gl6/g6` 和 `@gaoxiaoqiqi/gl6` 导出同一套实现。迁移期间建议先用 `/g6` 入口，便于在代码里搜索哪些文件还没核对完。

```diff
-import { Graph, NodeEvent, register, ExtensionCategory } from '@antv/g6'
-import { Renderer } from '@antv/g-webgl'
+import { Graph, NodeEvent, register, ExtensionCategory } from '@gaoxiaoqiqi/gl6/g6'
```

`Graph`、`GraphData` 等类型，`NodeEvent`、`EdgeEvent`、`CanvasEvent`、`GraphEvent` 等事件常量，以及 `register`、`ExtensionCategory` 都保留了 G6 的名称。

## 第 3 步：去掉渲染器配置

GL6 自己管理 WebGL2 画布，不接受 G 的 `renderer` 和 `canvas` 选项。只需保留一个有明确宽高的容器。

```diff
 const graph = new Graph({
   container: 'graph',
-  renderer: () => new Renderer(),
   data,
   layout: { type: 'd3-force' },
   behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element'],
 })
```

容器高度为 0 时画面是空的，这是迁移后最常见的“看不到图”原因。

```html
<div id="graph" style="width:100%;height:600px"></div>
```

迁移后的完整代码如下。数据格式、样式映射、布局和交互名称都不需要改。

```ts
import { Graph, NodeEvent } from '@gaoxiaoqiqi/gl6/g6'

const graph = new Graph({
  container: 'graph',
  autoFit: 'view',
  data: {
    nodes: [
      { id: 'web', data: { team: 'front' } },
      { id: 'api', data: { team: 'back' } },
      { id: 'db', data: { team: 'back' } },
    ],
    edges: [
      { source: 'web', target: 'api' },
      { source: 'api', target: 'db' },
    ],
  },
  node: {
    style: { labelText: d => d.id, size: 28 },
    palette: { type: 'group', field: 'team' },
  },
  edge: { style: { endArrow: true } },
  layout: { type: 'd3-force' },
  behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element', 'click-select'],
  plugins: ['tooltip'],
})

graph.on(NodeEvent.CLICK, event => console.log('点击了', event.target.id))
await graph.render()
```

## 第 4 步：用配置诊断找出需要处理的地方

`diagnoseOptions` 会静态检查配置，列出未知选项、未注册的节点或布局名、重复的插件 key 等问题。把原来的 G6 配置直接交给它，比逐项翻文档快。

```ts
import { Graph, diagnoseOptions, type GraphOptions } from '@gaoxiaoqiqi/gl6/g6'

// 原样粘贴 G6 页面里的配置，包括还没删掉的旧选项
const legacy = {
  container: 'graph',
  renderer: () => null,
  data: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ source: 'a', target: 'b' }] },
  node: { type: 'my-card' },
  behaviors: ['drag-canvas', 'zoom-canvas'],
  plugins: ['minimap'],
} as GraphOptions

for (const { severity, path, message } of diagnoseOptions(legacy)) {
  console[severity === 'error' ? 'error' : 'warn'](path, message)
}
```

上面会报出 `renderer`（改为只传容器）和未注册的节点类型 `my-card`（见下一步）。全部处理完后，开发环境可以打开 `strict: true`，遇到错误配置时直接抛错，而不是悄悄忽略。

```ts
import { Graph } from '@gaoxiaoqiqi/gl6/g6'

const graph = new Graph({ container: 'graph', strict: true, data: { nodes: [{ id: 'a' }] } })
await graph.render()
```

## 第 5 步：把自定义节点改成工厂函数

这是改动最大的一步。G6 通过继承 `BaseNode` 或 `Rect` 等类、在 `render` 里用 `upsert` 画 G 图形。GL6 没有 G 的显示对象，改为注册一个工厂函数，返回主体类型、样式和局部部件 `parts`。

G6 写法：

```js
class ServiceNode extends Rect {
  render(attributes, container) {
    super.render(attributes, container)
    this.upsert('subtitle', 'text', { x: 0, y: 12, text: attributes.subtitle, fontSize: 11 }, container)
  }
}
register(ExtensionCategory.NODE, 'service', ServiceNode)
```

GL6 写法：

```ts
import { Graph, register, ExtensionCategory } from '@gaoxiaoqiqi/gl6/g6'

register(ExtensionCategory.NODE, 'service', (d, style) => ({
  type: 'rect',
  style: { ...style, size: [150, 52], radius: 8, fill: '#ffffff', stroke: '#5b8ff9', lineWidth: 1 },
  parts: [
    { type: 'text', y: -8, width: 130, text: String(d.data?.name ?? d.id), font: '600 13px sans-serif' },
    { type: 'text', y: 12, width: 130, text: String(d.data?.owner ?? ''), font: '11px sans-serif' },
    { type: 'circle', key: 'more', x: 62, y: -14, r: 7, fill: '#5b8ff9' },
  ],
}))

const graph = new Graph({
  container: 'graph',
  data: { nodes: [{ id: 'billing', data: { name: '结算服务', owner: '支付组' }, style: { x: 120, y: 80 } }] },
  node: { type: 'service' },
})
graph.on('node:click', event => {
  if (event.part === 'more') console.log('展开详情', event.target.id)
})
await graph.render()
```

几点要注意：

- 部件坐标以节点中心为原点。
- 需要单独响应点击的部件加上 `key`，在事件里通过 `event.part` 区分。
- 表单、按钮等复杂内容可以用 `type: 'html'` 的部件。可用部件类型和命中规则见[定制节点](./extensions.md)。

## 第 6 步：逐个恢复插件和交互

内置的 15 种交互和 18 种插件沿用 G6 的名称，例如 `minimap`、`toolbar`、`contextmenu`、`history`、`timebar`。建议一次只加回一个，确认效果后再加下一个。`builtins` 可以列出全部内置名称。

```ts
import { builtins } from '@gaoxiaoqiqi/gl6/g6'

console.log(builtins.plugin, builtins.behavior, builtins.layout)
```

自己写的 G6 插件（继承 `BasePlugin`）不能直接装入，需要改写成 `register('plugin', name, factory)` 形式的工厂，示例见[扩展和布局](./extensions.md)。

## 第 7 步：在框架组件里使用

与 G6 一样，在容器挂载后创建一次实例，卸载时销毁。下面以 React 为例，Vue 的 `onMounted` 和 `onBeforeUnmount` 写法相同。

```tsx
import { useEffect, useRef } from 'react'
import { Graph, type GraphData } from '@gaoxiaoqiqi/gl6'

export function Topology({ data }: { data: GraphData }) {
  const box = useRef<HTMLDivElement>(null)
  const graph = useRef<Graph>()

  useEffect(() => {
    const instance = new Graph({ container: box.current!, autoResize: true, autoFit: 'view' })
    graph.current = instance
    return () => instance.destroy()
  }, [])

  useEffect(() => {
    const instance = graph.current
    if (!instance || instance.destroyed) return
    instance.setData(data)
    instance.render()
  }, [data])

  return <div ref={box} style={{ width: '100%', height: 600 }} />
}
```

只改了样式或少量数据时，用 `updateNodeData` 等方法加一次 `draw()`，比整图 `setData` 加 `render()` 快得多。

## 不用构建工具

直接在 HTML 里用 `<script>` 加载独立脚本，全局变量为 `GL6`。离线环境可以从 [GitHub Release](https://github.com/gaoxiaoqiqi/GL6/releases) 下载 `dist/gl6.min.js` 放到站点里。

```html
<div id="graph" style="height:480px"></div>
<script src="https://cdn.jsdelivr.net/npm/@gaoxiaoqiqi/gl6@0.2.0/dist/gl6.min.js"></script>
<script>
  const graph = new GL6.Graph({
    container: 'graph',
    data: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ source: 'a', target: 'b' }] },
    layout: { type: 'circular' },
    autoFit: 'view',
  })
  graph.render()
</script>
```

## 迁移检查清单

- [ ] 已安装 `@gaoxiaoqiqi/gl6`，导入已改为 `@gaoxiaoqiqi/gl6/g6`
- [ ] 删除了 `renderer`、`canvas` 选项，容器有明确高度
- [ ] `diagnoseOptions` 没有 error 级别的结果
- [ ] 自定义节点、边和插件已改为工厂函数
- [ ] 关键业务操作逐条核对：点击、选择、折叠、拖拽、撤销、导出
- [ ] 截图与迁移前对比，标签、箭头、颜色和布局符合预期
- [ ] 大图页面用自己的数据实测帧率，参考[性能报告](./performance.md)调整 `devicePixelRatio` 和标签预算

遇到对不上的行为，先查[兼容说明](./migration.md)里的“需主动适配的差异”。仍然无法解决时，欢迎带上最小复现到 [Issues](https://github.com/gaoxiaoqiqi/GL6/issues) 反馈。
