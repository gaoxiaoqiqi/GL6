// Build the numerical report from the raw records. No measured value is keyed in by hand.
const n = (val, precision = 1) =>
  Number.isFinite(val)
    ? val.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
    : '—';
const i = (value) => n(value, 0);
const mb = (value) => n(value / 1048576, 2);
function table(headers, rows) {
  const line = (record) => '| ' + record.join(' | ') + ' |';
  return [line(headers), line(headers.map(() => '---')), ...rows.map(line)].join('\n');
}
const nameOf = (id) => ({ changes: 'D 连续改色', pointer: 'B 悬停或移开', isolated: 'D 间隔改色' })[id];
function traces(probes) {
  return table(
    ['场景', '实现', '输入数', '颜色匹配', '截图 P95 / ms', '唯一显示事件', '显示事件 P95 / ms'],
    probes
      .filter(([, t]) => t)
      .map(([name, t]) => [
        nameOf(t.mode),
        name,
        i(t.inputs),
        i(t.capture.samples),
        n(t.capture.p95, 2),
        i(t.display.samples),
        n(t.display.p95, 2),
      ]),
  );
}
function compare(rows) {
  return table(
    [
      '场景',
      '实现',
      '页面 / 窗口',
      '初绘 / ms',
      '首次命中 / ms',
      '操作数中位数',
      '帧间隔 P95 / ms',
      '最差轮 P95 / ms',
      '提交到下帧 P95 / ms',
      'JS 堆 / MiB',
    ],
    rows.map((r) => [
      r.id,
      r.name,
      r.pageCount + ' / ' + r.windowCount,
      n(r.paintMs.median),
      i(r.hitMs.median),
      i(r.samples.median),
      r.id.startsWith('D') ? '—' : n(r.time.p95.median),
      n((r.id.startsWith('D') ? r.next : r.time).p95.max),
      n(r.next.p95.median),
      n(r.heapMiB?.median, 0),
    ]),
  );
}
function viewportNote(report) {
  if (!report) return '';
  const rows = report.samples.map((s) => [
    s.name,
    '`' + s.method + '`',
    s.renders,
    i(s.operations),
    n(s.median),
    n(s.worst),
  ]);
  return (
    [
      '## 合并相机更新的独立对照',
      '同时改变缩放和平移时，GL6 的 `setViewport` 可在一次绘制中设置世界中心与缩放比。该接口用于本组补充测试。三方主表始终调用 `zoomTo` 和 `translateTo`。',
      table(['样本', '调用方式', '每步绘制次数', '窗口内操作数', '帧间隔 P95 / ms', '最差轮 P95 / ms'], rows),
      'B、E 各创建 ' +
        report.runs +
        ' 个页面。每页两种调用各预热 1.5 秒、测量 ' +
        report.ms / 1000 +
        ' 秒，按页交换先后顺序。缩放和位移沿用主表的时间函数。操作数和 P95 取各轮中位数。保留全部边、节点和标签。每次计时结束后另取一组共同视角，' +
        report.matched +
        ' 对 PNG 的 SHA-256 相同。原始记录与首轮 PNG 在 `reports/raw/viewport`。',
    ].join('\n\n') + '\n\n'
  );
}
export function markdown(data) {
  const {
    environment: env,
    cases,
    checks,
    capacity,
    presentation,
    phases,
    feedback,
    lifecycle,
    layouts,
    secondary,
  } = data;
  const group = (id) => cases.find((c) => c.id === id);
  const hot = cases.filter((c) => ['A', 'B', 'C', 'D'].includes(c.id)).flatMap((c) => c.results);
  const cold = cases.flatMap((c) => c.independent);
  const micro = cases.filter((c) => c.id.endsWith('1')).flatMap((c) => c.results);
  const improvement = (id) => {
    const results = group(id).results;
    const ours = results.find((r) => r.engine === 'gl6')?.time.p95.median;
    const best = Math.min(...results.filter((r) => r.engine !== 'gl6').map((r) => r.time.p95.median));
    if (!Number.isFinite(best) || !Number.isFinite(ours)) return '—';
    return n((1 - ours / best) * 100) + '%';
  };
  const gl = (id) => group(id).results.find((r) => r.engine === 'gl6');
  const drag = feedback?.find((r) => r.type === 'drag');
  const e = gl('E');
  const updates = gl('D')?.samples;
  const completed =
    updates?.min === updates?.max
      ? '均处理 ' + i(updates?.min)
      : '处理 ' + i(updates?.min) + ' 至 ' + i(updates?.max);
  const a = group('E').adaptive;
  const images = hot.map((row) => [
    row.id,
    row.name,
    i(row.imageStats.centers) + ' / ' + i(row.imageStats.nodes),
    i(row.imageStats.darkWindows) + ' / ' + i(row.imageStats.labelWindows),
    row.imageStats.icons ? row.imageStats.whiteCenters + ' / ' + row.imageStats.redBadges : '—',
    row.layers.length + ' × ' + row.layers[0][2],
  ]);
  const criteria = table(
    ['样本', '检查项', '实测', '门槛', '判定'],
    checks.map((c) => [
      c.id,
      c.description,
      n(c.value, c.unit === 'ms' || c.unit === '%' ? 2 : 0) + ' ' + c.unit,
      '≤ ' + c.limit + ' ' + c.unit,
      c.passed ? '通过' : '复查',
    ]),
  );
  return `# GL6 ${data.version} 性能报告

[使用手册](./api.md) · [功能测试与复现](./testing.md) · [G6 迁移说明](./migration.md)

这份报告使用安装包中的浏览器构建。完整源码包中双击 \`reports/index.html\` 可以切换场景、查看每轮数值和原始截图。数据保存在 \`reports/raw\`，聚合值保存在 \`reports/summary.json\`。\`reports/windows.csv\` 每行一个测量窗口，同一页面后续窗口的初绘栏留空。

## 结论与适用范围

- 在这台 ${env.cpu} 上，1 万节点和 3 万条边的连续平移缩放，GL6 的帧间隔 P95 为 **${n(gl('B')?.time.p95.median)} ms**。2 万节点、6 万条边、中心点直连 1 万条边的移动测试为 **${n(gl('C')?.time.p95.median)} ms**。相比两种 G6 配置中该指标较小的一项，这两个样本分别降低 ${improvement('B')}、${improvement('C')}。
- 在更小的普通关系图 B1 中，GL6 与 G6 Canvas 的帧间隔 P95 分别为 ${n(gl('B1')?.time.p95.median)} ms、${n(group('B1')?.results.find((r) => r.engine === 'canvas')?.time.p95.median)} ms。请留意 G6 WebGL 在 B、C、D 大图中的操作次数。当单轮不足 20 次时，P95 为当轮最大值，不能当作典型延迟。
- 1 万节点连续更新，GL6 每个 60 秒窗口${completed} 批，每批 100 个节点。独立帧追踪中，固定探针从提交到截图变色的 P95 为 ${n(presentation?.find((t) => t.mode === 'changes')?.capture.p95, 2)} ms。
- 10 万节点和 30 万条边的固定画质 P95 为 **${n(e?.time.p95.median)} ms**。开启导航预览后为 ${n(a?.time.p95.median)} ms，移动期间绘制 ${i(a?.stats.renderedEdges.median)} 条边和 ${i(a?.stats.labels.median)} 个标签，停止后恢复 ${i(a?.restored?.renderedEdges)} 条边。选择该模式时要接受导航期间关系暂时不可见。
- 所有大图样本都预先给出坐标。结果不代表大图布局耗时，也不推断低配设备、移动端或复杂业务卡片的容量。10 万节点属于探索样本。

## 测试环境

| 条件 | 记录 |
| --- | --- |
| 设备 | ${env.cpu}、${i(env.ram / 1073741824)} GiB、${env.platform} |
| 浏览器与后端 | Chrome ${env.browser}，无头模式，${env.gpu.renderer}，最大纹理尺寸 ${env.gpu.texture} |
| 视口 | 1920 × 1080 CSS 像素，DPR 1，空闲帧间隔约 16.7 ms |
| 版本 | GL6 ${data.version}、@antv/g6 ${data.g6}、@antv/g-webgl ${data.gWebgl}，安装版本由 package-lock.json 固定 |
| 输入 | 同一数据生成器，种子 732451，节点坐标和样式、边端点和样式、字体、动画开关与时间轨迹相同。程序关闭自动布局和入场动画 |
| 产物校验 | \`dist/gl6.min.js\` SHA-256 为 \`${env.hashes['dist/gl6.min.js']}\`。基准页、生成器和 G6 打包文件的摘要包含在原始 JSON 中 |

## 负载和测量方法

| 样本 | 节点 / 边 | 中文标签 | 操作 |
| --- | --- | --- | --- |
| A | 1,000 / 3,000 | 200 | 包含 100 个图片图标与角标、300 条虚线、300 条二次曲线和 600 条带箭头的边。连续平移缩放 30 秒 |
| B | 10,000 / 30,000 | 300 | 每次请求动画帧后设置一次缩放与平移，持续 30 秒 |
| C | 20,000 / 60,000 | 300 | 每帧调用 translateElementTo 移动中心点，持续 30 秒。另用真实鼠标输入核对拖拽后的几何与命中 |
| D | 10,000 / 30,000 | 300 | 与 B 同图。每 100 ms 计划提交 100 个节点的填色和一次 draw，持续 60 秒 |
| E | 100,000 / 300,000 | 30 | 简单点与线，线宽 0.6 CSS 像素，无箭头。仅对 GL6 测容量 |

A 至 D 的箭头比例均为 20%。程序预置坐标、使用白色背景、11 像素 Arial 和浏览器中文回退字体。本地图片在计时前准备，运行库各自的纹理上传、图片处理和字体排版仍有成本。基准按同一输入配置，默认角标尺寸、曲线弯曲程度、抗锯齿和文字排版存在差异。

**计时。** 初绘时间从调用构造函数起，包含 render 返回和两次 requestAnimationFrame 回调。它是浏览器计时代理。首次命中从测试端调用页面准备过程开始，包含数据生成、本地资源准备、初始化、自动化开销，以及移动鼠标后读到目标 n0 的时间。另检查画面像素和实际图层。两者均不包含下载库的时间。

**交互。** 每个窗口先执行 1.5 秒同类操作预热。A、B、C、E 采用相邻 RAF 时间戳差，报告窗口内最近秩 P95 的跨窗口中位数。D 的提交到下帧从开始准备本批数据计到写入后第一次 RAF 回调，用 performance.now 计时，包含 API 执行。D 仅记录实际完成的批次，耗时超出计划时不并发堆积任务。跨过结束时间的最后一次操作会完成。相同的轨迹函数在较慢后端上会取到更少采样点。

**读表。** 操作数是单个窗口内完成的次数。D 行的最差轮指提交到下帧的 P95，其余行指帧间隔 P95。各时长和 JS 堆取中位数，JS 堆是最后一次操作后的近似总量，包含基准代码和场景数据。单轮少于 20 次操作时，最近秩 P95 就是该轮最大值，请结合操作数判断。RAF 与实际像素显示的区别见下方帧追踪。

## 三种实现的固定画质对照

A 采用五个独立页面，交替启动渲染器。B、C、D 的三方对照在各自同一个已挂载页面上各跑五个独立计时窗口，每次都重新预热。首屏对照因此只有一次初始化，不能据此估计其波动。G6 WebGL 使用每层一个官方 Renderer 的配置，时间反映这一特定组合和输入。

${compare(hot)}

### G6 WebGL 大图的实际测量时长

B、C、D 的单次渲染可能很慢。计时循环按浏览器返回的帧时间戳判断是否继续，无法中途截断已提交的操作。下表列出首屏之后五个窗口的总耗时，包含五次预热及窗口之间的脚本开销，不含初始化、后续颜色追踪与销毁。完成次数只描述这几次实测，不能直接换算成每分钟的处理能力。

${table(
  ['样本', '首次命中 / s', '目标总时长含预热 / s', '实际总时长含预热 / s', '五轮完成次数', '总次数'],
  hot
    .filter((r) => r.wall)
    .map((r) => [
      r.id,
      n(r.hitMs.median / 1000),
      n((r.ms / 1000 + 1.5) * r.windowCount),
      n(r.wall.elapsedMs / 1000),
      r.windows.map((w) => i(w.samples)).join(' / '),
      i(r.totalSamples),
    ]),
)}

时间取初始截图落盘至第五个窗口结果落盘的时间差。完整源码包中的 \`window-time.json\` 保留了时间戳、图片和窗口数据摘要。G6 WebGL 使用四个 WebGL2 画布，结果限于本次浏览器、版本、分层方式和输入。请结合小样本和默认 Canvas 一同判断。

### 独立页面的重复验证

以下每组另建五个页面，重复 B、C、D。各组共用浏览器进程，GPU 管线和字体缓存可能跨页复用。首次加载程序时的最大等待值可从原始记录和下方门槛表查看。G6 WebGL 大图的初绘等待较长，常规独立页面对照补充在下方小样本。原始记录的 GL 组还包含 A 的独立回归测量，主表 A 使用三方轮换顺序的 A 组。

${compare(cold)}

### 三方小样本复测

各组缩小到 1,000 个节点和 3,000 条边。B1、D1 各有 300 个标签。C1 有 200 个标签，中心点直连 500 个节点。每个测试使用五个独立页面，按轮次轮换三种实现的执行顺序。其余计时条件与对应大图一致。

${compare(micro)}

### 首屏完整性

以下检查针对每组第一个页面保存的 PNG。按原始坐标在节点中心附近寻找指定填色，在标签区域检测深色笔画，在图标中心与角标区域检测白色和红色。结果用于排除空白和明显缺图。图形重叠可能误判，未做 OCR，也不保证各库完全相同的逐像素输出。GL6 固定画质还会检查全部节点、边和标签数量及图集丢弃数。B 和 D 的 GL6 初始画面有文字覆盖邻近节点，另做了独立的[节点颜色复核](./testing.md#节点颜色复核)。

${table(['样本', '实现', '中心颜色 / 节点', '文字区域 / 标签', '白色图标 / 红色角标', '实际画布'], images)}

## 交互延迟与帧追踪

B 的鼠标移动采用真实浏览器输入，遍历不同节点。每轮预热 5 次，再采样 100 次。检查命中 ID、active 状态和最后一个探针颜色。下表是从输入时间戳到回调的 P95 在五轮中的中位数。

${table(
  ['悬停方式', '测量次数', '错误数', '第一次 RAF / ms', '第二次 RAF / ms', '最后一次绘制 CPU P95 / ms'],
  (feedback || [])
    .filter((r) => r.type !== 'drag')
    .map((r) => [
      r.type === 'hover' ? '高亮邻居' : '同时弱化其他元素',
      i(r.moves),
      i(r.bad),
      n(r.first.median),
      n(r.second.median),
      n(r.cpu.median),
    ]),
)}

C 的真实鼠标拖动经过 54 步，在 (20, 531) 附近释放。读取 ${i(drag?.links)} 条关联边的场景端点，错误 ${i(drag?.wrong)} 条。随后点击命中 ${drag?.clicked.join(', ')}，中心像素 RGB 为 ${drag?.rgb.join(' / ')}。逐条端点检查使用 CPU 场景记录，另取鼠标位置的画布像素和整张截图。

**颜色探针。** 在独立诊断中，Chrome 帧追踪记录输入时间标记、DrawFrame、Screenshot 和 Display::FrameDisplayed。每次检查 n0 中心的红绿变化，截图必须在下一输入之前出现。只有截图帧序号与 DrawFrame 对应且时间窗内存在唯一相邻显示事件时，才记录显示事件延迟。未匹配的样本不计入相应分位数，表中给出分母和成功数。没有唯一匹配时显示延迟留空，无法据此判断元素是否显示。只有零星显示事件匹配时，显示 P95 代表少数样本的最大值，该行以截图覆盖和截图延迟为主。追踪本身会带来开销，记录的是浏览器合成过程，无法测到物理屏幕发光时刻。

${traces([...(presentation || []).map((t) => ['GL6', t]), ...group('D').results.map((row) => [row.name, row.probe])])}

GL6 的连续改色和悬停各在五个独立页面分段追踪，每段预热 6 次再记录 120 次输入。把五段的原始延迟合并后计算 P95，以避免长时间追踪时后段缺少截图。连续改色以 100 ms 为目标间隔，每批固定 1 个变色探针，其余 99 个节点轮换。悬停组交替移入探针和移到空白处。

三方间隔改色在 D 的主计时结束后执行，预热 6 次再记录 60 次。各自保留原图和输入序列，分十段记录，每段 6 次。首轮长追踪丢失了部分输入，完整的三方同页 D 测试已复测，详见[追踪数据完整性](./testing.md#追踪数据完整性)。每次等上批结束、两次 RAF 和 80 ms，再提交下一批，以便单独观察每批颜色。该组用于测量单次反馈，持续更新能力见 D 的完整 60 秒窗口和完成批数。

## 容量与可选降级

${table(
  [
    '节点 / 边',
    '窗口',
    '初绘 / ms',
    '命中 / ms',
    '帧间隔 P95 / ms',
    '最差轮 / ms',
    'JS 堆 / MiB',
    '图缓冲与纹理 / MiB',
  ],
  capacity.map((r) => [
    i(r.nodes) + ' / ' + i(r.edges),
    r.windowCount + ' × ' + r.ms / 1000 + ' s',
    n(r.paintMs.median),
    i(r.hitMs.median),
    n(r.time.p95.median),
    n(r.time.p95.max),
    i(r.heapMiB?.median),
    mb(r.stats.bufferBytes.median + r.stats.textureBytes.median),
  ]),
)}

中间档与 E 的配置一致，每档三个 10 秒窗口。显存数字只加总库自身的实例缓冲、位置纹理和图集，不包含浏览器、驱动、交换缓冲或离屏副本。

${table(
  ['样本', '主要 P95 / ms', '操作时边', '操作时标签', '静止后边', '静止后标签'],
  cases
    .filter((c) => c.adaptive)
    .map((c) => {
      const r = c.adaptive;
      return [
        c.id,
        n((c.id === 'D' ? r.next : r.time).p95.median),
        i(r.stats.renderedEdges.median),
        i(r.stats.labels.median),
        i(r.restored.renderedEdges),
        i(r.restored.labels),
      ];
    }),
)}

自适应组同时开启 \`auto-adapt-label\` 与 \`optimize-viewport-transform\`。前者按屏幕碰撞筛选标签，后者只在相机运动期间隐藏普通标签与边。C 移动单个节点、D 更新数据，均未移动相机。操作时数量记录最后一次操作，静止后数量取首轮等待至少 400 ms 后的状态。此组不计入上方固定画质对照。

${viewportNote(data.viewport)}## 绘制阶段和局部上传

在独立诊断页内对每次绘制取样，记录每个阶段的主线程耗时。相机的两次公开调用各提交一次绘制。时长列是单次绘制的 P95，上传字节和调用次数是中位数。GPU 工作异步执行，提交时间无法直接反映 GPU 填充像素、合成和排队的时间。特别是 E，主线程提交很短也可能看到明显卡顿。

${table(
  [
    '样本',
    '绘制次数',
    '场景 / ms',
    '图集 / ms',
    'GPU 提交 / ms',
    '覆盖层 / ms',
    '绘制总计 / ms',
    '绘制调用数',
    '上传字节',
  ],
  (phases || []).map((r) => {
    const s = r.summary;
    return [
      r.name,
      i(r.passes),
      n(s.sceneMs.p95, 2),
      n(s.atlasMs.p95, 2),
      n(s.submitMs.p95, 2),
      n(s.overlayMs.p95, 2),
      n(s.frameMs.p95, 2),
      i(s.drawCalls.median),
      i(s.uploadedBytes.median),
    ];
  }),
)}

## 布局和资源生命周期

布局单独使用 ${i(layouts?.size)} 个节点的二叉树，各运行 ${i(layouts?.runs)} 轮。节点直径 16 像素，中心间距小于 16 像素视为重叠。组合测试另加 7 个分组。初始位置和种子固定，迭代参数为 100，启用避让。统计 Worker 调度、首批位置、返回和应用的总时间，包含加载 Worker 与首次编译。无中间结果的布局以最终位置时间记首批。主线程长任务统计使用 PerformanceObserver，按任务开始时间归入本次布局。位移是相对输入位置的距离中位数，仅用于确认位置确实发生改变。

${table(
  ['布局', '首批 / ms', '总计 / ms', '最慢 / ms', '位移 / px', '最少不同位置', '最多重叠对', '主线程长任务'],
  (layouts?.results || []).map((r) => [
    r.type,
    n(r.first.median),
    n(r.total.median),
    n(r.total.max),
    n(r.movement.median),
    i(r.distinct),
    i(r.overlap),
    i(r.longTasks),
  ]),
)}

${i(layouts?.worker)} 次使用 Worker，${i(layouts?.finite)} 次返回有限坐标。另检查了组合边界，最差一轮有 ${i(layouts?.comboOverlap?.max)} 对组合相交，${i(layouts?.outside?.max)} 个成员超出所属组的边界。这一固定树上的重叠结果不能保证所有输入均无重叠。取消 50,000 轮力布局时，stopLayout 到任务释放的等待为 ${n(layouts?.cancellation.ms, 2)} ms。取消后写入的坐标经延迟复查仍为 ${JSON.stringify(layouts?.cancellation.position)}。

每轮生命周期验证创建 1,000 个节点和 3,000 条边，添加插件、更新、撤销、改变尺寸、清空并恢复，再在布局仍运行时销毁。先预热一轮，随后检测 ${i(lifecycle?.cycles)} 轮。受监测的 WebGL 对象、Worker、ResizeObserver、特定目标上的事件监听器和容器子节点残余合计 ${i(lifecycle?.remaining)} 项。强制回收后的 JS 堆变化 ${mb(lifecycle?.delta)} MiB，外部存储变化 ${i(lifecycle?.externalDelta)} 字节。对象平衡与有限轮次的堆样本无法证明任意长期运行都没有泄漏。

## 其他浏览器与像素比

在同一台机器、同一 CSS 视口上对 GL6 单独运行每项 5 秒。这些短样本用于发现显示和交互退化。WebKit 使用 Playwright 引擎。受浏览器差异影响，本表不与主表合并。

${table(
  ['浏览器', 'DPR', '样本', '初绘 / ms', '命中 / ms', '主要 P95 / ms', '操作数'],
  secondary.flatMap((s) =>
    s.results.map((r) => [
      s.source.split('-')[0] + ' ' + s.browser,
      r.dpr,
      r.id,
      n(r.paintMs.median),
      i(r.hitMs.median),
      n((r.id === 'D' ? r.next : r.time).p95.median),
      i(r.samples.median),
    ]),
  ),
)}

## 设计门槛核对

本表保留预先设定的 A 至 D 门槛，并将 F 中的资源释放纳入自动检查。延迟门槛优先使用可验证的颜色截图，帧间隔和首次命中取最慢轮。F 的功能用例另见[功能测试](./testing.md)。运行 \`npm run bench:check\` 可对已经生成的报告重新判定。

${criteria}

原始数据和复现命令见[功能测试与复现](./testing.md)。重新执行时，浏览器版本、显卡后端、系统负载和图形缓存都可能影响结果。应以业务图在目标设备上的测试作为容量决策依据。
`;
}
