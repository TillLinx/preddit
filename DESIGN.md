# Preddit Design Contract

> 产出契约：改样式、布局或交互，先改本文件再改实现。
> 上级基线：Personal-System `knowledge/ai/design-system.md` 契约区 A–H（2026-12-22 用户裁定：以该基线为准）。本文件只记录 preddit 的专属映射、布局与偏离。

## 字形与语气

- 中文阅读正文与标题用系统无衬线：`-apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`（默认即选择）。
- 时间、数字、来源标签、计数、技术标识用等宽：`"Cascadia Mono", Consolas, ui-monospace, "SF Mono", …`，正文启用 `tabular-nums`。
- wordmark 用本地展示字体栈（Bahnschrift / Aptos Display / Segoe UI Variable Display），中性 `--ink2`（2026-12-22 由 `--ink` 调暗，给信号扫光留亮度差）。
- 语气：中性灰深底、手机 PWA 为主的 App 阅读界面；正文让位给可读性，元信息保留等宽读数质感。

## 色彩与职责

中性灰九档沿用基线 B 节深底：`--bg #0d0f12` `--surface #161a1f` `--surface2 #1c2128` `--line #23282f` `--line2 #2f353d` `--ink #e8ebee` `--ink2 #c2c8cf` `--mut #8b949e` `--dim #6b7280`（`--dim` 只给线，不给文字）。补充一个中性 token：`--ink-bright #ffffff`，只用于 hover 文字。

语义色职责（每色一职）：

| 色 | 值 | preddit 职责 |
|---|---|---|
| 绿 | `#3fb950` | 强调与正向信号：新发现徽标（文字＋圆点）、创业信号 strong 左条与标签、「N 新发现」读数、收藏星激活态、wordmark 信号扫光带（2026-12-22 用户裁定） |
| 琥珀 | `#d29922` | 待确认与警示：创业信号 watch 左条与标签、存储告警文字 |
| 红 | `#f85149` | 失效与错误：刷新错误面板左条、收藏失败提示左条 |
| 中性 | `ink2` / `mut` / `line2` | 结构元素、分类 chip 选中态、context 信号、热门讨论块、入选依据 |

- 基线 B 的蓝（`#58a6ff`）与紫（`#bc8cff`）本产出未使用。
- 渐变、投影、毛玻璃（2026-12-22 用户裁定不是死规定）只用在三处并登记在此：收藏库遮罩（55% 黑 ＋ `blur(4px)`）与弹层顶投影；简报卡底色（`surface2` → `surface` 的轻微纵向渐变）。（吸顶 app bar 与详情顶栏的毛玻璃已于 2026-12-22 用户裁定去掉，改实底 `--bg`。）
- 对比度实测（2026-12-22，bg / surface / surface2）：ink 16.04 / 14.60 / 13.52；ink2 11.38 / 10.37 / 9.60；mut 6.24 / 5.68 / 5.26；green 7.56 / 6.88 / 6.37；amber 7.60 / 6.92 / 6.41；red 5.73 / 5.21 / 4.83；`--dim` 承载语义线（context 信号左条、入选依据左线）时 ≥3:1。文字全部 ≥4.5:1。
- 左侧色条只留给承载判断的块：`detail-signal` 按 signal level 换色并附文字档位（strong=绿＋「强」，watch=琥珀＋「观察」，context=`--dim` 中性＋「背景」，不只靠颜色）；`detail-discussion` 为普通中性卡片（无左条），`detail-evidence` 中性细线。

## 字号、间距、行宽

- 六档字号（基线 C）：11（元信息、标签、时间、脚注）、12（次要说明）、13（正文）、15（列表标题、详情摘要、信号句）、18（简报标题、弹层标题、空态标题）、22（wordmark、详情 H1）。正文 13px。
- 字重 400 / 600 / 700；行高正文 1.65–1.8，标题 1.3–1.5。
- 行宽：正文块 `max-width: 49em`；主容器、详情顶栏、详情文章栏与收藏库同一几何：`min(100%, 42rem)`，内边距手机 16px、≥640px 24px，内容宽 624px（13px 下 48 个全角字）；详情顶栏内边距按 `calc((100% - 42rem) / 2 + 24px)` 对齐正文左缘；`html { scrollbar-gutter: stable }` 防弹层开合时滚动条引起横跳。旧的 42rem / 40rem / 49em 三套列宽作废。
- 间距 4px 整数倍（4 / 8 / 12 / 16 / 24 / 32 / 48 / 56）。
- 正文两端对齐（2026-12-22）：简报正文、帖子摘要、详情摘要／信号句／正文／热门讨论／入选依据用 `text-align: justify` ＋ `text-justify: inter-ideograph`；标题、标签、按钮、「原帖摘要」外文原文与未翻译回退原文（`.is-raw`）保持左对齐。
- 圆角：卡片与控件 6px；标签与染色块 3px；上限 6px。

## 布局

- 单列阅读流：吸顶 app bar（wordmark ＋ 上次刷新时间 ＋ 刷新 / 收藏 / 访问码三键，顺序固定；横跨 42rem 栏，实底 `--bg`，1px 底线，含 safe-area-top）→ 简报卡（6px 圆角、1px 线、轻微渐变底）→ 本轮统计行 → 分类 chip（内置数量；手机横滑，≥640px 换行；最小高 40px；选中态为中性底 `line`）→ 帖子流。
- 帖子行：元信息一行（左：来源中性 chip · 类别纯文字 · 新发现绿色徽标带圆点，可换行；右：时间固定右上、不换行）→ 标题 15px/600 → 两行摘要 13px；来源缩写 GitHub→GH、TechCrunch→TC、Product Hunt→PH，Product Hunt 频道名缩为 `Prod launches`（详情外链按钮用全名）；行间 1px 细线；整行可点，hover 标题变 `--ink-bright`。
- 详情：覆盖层自右滑入；吸顶 60px 顶栏（同款实底 `--bg`，左右内边距与 42rem 正文对齐）；文章栏 42rem；顺序为元信息（来源 chip · 作者 · 时间）→ 标题 → 摘要 → 创业信号 → 入选依据 → 正文 → 原帖摘要（`<details>` 折叠备查）→ 热门讨论 → 原文链接。打开覆盖层时焦点落在标题 H1（`tabIndex=-1`，不描边），不落在返回键。
- 收藏库：底部弹层（42rem 宽、顶圆角 6px、顶线、向上投影、遮罩模糊），无下滑关闭；关闭后焦点回到触发键；列表链接不预取；从收藏库打开详情，关闭详情后收藏库重新打开。
- 空态：水合前显示骨架占位（不渲染「还没有内容」等误导文案）；「找不到这篇帖子」只在本地数据（localStorage/IndexedDB）确认缺失后显示。
- 手机输入：访问码输入框在窄屏取 18px 字号（防 iOS Safari 聚焦自动缩放）。
- 不做底部 tab bar 与下拉刷新（App 只有信息流一屏，刷新在顶栏）。

## 动效

- 只动 `transform` / `opacity`。详情滑入 220ms `cubic-bezier(.32,.72,0,1)` ＋ 160ms opacity；收藏库 240ms 同曲线；遮罩 200ms opacity；控件底色 120ms。
- 分类 chip 选中板（2026-12-22）：单一高亮块（`.category-thumb`，`--line` 底＋`--line2` 边）在 chip 间滑动，只动 `transform`，280ms `cubic-bezier(.32,.72,0,1)`；前缘先走（途中 88%）、后缘跟进（途中 38%），横向拉伸封顶 112%，途中高度压到 94%，落位复原；高亮块盖在 chip 底板之上、文字之下（chip 行 `isolation: isolate`），选中分类无对应 chip 时隐藏；中途改选从当前帧接管；筛选内容仍立即切换。
- 收藏星标点按反馈（2026-12-22）：弹簧，只动 `transform`；刚度 1024、阻尼 28.8、质量 1（ω=32、ζ≈0.45），28 点采样、320ms 收敛；收藏从 1 压到 0.8 回弹（峰值约 1.04）；取消收藏压到 0.9 回弹（峰值约 1.02）；连点从当前帧接管。
- wordmark 常驻信号扫光（2026-12-22 用户裁定；同日二次调参）：底字 `--ink2`，同字 `aria-hidden` 高光层，绿单带（`--green #3fb950`，用户裁定由白改绿）105°／宽约字宽 45%／软边／glow 0；待机峰值 70% 不透明度，待机 4s 一趟 1.1s 匀速（linear）；刷新中（`refreshStage` 非空）1.8s/趟连续；刷新成功峰值 100% 闪一趟后回待机（`animationend` 收尾）；页面不可见或覆盖层（详情、收藏库）打开时暂停；不做 hover。只此层允许 `background-position` 绘制动画（限 wordmark 包围盒），其余仍只动 `transform` / `opacity`；reduced-motion 不降级。刻意保留：命中十三·补「无输入自转的循环」一条，判为状态灯（待机心跳／刷新扫描／完成确认）；回退条件：出现绿色以外的彩色、出现 glow、待机周期 <3s（4s 为新底线，用户 2026-12-22 反馈「太低调、像看流星」后裁定）、与刷新状态脱钩。
- `prefers-reduced-motion: reduce`：位移取消，退化 120ms 淡入淡出；spinner 放慢至 1.6s；控件底色无过渡；chip 高亮块直接跳位；星标不缩放。
- 不新增装饰性循环动画与 hover 位移弹跳；切分类立即生效。唯一登记例外是 wordmark 信号扫光（见上）。

## 已批准保留项

- wordmark 无框、无扫描纹理、无彩色首字母。
- 顶栏三键顺序：刷新 → 收藏 → 访问码锁；图标按钮 44px，6px 圆角。
- 简报是唯一主阅读面；保留 `DAILY BRIEFING` eyebrow 与 `今日简报` 语义。
- 详情中文正文 13px；Product Hunt 标签 `PH · Prod launches`；收藏库无下滑关闭、文案「数据保存于该设备」。
- 无 dashboard 数据、时钟或额外模块。
- 刷新与翻译链路沿用本地缓存规则；Reddit 保持停用。
- 图标库：lucide-react，6 个图标（RefreshCw、Star、LockKeyhole、ArrowLeft、ExternalLink、X）；2026-12-22 用户确认，按 Personal-System 基线 D 节登记。

## 变更记录

- 2026-12-20：初版契约（深蓝单色 HUD 皮肤、纯黑底）。
- 2026-12-22：用户裁定本文件以 Personal-System 设计基线为准。深蓝单色 HUD 与纯黑底作废，换为基线九档中性灰＋语义色职责表；渐变、投影、毛玻璃获准使用并登记四处用途；三套列宽统一为 42rem 几何；分类 chip 桌面换行；tag 改中性 chip、新发现改绿色徽标；手机 PWA 导向：吸顶毛玻璃 app bar、theme-color 与图标重生成（v=6）、手机输入 18px。
- 2026-12-22（追加）：正文两端对齐（用户原话「页面的文字，尽量左右对齐」）；来源标签缩写 GitHub→GH、TechCrunch→TC、Product Hunt 记 PH；元信息时间固定右上不换行；图标库 lucide-react（6 个）登记。

- 2026-12-22（追加）：分类 chip 选中板滑动＋收藏星标弹簧点按反馈（做法参考 React Bits 的 Rubber Segment 与 Pulse Heart，vanilla 实现，不装依赖）。
- 2026-12-22（追加）：Product Hunt 频道名缩为 `Prod launches`（标签 `PH · Prod launches`）；详情初始焦点从返回键改为 H1 标题（去焦点描边）；从收藏库打开的详情返回后自动重开收藏库。
- 2026-12-22（追加）：wordmark 常驻信号扫光（待机心跳＋刷新扫描＋完成确认）；「只动 transform/opacity」「不新增装饰性循环动画」两条对 wordmark 高光层开例外，reduced-motion 不降级。
- 2026-12-22（追加）：用户反馈扫光太淡太稀；底字 `--ink` → `--ink2`，待机 7s/0.9s → 4s/1.1s，带宽 35% → 45%（峰值 70%／100%、刷新 1.8s/趟、暂停项不变）；回退线改为待机周期 <3s。同日用户再定：扫光由白改绿（`--green #3fb950`），绿色职责表加 wordmark 信号扫光带。
- 2026-12-22（追加）：去掉吸顶 app bar 与详情顶栏的毛玻璃（半透明底＋blur），改实底 `--bg`（用户裁定；参考 Hyperliquid 顶部现状）；收藏库遮罩 `blur(4px)` 保留；`--bar-bg` token 删除。
- 2026-12-22（追加）：iOS 主屏 PWA 状态栏样式 `black-translucent` → `default`（去 iOS 26 standalone 的 Liquid Glass 顶部模糊带；状态栏由 `theme-color #0d0f12` 上色）；补 `apple-mobile-web-app-capable`；`display-mode: standalone` 加 `html { min-height: calc(100% + env(safe-area-inset-top)) }` 兼容旧图标（新安装空转）。

## 未确认项

- 字体分轨（正文无衬线 ＋ 元信息等宽）为 2026-12-20 优化决定，待真机长时间阅读反馈。
- 外链摘要口径（2026-12-20 用户确认精简版）：仅已选入且 body <160 字的外链帖；只读 og/meta 标题、描述（≤200 字）与正文首段（≤400 字），合并回填 body ≤800 字；单页一次读取、不爬站内链接；阻塞社交与代码托管站点；失败静默；Vercel 出口被目标站 403 时自然降级。
- 刷新并发参数（3 篇/块、5 并发、reasoning_effort=high）未改，待固定样本基准后再议。
