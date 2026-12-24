# 01 视觉基础、低边框材质与控件标尺

在 `tokens/tokens.json` 中查基础标尺 `base` 和主题 `themes.<id>.modes.<appearance>`。`tokens/tokens.css` 中的语义变量按组内路径生成。各段从 `camelCase` 转为 `kebab-case`，用 `-` 连接并加 `--ui-` 前缀（如 `surface.interactiveHover` → `--ui-surface-interactive-hover`）。

## 1. 排版与字体分发

- **默认字体栈**（取自 `tokens/tokens.json` 的 `base.font`，主题不设 `font` 键）：
  - 正文 `--ui-font-sans` 与标题 `--ui-font-display` 统一以 `"Google Sans Flex", "HarmonyOS Sans SC"` 为默认首选，附系统无衬线回退。
  - 代码与等宽读数使用 `--ui-font-mono`（`"JetBrains Mono"` + 等宽回退）。
- **字号、行高与字重阶梯**：
  - 字号：`--ui-font-size-xs`（`12px`）、`--ui-font-size-sm`（`13px`）、`--ui-font-size-md`（`14px`）、`--ui-font-size-lg`（`16px`）、`--ui-font-size-xl`（`20px`）、`--ui-font-size-2xl`（`28px`）。
  - 行高：`--ui-font-line-height-tight`（`1.2`）、`--ui-font-line-height-snug`（`1.35`）、`--ui-font-line-height-normal`（`1.5`）、`--ui-font-line-height-relaxed`（`1.65`）。
  - 字重：`--ui-font-weight-regular`（`400`）、`--ui-font-weight-medium`（`500`）、`--ui-font-weight-semibold`（`600`）、`--ui-font-weight-bold`（`700`）。
桌面共用文字按下表选取，数值依次为逻辑字号、字重、行高倍数，映射到上方标尺。同角色跨窗口复用。展示标题、代码、手机大标题与系统文字缩放按各自用途处理。

| 文字角色 | 字号 | 字重 | 行高 |
|---|---:|---:|---:|
| 页面标题 | 20 | 600 | 1.35 |
| 窗口、分组标题 | 16 | 600 | 1.35 |
| 导航、列表正文、菜单、单行输入 | 14 | 400 | 1.5 |
| 常规按钮 | 14 | 500 | 1.35 |
| 分段标签、工具行按钮 | 13 | 500 | 1.35 |
| 工具行搜索 | 13 | 400 | 1.5 |
| 辅助信息 | 13 | 400 | 1.5 |
| 紧凑计数 | 12 | 500 | 1.35 |

- **等宽数字**。计数、读数、表格数值列、时间码与价格必须声明 `font-variant-numeric: tabular-nums`。
- **字体覆写钩子**：仅允许通过以下 CSS 变量覆写默认字体：
  - `--ui-override-font-sans`
  - `--ui-override-font-display`
  - `--ui-override-font-mono`
- **工程加载策略（严禁内嵌整包二进制）**：
  - 导出规范包不含字体二进制文件，避免数 MB 中文字体膨胀规范包。
  - 下游项目按需加载：英文 `Google Sans Flex` 使用可变字体 `woff2`；中文 `HarmonyOS Sans SC` 必须采用按 `unicode-range` 切分的子集分包按需加载，并配置 `font-display: swap`，禁止整包直出阻塞个人 VPS 与移动端首屏。

## 2. 统一圆角与间距刻度

- **双风格共享圆角**：
  - `--ui-radius-ctrl`：`8px`（按钮、输入框、菜单项、常规交互块）
  - `--ui-radius-card`：`12px`（独立工作区、分组容器、卡片与浮层）
  - `--ui-radius-pill`：`9999px`（精密滑块、开关、独立筛选标签）
- **4px 基准间距**：`--ui-space-0`（`0px`）、`--ui-space-1`（`4px`）、`--ui-space-2`（`8px`）、`--ui-space-3`（`12px`）、`--ui-space-4`（`16px`）、`--ui-space-5`（`20px`）、`--ui-space-6`（`24px`）、`--ui-space-8`（`32px`）、`--ui-space-10`（`40px`）、`--ui-space-12`（`48px`）、`--ui-space-16`（`64px`）。

## 3. 表面层级与结构线

Mono 以微冷的石墨中性色区分层次，Warm 保留暖纸面、暖炭色与陶土强调色。按用途选表面，当前色值取自 `tokens/tokens.json` 中对应主题与外观。Web 直接引用语义变量，避免把示例中的明度或色相写入组件。

1. **留白分层**：优先用 `--ui-space-*` 划分组内与组间距离。
2. **表面明度差**：
   - `--ui-surface-canvas`：页面底层画布。
   - `--ui-surface-subtle`：轻度内嵌底色，用于无边框的次级分组。
   - `--ui-surface-panel`：独立面板。栏位随所属表面取色，避免单独上色。
   - `--ui-surface-elevated`：卡片、抬升表面与弹出层实底。
   - `--ui-surface-interactive-hover` / `--ui-surface-interactive-active`：悬停与按压态反馈。
3. **轻投影**：
   - `--ui-shadow-none`：静置区块与深色模式默认无投影。
   - `--ui-shadow-float`：仅浅色真正悬浮层使用轻投影，深色模式固定为 `none`。
4. **克制结构线**：
   - `--ui-border-subtle`：用于工作区边界、表头基准线或时间标尺等结构线。
   - `--ui-border-default` / `--ui-border-strong`：用于输入控件轮廓或需要强化边缘的浮层。
   - `--ui-border-focus`：键盘聚焦高亮。

## 4. 文本、强调色与状态语义

- **文本层级**：`--ui-text-primary`、`--ui-text-secondary`、`--ui-text-muted`、`--ui-text-inverse`。 正常文字与实际背景对比至少 4.5:1，必要的控件边界、焦点和状态标记至少 3:1。浅边线仅作分组。必须靠轮廓识别时使用强边线并核对相邻颜色。
- **强调色与单一覆写入口**：
  - 语义变量：`--ui-accent-solid`、`--ui-accent-hover`、`--ui-accent-soft`、`--ui-accent-text`、`--ui-accent-contrast`。
  - 覆写钩子：`--ui-override-accent`（作用于 `solid`）、`--ui-override-accent-hover`、`--ui-override-accent-soft`、`--ui-override-accent-text`（未显式设置时回退至 `--ui-override-accent`）、`--ui-override-accent-contrast`。
- **状态四色**（各含 `fg` / `bg` / `border`）：
  - 成功：`--ui-status-success-fg` / `--ui-status-success-bg` / `--ui-status-success-border`
  - 警告：`--ui-status-warning-fg` / `--ui-status-warning-bg` / `--ui-status-warning-border`
  - 危险：`--ui-status-danger-fg` / `--ui-status-danger-bg` / `--ui-status-danger-border`
  - 信息：`--ui-status-info-fg` / `--ui-status-info-bg` / `--ui-status-info-border`
- **外观与局部反转**。在同一节点声明 `data-theme` 和显式 `data-appearance="light"` 或 `"dark"`。显式值优先于本节点和祖先的 `.dark` 及系统偏好。未指定外观时，带主题的节点在深色类作用域或系统深色下取深色，否则取浅色。跟随系统前移除显式值与手动深色类，检查祖先。无主题属性的根默认用包中第一个主题的浅色，不能代替系统跟随。
  - 局部播放器等反转表面也要成套切换前景、背景与外观。同步组件库与自定义深色类，避免只改底色。
  - 若项目在 `:root` 配置了浅色专属 `--ui-override-accent*`，须在该局部深色覆盖层选择器作用域内提供对应深色覆写，或将其置为 `initial`（触发 CSS 自定义属性无效值回退至深色默认色值），避免浅色覆写穿透继承且不误清全站深色覆写。

## 5. 浮层通透材质与实底降级

玻璃用于让悬浮控件与滚动内容保持可辨的前后关系。正文、编辑面、常驻侧栏保持实底，Warm 的纸面不加滤镜。一个位置只模糊一层。

| 位置 | 默认组合 | 交互与边界 |
|---|---|---|
| 手机悬浮底栏 | 玻璃表面、背景模糊、细边，浅色加轻投影 | 深色靠表面明度和细边。选中项加不透明衬底与形态标记，不再模糊 |
| 滚动顶栏 | 顶部与画布连续，内容经过时改用玻璃表面和背景模糊 | 默认无投影。背景接近时只补接触内容的一边 |
| 独立悬浮按钮 | 如画布上的播放键，可用同款玻璃和轮廓 | 按压用交互态实底，焦点可见。栏内按钮复用栏的材质。高风险确认保留短标签与实底 |
| 临时菜单、命令面板 | 有需要才用同款材质 | 与玻璃导航相叠时用实底，不叠加模糊 |

取主题的 `--ui-glass-surface`（含透明度）、`--ui-glass-border`、`backdrop-filter: blur(var(--ui-glass-blur))` 与 `--ui-shadow-float`。不要降低整个容器的 opacity。用明暗内容穿过控件检查合成后的对比度。文字或图标不清楚就改用 `--ui-glass-fallback-surface`，停用滤镜。

当浏览器匹配 `prefers-reduced-transparency: reduce` 或不支持 `backdrop-filter`，分发 CSS 将玻璃背景换为实底并将模糊半径归零。受限 WebView、宿主的减少透明度设置或滚动性能不足由应用主动选实底和 `backdrop-filter: none`。

## 6. 动效、层级与图标

- **动效**：过渡时长严格控制在 `--ui-motion-duration-fast`（`150ms`）与 `--ui-motion-duration-normal`（`200ms`），缓动统一使用 `--ui-motion-easing-standard`；尊重 `@media (prefers-reduced-motion: reduce)` 关闭非必要位移与过渡。
- **层级**：`--ui-z-index-base`（`0`）、`--ui-z-index-sticky`（`100`）、`--ui-z-index-overlay`（`200`）、`--ui-z-index-modal`（`300`）、`--ui-z-index-popover`（`400`）、`--ui-z-index-tooltip`（`500`）。
- **线性图标**：默认 `--ui-icon-size-md`（`16px`），小号 `--ui-icon-size-sm`（`14px`），大号 `--ui-icon-size-lg`（`20px`），描边 `--ui-icon-stroke-width`（`1.75`）。
- **同角色一致**。跨页复用字号、图标、内距、圆角与状态反馈。图标与文字行框居中，文字和计数共用基线。外观按 §8 的任务密度选择，命中范围另按 `spec/02-layout.md` §4 补足。

## 7. 滑块与滑动分段切换器

先判断用户在调节参数还是定位内容。可操作的滑块都要能辨认当前位置、已调范围与焦点，提供可访问名称和当前值，保证触控命中与平台键盘操作。只读进度不显示拖动手柄。

- **调节精密参数**。曝光、缩放等需要精确读数、步进或重置的操作，使用下方整体胶囊滑块。同类参数沿用相同的读数与重置方式。
- **定位和连续控制**。播放定位需要看清当前位置与拖动目标，按需显示时间预览或可抓取的手柄。音量等连续控制可沿用平台惯用滑块。沿用主题轨道、填充与焦点角色，不为没有默认值的操作添加重置、零点或微刻度。

### 整体胶囊滑块（PrecisionSlider）

精密调节的轨道和填充保持完整的胶囊轮廓，不使用外凸旋钮。Web 可保留原生 `range` 的输入语义并定制可见轨道。

- **视觉尺寸**：外胶囊凹槽高 `--ui-slider-capsule-height`（`12px`）、内边距 `--ui-slider-capsule-padding`（`2px`）、圆角 `--ui-slider-radius`（`9999px`），底色 `--ui-control-track`。
- **填充条与微刻度**：槽内填充高 `--ui-slider-fill-height`（`8px`）、最小可见宽 `--ui-slider-fill-min-width`（`8px`），无外凸圆钮；支持单向（`0 → max`）与有符号双向零点填充（如 `-100 → 0 → +100`）。`--ui-control-detent` 微刻度必须与填充条置于 `padding: var(--ui-slider-capsule-padding)`（`2px`）内层的同一相对坐标系容器内，避免相对外槽定位产生 2px 偏移；当 `|value - defaultValue| < step / 2`（避免小数步长下如 `|0.2 - 0.3| < 0.1` 的 IEEE-754 浮点误判）时隐藏微刻度。
- **排布与重置**：标签与等宽读数分居上方两端，轨道居下，随所属编辑列伸缩。支持双击或点击读数重置为默认值。
- **聚焦**：键盘聚焦时外胶囊呈现 `--ui-control-focus-ring`。

### 滑动分段切换器（CapsuleTabs）

2–5 项局部视图或模式切换优先采用滑动分段切换器。手机一级目的地按 `spec/02-layout.md` §6 导航。

- **轮廓**。图标、文字与图文混排统一为圆角矩形。轨道圆角 `--ui-capsule-switcher-rail-radius` 8px，四周 `--ui-capsule-switcher-padding` 2px。项与选中块同高 `--ui-capsule-switcher-item-height` 24px，圆角 `--ui-capsule-switcher-thumb-radius` 6px。外高 28px，内缩只计一次。组宽见 `spec/02-layout.md` §5。
- **内容**。图标 16px。标签与计数按 §1 共用基线，间隔 4px，计数用 `--ui-text-secondary` 实色并保留 0。未选中项使用 `--ui-text-muted`，选中项使用 `--ui-text-primary`。切换时字号、字重、字距和内容位置保持稳定。
- **选中**。轨道用 `--ui-control-switcher-track`。单个选中块浅色用 `--ui-surface-elevated`，深色用 `--ui-surface-interactive-active`。用 `--ui-control-switcher-outline` 绘制 1px 内轮廓，和两侧背景对比均至少 3:1。轻阴影只作辅助。取消选中横线，键盘焦点独立显示。强制颜色模式使用系统色，关闭阴影后仍能辨认选择。
- **移动**。按项实际位置和宽度移动，使用 `--ui-capsule-switcher-slide-duration` 和 `--ui-motion-easing-standard`。重排后对齐首尾，减少动效时直接定位。

## 8. 常用控件的默认尺寸

下表以逻辑像素计，外高包含内距和边框。标准字级下，高密度工具栏、侧栏工具区和筛选行的分段、搜索、按钮（包括同行主按钮）和图标槽统一为 28，中心线一致。40 高工具行上下各留 6。组内间距 8，组间 16。常规表单和独立按钮保持 32。分段始终按 §7。触屏桌面沿用桌面外观，按 02 §4 单独留出热区。文字放大时先重排，必要时整行同步增高。原生控件保留平台度量，实际热区取平台和 `spec/02-layout.md` §4 的较大值。

| 角色 | 键鼠工作区 | 手机与触控 | 共同规则 |
|---|---|---|---|
| 主按钮、次按钮 | 常规 32，工具行 28 | 独立按钮高 44，栏内可保留紧凑外观 | 左右各 12，图文间距 8，圆角 8。同行等高，主次由颜色区分 |
| 图标动作 | 常规 32 方形，工具行 28 方形，图标 16 | 热区至少 44 方形，手机独立图标 20 | 图标居中，重复行内动作默认透明。不要给每个图标加独立底块 |
| 侧栏导航 | 高频工具行高 32，阅读与写作 40（02 §1），左右各 8 | 抽屉行高至少 44，左右各 16 | 图标、名称、尾部计数对齐，间距 8。选中用浅强调底、强调文字和短线或实心图标。手机底栏另见 02 §6 |
| 菜单 | 单行高 32，左右各 8 | 行高至少 44，左右各 16 | 容器内边距 4，圆角 12。整组共用图标列，名称左对齐、快捷键或勾选靠末端。无图标时整组释放该列 |
| 列表与设置 | 单行 36，双行 56 | 单行 48，双行 64 | 主标题与副文相隔 4，行首和正文对齐。尾部放当前值、开关或下钻指示，避免重复说明 |
| 搜索与单行输入 | 常规高 32、字号 14，工具行高 28、字号 13 | 高 44，字号 16 | 左右各 12，圆角 8。标签独立可见，清除动作只在有内容时出现，错误贴近字段 |
| 对话框 | 短确认宽约 400，内距 24 | 左右至少留 16，内距 16，长任务转整页 | 圆角 12，正文到动作区间距 20，按钮间距 8。文字放不下时纵排，沿用平台确认顺序 |

行高指整行最小占用高度，不是文字行高。输入框、主按钮和菜单在同一产品中按角色复用。按压与焦点见 `spec/03-states-and-copy.md` §1。
