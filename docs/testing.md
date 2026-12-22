# GL6 功能验收与复现

[快速开始](../README.md) · [API](./api.md) · [兼容差异](./migration.md) · [性能报告](./performance.md)

测试项目、锁文件和原始记录随完整源码包提供。双击完整源码包中的 `reports/verification/index.html` 可查每个示例的画面检查、控件操作、浏览器矩阵和 G6 返回值差异。点击标题栏可以跳转到独立性能报告。完整复核入口为 `npm run verify`，结果写入 `reports/verification/summary.json`。可通过 `VERIFICATION_DIR=.temp/recheck` 将个人复测结果放在另一目录中。npm 包包含库、声明、示例和文档，消费项目无需安装基准使用的 G6。所有交互测试在浏览器里创建实际的 WebGL2 画布。

## 本次验收结果

GL6 0.1.0 的单元测试通过 76 项，失败、取消和跳过均为 0。浏览器矩阵由 39 个库场景和 12 个示例场景组成，在下列环境累计执行 192 次。

| 浏览器 | 库场景 | 示例流程 | 执行结果 |
| --- | --- | --- | --- |
| Chrome 158.0.8127.109 | DPR 1 与 2 各 39 项 | DPR 1 共 12 项 | 90 / 90 |
| Firefox 162.0 | DPR 1 共 39 项 | DPR 1 共 12 项 | 51 / 51 |
| Playwright WebKit 27.2 | DPR 2 共 39 项 | DPR 1 共 12 项 | 51 / 51 |

- [图表示例](./gallery.md)单独验收。三种浏览器的桌面窗口和 Chrome 的触摸模拟窗口分别离线打开 182 个示例，共核对 728 次。桌面 Chrome 操作 216 个控件，共执行 312 次动作。另有 36 个交互流程在三个浏览器中各执行一次，共 108 次，覆盖编辑、树图折叠与定位、筛选、建边、算法、组件集成和大图切换等。182 个示例均验证下载和断网重开。
- 严格类型检查和格式检查通过。17 段 TypeScript 文档示例可编译，5 份 JSON 数据可被图模型载入。
- 从 G6 5.1.1 的安装包读取 99 个 Graph 方法名和 107 个内置注册名，逐名核对。60 个同操作观察值中 59 个相同。差异为旋转画布后再聚焦的坐标，GL6 使目标居中，详见[迁移说明](./migration.md)。
- 消费项目离线安装单个 tgz，核对安装后的运行文件和示例。Node ESM、TypeScript、原生浏览器模块、二次打包、外置 Worker 与经典脚本示例都通过了验证。
- 以上结论限于测试集、锁定的版本和这台设备。按浏览器配置重复执行的同一场景在矩阵中分别计数。

## 运行环境

验证使用 Node.js 22.22.3、npm 10.9.8 和本机 Chrome。Playwright 1.66.0 驱动 Chrome、Firefox 和 WebKit。WebKit 测试代表该浏览器引擎，尚未在 Safari 应用或真实触摸设备上验收。窄屏用例在 390 × 844 CSS 像素的浏览器视口中执行，其中 Chrome 示例复测开启触摸模拟和 DPR 2。

在完整源码根目录运行下面的命令。默认使用已安装的 Google Chrome。若使用 Playwright 的 Chromium，可以先安装对应浏览器并设置环境变量 `BROWSER=chromium`。图形设备需能创建 WebGL2 上下文。

`CHROME_CHANNEL=bundled` 改用 Playwright 自带的无头版本，它默认用软件渲染，三维大图示例可能因此超过截图时限。有显卡时可用 `CHROME_ARGS` 传入启动参数，例如 Windows 上设为 `--use-angle=d3d11 --ignore-gpu-blocklist`。已安装的 Chrome 159、160 在无头模式下会把模拟手机窗口的预览算成半宽，示例库的窄屏检查请使用自带版本。

```sh
npm ci
npm run check
npm test
npm run test:package
```

`npm test` 从源代码构建库，依次执行单元、浏览器、示例、G6 对照和文档测试。`npm run test:package` 临时打包并离线安装到隔离项目中，确认没有借用源码工程的依赖。给定已有安装包时，可以设置环境变量 `TARBALL`，脚本将直接验证它。测试代码在子进程中运行，使用回环地址的临时端口，结束后会释放端口。

下面的多浏览器矩阵额外使用 Playwright 的 Firefox 与 WebKit。设置 `PLAYWRIGHT_BROWSERS_PATH` 可指定浏览器缓存目录。macOS 下为 Firefox 单独创建测试用目录。

```sh
npx playwright install firefox webkit
VERIFICATION_DIR=.temp/recheck npm run verify
npm run test:matrix
BROWSER=firefox DPR=1 npm run test:browser
BROWSER=webkit DPR=2 npm run test:browser
FILTER="context loss" npm run test:browser
```

`npm run test:matrix` 读取已构建的 `dist`。测试画布使用 Chrome DPR 1 和 2、Firefox DPR 1、WebKit DPR 2。示例在三种浏览器上都使用 DPR 1。每个浏览器脚本结束时检查页面异常和控制台错误。失败时检查 `.temp/tests-<浏览器>` 的截图与 `.temp/verification` 的日志。

`npm run verify` 会重建库，执行格式、类型、单元、文档、G6 对照、三浏览器矩阵、逐页示例验收和隔离安装测试。矩阵已包含默认浏览器用例，不需要在它之后重复执行 `npm test`。完整源码包保留 `reports/verification` 下的日志和浏览器矩阵，以及 `reports/compat.json` 的逐项比对。用户自行复测时，请为报告留出独立路径。

## 检查内容

| 目标 | 操作与判定 |
| --- | --- |
| 数据一致性 | 验证批量写入原子性、重复 ID、悬空边、环形层级拒绝、删除类型错误时保留关联边。验证查询、元素事件和撤销历史返回的样式与模型隔离。给树的折叠分支追加子节点，确认分支仍折叠 |
| 增量与全量一致性 | 固定随机种子执行 125 次编辑。每步从当前数据另建场景，对照显示子图、元素坐标、包围盒、样式，共检查 2,500 个拾取点。另测临时端口、扩大端口半径、移动避障对象和解绑事件。嵌套 Combo 另做 600 步随机编辑，每步与新建的图比较全部 GPU 数据；图标和标签在四种配置下随机编辑后与重建结果比较 |
| 渲染和拾取 | 直接读取 WebGL 画布和导出 PNG 的像素。核对不同线型间切换后的像素一致性、零宽度线段、箭头方向和大小、异形节点光晕和透明区域、渐变、图集、裁剪、字体与图片异步就绪、中文标签、跨屏线、多重边、自环、大坐标和稀疏上传。测试单点改色只上传 64 字节 |
| 输入与编辑 | 用鼠标与键盘操作拖放、平移、缩放、框选、套索、端口建边、吸附、取消、拖入和拖出组合、撤销与重做。拖动和动画平移组合时，检查内部边折点、外连边、自环、命中、取消和撤销是否一致。验证视角快照跨尺寸恢复、合并相机更新的绘制次数和旋转动画的焦点。合成 PointerEvent 检查双触点缩放。程序化测试对齐、分布、复制、分组、解组和回滚 |
| 树图与分组 | 折叠后保留业务数据。跨组边临时更新可见端点，展开后核对最新端点和 ID。紧凑树和径向树重排后检查锚点位置，回放迟到数据。检查径向树相邻扇区与首尾间隔 |
| 布局 | 19 类布局逐个在浏览器 Worker 和无 DOM 环境运行。检查输入尺寸、环形半径、层级方向、有限坐标、路由折点、局部重排后其他边的折点、手工修改的折点、取消和数据版本保护。组合布局用 30 份固定种子混合数据做 1,963 次同级元素边界比较。`dagre` 用 150 张随机图与原实现逐位对照，`radial` 的 WebAssembly 与 JavaScript 结果逐位对照。独立性能组另检查 127 个节点的位移、重叠、所属组边界与阻塞 |
| 插件和动画 | 验证定制插件的安装、更新、卸载以及过滤器独立性。覆盖历史、图例、时间轴、菜单、缩略图、局部透镜和轮廓。验证 8 个命名动画、状态插值、动画中断和历史粒度 |
| 分析 | 12 个固定种子的带权有向多重图，使用 Floyd–Warshall 全点对结果复核最短路。单独验证平行边、孤立点、弱连通分量、PageRank 和邻域 |
| 覆盖层与相机事件 | 核对三种覆盖层的像素、是否进入导出、移除后的残留，实时层连续刷新时主图绘制 0 次。核对 `viewportchange` 在动画、拖动、滚轮和改变尺寸时触发，只改数据时不触发 |
| 导出与恢复 | 核对不支持的导出类型会报错，以及可见区域和全图的图像尺寸、分块接缝、高倍输出、并发与重复导出、跨域错误、HTML 忽略策略、空图、缺失 WebGL2、上下文丢失与恢复、销毁后重建 |
| 示例流程 | 操作工作台、试验台、路网和压力页。检查筛选、分析结果、时间变化、历史回放、导出、缩放预览、10 万节点切换和窄屏布局。用本地文件打开、拖入和回读 JSON，检查业务字段、无效数据回滚、重排取消和缺失 WebGL2 时的提示 |
| 接口与文档 | 从安装的 G6 5.1.1 源码抽取公开方法。对照同一组操作，记录差异。提取手册中的 TypeScript 示例逐段严格编译，检查本地相对链接 |
| 消费项目 | 临时独立项目安装 tarball。Node ESM 查询与布局、严格 TypeScript 且不跳过依赖声明、浏览器原生模块与 import map、esbuild 再打包、限制脚本和 Worker 来源的页面、安装包内工作台与数据试验台。逐个核对安装后的 dist 与 examples 文件 |

## 182 个示例的复核

目录基线取自 [G6 5.1.1 的示例页](https://g6.antv.antgroup.com/zh/examples/)。核对脚本读取中英文目录，按顺序拼接示例路径与原始标题，计算摘要并比对 `catalog/reference.json`。常规验收读取本地清单和已记录的基线，`npm run gallery:reference` 可另行检查远端变更。

| 项目 | 核对内容 |
| --- | --- |
| 目录和构建 | 10 类、61 组、182 个独立路径，无重复代码或相同缩略图，运行库与 `dist/gl6.min.js` 字节一致，文档与示例源文件摘要一致 |
| 三浏览器逐页 | 文件协议、1440 × 940、DPR 1。检查实际预览、CodeMirror 标签、标题、侧栏选中项、WebGL2 上下文、节点坐标、场景绘制和合成截图像素。任意意外外部请求、页面异常或控制台错误会使测试失败 |
| 窄屏逐页 | 另用 Chrome 在 390 × 844、DPR 2、模拟触摸的窗口打开全部示例。逐页核对控件是否越界、WebGL2 画面、源码按钮与返回预览。未覆盖全部触摸手势 |
| 交互 | 使用本地文件和 HTTP 地址验证深链接。执行拖动、滚动、右键菜单、表单、树编辑、撤销、缩放、布局、组件重绘、独立文件下载和窄屏源码切换等操作。屏幕检查不能代替视觉对照或证明全部输入序列正确 |
| 分发 | 校验每个压缩包中的示例文件。独立消费项目实际加载示例内的布局 Worker。Chrome 逐个访问 182 个 HTTP 详情页，下载独立 HTML，用相互隔离且断网的新环境逐个打开。核对节点、边和 Combo 数量、渲染器、像素、外部请求与控制台。文件名与 SHA-256 无重复 |

```sh
npm run gallery:check
npm run test:gallery:matrix
npm run test:gallery:compact
npm run test:gallery:ui:matrix
npm run test:gallery:downloads
FILTER="^layout/fruchterman/" npm run test:gallery
SERVE=1 BROWSER=firefox npm run test:gallery
```

`npm run test:gallery:matrix` 已包括窄屏组。只想复测窄屏时可单独执行 `npm run test:gallery:compact`。正式运行的 `reports/verification/gallery.json` 记录逐例图规模、坐标与截图统计，`gallery-ui.json`、`gallery-ui-firefox.json`、`gallery-ui-webkit.json` 记录三种浏览器的交互测试。`gallery-downloads.json` 保存独立 HTML 的文件名、大小、摘要、图规模与断网重开结果。`npm run verification:report` 使用相同原始结果重建功能验收页，`npm run test:verification` 逐项核对页面数据和搜索、展开、切换、跳转操作。自测输出默认为 `.temp/verification`。若要保留逐例 PNG，运行前设置 `GALLERY_SHOTS=1`。静态文件可用 `GALLERY_ROOT` 指定解压根目录。若修改了构建输入，先按[示例构建说明](./gallery.md)更新本地站点。

## 布局验证的补充

预览版的组合布局在已有坐标的 127 节点输入上，返回了 127 个互不重叠的位置，但位移中位数为零。进一步用没有预设坐标的输入复现了无效坐标。原因是组合标记没有传入底层算法。改为由 GL6 逐层处理组内与组间布局后，测试同时核对预设和缺省坐标、成员归属、同层组合不相交以及嵌套空组合的折叠偏移。在原有的独立布局测试上，任何保留初始网格的结果都无法通过。

完整源码包的 `reports/verification/preview` 保留了修复前的布局和第二轮同页更新的记录，便于核对问题。这些结果不进入正式性能报告。最终所有加载 GL6 的测试组均使用发布包中的同一构建。三项 G6 WebGL 大图基线单独加载 G6，未加载 GL6，沿用同一次验收中相同输入、页面、浏览器和 G6 打包文件的记录。

## 追踪数据完整性

主性能表的连续负载在没有 Chrome 追踪的情况下计时。每组的屏幕颜色验证另行采样。最初测试发现两种采集问题，均保留了原始记录。

- GL6 连续更新与悬停的单段长追踪分别拿到了 600 个输入事件，均只有前 443 次能匹配到截图。原记录在 `reports/verification/presentation-unsegmented.json`。正式追踪对两种负载分别使用五个页面，每段预热 6 次，采集 120 次。
- 三方间隔改色的首次测试里，G6 WebGL 追踪报告了数据丢失。60 次请求中只收到 24 个输入标记，其中 22 个有对应截图。主测试五个窗口的原始数据已经保存，分别完成 3、5、6、7 和 7 批，含预热用时 771 秒。浏览器关闭后测试进程未自行退出，经终止该残留进程后这份记录的退出码为 null。三方首轮数据保存在 `reports/verification/initial-updates`，不与复测混算。
- 改为分段后，第二轮 G6 WebGL 的 60 次请求全部匹配截图，连续更新五轮分别完成 3、5、7、8、9 批。测量数据落盘、浏览器退出后，自动化通道依旧未结束，终止残留进程时本轮退出码为 null。记录在 `reports/verification/preview/D-webgl`。新版脚本先关闭临时服务，对浏览器关闭确认增加 45 秒等待上限，在 `cleanup.json` 中单独记录收尾情况。正式测量的五个窗口分别完成 3、5、6、7、7 批。60 个输入标记全部匹配变色截图和显示事件，十段追踪均未丢失数据。页面已关闭、连接已断开，自动化通道仍未在 45 秒内返回浏览器关闭确认，脚本记录为 `unconfirmed`。收尾时的数据见 `reports/raw/D-webgl/cleanup.json`。超时发生在全部计时、截图校验及结果写入之后。
- 为给出可比的主表，三方同页更新测试按相同参数复测。间隔改色仍然在五个完整的 60 秒目标窗口之后进行，页面、图对象和数据保持连续，只把 Chrome 追踪拆成十段各 6 次。第一段开始前预热 6 次。校验输入序号为 6 至 65，不缺号、不重复、追踪无数据丢失，并要求至少 95% 的输入能对应变色截图。原始延迟合并后再计算分位数。

同一设备上两次使用预览版的同页 D 测量也有波动。GL6 两次各轮均完成 600 批，G6 Canvas 各轮完成批数的中位数从 207 变为 250。第二次颜色追踪中，G6 Canvas 的 60 次间隔更新都能在截图中找到预期颜色，但没有唯一匹配的显示事件。正式报告按相同规则注明各自的匹配数。间隔改色有额外等待，无法从截图延迟直接计算连续更新吞吐。

## 节点颜色复核

B 和 D 的输入图完全相同。GL6 的两份初始截图里，10,000 个节点有 9,979 个能在中心附近找到原设填充色。为判断另外 21 个节点是否漏绘，单独再渲染一次 B 并只关闭节点文字。

| 对照 | 场景节点 | 已提交边 | 标签 | 能匹配中心颜色 |
| --- | --- | --- | --- | --- |
| 固定画质 | 10,000 | 30,000 | 300 | 9,979 |
| 仅关闭节点文字 | 10,000 | 30,000 | 0 | 10,000 |

复核时带标签的 PNG 与 B 和 D 主表的 GL6 初始 PNG 三者 SHA-256 完全一致。关掉标签后，原先未命中的 21 个中心都能匹配。这说明文字会覆盖邻近节点，固定画质组保留了这一重叠。关闭文字的一帧未参与任何性能计时。

源码包的 `reports/verification/occlusion` 里保留了两张原图、未匹配的 ID 以及核对结果。要复现可执行 `node bench/occlusion.mjs`，默认输出到 `.temp/occlusion`。换浏览器、字体或操作系统后像素和摘要可能不同。

## 性能脚本

基准执行期间请保持设备电源与窗口状态一致，关闭其他高负载任务。套件逐项串行启动浏览器。完整套件的 G6 WebGL 大样本耗时很长，日常回归可先执行小样本。`OUT` 默认为 `.temp/bench`，套件默认为 `.temp/measurements`。每次运行应使用独立的输出目录。

```sh
npm run build
npm run bench
LIST=1 npm run bench:suite
npm run bench:suite -- small-BC small-D
npm run bench:suite -- GL GL-D
npm run bench:suite -- A BC D warm-BC warm-D
npm run bench:suite -- B-webgl D-webgl C-webgl
npm run bench:suite -- adaptive adaptive-D capacity
npm run bench:suite -- feedback layouts lifecycle presentation phases viewport
npm run bench:suite -- chrome-2 firefox-1 webkit-2
```

A、small-BC 和 small-D 轮换三种实现的顺序。warm-BC 与 warm-D 是单次挂载后在 G6 Canvas、GL6 上重复测量的对照项，对应 B-webgl、C-webgl 和 D-webgl。B、C、D 的 WebGL 基线预留较长初始化时间。在单次挂载的测试里，`ready` 表示初始化结束，`window` 表示上一个测量窗口已完成。渲染器过慢时一个操作就可能跨过整个测量时长。G6 WebGL 三个大图组还保留了 `window-time.json`。其中的总时长来自同一轮首屏 PNG 与五个测量窗口数据落盘的文件时间差。计时结束点取自独立颜色追踪前的中间文件。可在最终 JSON 中移除 `batchProbe` 后，以两空格缩进和结尾换行序列化该页数据，校验 SHA-256 摘要。

所有分组可独立执行。`npm run bench:suite` 不带分组名时执行完整预设。`bench/run.mjs` 的 `ENGINES` 指定 `canvas,webgl,gl6` 的子集，`CASES` 为逗号分隔的样本名，`RUNS` 指独立页面数，`REPLAYS` 指单页上重新预热的测量窗口数，`WARMUP` 和 `MS` 单位都是毫秒。`TIMEOUT` 在净测量时间外用于初始化、预热和检查。`ADAPTIVE=1` 只适用于 GL6。

```sh
ENGINES=canvas,webgl,gl6 CASES=A RUNS=5 WARMUP=1500 MS=30000 OUT=.temp/compare-A npm run bench
ENGINES=gl6 CASES=D RUNS=5 WARMUP=1500 MS=60000 OUT=.temp/updates npm run bench
```

`viewport` 是 GL6 单独运行的相机更新对照。每种图创建五个页面，每个页面各测一次 `zoomTo` 加 `translateTo` 和一次 `setViewport`，按轮交换两种方式的先后顺序。每次操作计算相同缩放比与屏幕平移。合并接口把平移除以缩放比，从视口中心减去该向量，得到对应的世界坐标中心。每个窗口的渲染次数必须准确等于操作数的两倍或一倍，并检查全部边和标签。计时以外，在每个页面用两种方式还原同一时刻的视角，核对截图的 SHA-256。十对结果与两种规模首轮的四张原图在 `reports/raw/viewport`。

`bench/presentation.mjs` 使用 Chrome DevTools Protocol 帧追踪，需在 Chromium 系浏览器运行。各项诊断的采样规则见[追踪数据完整性](#追踪数据完整性)。`bench/lifecycle.mjs` 用浏览器 API 调用计数核对资源平衡，Chrome 会在采样前强制回收。内存变化只涵盖测试进程可观察到的对象，图形驱动的实际内存由系统管理。

## 从数据生成报告

只复核随包结果时，完成依赖安装和构建后运行下面三条命令。第一条从交付的 `reports/raw` 读取原始记录，校验 GL6、基准页和数据生成器摘要，并重新生成交互页、Markdown、JSON 和 CSV。第二条使用原方案设定的门槛判定。第三条验证汇总可重新计算，并在离线浏览器中点击各组图表、读取表格和截图，检查窄屏显示。

```sh
npm run bench:report
npm run bench:check
npm run test:report
```

自行完整重测后可以另建报告目录，不覆盖随包的原始测量。

```sh
OUT=.temp/measurements npm run bench:suite
REPORT_INPUT=.temp/measurements REPORT_OUTPUT=.temp/my-report npm run bench:report
node bench/budgets.mjs .temp/my-report/summary.json
REPORT_OUTPUT=.temp/my-report npm run test:report
```

- `reports/index.html` 可直接离线打开。选择数据规模、主要指标、重复方式或对数刻度，查看不同实现的原始图片。点击 JSON 可查看完整样本。
- `reports/windows.csv` 按组、渲染器、场景、页面、窗口逐行导出 191 个原始对照窗口。相机专测的 20 个补充窗口单独写入 `reports/raw/viewport/results.json`。`initial_two_raf_ms` 与 `first_hit_ms` 只在页面的第一行出现。D 类看 `operations` 和 `next_raf_p95_ms`，其余动画看 `raf_gap_p95_ms`。`last_frame_` 开头的列记录窗口最后一次绘制。无读数的字段留空。
- `npm run bench:viewport -- --check` 可复验相机对照的样本数量、绘制次数、同视角截图和文件摘要。全套基准共 24 组，`viewport` 与其他专项测试不计入三方主表。
- `reports/raw/<组名>/run.json` 记录实际参数和完成状态。`results.json` 保存各窗口计数和时延分位数，帧追踪组还保留每次输入的颜色和可关联时间。这里没有保留浏览器产生的完整追踪流。
- 固定画质三方对照使用相同的本地数据和动作。额外的导航预览会改变绘制量，单独列出。源码中的 `bench/data.mjs` 定义负载，`bench/page.mjs` 定义计时与动作，`bench/trace.mjs` 负责输入与屏幕截图配对。

## 本地打包

运行 `npm run verify` 并准备与当前构建一致的完整报告后，`npm run release:local` 会生成可安装的 tgz、离线示例 ZIP、完整源码 ZIP 和 SHA-256 校验文件。它会再次检查成品安装、报告及浏览器构建的一致性。打包过程使用系统的 `zip` 和 `unzip`，无需发布到 npm。基准报告默认也须与当前构建一致；若只想随包附上参考硬件上录制的旧基准，可设置 `ALLOW_STALE_BENCHMARKS=1`，基准测试框架文件仍须一致。Release 流水线就是这样做的：它在 CI 中重新运行 `npm run verify`，再执行打包。

若只需要可离线打开的示例 ZIP，可运行 `npm run demo:pack`。若更改过示例库的构建输入，请先刷新预构建目录。要在自己的项目试装当前源码，可直接执行 `npm pack` 或 `npm run test:package`。这些用法都无需先运行性能套件。
