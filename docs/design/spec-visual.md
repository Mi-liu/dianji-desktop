# AI 记事本 · 视觉规格书（v2 / 施工版）

> **归档说明**：本文是更名「典记」前的历史设计规格，仅作设计细节参考；与现行约定冲突之处以 [docs/开发须知.md](../开发须知.md) 第 9 节和当前代码为准。详见 [README.md](README.md)。

> 适用范围：`src/renderer/src/styles/theme.css`、`styles/app.css`、`styles/quick.css` 与 `components/*.vue`、`QuickApp.vue` 的模板/样式层。
> 本文只做视觉定义，**不改变任何功能、交互流程与快捷键**。所有数值可直接落到 CSS；模板改动以"新增 `<Icon>` 组件 + 删除 emoji 文本"为主。
> 基准窗口 1320×860，最小 1000×640；八种主题组合 = 4 主色（blue / teal / amber / rose）× 2 中性色（浅 / 深）。

---

## 1. 设计原则

| # | 原则 | 约束到具体决策 |
|---|---|---|
| P1 | **一个画布，两级表面**：全窗口只有"凹面（侧栏）"与"凸面（阅读/列表）"两种底色，不用线条切分栏位，只在需要"暗示"的地方用 1px 极淡线。 | 左栏 `--bg-sidebar`，中/右栏同为 `--bg-panel`；栏间只保留中↔右一条 `--line`，左↔中靠色阶（无边框）。全应用 1px 实线数量从 ~14 处降到 ≤6 处。 |
| P2 | **文字是第一等公民**：14px/24 的正文与 1.7 行高优先于任何装饰；颜色只用来区分层级中的"第三级"，前两级靠字重与字号。 | 字号阶梯 7 级（§2.5）；列表标题 600、正文 400、辅助 muted；正文对比 17.8:1，正文下不再出现 10.5px 中文。 |
| P3 | **选中态不依赖主色深浅**：选中/开启一律 = 中性灰底 + 主色竖条/图标，`accent-soft` 只作填充不作文字底。 | 解决 amber/rose 选中对比不足：选中底色 `--bg-active` 对四色恒定，主色只以 3px 竖条 + 图标出现（图形对比 ≥3:1）。 |
| P4 | **装饰三种里最多用两种**：圆角、底色、描边/阴影，同一元素只取两样；默认不用阴影。 | 列表行无边框无阴影；卡片 1px `--line-faint` + 无阴影；仅浮层/弹窗用阴影（深色下换成描边）。 |
| P5 | **动效只解释因果，不做表演**：没有 hover 位移、没有 `filter: brightness`、没有渐变发光。 | 只过渡 color / background / border / box-shadow / opacity，120–200ms；`.new-note-btn` 去渐变与 glow。 |

---

## 2. 设计令牌

### 2.1 命名与兼容

新增分层令牌（`--bg-*`），保留旧令牌名并**指向新令牌**（Phase 3 收尾时再删除别名），这样工程师可以逐文件替换而不炸样式：

| 新令牌 | 旧令牌（保留为别名） |
|---|---|
| `--bg-window` | `--bg`、`--window-bg` |
| `--bg-panel` | `--surface`、`--surface-glass`（透明版可留 `rgba(255,255,255,.92)`） |
| `--bg-inset` | `--card` |
| `--bg-hover` | `--card-hover` |
| `--bg-active` | —— 新增 |
| `--bg-raised` | —— 新增 |
| `--line` / `--line-strong` | 不变 |
| `--line-faint` | —— 新增 |
| `--fg-faint` | —— 新增（仅 disabled / 纯装饰） |

**废弃令牌**（保留变量以免疫报错，但新代码不得引用）：`--accent-grad`、`--accent-glow`、`--accent-2`、`--chip`、`--chip-fg`、`--chip-border`、`--shadow-xs/sm/md/lg`（→ `--shadow-1/2/3`）、`--radius-sm/md/lg`（→ `--r-sm/md/lg`）。

### 2.2 中性色

**浅色**

| 令牌 | 值 | 用在哪 | 对比度（对该令牌常用底） |
|---|---|---|---|
| `--bg-window` | `#F6F7F9` | 窗口底、栏间 | —— |
| `--bg-sidebar` | `#F6F7F9` | 左栏（凹面） | —— |
| `--bg-panel` | `#FFFFFF` | 中栏、右栏（凸面） | —— |
| `--bg-inset` | `#F4F6F8` | 输入框、代码块、药丸段控底、嵌入块 | —— |
| `--bg-hover` | `#F3F5F8` | 行/导航 hover | —— |
| `--bg-active` | `#E9EDF2` | 选中行、开关按下态 | —— |
| `--bg-raised` | `#FFFFFF` | 弹层、下拉、悬浮卡 | —— |
| `--fg` | `#16181D` | 标题、正文 | 17.76（on #FFF）／16.57（on 左栏） |
| `--fg-secondary` | `#4A505C` | 次要正文、字段标签 | 8.10（on #FFF）／7.55（on 左栏）／6.89（on #E9EDF2） |
| `--muted` | `#666E7C` | 摘要、时间、计数、占位符 | 5.14（on #FFF）／4.79（on 左栏）／4.74（on inset）／4.37（on 选中底→见规则） |
| `--fg-faint` | `#8F96A3` | 仅 disabled 文本、无意义装饰 | 3.0（不作正文） |
| `--line-faint` | `#EFF0F3` | 内部极淡分割（头部底、dock 上沿） | 1.14 vs #FFF |
| `--line` | `#E3E5EA` | 唯一结构竖线（中↔右）、输入框边 | 1.26 vs #FFF |
| `--line-strong` | `#CFD3DA` | 输入框 hover、次级按钮边 | 1.50 vs #FFF |

> 规则：**`--muted` 不能压在 `--bg-active` 上**（4.37 < 4.5）。选中行内的 meta 文字升用 `--fg-secondary`（6.89:1）。深色同理。

**深色**

| 令牌 | 值 | 对比度 |
|---|---|---|
| `--bg-window` | `#0C0E12` | —— |
| `--bg-sidebar` | `#0C0E12` | —— |
| `--bg-panel` | `#14171C` | —— |
| `--bg-inset` | `#0F1216` | —— |
| `--bg-hover` | `#1C2129` | —— |
| `--bg-active` | `#262C36` | —— |
| `--bg-raised` | `#1A1F26` | —— |
| `--fg` | `#ECEEF2` | 15.46（panel）／16.63（sidebar）／14.26（raised） |
| `--fg-secondary` | `#B4BAC6` | 9.22／9.92／8.50 |
| `--muted` | `#8B93A1` | 5.80／6.24／5.35（raised） |
| `--fg-faint` | `#7A8290` | 4.64（仅 disabled） |
| `--line-faint` | `#232830` | 1.21 |
| `--line` | `#2A303A` | 1.35 |
| `--line-strong` | `#3A414D` | 1.75 |

深色下 `--bg-inset` 比 panel **更暗**（视觉下沉），`--bg-raised` 比 panel **更亮**（视觉浮起）——这是与浅色相反的物理直觉，务必按令牌用，不要写死。

### 2.3 主色（4 套 × 明暗）

**浅色**（文字色用途要求 ≥4.5:1，均已满足）

| 主题 | accent | accent-hover | accent-soft（填充） | accent-ring | accent-fg（填充上的文字） | accent 对比 #FFF |
|---|---|---|---|---|---|---|
| blue | `#2563EB` | `#1D4ED8` | `#EDF2FD` | `rgba(37,99,235,.22)` | `#FFFFFF` | 5.17 |
| teal | `#0F766E` | `#115E59` | `#EAF3F1` | `rgba(15,118,110,.22)` | `#FFFFFF` | 5.47 |
| amber | `#B45309` | `#92400E` | `#F8F0E7` | `rgba(180,83,9,.24)` | `#FFFFFF` | 5.02 |
| rose | `#DC2447` | `#BE123C` | `#FBEAEE` | `rgba(220,36,71,.22)` | `#FFFFFF` | 4.79 |

**深色**（提亮 accent，填充上的文字改用深墨 `#0E1014`）

| 主题 | accent | accent-hover | accent-soft | accent-ring | accent-fg | accent 对比 panel | accent-fg 对比 accent |
|---|---|---|---|---|---|---|---|
| blue | `#60A5FA` | `#86BBFF` | `#1E2A3D` | `rgba(96,165,250,.30)` | `#0E1014` | 7.07 | 7.36 |
| teal | `#2DD4BF` | `#4FDECB` | `#16302F` | `rgba(45,212,191,.30)` | `#0E1014` | 9.65 | 9.09 |
| amber | `#FBBF24` | `#FCD34D` | `#332B18` | `rgba(251,191,36,.30)` | `#0E1014` | 10.76 | 11.05 |
| rose | `#FB7185` | `#FC8E9E` | `#33202A` | `rgba(251,113,133,.30)` | `#0E1014` | 6.67 | 7.19 |

三条硬规则：

1. **dark 下 accent 必须提亮到 6.5:1 以上**（原 teal `#0d9488` 在白底只有 3.94:1，属既有缺陷，本次统一改为 `#0F766E`）；浅色下 accent 文字一律 ≥4.5:1。
2. `accent-fg` 浅色恒为白、**深色恒为深墨**，禁止在深色里用白字压亮色按钮。
3. `--accent-soft` 只作背景填充。**任何 accent 文字不得压在 accent-soft 上**（rose 组合只有 4.16:1）。需要"浅底强调"时用 `--bg-active` + `--fg`。
4. rose 主色由 `#E11D48` 微调为 `#DC2447`（对比 4.70 → 4.79）。`SettingsPane.vue` 里 `themes[]` 的 `color` 常量需同步改成新值，否则色块与主题不一致；blue/teal/amber 三色不变。

### 2.4 语义色

| 语义 | 浅色 text | 浅色 soft（底） | 浅色 line | text on soft | 深色 text | 深色 soft | 深色 line | text on soft |
|---|---|---|---|---|---|---|---|---|
| warn | `#B45309` | `#FBF3E8` | `#EBD4B7` | `#8A3F06`（6.83） | `#FBBF24` | `#2E291B` | `#4A3D22` | 8.68 |
| danger | `#DC2626` | `#FDEDED` | `#F3C9C9` | `#A31616`（6.90） | `#F87171` | `#2E1F21` | `#4A2A2D` | 8.29 |
| ok | `#047857` | `#E9F7F1` | `#BFE3D6` | `#065F46`（6.97） | `#34D399` | `#1B2B27` | `#2A463D` | 7.68 |
| info | `#2563EB` | `#EBF1FD` | `#C9D8F7` | `#1D4ED8`（6.70） | `#60A5FA` | `#1C2431` | `#2C3B52` | 6.14 |

徽标（badge）文字用"text on soft"列，不用主 text 列（`#B45309` on `#FBF3E8` 只有 4.56，贴线）。

### 2.5 字体与字阶

**字族**（纯系统字体，无外链）：

```css
--font-ui: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC',
  'Microsoft YaHei UI', 'Microsoft YaHei', 'Source Han Sans SC', 'Noto Sans CJK SC', sans-serif;
--font-mono: 'Cascadia Mono', Consolas, 'SF Mono', 'JetBrains Mono', monospace;
```

Latin 走系统字体，中文固定 PingFang SC → Microsoft YaHei UI，避免中英字号不匹配。正文 `font-synthesis: none`、`text-rendering: optimizeLegibility`、`-webkit-font-smoothing: antialiased` 保留。

**字阶（8 级 + 1 个仅限拉丁/数字的补充级）**

| 级 | size / line-height | 字重 | letter-spacing | 使用场景 |
|---|---|---|---|---|
| display | 22 / 30 | 700 | -0.02em | 详情页笔记标题（`.detail-title`） |
| title | 17 / 26 | 600 | -0.01em | 右栏面板标题（`.pane-head h2`）、md 正文 h2 |
| subtitle | 14.5 / 22 | 600 | 0 | 设置分组标题 `h3`、md 正文 h3、状态页分组头 |
| body | 14 / 24 | 400 | 0 | **阅读正文**（`.md-body`、`.note-body`）、详情摘要 |
| input | 15 / 26 | 400 | 0 | 速记/浮窗输入区、编辑弹窗正文（写作舒适度优先，比正文大一级） |
| ui | 13 / 20 | 400 / 500 / 600 | 0 | 列表标题（600）、按钮（500/600）、导航项（400/500）、表单输入 |
| small | 12 / 18 | 400 | 0 | 列表摘要（clamp 2）、字段说明 `.note`、面包屑 |
| micro | 11.5 / 16 | 500 | 0.01em | meta、计数、badge、章节标签、`.hint` |
| micro-2 | 10.5 / 14 | 500 | 0.02em | **仅拉丁/数字**：`kbd`、快捷键角标、`Ctrl+N`。中文禁用 |

补充规则：

- 中文正文行高 1.7；13px 及以下行高 1.55；标题 1.4–1.45。
- 大标题不用 800，最高 700；正文不用 300/350。
- **`font-variant-numeric: tabular-nums`** 用于：左栏计数 `.n`、列表时间、详情 meta、字数、badge 分数、`kbd`、设置页端口号/超时数值。
- 中文永远不加 `text-transform: uppercase`、不加字间距 >0.02em。
- 混合排版：正文中的英文/数字按同一字族渲染，不单独换字体；代码块用 `--font-mono` 12.5/20。

### 2.6 间距

4px 基准 + 2px 半档：

| 名 | 值 | 典型用途 |
|---|---|---|
| s-0.5 | 2px | 图标与 badge 内补、行内元素贴边 |
| s-1 | 4px | 图标与文字微距、badge 间距 |
| s-1.5 | 6px | 列表 meta 元素间距、chip 间距 |
| s-2 | 8px | 按钮组 gap、图标+文字默认 gap、行内块间距 |
| s-2.5 | 10px | 列表行上下内边距、左栏 section 间距 |
| s-3 | 12px | 面板顶部内边距、卡片内边距、行左右内边距 |
| s-4 | 16px | 面板左右内边距（窄）、字段间距、弹窗内边距 |
| s-5 | 20px | 阅读区上内边距、分组间距 |
| s-6 | 24px | 段落组间距、设置分组间 |
| s-7 | 28px | 状态页区块间 |
| s-8 | 32px | 阅读区下留白最小 |
| s-10 | 40px | 右栏左右安全边 |

**容器规格（照此写死）**

| 容器 | padding | 内部 gap | 其它 |
|---|---|---|---|
| `.col-left` | `12px 12px 10px` | 10px | 无 border-right |
| 左栏 section | `0` | 2px | section 之间 10px |
| 左栏行（nav/cat） | `0 10px` | 8px（图标↔文字） | 高度见 §4.2 |
| `.mid-top` | `12px 12px 10px` | 10px | 底边 `--line-faint` |
| `.mid-scroll` | `6px 8px 20px` | 1px（行间） | —— |
| 列表行 `.note-card` | `10px 10px 10px 12px` | 3px / 5px | 标题→摘要 3px，摘要→meta 5px |
| `.detail-head` | `16px 40px 10px` | 6px | 内容列 `max-width:560px` 居中 |
| `.detail-scroll` | `20px 40px 40px` | —— | 内容列 `max-width:560px`；`--measure-read` |
| `.append-dock` | `10px 40px 14px` | 8px | 上沿 `--line-faint` |
| 表单页 `.pane-scroll` | `24px 40px 32px` | —— | 内容列 `max-width:640px`；`--measure-form` |
| `.composer-card` | `16px` | 12px | —— |
| `.keys-pop` | `10px 12px` | 6px | —— |
| 编辑弹窗 | 头 `18px 24px 12px`／体 `4px 24px`／脚 `12px 24px 18px` | 16px | —— |
| QuickApp 面板 | `12px 14px 12px` | 8px | —— |

行宽：`--measure-read: 560px`（14px 中文 ≈ 40 字/行），`--measure-form: 640px`。

### 2.7 圆角

| 令牌 | 值 | 用途 |
|---|---|---|
| `--r-xs` | 4px | `kbd`、行内 code、badge、segmented 内部按钮 |
| `--r-sm` | 6px | 小按钮(24–28)、chip、导航行、列表行、icon-btn |
| `--r-md` | 8px | 标准按钮(32–36)、输入框、卡片、代码块 |
| `--r-lg` | 10px | 大卡片、吸附浮层 |
| `--r-xl` | 12px | 弹窗、QuickApp 面板、composer-card |
| `--r-pill` | 999px | 状态点、计数药丸、开关 |

规则：**圆角与尺寸成对**——高 24–28 用 6，高 32–36 用 8，面板级用 10–12；不出现 14px 以上的容器圆角（原 14 的 dialog/composer 收敛到 12）。

### 2.8 阴影与描边

| 令牌 | 浅色 | 深色 |
|---|---|---|
| `--shadow-1` | `0 1px 2px rgba(12,15,22,.06)` | `0 0 0 1px rgba(255,255,255,.06)` |
| `--shadow-2` | `0 6px 16px -4px rgba(12,15,22,.12), 0 2px 4px rgba(12,15,22,.06)` | `0 0 0 1px rgba(255,255,255,.07), 0 10px 26px rgba(0,0,0,.55)` |
| `--shadow-3` | `0 24px 48px -12px rgba(12,15,22,.22), 0 4px 12px rgba(12,15,22,.08)` | `0 0 0 1px rgba(255,255,255,.08), 0 28px 56px rgba(0,0,0,.65)` |

**何时不用阴影（默认）**：左/中/右栏、列表行、导航项、输入框、按钮（主按钮也不用）。只用阴影的三处：`.keys-pop`（2）、编辑弹窗（3）、QuickApp 面板（3）。深色下阴影不可见 → 一律靠 1px `rgba(255,255,255,.06~.08)` 描边 + 更重的黑色投影。

**焦点环**：`outline: 2px solid var(--accent); outline-offset: 2px`；行内元素（列表行、tab）用 `outline-offset: -2px` 防止被容器裁切；输入类用 `border-color: var(--accent)` + `box-shadow: 0 0 0 3px var(--accent-ring)`。焦点环只在 `:focus-visible` 生效，鼠标点击不显示。

### 2.9 动效

| 令牌 | 值 | 用途 |
|---|---|---|
| `--dur-1` | 120ms | 颜色、透明度（hover 文字变色） |
| `--dur-2` | 160ms | 背景、边框、阴影（hover 整行） |
| `--dur-3` | 200ms | 弹层出现、面板切换、caret 旋转（caret 用 140ms） |
| `--ease-out` | `cubic-bezier(.2,0,0,1)` | 全部 |

可过渡属性白名单：`color`、`background-color`、`border-color`、`box-shadow`、`opacity`、`transform`（仅 caret rotate / 弹层 scale(.98)→1）。禁止 `transition: all`、禁止 `filter: brightness()`、禁止 hover 位移与放大。`@media (prefers-reduced-motion: reduce)` 下时长归 0。

### 2.10 层级 z-index

| 层 | 值 | 元素 |
|---|---|---|
| base | 0 | 三栏内容 |
| accent-bar | 1 | 选中行左侧竖条（`::before`） |
| sticky | 10 | `.list-scope` 粘性范围条、列表分组头 |
| pop | 20 | `.keys-pop`、下拉、tooltip 自绘 |
| head | 30 | 中栏头部（若后续做吸顶） |
| mask | 2000 | Element Plus overlay（默认值，勿改） |
| dialog | 2001 | `.el-dialog`（默认） |
| toast | 3000 | `ElMessage`（默认） |
| tooltip | 4000 | `.el-tooltip`（默认） |

### 2.11 令牌总表（可直接抄）

```css
:root {
  /* 表面 */
  --bg-window:#F6F7F9; --bg-sidebar:#F6F7F9; --bg-panel:#FFFFFF;
  --bg-inset:#F4F6F8; --bg-hover:#F3F5F8; --bg-active:#E9EDF2; --bg-raised:#FFFFFF;
  /* 文字 */
  --fg:#16181D; --fg-secondary:#4A505C; --muted:#666E7C; --fg-faint:#8F96A3;
  /* 线 */
  --line-faint:#EFF0F3; --line:#E3E5EA; --line-strong:#CFD3DA;
  /* 语义 */
  --warn:#B45309; --warn-text:#8A3F06; --warn-soft:#FBF3E8; --warn-line:#EBD4B7;
  --danger:#DC2626; --danger-text:#A31616; --danger-soft:#FDEDED; --danger-line:#F3C9C9;
  --ok:#047857; --ok-text:#065F46; --ok-soft:#E9F7F1; --ok-line:#BFE3D6;
  --info:#2563EB; --info-text:#1D4ED8; --info-soft:#EBF1FD; --info-line:#C9D8F7;
  /* 尺度 */
  --r-xs:4px; --r-sm:6px; --r-md:8px; --r-lg:10px; --r-xl:12px; --r-pill:999px;
  --shadow-1:0 1px 2px rgba(12,15,22,.06);
  --shadow-2:0 6px 16px -4px rgba(12,15,22,.12), 0 2px 4px rgba(12,15,22,.06);
  --shadow-3:0 24px 48px -12px rgba(12,15,22,.22), 0 4px 12px rgba(12,15,22,.08);
  --dur-1:120ms; --dur-2:160ms; --dur-3:200ms; --ease-out:cubic-bezier(.2,0,0,1);
  --measure-read:560px; --measure-form:640px;
  --font-ui: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC',
    'Microsoft YaHei UI', 'Microsoft YaHei', 'Source Han Sans SC', 'Noto Sans CJK SC', sans-serif;
  --font-mono:'Cascadia Mono', Consolas, 'SF Mono', 'JetBrains Mono', monospace;
  /* 兼容别名（Phase 3 末删除） */
  --bg:var(--bg-window); --window-bg:var(--bg-window); --surface:var(--bg-panel);
  --card:var(--bg-inset); --card-hover:var(--bg-hover);
  --radius-sm:var(--r-md); --radius-md:var(--r-lg); --radius-lg:var(--r-xl);
  --shadow-xs:var(--shadow-1); --shadow-sm:var(--shadow-2); --shadow-md:var(--shadow-2); --shadow-lg:var(--shadow-3);
}
html.dark {
  --bg-window:#0C0E12; --bg-sidebar:#0C0E12; --bg-panel:#14171C;
  --bg-inset:#0F1216; --bg-hover:#1C2129; --bg-active:#262C36; --bg-raised:#1A1F26;
  --fg:#ECEEF2; --fg-secondary:#B4BAC6; --muted:#8B93A1; --fg-faint:#7A8290;
  --line-faint:#232830; --line:#2A303A; --line-strong:#3A414D;
  --warn:#FBBF24; --warn-text:#FBBF24; --warn-soft:#2E291B; --warn-line:#4A3D22;
  --danger:#F87171; --danger-text:#F87171; --danger-soft:#2E1F21; --danger-line:#4A2A2D;
  --ok:#34D399; --ok-text:#34D399; --ok-soft:#1B2B27; --ok-line:#2A463D;
  --info:#60A5FA; --info-text:#60A5FA; --info-soft:#1C2431; --info-line:#2C3B52;
  --shadow-1:0 0 0 1px rgba(255,255,255,.06);
  --shadow-2:0 0 0 1px rgba(255,255,255,.07), 0 10px 26px rgba(0,0,0,.55);
  --shadow-3:0 0 0 1px rgba(255,255,255,.08), 0 28px 56px rgba(0,0,0,.65);
  --el-border-radius-base:8px; --el-font-size-base:13px;
}
```

Element Plus 映射保持不变，只把圆角与字号收紧：

```css
:root{
  --el-color-primary: var(--accent);
  --el-color-primary-light-3: color-mix(in srgb, var(--accent) 70%, var(--bg-panel));
  --el-color-primary-light-5: color-mix(in srgb, var(--accent) 50%, var(--bg-panel));
  --el-color-primary-light-7: color-mix(in srgb, var(--accent) 30%, var(--bg-panel));
  --el-color-primary-light-8: color-mix(in srgb, var(--accent) 20%, var(--bg-panel));
  --el-color-primary-light-9: color-mix(in srgb, var(--accent) 10%, var(--bg-panel));
  --el-color-primary-dark-2: var(--accent-hover);
  --el-border-radius-base:8px; --el-border-radius-small:6px; --el-font-size-base:13px;
  --el-box-shadow-light: var(--shadow-2);
}
```

---

## 3. 图标规范

### 3.1 规格

- **统一 16px 线性图标**，`fill="none"`，`stroke="currentColor"`，`stroke-width` 在 **24 格画布**上取 `2.4`（等效视觉 1.6px：`stroke_user = 1.6 × 24 / 16`），`stroke-linecap/linejoin="round"`。
- 大图标（空态）用 `20px`，等效 stroke `1.9`。
- 颜色：默认 `--muted`；带动词的按钮内 `--fg-secondary`；hover `--fg`；选中/激活 `--accent`；危险操作 hover `--danger`。
- **禁止**：emoji、彩色多色图标、2px 以上描边、填充式图标（除状态点圆点）、20px 与 16px 混用在同一行。
- 组件建议：新建 `components/Icon.vue`，props `name: string`、`size?: number = 16`，内部按 name 走 `path` 映射表，统一 `viewBox="0 0 24 24"`、`:stroke-width="1.6 * 24 / size"`。

### 3.2 图标清单

| name | 语义 | 用在哪 | 尺寸 |
|---|---|---|---|
| `square-pen` | 新建/编辑 | 左栏新建速记、详情"编辑"、编辑弹窗 | 16 |
| `files` | 全部笔记 | 左栏系统导航第 1 项 | 16 |
| `clock` | 待归类/异常 | 左栏系统导航第 2 项、状态页 | 16 |
| `folder` | 分类 | 分类树节点前缀（可选，仅顶级） | 16 |
| `chevron-right` | 折叠/展开 | 分类树 caret（旋转 90°） | 16 |
| `chevron-down` | 展开的父级 | 分类树 caret 展开态 | 16 |
| `search` | 搜索 | 中栏搜索框左 | 16 |
| `type` | 字面搜索 | 搜索模式段控 | 16 |
| `sparkles` | AI | 搜索 AI 模式、速记主按钮、AI 状态 | 16 |
| `mic` | 语音 | 搜索段控、速记页、详情 dock、浮窗（未启用 = 40% 透明度 + disabled） | 16 |
| `keyboard` | 键盘说明 | 中栏工具栏 | 16 |
| `list-tree` | 分类树视图 | 中栏工具栏 | 16 |
| `square-check` | 批量 | 中栏工具栏、批量条 | 16 |
| `settings` | 设置 | 左栏 AI 状态行尾部、导航 | 16 |
| `download` | 导出 | 左栏底部导出 | 16 |
| `x` | 清除/关闭 | 搜索清除、范围条清除、chips 删除 | 16 / 12 |
| `arrow-up` | 回到顶部 | 列表浮动按钮 | 16 |
| `refresh-cw` | 重新分类 | 详情头部、状态页 | 16 |
| `copy` | 复制 | 详情头部 | 16 |
| `trash` | 删除 | 详情头部、批量、状态页 | 16 |
| `plus` | 追加/新增 | 详情 dock 追加、分类 pills 添加 | 16 |
| `check` | 确认 | 主题色块选中、复选态 | 16 / 12 |
| `alert-triangle` | 错误/待处理 | 错误空态、失败 badge 前缀（可选） | 20 / 16 |
| `check-circle` | 完成 | 成功空态 | 20 |
| `info` | 提示 | 说明性提示（可选） | 16 |
| `loader` | 加载 | 按钮 loading、列表加载（`animation: spin 1s linear infinite`） | 16 |
| `file-text` | 空笔记 | 列表空态 | 20 |
| `inbox` | 无待归类 | 状态页空态 | 20 |
| `eye` | 预览 | MarkdownEditor 分段（若需自绘） | 16 |
| `columns` | 分屏 | MarkdownEditor 分段 | 16 |
| `external-link` | 外链 | 正文链接 hover 尾标（可选） | 12 |
| `tag` | 标签 | 设置分类 pills（可选） | 16 |

### 3.3 关键图标路径（24 格，lucide 兼容）

**search**
```html
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
     stroke-linecap="round" stroke-linejoin="round">
  <circle cx="11" cy="11" r="7" />
  <path d="M20.5 20.5 16.2 16.2" />
</svg>
```

**sparkles**
```html
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
     stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 3.2l1.7 5.1 5.1 1.7-5.1 1.7L12 16.8l-1.7-5.1L5.2 10l5.1-1.7Z" />
  <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z" />
</svg>
```

**folder**
```html
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
     stroke-linecap="round" stroke-linejoin="round">
  <path d="M4 20h16a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-7.2l-2-2.2H4a1 1 0 0 0-1 1V19a1 1 0 0 0 1 1Z" />
</svg>
```

### 3.4 图标与文字的间距

| 场景 | 图标 | 间距 | 外层内边距 |
|---|---|---|---|
| 左栏导航行 | 16 | 8 | `0 10px`，行高 32 |
| 中栏工具栏 icon-btn | 16 | —— | 24×24，radius 6 |
| 主按钮（带文字） | 16 | 8 | `0 16px`，高 36 |
| 次按钮（带文字） | 16 | 6 | `0 14px`，高 36 |
| 小按钮（带文字） | 16 | 6 | `0 12px`，高 32 |
| 详情头部 icon-btn | 16 | —— | 28×28，radius 6，组内 gap 2 |
| 列表 meta 内小图标 | 16 | 4 | 仅必要时用（分类/标签默认纯文字） |
| 徽标内图标 | 12 | 4 | badge 高 18 |

对齐：`display:inline-flex; align-items:center;`，图标 `flex:none`，文字 `min-width:0` + 省略号。图标盒统一 `width:16px;height:16px;display:block`，**不用 padding 撑尺寸**，避免基线漂移。

---

## 4. 逐屏视觉规格

### 4.0 全局骨架

| 项 | 值 |
|---|---|
| `.workspace` | `grid-template-columns: 236px 336px minmax(0,1fr)`，`height:100vh`，无 gap |
| 左栏 `.col-left` | `background:var(--bg-sidebar)`，**无 border-right**；`padding:12px 12px 10px` |
| 中栏 `.col-mid` | `background:var(--bg-panel)`，`border-right:1px solid var(--line)`（全应用唯一结构竖线） |
| 右栏 `.col-right` | `background:var(--bg-panel)`，无边框 |
| 视口 body | `background:var(--bg-window)` |

**宽度适配**

| 窗口宽 | 左 / 中 / 右 | 说明 |
|---|---|---|
| ≥1180 | 236 / 336 / 1fr | 右栏 ≥608 → 阅读列 560 居中 |
| 1100–1179 | 236 / 320 / 1fr | 列表行不变，摘要仍 2 行 |
| <1100 | 0 / 320 / 1fr | 沿用现有 `@media (max-width:1100px)` 隐藏左栏；`grid-template-columns: 0 320px 1fr` |
| 阅读列 | `max-width: var(--measure-read)`，`margin:0 auto` | 1000px 宽时右栏 444 → 内容 364（左右 padding 收紧到 24） |

`@media (max-width:1160px)` 下 `.detail-head/.detail-scroll/.append-dock/.pane-scroll` 左右 padding 由 40 → 24。

### 4.1 左栏（236px）

结构：`新建按钮` → `可滚动区（系统导航 / 分类目录）` → `底部（AI 状态 / 导出）`。

| 元素 | 规格 |
|---|---|
| `.new-note-btn` | 高 36，radius 8，`background:var(--accent)`（**去渐变、去 glow 阴影**），文字 13/600 `--accent-fg`，图标 `square-pen` 16，gap 8，`padding:0 12px`；右侧 `kbd` 10.5/14，`background:color-mix(in srgb, var(--accent-fg) 16%, transparent)`，无边框，`padding:0 5px`，radius 4 |
| 按钮态 | hover `--accent-hover`；active 不位移（去掉 `translateY`）；focus-visible 2px 环 |
| `.left-scroll` | `flex:1; overflow-y:auto;` section 间距 10，`padding-right:2px` |
| `.nav-group-head` | 11.5/16 500 `--muted`，`padding:6px 10px 2px`，`letter-spacing:.02em`，**去掉 uppercase**；右侧"编辑"等操作按钮 24px（若有） |
| `.sys-nav-item` | 高 32，radius 6，`padding:0 10px`，13/500 `--fg-secondary`，图标 16 `--muted` + gap 8，右侧计数 11.5 tabular `--muted` |
| 　hover | `background:var(--bg-hover)`，文字 `--fg` |
| 　选中 | `background:var(--bg-active)`，文字 `--fg` 600，图标 `--accent`，`::before` 2px×16px `--accent` 竖条（left 0，垂直居中，radius 1） |
| `.cat-item` | 高 28，radius 6，`padding-left: calc(10px + depth * 12px)`，13/400 `--fg-secondary`；caret 16 盒（`chevron-right`，展开旋转 90°，140ms）；计数 11.5 |
| 　选中 | 同 `.sys-nav-item.selected`（中性底 + 竖条），竖条贴 item 左缘 |
| 未分类/空提示 | 12/18 `--muted`，`padding:4px 10px` |
| `.left-foot` | `border-top:1px solid var(--line-faint)`，`padding-top:10px`，gap 6 |
| `.ai-status-dot` | 高 30，radius 6，`padding:0 8px`，12/18 `--muted`；状态点 6px（ok=`--ok` / 未配置=`--warn`）；尾部 `settings` 图标 16，`opacity:.55`，hover 1 |
| `.foot-btn` | 高 30，radius 6，`1px solid var(--line)` 边框保留（这是唯一带边框的次级按钮，用于区分"系统操作"），12/18 `--fg-secondary`，图标 16 + gap 6；hover：`--bg-hover` + `--line-strong` |

分组分隔：**只用间距**（section 间 10px），不再加横线；唯一横线是 `.left-foot` 上沿。

### 4.2 中栏头部（336px，总高 92px）

三段式：搜索行（36）→ 模式行（24）→ 头部下沿。默认高度 `12 + 36 + 10 + 24 + 10 = 92`（原约 116）。

| 元素 | 规格 |
|---|---|
| `.mid-top` | `padding:12px 12px 10px`，gap 10，`background:var(--bg-panel)`，`border-bottom:1px solid var(--line-faint)`，`position:relative`（供 keys-pop 定位） |
| `.search-box` | 高 36，radius 8，`background:var(--bg-inset)`，`border:1px solid transparent`，`padding:0 8px 0 10px`，gap 8；图标 `search` 16 `--muted`；input 13/20，`padding:0`，placeholder `--muted`；清除按钮 `.q-clear` 20×20 radius 4，图标 `x` 14 |
| 　focus-within | `background:var(--bg-panel)`；`border-color:var(--accent)`；`box-shadow:0 0 0 3px var(--accent-ring)` |
| 第二行 `.mid-sub` | 高 24，`display:flex; align-items:center; justify-content:space-between; gap:8px`；左=分段控，右=图标组 |
| 分段控 `.seg`（AI / 字面 / 语音） | 容器高 24，`padding:2px`，radius 6，`background:var(--bg-inset)`，gap 2；按钮高 20，`padding:0 8px`，radius 4，11.5/600 `--muted`，图标 16 + gap 4；**选中**：`background:var(--bg-panel)`，`color:var(--fg)`，`box-shadow:var(--shadow-1)`（中性"白药丸"，四色安全）；hover 未选中：`color:--fg-secondary`；语音未启用：`opacity:.4; cursor:not-allowed` |
| 工具栏图标组 | 3 个 `.tool-btn` 24×24，radius 6，图标 16 `--muted`；hover `--bg-hover` + `--fg`；开启态 `--bg-active` + `--fg` + 图标 `--accent`；`title` 必填 |
| 搜索提示条 `.search-hint-bar` | 高 28，radius 6，`background:var(--info-soft)`，`border:1px solid var(--info-line)`，文字 11.5/16 `--info-text`，`padding:0 6px 0 10px`；错误态切 danger 三件套；右侧 `x` 16 |
| 批量条 `.merge-bar` | 高 32，radius 6，`background:var(--bg-active)`（**不用 accent-soft**），文字 11.5 `--fg-secondary`，右侧 3 个 24px 文字按钮；出现时头部总高 +42 |
| 范围条 `.list-scope` | 移到列表顶部：高 28 sticky `top:0`，`background:var(--bg-panel)`，`border-bottom:1px solid var(--line-faint)`，`padding:0 12px`，11.5/16 `--muted`，右侧 `x` 20；`z-index:10`。仅在"有分类/标签/搜索"时渲染 |
| `.keys-pop` | 锚定 `.mid-top`：`position:absolute; right:12px; top:calc(100% + 6px)`，`z-index:20`，radius 8，`background:var(--bg-raised)`，`border:1px solid var(--line)`，`box-shadow:var(--shadow-2)`，`padding:10px 12px`，gap 6，12/18 `--fg-secondary`；`kbd` 用令牌（见 §5） |

> 关键减法：搜索框内**不再嵌任何按钮**；"AI / 字面 / 语音"降级为第二行左侧的分段控（原 `.search-modes` 整体搬出搜索框）；"键盘 / 分类树 / 批量"由胶囊文字按钮变为 24px 图标按钮（tooltip 保留原 title 文案）。

### 4.3 列表行 `.note-card`（去掉"卡片"）

| 项 | 值 |
|---|---|
| 布局 | `display:flex; gap:8px;`，`padding:10px 10px 10px 12px`，`min-height:96px`，`margin:0 0 1px`，`border-radius:8px` |
| 表面 | `background:transparent`；**无 border、无 box-shadow** |
| hover | `background:var(--bg-hover)` |
| 选中 | `background:var(--bg-active)` + `::before` 3px `--accent` 竖条（left 0，top 8 / bottom 8，radius 2）；标题仍 600 `--fg`；meta 由 `--muted` 升 `--fg-secondary` |
| focus-visible | `outline:2px solid var(--accent); outline-offset:-2px`（行本身不 `tabindex`，键盘选中由 `active` 态表达） |
| 标题 `.title` | 13/18 600 `--fg`，单行省略；badge gap 6 |
| 摘要 `.excerpt` | 12/17 `--muted`，`-webkit-line-clamp:2`，`margin-top:3px` |
| meta `.meta` | 11.5/16 `--muted`，`margin-top:5px`，gap 6；时间 `margin-left:auto` + `tabular-nums` |
| 分类 `.cat` | **去掉底色**：11.5/16 500 `--accent`，`max-width:120px` 省略 |
| 标签 `.mini-tag` | **去掉边框**：11.5/16 400 `--muted`，`#tag` 原样输出 |
| badge | 高 18，`padding:0 5px`，radius 4，11/16 600，`1px solid transparent`；warn/err/ok 用 §2.4 的 text-on-soft 组合；`score` 用 `--bg-active` + `--fg-secondary` |
| 复选框 `.check` | 14×14，`accent-color:var(--accent)`，`margin-top:2px` |
| 分组头 `.list-group-head` | 11.5/16 600 `--muted`，`padding:14px 12px 4px`；**删除右侧 `.bar` 横线**，靠间距分隔；左侧缩进 `calc(12px + depth*12px)` |
| 空态 `.empty` | 垂直居中，`padding:48px 24px`，图标 20 `--muted` 放进 40×40 `--bg-inset` 圆内（radius 999），标题 12.5/18 `--fg-secondary`，说明 12/18 `--muted` |
| 加载 | 3 行骨架：高 96，radius 8，`background:var(--bg-inset)`，`animation: pulse 1.4s ease-in-out infinite`（opacity .55→.95）；文案"正在读取笔记…"可保留在骨架上方的 12/18 muted |
| 回顶 `.to-top` | 28×28 圆形，`background:var(--bg-raised)`，`border:1px solid var(--line)`，`box-shadow:var(--shadow-2)`，图标 `arrow-up` 16 |

### 4.4 详情页（右栏）

| 区域 | 规格 |
|---|---|
| 头部 `.detail-head` | `padding:16px 40px 10px`，gap 6，`background:var(--bg-panel)`，**无 border-bottom**；内部 `max-width:var(--measure-read); margin:0 auto` |
| 顶部条 | 高 28：面包屑 12/18 `--muted`（链接 `--accent` 500，分隔 `/` `opacity:.4`）；右侧 `.detail-actions` = 4 个 icon-btn 28×28（edit / refresh-cw / copy / trash），gap 2，删除与前三个间隔 8，hover 分别 `--bg-hover` / 删除 hover `--danger-soft` + `--danger` |
| 标题 | 22/30 700 `--fg`，`letter-spacing:-0.02em`，`margin:6px 0 8px`，可换行 |
| meta 行 | 11.5/18 `--muted`，gap 8，用 `·` 分隔；badge 同列表；标签**改为纯文本** `#tag`（11.5/18 `--muted`），去掉 el-tag 药丸 |
| 正文区 `.detail-scroll` | `padding:20px 40px 40px`，`max-width:var(--measure-read); margin:0 auto` |
| 摘要块 `.summary-box` | `background:var(--bg-inset)`，`border-left:3px solid var(--accent)`（**去掉整圈 accent 边框**），radius 0 6 6 0，`padding:10px 12px`，13/20 `--fg-secondary`；标题 `<b>` 11.5/16 600 `--muted` |
| 正文 | `.note-body` 14/24 `--fg`；段落 `margin:0 0 12px` |
| append dock | `padding:10px 40px 14px`，`border-top:1px solid var(--line-faint)`，`background:var(--bg-panel)`，gap 8；textarea 高 38、radius 8、`background:var(--bg-inset)`、无边框、13/20、`padding:8px 10px`，focus → `--bg-panel` + accent 环；语音 icon-btn 36；"追加记录" 主按钮高 36 / `padding:0 14px` |

**Markdown 正文（`.md-body`）排版**

| 元素 | 规格 |
|---|---|
| p | `margin:0 0 12px`，14/24 |
| h1 | 22/32 700，`margin:26px 0 10px`，`border-bottom:1px solid var(--line)`，`padding-bottom:8px` |
| h2 | 17/26 600，`margin:22px 0 8px` |
| h3 | 14.5/22 600，`margin:18px 0 6px` |
| h4–h6 | 14/22 600，`margin:16px 0 6px`，`--fg-secondary` |
| strong | 600 `--fg`；em `--fg-secondary` |
| ul/ol | `padding-left:22px`，`margin:0 0 12px`；li `margin:4px 0` |
| blockquote | `background:var(--bg-inset)`，`border-left:3px solid var(--line-strong)`，radius `0 6px 6px 0`，`padding:8px 12px`，`--fg-secondary`，14/24 |
| code | `--font-mono` 12.5/20，`background:var(--bg-inset)`，`border:1px solid var(--line-faint)`，radius 4，`padding:1px 5px` |
| pre | `background:var(--bg-inset)`，`border:1px solid var(--line-faint)`，radius 8，`padding:12px 14px`，`margin:12px 0`；内部 code 12.5/20 `--fg-secondary`，无边框无底色 |
| table | 12.5/20，`border-collapse:collapse`；th `background:var(--bg-inset)` 600；td/th `border:1px solid var(--line)`，`padding:6px 10px` |
| hr | `1px solid var(--line)`，`margin:20px 0` |
| a | `--accent`，无下划线，`text-underline-offset:3px`，hover 加下划线 |

### 4.5 速记页（右栏 compose）

| 区域 | 规格 |
|---|---|
| `.pane-scroll` | `padding:24px 40px 32px`；`.composer-wrap` `max-width:640px; margin:0 auto` |
| `.pane-head` | 高约 28，`margin-bottom:16px`；h2 17/26 600；右侧分段控（快速记录 / Markdown）高 28，容器 radius 6 `--bg-inset`，按钮高 24 `padding:0 10px` 12/600 |
| `.composer-card` | `background:var(--bg-panel)`，`border:1px solid var(--line-faint)`，radius 12，`padding:16px`，gap 12，**无阴影** |
| 输入区 | 15/26 `--fg`，`min-height:220px`，placeholder `--muted`，无边框无底色（卡片即容器） |
| 操作行 | gap 8，`flex-wrap:wrap`；**主操作**"AI 分析并保存"：高 36，`padding:0 16px`，13/600，`sparkles` 16 + gap 8，`--accent` 填充；"直接存"：高 36，`padding:0 14px`，透明底 + `1px solid var(--line)`，hover `--bg-hover`；语音：icon-btn 36（未启用 40% opacity）；`el-checkbox` 12/18 `--muted` |
| 提示文案 | **4 行合并为 2 行**：①`Enter 保存 · Ctrl+Enter 换行`（当前模式相关）②`先秒存，AI 在后台生成标题 / 分类 / 标签，完成后自动刷新`；语音说明并入 ②末尾用 `·` 连接（未启用时才出现）。11.5/17 `--muted`，`max-width:56ch` |
| 主次关系 | 提示文案最弱（`--muted` + 11.5），主按钮唯一实色，其余全部描边/幽灵；禁止再出现第二个实色按钮 |

### 4.6 归类状态页

| 区域 | 规格 |
|---|---|
| 容器 | `padding:24px 40px 32px`，内容 `max-width:640px` 居中 |
| 头部 | 同 §4.5；右侧"一键重试全部"= 次按钮（描边）高 32，`refresh-cw` 16 |
| 说明 | 12/19 `--muted`，`max-width:60ch`，`margin:0 0 20px` |
| 分组头 `.status-head` | 14.5/22 600 `--fg`，`margin:24px 0 10px`；计数用 11.5 药丸（`--bg-inset`，`padding:1px 7px`，radius 999） |
| 列表项 | 复用列表行样式，`min-height:64px`，`padding:10px 12px`；右侧操作 24px 文字按钮（`--fg-secondary`，hover `--fg`），失败项"删除"用 `--danger` |
| 空态 | 图标 20（`check-circle` / `inbox`）+ 12.5/18 `--muted`，`padding:28px 0`，居中 |

### 4.7 设置页

| 区域 | 规格 |
|---|---|
| 容器 | `padding:24px 40px 32px`，内容 `max-width:640px` 居中 |
| 头部 | h2 17/26 600 + 右侧"保存设置"主按钮高 32 |
| `.field` | `margin-bottom:18px`，gap 6；`label` 12.5/18 600 `--fg-secondary`；`.note` 12/18 `--muted` |
| `.settings-section` | **去掉 `border-top`**，改 `margin-top:28px`（首组 `12px`）；`h3` 14.5/22 600 `margin:0 0 12px` |
| `.theme-swatch` | 高 32，`padding:0 10px 0 8px`，radius 8，`1px solid var(--line)`，12.5/18 `--fg-secondary`，gap 8；色点 12px 圆；hover `--line-strong`；选中：`border-color:var(--accent)` + `box-shadow:0 0 0 2px var(--accent-ring)` + 文字 `--fg` 600 + 尾部 `check` 12 `--accent` |
| `.pills-box` | `min-height:36px`，radius 8，`background:var(--bg-inset)`，无边框；focus-within → accent 边 + 3px ring；chip 高 22 |
| `el-switch` / `el-select` / `el-input` | 统一高度 32，radius 8；输入底 `--bg-inset`，focus 底 `--bg-panel`；详见 §7.3 |
| 分组间距 | 24；字段内说明与控件 6 |

### 4.8 编辑弹窗

| 项 | 规格 |
|---|---|
| 尺寸 | 宽 680，`top:6vh`，`max-height:86vh`，内部滚动（保持现有结构） |
| 表面 | `background:var(--bg-panel)`，radius 12，`box-shadow:var(--shadow-3)`，**无 border** |
| 遮罩 | `rgba(10,12,16,.42)`（深色 `.55`），不加 blur |
| 头 | `padding:18px 24px 12px`；标题 15/22 600；关闭按钮 24×24 |
| 体 | `padding:4px 24px`；`.field` gap 6 / `margin-bottom:16px`；label 12.5/18 600 `--fg-secondary` |
| MarkdownEditor | 外框 `1px solid var(--line)`，radius 8，`min-height:240`；内部工具条高 36，背景 `--bg-inset`，图标 16 |
| 脚 | `padding:12px 24px 18px`，右对齐，gap 8；取消=描边 32，保存=主色 32 |

### 4.9 速记浮窗 QuickApp（680×232）

| 区域 | 规格 |
|---|---|
| 外壳 | `background:var(--bg-panel)`，radius 12，`border:1px solid var(--line)`（浅色）／深色也用 `--line`，`box-shadow:var(--shadow-3)`，`padding:12px 14px 12px`，gap 8 |
| 头 | 高 18：标题 12.5/18 600 `--fg-secondary`（左侧 `square-pen` 16 `--muted` + gap 6）；右侧提示 11/16 `--muted`（`Enter 保存 · Shift+Enter 换行 · Esc 关闭`，**去掉 emoji**） |
| 输入 | 15/24 `--fg`，`flex:1`，无边框无底色，placeholder `--muted` |
| 脚 | `border-top:1px solid var(--line-faint)`，`padding-top:8px`，高 28，gap 8；复选项 12/18 `--muted`（`accent-color:var(--accent)`）；错误文字 11.5/16 `--danger`；"保存"主按钮高 28、`padding:0 14px`、radius 6、12.5/600 |
| 抖动 | 保留 `q-shake`，幅度 4px，时长 240ms |
| 焦点 | 打开即聚焦输入；无额外描边（整体是输入面板） |

---

## 5. 组件状态视觉矩阵

### 5.1 导航项 / 列表行

| 状态 | 背景 | 边框 | 文字 | 图标 | 阴影 | 光标 |
|---|---|---|---|---|---|---|
| 普通 | transparent | 无 | `--fg-secondary`（行标题 `--fg`） | `--muted` | 无 | pointer |
| hover | `--bg-hover` | 无 | `--fg` | `--fg-secondary` | 无 | pointer |
| active（选中） | `--bg-active` | 无 + 左侧 3px（行）/2px（导航）`--accent` 竖条 | `--fg`（行标题 600，nav 500→600） | `--accent` | 无 | pointer |
| focus-visible | 不变 | `outline:2px solid var(--accent)`，offset -2 | 不变 | 不变 | 无 | pointer |
| disabled | transparent | 无 | `--fg-faint` | `--fg-faint` | 无 | not-allowed |
| loading | 骨架 `--bg-inset` | 无 | 骨架块 | —— | 无 | default |
| 拖拽/批量勾选态 | `--bg-hover` | 无 | 不变 | 复选框可见 14px | 无 | pointer |

### 5.2 按钮

| 类型 | 普通 | hover | active(按下) | focus-visible | disabled | loading |
|---|---|---|---|---|---|---|
| primary | `--accent` 底 / `--accent-fg` 字 | `--accent-hover` 底 | `--accent-hover` 底 + `opacity:.92`（不位移） | 2px `--accent` 环 offset 2 | 底 `--bg-active` / 字 `--fg-faint` / 无阴影 | 文字换 `loader` 12 旋转，宽度不变，`pointer-events:none` |
| secondary | transparent / `1px --line` 边 / `--fg-secondary` 字 | `--bg-hover` 底 + `--line-strong` 边 + `--fg` 字 | `--bg-active` 底 | 同上 | 边 `--line-faint` / 字 `--fg-faint` | 轻微 `opacity:.6` + loader |
| ghost / icon-btn | transparent / `--muted` 图标 | `--bg-hover` 底 + `--fg` | `--bg-active` + `--fg` | 同上 | `opacity:.4` | loader 16 |
| danger-ghost | transparent / `--danger` | `--danger-soft` 底 | `--danger-soft` + `--danger-text` | 2px `--danger` 环 | `opacity:.4` | —— |
| toggle（工具按钮开启） | `--bg-active` / `--fg` 字 / `--accent` 图标 | `--bg-active` | `--bg-active` | 同上 | —— | —— |

按钮高度：36（主）/ 32（次）/ 28（小）/ 24（工具）；圆角 8 / 8 / 6 / 6。**所有按钮 `line-height:1`、`white-space:nowrap`、图标 `flex:none`。**

### 5.3 输入类

| 状态 | 背景 | 边框 | 文字 | 阴影 |
|---|---|---|---|---|
| 普通 | `--bg-inset` | `1px transparent` | `--fg`，placeholder `--muted` | 无 |
| hover | `--bg-inset` | `1px --line` | 同上 | 无 |
| focus | `--bg-panel` | `1px --accent` | `--fg` | `0 0 0 3px var(--accent-ring)` |
| error | `--bg-inset` | `1px --danger` | `--fg`；错误文案 11.5 `--danger-text` | `0 0 0 3px var(--danger-soft)` |
| disabled | `--bg-inset` | transparent | `--fg-faint` | 无，`cursor:not-allowed` |

### 5.4 徽标 / 状态点 / 空态

| 元素 | 规范 |
|---|---|
| badge.warn | 底 `--warn-soft`，字 `--warn-text`，边透明 |
| badge.err | 底 `--danger-soft`，字 `--danger-text` |
| badge.ok | 底 `--ok-soft`，字 `--ok-text` |
| badge.score | 底 `--bg-active`，字 `--fg-secondary` |
| 状态点 | 6px 圆，`box-shadow:0 0 0 3px var(--ok-soft)` / `--warn-soft` |
| 空态 | 图标 20 于 40px 圆（`--bg-inset`）→ 12.5 标题 `--fg-secondary` → 12 说明 `--muted`；错误空态：图标 `alert-triangle` `--danger` + 说明 `--danger-text` + 次按钮"重试" |
| 加载中 | 行骨架 / 按钮内 loader / 头部细进度条（可选，2px，`--accent`，`animation: indeterminate 1.2s`） |
| toast | `ElMessage` radius 8，12.5/18，阴影 `--shadow-2` |

---

## 6. 明暗与四主色适配

### 6.1 禁止写死颜色

以下位置**只能**用令牌，不得出现 hex / rgba 字面量：

1. 所有 `background`、`color`、`border-color`；2. `.q-btn.primary`、`.new-note-btn` 的 accent 系；3. `el-*` 的 `!important` 覆写；4. 内联 `style`（`DetailPane.vue` 里 `summary-box` 的 `background: var(--danger-soft); border-color: rgba(239,68,68,.24)` → 改 `var(--danger-line)`）；5. `SettingsPane.vue` 的 `themes[].color` 色点（保留，但仅作色板示意）。

### 6.2 深色下的具体差异

| 项 | 浅色 | 深色 |
|---|---|---|
| 栏分隔 | 左/中靠色阶，中/右 1px `--line` | 同上，但 `--line` 更亮（#2A303A），靠"亮线"暗示 |
| 阴影 | `--shadow-2/3` 三层 | 阴影几乎不可见 → 用 `0 0 0 1px rgba(255,255,255,.06~.08)` 描边替代；`.keys-pop`/弹窗必须带这条描边 |
| 输入/代码底 | `--bg-inset` 比 panel 暗 | `--bg-inset` 比 panel **更暗**（#0F1216） |
| 浮层 | `--bg-raised` = 白 | `--bg-raised` 比 panel **更亮**（#1A1F26） |
| 主按钮 | 亮色填充 + 白字 | 亮色填充 + **深墨字**（`--accent-fg`） |
| 选中行 | `#E9EDF2` | `#262C36` |
| 图片 | 无处理 | 加 `border:1px solid var(--line)`，避免亮图糊在深底 |
| 代码块 | `--bg-inset` | `--bg-inset` + `--line-faint` 边（必须有边，否则和 panel 融掉） |
| 遮罩 | `rgba(10,12,16,.42)` | `rgba(0,0,0,.55)` |
| 滚动条 | thumb `--line-strong` | 同令牌，`opacity` 略高 |

### 6.3 四色 × 明暗 回归清单（8 组合逐条过）

1. 主按钮：`--accent` 上 `--accent-fg` 对比 ≥4.5（浅 4.79–5.47；深 7.19–11.05）。
2. 选中行竖条与 `--bg-active` 的可辨识度 ≥3:1（rose 为最低值，视觉上仍清晰）。
3. 链接 / 分类文字：`--accent` on `--bg-panel` ≥4.5。
4. 焦点环：2px `--accent` 在 `--bg-panel` / `--bg-sidebar` / `--bg-active` 上均可辨（≥3:1）。
5. 主题色块（设置页）四色并排时能区分（blue/teal/amber/rose hue 差 ≥60°）。
6. 徽标、状态点、进度条不使用 `--accent`，避免与主色抢注意力。
7. 深色下不得出现纯白文字压亮色按钮、不得出现浅色阴影残留。
8. 截图比对：4 主题 × 明暗 各截一张 1320×860，检查"选中/悬停/焦点"三态同时可读。

---

## 7. 迁移映射表

### 7.1 类名映射（尽量保留原名，只改声明）

| 现有选择器 | 处置 | 新规格 / 备注 |
|---|---|---|
| `.workspace` | 改值 | `236px 336px minmax(0,1fr)` |
| `.col-left` | 改值 | 去 `border-right`，`--bg-sidebar`，padding 12/12/10 |
| `.new-note-btn` | 改值 | 去 `--accent-grad`、去 glow、去 hover 位移；高 36 / radius 8 |
| `.nav-group-head` | 改值 | 去 uppercase，11.5/16 |
| `.sys-nav-item` | 改值 | 高 32、radius 6、选中 = `--bg-active` + 2px 竖条 |
| `.sys-nav-item.active` | 改值 | 同上，`color:var(--fg)`（不再用 `--accent`） |
| `.cat-item` / `.cat-item.active` | 改值 | 高 28、缩进 12/级、选中同导航 |
| `.cat-item .caret` | 改值 | 改 `chevron-right` 图标 16，旋转 90°，140ms |
| `.left-foot` | 改值 | `--line-faint` 上沿 |
| `.ai-status-dot` | 改值 | 高 30；`.gear` → `Icon settings` |
| `.foot-btn` | 改值 | 高 30、radius 6 |
| `.col-mid` | 改值 | 唯一保留 `border-right:1px var(--line)` |
| `.mid-top` | 改值 | 92 高、gap 10、`position:relative`、底边 `--line-faint` |
| `.search-box` | 改值 | 高 36、`--bg-inset` 无边框、focus 变白 + accent 环 |
| `.search-box .search-icon` | 改结构 | → `<Icon name="search" />`，16，`--muted` |
| `.search-modes` / `.mode-btn` | **移位 + 改名** | 移出 `.search-box` → `.mid-sub` 内 `.seg > .seg-btn`；`.mode-btn.primary` → `.seg-btn.on`（中性白药丸） |
| `.mid-toolbar` / `.mid-toolbar-right` | 改值 | 并入 `.mid-sub`，高度 24 |
| `.mini-toggle` | **改名** | → `.tool-btn`（24×24 icon-btn），`.on` 用 `--bg-active` + accent 图标 |
| `.mini-toggle`（用于批量操作/状态页文字按钮） | 拆分 | 文字型保留 `.mini-toggle`（高 24，`padding:0 8px`，radius 6） |
| `.merge-bar` | 改值 | `--bg-active` 底，去 accent 边 |
| `.keys-pop` | 改值 | `position:absolute; top:calc(100% + 6px); right:12px`（原来是 `.col-mid` 上的 `top:96px`） |
| `.mid-scroll` | 改值 | padding 6/8/20 |
| `.list-group-head .bar` | **删除** | 用间距分隔 |
| `.note-card` | 改值 | 去 border / 去 shadow / 透明底 / radius 8 / min-height 96 |
| `.note-card:hover` | 改值 | `--bg-hover`，无边框变化、无阴影 |
| `.note-card.active` | 改值 | `--bg-active` + `::before` 3px accent |
| `.note-card .title` / `.excerpt` / `.meta` | 改值 | 13/18 · 12/17 · 11.5/16 |
| `.note-card .cat` | 改值 | 去底色，accent 文字 |
| `.mini-tag` | 改值 | 去边框，`--muted` 文字 |
| `.badge.*` | 改值 | 高 18 / radius 4 / text-on-soft |
| `.empty .big` | **删除** | → `.empty-icon`（40px 圆 + 20px 图标） |
| `.to-top` | 改值 | 28×28、`--bg-raised`、shadow-2 |
| `.col-right` | 改值 | 无边框 |
| `.detail-head` | 改值 | padding 16/40/10，去 border-bottom，内部 560 居中 |
| `.detail-top-bar` / `.breadcrumb` | 改值 | 面包屑 12/18 |
| `.detail-actions` 内 `el-button` | **改结构** | 4 个 → `.icon-btn` 28×28 |
| `.detail-title` | 改值 | 22/30 700 |
| `.detail-meta` | 改值 | 11.5/18；`el-tag` → 文本 `#tag` |
| `.detail-scroll` | 改值 | padding 20/40/40，560 居中 |
| `.summary-box` | 改值 | `--bg-inset` + 左侧 3px accent，去整圈边 |
| `.note-body` | 改值 | 14/24 |
| `.md-body *` | 改值 | 见 §4.4 表格（h1 22 / h2 17 / h3 14.5 / code 12.5） |
| `.append-dock` | 改值 | padding 10/40/14，`--line-faint` 上沿；textarea 高 38 |
| `.composer-card` | 改值 | radius 12、`--bg-panel`、`--line-faint` 边、无阴影、15/26 输入 |
| `.composer-modes` / `.md-editor-views` | 改值 | 高 28 容器 / 24 按钮，选中中性白药丸 |
| `.composer-wrap` | 改值 | `max-width:640px` |
| `.status-head` | 改值 | 14.5/22 600 |
| `.field` / `.field > label` / `.field .note` | 改值 | 18/6 · 12.5/18 600 · 12/18 |
| `.settings-section` | 改值 | 去 border-top，`margin-top:28px` |
| `.theme-swatch` / `.theme-swatch.on` | 改值 | 高 32；选中 accent 边 + 2px ring + check |
| `.pills-box` | 改值 | `--bg-inset`、无边框、min-h 36 |
| `.tag-chip` / `.tag-chip.active` | 改值 | 高 22、radius 999、active = `--bg-active` + `--fg` 600（去 `--chip*`） |
| `.tags-bar` | 保留 | TagInput 建议区，chip 同上 |
| `.hint` | 改值 | 11.5/17 `--muted` |
| `.el-dialog` / `.edit-dialog` | 改值 | radius 12、去 border、shadow-3 |
| `.quick-wrap` | 改值 | radius 12、padding 12/14/12、输入 15/24 |
| `.q-btn.primary` | 改值 | 去渐变；高 28 / radius 6 |
| `.q-title` / `.q-hint` | 改值 | 去 emoji；12.5/18 600 / 11/16 |
| `kbd` | 改值 | 10.5/14、radius 4、`--bg-inset` 底、`--line-faint` 边 |

### 7.2 模板必改清单（不涉及逻辑）

| # | 文件 | 改动 |
|---|---|---|
| 1 | 全部 | 引入 `<Icon>`，删除所有 emoji（📁 ⏳ ✍️ ⚙ 📤 ⌨ 🌲 ☑ 🔍 ✨ 🎙 ✏️ 🔄 📋 🗑 ✅ 🎉 ⚠️ 🗒 📄 ➕ ▶ ✕ ↑） |
| 2 | `SidebarNav.vue` | 新建按钮/两项系统导航/gear/导出 换 Icon；`# 标签` 区无变化 |
| 3 | `CategoryTree.vue` | `▶` → `<Icon name="chevron-right">` |
| 4 | `NoteList.vue` | 搜索图标换 Icon；`.search-modes` 移出 `.search-box` 到第二行；三个 `.mini-toggle` 换 `.tool-btn` + Icon；`.keys-pop` 移入 `.mid-top`；范围 `.scope` 移到列表顶部 `.list-scope`；空态 emoji → `.empty-icon` |
| 5 | `NoteCard.vue` | 结构不变（`.note-card` 类名保留）；badge/时间不变 |
| 6 | `DetailPane.vue` | 4 个 `el-button` → `.icon-btn`；`el-tag` → `<span class="tagText">#t</span>`；`summary-box` 内联色改令牌；placeholder 去 ➕ |
| 7 | `ComposePane.vue` | 4 行 hint 合并为 2 行；`✨`/`🎙` 换 Icon；分段控类名对齐 |
| 8 | `StatusPane.vue` | 空态 emoji → Icon；`🔄` 换 Icon；按钮改次按钮 |
| 9 | `SettingsPane.vue` | 分组去 border、`check` 图标、控件高度 32 |
| 10 | `EditDialog.vue` | 仅样式（宽 680、radius 12） |
| 11 | `App.vue` | 空态 `📄` → Icon（`file-text`） |
| 12 | `QuickApp.vue` | 标题去 ✍️；按钮/提示按 §4.9 |

### 7.3 Element Plus 覆写（集中到 app.css 末尾一段）

```css
.el-button { font-weight:500; border-radius:var(--r-md); }
.el-button--small { height:32px; font-size:13px; }
.el-input__wrapper, .el-textarea__inner, .el-select__wrapper {
  box-shadow:0 0 0 1px var(--line) inset !important;
  background:var(--bg-inset) !important;
  border-radius:var(--r-md);
}
.el-input__wrapper.is-focus, .el-textarea__inner:focus, .el-select__wrapper.is-focused {
  box-shadow:0 0 0 1px var(--accent) inset, 0 0 0 3px var(--accent-ring) !important;
  background:var(--bg-panel) !important;
}
.el-dialog { border-radius:var(--r-xl) !important; background:var(--bg-panel) !important; border:0; box-shadow:var(--shadow-3); }
.el-message { border-radius:var(--r-md) !important; }
.el-tag { font-size:11.5px; border-radius:var(--r-sm); }
.el-switch__label { font-size:12.5px; color:var(--fg-secondary); }
```

---

## 8. 验收清单

- [ ] 全应用无 emoji 图标；同一行图标尺寸唯一。
- [ ] 1px 实线从 14 处降到 ≤6 处（左栏 foot 上沿、中栏头部下沿、中↔右竖线、detail dock 上沿、scope 条下沿、弹窗分隔）。
- [ ] 列表行无边框无阴影，选中态在 4 主色下均清晰（中性底 + 竖条）。
- [ ] 字号只出现 22 / 17 / 15 / 14.5 / 14 / 13 / 12 / 11.5（+ kbd 10.5），无 13px 通吃、无 10px 中文。
- [ ] 中栏头部高度 ≤92px（批量模式 ≤134px）。
- [ ] 所有 hover 无位移、无 `filter: brightness`；`transition` 中无 `all`。
- [ ] 正文 `--fg` 对白底 17.76:1；`--muted` 在所有浅色底上 ≥4.5；`--muted` 不出现在 `--bg-active` 上。
- [ ] 深色下所有浮层带 1px 亮描边；主按钮文字为深墨。
- [ ] 4 主题 × 明暗 8 张截图通过 §6.3 回归清单。
- [ ] 键盘：Tab 有 2px 焦点环；↑↓ 选中行有竖条 + 灰底；Esc 层级不变。
