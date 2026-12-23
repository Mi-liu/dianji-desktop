# AI 记事本 · 体验规格书（UX 层 v1）

> **归档说明**：本文是更名「典记」前的历史设计规格，仅作设计细节参考；与现行约定冲突之处以 [docs/开发须知.md](../开发须知.md) 第 9 节和当前代码为准。详见 [README.md](README.md)。

> 前置：`spec-visual.md`（视觉规格，已定稿，本文件不推翻其结论，仅在 §7 记录冲突与修正）。
> 本文件只描述**体验层**：信息层级、键盘与焦点、状态矩阵、尺寸边界、动效反馈、验收脚本。
> **不含任何代码改动**；文中类名与像素可直接落到 CSS / 模板属性。
> 基准：主窗 1320×860，最小 1000×640；浮窗 680×232（无边框）。

## 0. 前提与假设

| # | 假设 | 依据 / 影响 |
|---|---|---|
| A1 | 主窗为**原生边框窗口**，`width/height` 含标题栏 | `windows.ts:55` 未设 `frame:false`/`useContentSize`；Win11 标题栏 ≈32px，故 **1000×640 的实际内容区 ≈ 1000×608**。所有"640 高是否溢出"按 608 计算 |
| A2 | 浮窗 `frame:false`，232 即内容高（`windows.ts:129`）；视口宽按 `innerWidth`，无滚动条（`theme.css:210`） | —— |
| A3 | 不新增功能、不改交互流程 | §3.4 / §7-C7 的"复用现有状态""修正明显缺陷"均单独标注 |

---

## 1. 信息架构与视觉层级复核

### 1.1 三栏的"第一眼锚点"

| 栏 | 第一眼锚点 | 为什么是它 | 现存干扰（要压掉的） |
|---|---|---|---|
| 左 236 | `.new-note-btn`（唯一实色块，36 高，占满栏宽） | 全窗口只有它和主按钮是 accent 实底，视线自然落点；同时是"入口动作" | `.ai-status-dot` 与 `.foot-btn` 都在底部，靠 `--line-faint` 上沿已隔离；分类树的 `.caret` 用中性色，不抢 |
| 中 336 | **第一行 `.note-card .title`**（13/600 `--fg`） | 中栏是"内容索引"，锚点应是内容本身，不是工具 | 搜索框用 `--bg-inset` 低对比、无边框，已弱于列表标题；**不要再给中栏头部加任何强调色**（这是删除 `.list-group-head .bar` 之外最重要的一条减法） |
| 右 1fr | `.detail-title`（22/30 700） | 全窗口最大字号，唯一 display 级 | 上方 `.detail-top-bar` 的面包屑若保持 accent 链接色，会和 4 个 icon 一起在标题上方形成"第二高饱和区"，削弱标题 → 见 §7-C5 |

**层级结论**：视觉重量序列应为 `detail-title(22/700) > 列表标题(13/600) > 面板 h2(17/600) > 正文(14/400) > meta(11.5)`。当前唯一越级的是"中栏头部三层结构"（搜索 36 + 段控/工具 24 + 提示条 28），它在 92~172px 内堆了 8 个可点元素，是中栏噪声源；处理方式是**降尺寸**（24px 工具按钮、20px 段控按钮），而不是减功能。

### 1.2 1000px 窄窗下的降级取舍

按"先降装饰、再降容器、最后降入口"的顺序，逐级给结论：

| 顺序 | 对象 | 处置 | 理由 |
|---|---|---|---|
| 1 | 右栏左右 padding 40 → 24（<1240） | 降 | 只影响留白，不影响信息 |
| 2 | 中栏 336 → 320（<1180）→ 300（1180–1211 用 300，见 §4.1） | 降 | 列表行内容 298→282 仍容得下 meta |
| 3 | 左栏 236 → 0（<1180） | 降 | 与视觉规格一致；**这是唯一"消失"的容器** |
| 4 | 面包屑最多 3 段（全部 / … / 末两级）、`.list-scope` 文字省略 | 降 | 见 §4.3；范围条本体保留 |
| — | `.detail-title` 字号 22 | **不降** | 阅读主体的身份标识 |
| — | 详情面包屑（含"全部"与逐级按钮） | **不降** | 左栏消失后，它是**唯一的分类导航入口**；砍掉等于砍掉功能 |
| — | `.list-scope` 范围条本体 | **不降** | 否则不知道当前列表被什么筛选 |
| — | 列表行摘要 2 行 | **不降** | 1 行摘要无法判断笔记内容，会逼用户逐条打开 |
| — | 搜索框 + 段控 + 3 个工具按钮 | **不降** | 中栏 300px 内实测占 229px，仍有 47px 余量（§4.2） |
| — | 详情 4 个图标按钮 | **不降** | 编辑/重新分类/复制/删除无替代路径（E/C 键有，删除没有） |

### 1.3 右栏四视图是否需要更强的"视图身份"

**结论：需要，但只加一处 —— 三个非详情视图的 `h2` 左侧各加一个 16px 图标；不加标签页、不加顶栏。**

| 视图 | 身份来源（改造后） | 成本 |
|---|---|---|
| detail | 面包屑 + 22px 标题（已有，足够） | 0 |
| compose | `square-pen` 16 + "写点什么，AI 帮你自动归类" | 1 行模板 |
| status | `clock` 16 + "AI 归类状态" | 1 行模板 |
| settings | `settings` 16 + "设置" | 1 行模板 |

反对方案与理由：

- **反对加 tab 栏**：会吃掉 40px 垂直空间（640 高窗口只剩 568），且与 `Ctrl+1..5` 语义重复；四视图不是"并列页面"，是"同一容器的四种模式"。
- **反对加"眉标"（eyebrow 小标题行）**：`.pane-head` 已是 28px 行，再加一行会让 compose 页在 608 高时首屏只剩 1 行提示。
- **为什么图标就够**：用户在四视图间切换只靠 `Ctrl+1..5` 或左栏点击，切换后视线落在右栏左上角 28px 处；一个图标 + 标题的组合足以在 200ms 内确认"我在哪"，不需要导航控件。

---

## 2. 键盘与焦点规范

### 2.1 现状三个硬伤（先修，再谈样式）

| # | 问题 | 证据 | 影响 |
|---|---|---|---|
| K1 | 全局快捷键**未按视图/弹窗分区** | `App.vue:99-130`：`isTyping()` 只挡 `INPUT/TEXTAREA`，其余一律生效 | 设置页按 `Enter` 会跳到详情；编辑弹窗打开时按 `C` 复制全文、按 `E` 重开编辑器；状态页按 `↑↓` 会改选中并切到 detail |
| K2 | 列表选中**不滚动到可视区** | `notes.ts:275-282` 只改 `selectedId`，无 `scrollIntoView` | `↓` 按到第 8 条后选中项跑到视口外，用户以为"卡住了" |
| K3 | 分类树 caret 是 `<span @click.stop>` | `CategoryTree.vue:27-34` | 键盘用户无法展开/收起分类（只能点行进入分类，不能折叠） |

K1 修正（**不改变 Esc/Enter 的既有语义**）：在 `Esc` 分支之后插入 `if (ui.editingId) return`；再对 `settings/status` 视图只放行 `Ctrl+*` 与 `/`。K2 修正：`NoteList` watch `selectedId` → `getElementById('nc-'+id)?.scrollIntoView({block:'nearest'})`（无动画）。K3 修正：`.cat-item` 加 `role="treeitem"` + `:aria-expanded`，caret 保留 `aria-hidden="true"`，在 item 自身 `@keydown` 处理 `ArrowRight/ArrowLeft` 并 `stopPropagation`（↑↓ 仍交给全局）。

### 2.2 Tab 顺序表（按当前 DOM 顺序）

| # | 元素 | 进 Tab 流 | tabindex | 备注 |
|---|---|---|---|---|
| 1 | `.new-note-btn` | 是 | 0 | 全窗口第一个停靠点，合理 |
| 2-3 | `.sys-nav-item` ×2 | 是 | 0 | 原生 button |
| 4.. | `.cat-item` ×N | 是 | 0 | N 随分类数增长（当前 8 个 → 8 次 Tab）。可接受，因为它是主导航 |
| — | `.cat-item .caret` | **否** | — | 改为 `aria-hidden` + ArrowLeft/Right，避免每级多一个停靠点 |
| 5 | `.ai-status-dot` | 是 | 0 | |
| 6 | `.foot-btn` | 是 | 0 | |
| 7 | `.search-box input` | 是 | 0 | `/` 直达 |
| 8 | `.q-clear`（搜索框内） | 是（仅有 query 时） | 0 | 有 query 才渲染，Tab 序列长度会变，可接受 |
| 9-11 | `.seg-btn` AI / 字面 / 语音 | 是 | 0 | **语音 disabled 时会被跳过** → 见 §7-C8 |
| 12-14 | `.tool-btn` 键盘 / 分类树 / 批量 | 是 | 0 | 24×24，需 `aria-label` |
| 15-17 | `.merge-bar` 3 个按钮 | 是（仅批量时） | 0 | |
| 18.. | `.note-card` ×N | **否** | **-1** | 见 §2.3 |
| 19 | `.to-top` | 是（滚动 >320 才渲染） | 0 | 位置在列表末尾，Tab 到它时已滚到底，语义顺 |
| 20.. | 详情面包屑按钮 + 4 个 `.icon-btn` | 是 | 0 | 面包屑 1 + 层级数，随后 4 个图标 |
| 25-27 | dock：textarea → 语音 → "追加记录" | 是 | 0 | 语音未启用时 disabled（跳过） |
| 28-30 | `.composer-modes` ×2 → 速记 textarea / MdEditor | 是 | 0 | **MdEditor 工具栏自带 ~15 个可聚焦按钮**，Tab 进正文需按 15 次 → P2（§8） |
| 31.. | 设置页控件 | 是 | 0 | 实测 ≈38 个停靠点；表单页 Tab 长属正常，不做 roving |

默认详情视图的 Tab 总停靠点 ≈ 24，可接受。**不引入 skip-link**（桌面应用无地址栏，用户有 `/`、`Ctrl+2` 直达搜索）。

### 2.3 列表行是否加 `tabindex="0"` —— 结论

**不加。** 采用 `listbox + aria-activedescendant`：

```html
<!-- NoteList.vue: .mid-scroll 内层容器 -->
<div role="listbox" :aria-activedescendant="notes.selectedId ? 'nc-' + notes.selectedId : undefined">
<!-- NoteCard.vue 根 -->
<div :id="'nc-' + note.id" role="option" :aria-selected="active" tabindex="-1" class="note-card">
```

理由（三条，任一条都足以否决 `tabindex="0"`）：

1. **Tab 流爆炸**：当前 15 条笔记 = 15 个停靠点，用户从中栏头部到右栏要按 15 次；且笔记越多越糟。
2. **双触发**：行获得焦点后 `keydown` 仍冒泡到 `window`，`isTyping()` 只挡输入框，`↑↓` 会同时触发浏览器默认的滚动与全局 `notes.move()`。
3. **与批量态冲突**：行内已有 `<input type=checkbox>`，行可聚焦时 Tab 会在"行 → 行内 checkbox"之间产生两级语义歧义。

实现代价：NoteCard 加 3 个属性、NoteList 加 2 个属性，**零 JS 逻辑改动**。风险：若将来要加右键菜单，再升级为 roving tabindex（active 行 0、其余 -1）。

### 2.4 focus-visible 落点表

| 元素 | 尺寸 | 焦点环 | 说明 |
|---|---|---|---|
| `.new-note-btn` | 36 | `2px --accent`，offset 2 | 实色底上仍可见（浅色白字底 → 环落在外部 `--bg-sidebar`） |
| `.sys-nav-item` / `.cat-item` | 32 / 28 | `2px --accent`，**offset -2** | 容器 padding 仅 12/10，+2 会被 `overflow-y:auto` 裁掉 |
| `.note-card` | 96 | **不适用** | `tabindex=-1`，永不 `:focus-visible`；选中态由 `--bg-active` + 竖条表达 |
| `.tool-btn` | 24 | `2px --accent`，**offset 0** | 相邻按钮 gap 4，+2 会压到邻居 |
| `.icon-btn`（详情） | 28 | `2px --accent`，offset 0 | 同上，gap 2 |
| `.seg-btn` | 20 | `inset 0 0 0 2px --accent`（不用 outline） | 父容器 24 高、`padding:2px`，outline 必被裁 |
| 输入框（search / append / pills / el-input） | 32-38 | **不叠加 outline** | 已由 `border-color:--accent` + `3px --accent-ring` 表达；保留现有 `outline:none` |
| `.theme-swatch` | 32 | `2px --accent`，**offset 4** | 选中态自带 `2px accent-ring`，offset 2 会与之重叠成 4px 粗环 |
| `.keys-pop` 关闭 | — | 无独立关闭按钮 | 复用 `.tool-btn` 的环；Esc 关闭后焦点须回该按钮（`ref` + `focus()`） |

### 2.5 焦点环落在 `--bg-active` 上的处理

- 对比度先算清：`--accent` 对 `#E9EDF2`（浅）实测 blue 4.4 / teal 4.7 / amber 4.3 / rose 4.1；深色 accent 对 `#262C36` 均 ≥5.5。**焦点环只要求 3:1，四色全部通过。**
- 真正的问题不是对比，是**与选中竖条混淆**：`.sys-nav-item.active` 左缘有 2px accent 竖条，`outline-offset:-2px` 的环与竖条同色同高、连成一片，看起来像"竖条变粗"而不是"这里有焦点"。
- **方案（选定）**：选中行用**中性焦点环**，未选中行用 accent 环。

```css
.sys-nav-item:focus-visible, .cat-item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.sys-nav-item.active:focus-visible, .cat-item.active:focus-visible { outline-color: var(--fg); }
```

理由：`--fg` 对 `--bg-active` 为 14.1:1（浅）/ 11.9:1（深），与 accent 竖条色相完全不同，环与条一眼可分；且不引入第二种主色。**不用内部 box-shadow**：`inset` 阴影会被行内的 `::before` 竖条盖住左边缘，导致环不闭合。

### 2.6 弹窗与弹层的焦点

| 场景 | 现状 | 规格（不改变功能） |
|---|---|---|
| 打开编辑弹窗 | Element Plus 默认把焦点移到 dialog 容器 | 保持；但 `nextTick` 后把焦点放到"标题"输入框更符合"编辑"意图（可选，P2） |
| 弹窗内 Tab | 依赖 EP 的焦点循环 | 验收时按 Tab 走一圈确认不会跑到背后的列表；若漏，加 `@keydown.tab` 自实现 |
| Esc | `App.vue:53-68` 先判 `ui.editingId` → `closeEdit()`；EP 自身也会关 | 行为一致，幂等，**不改** |
| Enter | 弹窗内无绑定；`el-input` 单行回车不提交 | **不改**（不要"回车即保存"，正文是多行） |
| 关闭后焦点 | 回到 `<body>` | 建议记录触发元素（`ui.edit()` 时存 `document.activeElement`）并回焦；P2 |
| `.keys-pop` | 只有 Esc / 再点按钮可关 | 补 `aria-expanded` + 点击外部关闭（`@click` on `.mid-scroll` 冒泡），P2 |
| 确认框（删除/合并） | EP `ElMessageBox` | 默认焦点在"取消"，符合破坏性操作习惯，**不改** |

### 2.7 icon-only 按钮的可访问名清单（中文，≤15 字）

| 位置 | 类名 | `aria-label` | `title`（tooltip 文案） |
|---|---|---|---|
| 左栏 AI 状态 | `.ai-status-dot` | `打开设置，AI 已就绪` / `打开设置，AI 未配置` | `打开设置（Ctrl+5）` |
| 搜索清除 | `.search-box .q-clear` | `清空搜索` | `清空` |
| 提示条清除 | `.search-hint-bar .q-clear` | `清除搜索结果` | `清除搜索结果` |
| 搜索段控 | `.seg-btn` ×3 | `AI 语义搜索` / `字面搜索` / `语音搜索` | 各自 title：`让 AI 理解语义，挑出真正相关的笔记（回车触发）` / `按字面匹配标题/标签/关键词/正文，不调 AI` / `语音口述搜索`（未启用时 `语音转写未启用（设置 → 语音转写）`） |
| 中栏工具 | `.tool-btn` ×3 | `键盘快捷键说明` / `按分类分组` / `批量选择` | `键盘操作说明` / `在时间流与分类树分组之间切换` / `开启批量勾选（合并 / 删除）` |
| 列表回顶 | `.to-top` | `回到列表顶部` | `回到顶部（Ctrl+Home）` |
| 详情 | `.icon-btn` ×4 | `编辑笔记` / `重新分类` / `复制全文` / `删除笔记` | `编辑笔记（快捷键 E）` / `重新调用 AI 分析标题、分类与标签` / `复制完整原文（快捷键 C）` / `删除这条笔记` |
| 详情 dock | 语音按钮 | `语音追加` | `语音口述追加` / `语音转写未启用` |
| 设置 / TagInput | `.chip-x` | `移除分类 {path}` / `移除标签 {tag}` | `移除` |
| 设置 | 复制 key | `复制 MCP key` | `复制` |
| 面包屑 | `button` | `切换到分类 {seg}` / `切换到全部笔记` | 全路径 |

补充：`.search-hint-bar` 与 §3.4 的 `.ai-state` 加 `role="status" aria-live="polite"`，让"正在检索 / 归类失败"可被朗读。

---

## 3. 状态矩阵补全

### 3.1 5 视图 × 9 状态

`●` = 该状态在此视图出现；`—` = 不适用；`○` = 出现但只做弱提示。

| 状态 | 列表（中） | 详情（右） | 速记（右） | 状态（右） | 设置（右） |
|---|---|---|---|---|---|
| 默认 | ● 时间流，首行 active | ● 标题+meta+正文+dock | ● 空输入 220，聚焦 | ● 两组，计数 0 | ● 6 组表单 |
| 空 | ● `.empty` "还没有笔记…" | ● `.right-empty`（见 §3.3） | — 空输入不算空态 | ● 两个空态（`check-circle` / `inbox`） | ○ 分类 pills 为空，只显示 placeholder |
| 加载 | ● 3 行骨架 + "正在读取笔记…" | ○ 沿用上一条笔记，不闪空 | — | — | ○ 左栏 `.ai-status-dot` 显示"AI 状态"（`SidebarNav.vue:15`） |
| 错误 | ● `alert-triangle` + 错误文本 + 重试 | ● `aiError` → `.summary-box` danger | ○ 保存失败 toast，输入保留 | ● 失败分组（每项带 `--danger` 文案） | ○ 仅 toast（§3.4 建议改页内） |
| 搜索中 | ● **骨架 + 进度条**（见 §3.2 / §7-C3） | ○ 不跟随，保持当前笔记 | — | — | — |
| 批量 | ● 每行 checkbox + `.merge-bar` | ○ 可继续阅读，不参与 | — | — | — |
| 无 AI 配置 | ● 新笔记长期停在 `badge warn` "归类中" → 实为 `待归类` | ● `summary-box` "归类失败：未配置 AI" | ● 主按钮仍可点，会失败并 toast | ● 两组会被填满 | ● AI 区顶部 warn 条 + `.ai-state` |
| 语音未启用 | — | ○ dock 语音 40% disabled | ● 语音按钮 disabled + 提示行尾"· 语音未启用" | — | ● 语音区显示"不启用" |
| 窄窗 <1180 | ● 320 宽，`.list-scope` 省略 | ● padding 24，面包屑折叠 | ● padding 24 | ● padding 24 | ● padding 24 |

### 3.2 三个视觉规格未定义的新状态

**(a) 列表骨架屏**

| 项 | 值 |
|---|---|
| 行数 | 3 |
| 行尺寸 | `height:96px; border-radius:8px; margin:0 0 2px`（与 `.note-card` 完全对齐，避免加载完成后跳动） |
| 底色 | `background:var(--bg-inset)`，**不加 shimmer 渐变**（视觉规格禁用渐变） |
| 节奏 | `animation: pulse 1.4s ease-in-out infinite`，`opacity .55 → .95`，三行同相位（不同相位会像"闪烁故障"） |
| 说明文字 | 骨架上方的 `.sk-label`：`12/18 --muted`，`padding:2px 4px 8px`，文案"正在读取笔记…" |
| 减少动效 | `@media (prefers-reduced-motion: reduce)` → `animation:none; opacity:.8` |
| 出现条件 | `notes.loading`（列表）**或** `notes.searching`（搜索中，见 §7-C3） |

```css
.sk-row { height:96px; border-radius:8px; background:var(--bg-inset); margin:0 0 2px; animation:pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 0%,100%{opacity:.55} 50%{opacity:.95} }
```

**(b) 右栏无选中笔记的空态**（替换 `App.vue:140-142` 的 `📄` 段落）

```css
.right-empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center;
  gap:8px; padding:48px 24px; text-align:center; }
.right-empty .ic { width:40px; height:40px; border-radius:999px; background:var(--bg-inset);
  display:grid; place-items:center; color:var(--muted); }
.right-empty .t  { font-size:12.5px; line-height:18px; color:var(--fg-secondary); }
.right-empty .d  { font-size:12px; line-height:18px; color:var(--muted); max-width:32ch; }
```

- 图标：`file-text` 20px；标题 `.t` = "还没有打开笔记"；说明 `.d` = "在中间列表里选一条开始阅读，或按 Ctrl+N 写一条新的"。
- **不加快捷按钮**：`Ctrl+N` 已在左栏常驻，右栏空态再加一个"写一条"会与左栏主按钮形成第二个实色入口（违反"一个画布一个主操作"）。

**(c) 设置页"AI 未配置 / 测试连接中"页内反馈**（复用现有状态，**不新增功能、不新增 store 字段**）

数据来源只有两个：`settings.aiReady`（`settings.ts:14`，来自 `api.ai.status().ready`）与组件内 `testing`（`SettingsPane.vue:38`）。

| 条件 | 呈现 | 位置 |
|---|---|---|
| `testing === true` | 6px 点 `--info` + "正在测试连接…"；"测试连接"按钮 `:loading` | AI 分组末尾 `.ai-state` |
| `!testing && aiReady` | 6px 点 `--ok` + "配置完整" | 同上 |
| `!testing && !aiReady` | 6px 点 `--warn` + "未配置完整：填好 Base URL / Key / 模型后保存" | 同上 |

```css
.ai-state { display:inline-flex; align-items:center; gap:6px; font-size:11.5px; line-height:16px; color:var(--muted); }
.ai-state .dot { width:6px; height:6px; border-radius:999px; background:var(--ok); box-shadow:0 0 0 3px var(--ok-soft); }
.ai-state.warn .dot { background:var(--warn); box-shadow:0 0 0 3px var(--warn-soft); }
.ai-state.info .dot { background:var(--info); box-shadow:0 0 0 3px var(--info-soft); }
```

**措辞纪律**：`aiReady` 只表示"字段齐全"，**不代表接口连通**（`api.ai.status` 不发起请求）。所以文案只能是"配置完整 / 未配置完整"，**不得写"连接成功"**；真实连通结果仍由 toast 报告（含耗时与模型回复）。左栏 `.ai-status-dot` 同步改用同一套措辞（"AI 未配置" / "deepseek-v4.1-flash · 已就绪"），避免两处两套说法。

---

## 4. 尺寸与内容边界

### 4.1 五档宽度实测表（**修正后**，替代视觉规格 §4.0 的宽度表）

规则：`阅读列 = min(560, 右栏 − 2×padding)`；`padding = 40 if 窗宽 ≥1240 else 24`。

| 窗宽 | 左 | 中 | 右 | 右 padding | 可用宽 | 阅读列 | 额外留白/侧 |
|---|---|---|---|---|---|---|---|
| 1000 | 0 | 320 | 680 | 24 | 632 | **560** | 36 |
| 1100 | 0 | 320 | 780 | 24 | 732 | **560** | 86 |
| 1180 | 236 | 300 | 644 | 24 | 596 | **560** | 18 |
| 1212 | 236 | 336 | 640 | 24 | 592 | **560** | 16 |
| 1320 | 236 | 336 | 748 | 40 | 668 | **560** | 54 |
| 1440 | 236 | 336 | 868 | 40 | 788 | **560** | 114 |

结论：**五档宽度下阅读列恒为 560**，永不进入"364px 窄读"区间；改动集中在"何时隐藏左栏"。

### 4.2 断点与降级规则

```css
/* 基准 */
.workspace { grid-template-columns: 236px 336px minmax(0,1fr); }
/* 中栏先收 36px，保住阅读列 */
@media (max-width:1211px) { .workspace { grid-template-columns: 236px 300px minmax(0,1fr); } }
/* 再藏左栏，中栏回到 320 */
@media (max-width:1179px) { .workspace { grid-template-columns: 0 320px minmax(0,1fr); } .col-left { display:none; } }
/* 窄窗收 padding */
@media (max-width:1239px) { .detail-head,.detail-scroll,.append-dock,.pane-scroll { padding-left:24px; padding-right:24px; } }
```

| 判定 | 数值 | 结论 |
|---|---|---|
| 中栏 300 时头部一行够不够 | 内容宽 276；段控 149 + 工具组 80 = **229** | 余 47px ✓ |
| 中栏 320 | 内容宽 296 | 余 67px ✓ |
| 搜索框输入区（中 320） | 296 − 18(padding) − 16(图标) − 8(gap) = **254** | placeholder 190px ✓ |
| 详情头部（阅读列 560） | 面包屑可用 = 560 − 126(4×28+3×2+8) − 10 = **424** | 见 §4.3 |

### 4.3 详情头部：4 个 28px 图标 + 面包屑会不会挤爆

**在 §4.1 的宽度下不会**（最小 424px 面包屑位）。会爆的是视觉规格原表（1000px → 阅读列 364 → 面包屑位仅 228px）。仍给兜底规则：

| 分类层级 | 面包屑宽度（12px×汉字数 + 分隔） | 处置 |
|---|---|---|
| 1-3 级 | ≈ 170px | 全显示 |
| 4 级 | ≈ 284px | 全显示（<424） |
| 5 级 | ≈ 350px | 全显示（<424） |
| ≥6 级 | >424 | **折叠为 3 段**：`全部 / … / 末两级`，`…` 按钮 `title` 给完整路径，点击跳父级 |

```css
.detail-top-bar .breadcrumb { flex:1; min-width:0; flex-wrap:nowrap; overflow:hidden; }
.breadcrumb button { max-width:14ch; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
```

同时把 `.breadcrumb` 的 `flex-wrap: wrap`（`app.css:787`）改成 `nowrap` —— 现在它一旦换行会把 28px 的 top-bar 撑成 56px，标题整体下移，而 4 个图标仍垂直居中在 56px 中，视觉上"图标浮在空白里"。

### 4.4 列表行内容边界与 meta 收缩顺序

行内可用宽：中栏 336 → `336 − 16(mid-scroll padding) − 22(card padding) = 298`；批量态再减 22（checkbox 14 + gap 8）= **276**；中栏 300 时分别为 **262 / 240**。

| 元素 | 上限 | 实测宽 | 处置 |
|---|---|---|---|
| 标题 | 40 字 | 298/13 ≈ **22 汉字/行** | 40 字必然省略；单行 `ellipsis`，保留前 ~22 字（不改） |
| 摘要 | 2 行 | 298/12 ≈ 24.8 汉字/行 → **约 49 字** | `-webkit-line-clamp:2` 保留 |
| 分类 | `max-width:120` | 120 | 降到 **96**（见下） |
| 标签 | 当前 3 个 | 3×46 + 2×6 = 150 | **限 2 个**（`slice(0,2)`）：2×46 + 6 = 98 |
| 时间 | 不收缩 | 40（"2 天前"） | `flex:none; margin-left:auto` |

meta 行预算（gap 6）：`96(分类) + 6 + 98(2 标签) + 6 + 40(时间) = 246`。

| 场景 | 可用 | 246 是否放得下 |
|---|---|---|
| 中 336 常规 | 298 | ✓ 余 52 |
| 中 336 批量 | 276 | ✓ 余 30 |
| 中 300 常规 | 262 | ✓ 余 16 |
| 中 300 批量 | 240 | ✗ 溢出 6 → 时间被挤到第二行 |

**收缩顺序（严格按此序）**：① 时间 `flex:none` 永不收缩 → ② 分类 `max-width:96` 省略 → ③ 标签容器 `flex:0 1 auto; min-width:0; overflow:hidden`，先裁掉第 2 个标签的尾部 → ④ 仍不够时 `.note-card:has(.check) .cat { max-width:80px }`（批量态专属，Chromium 105+ 支持 `:has`）。

```css
.note-card .meta { flex-wrap:nowrap; overflow:hidden; gap:6px; }
.note-card .meta .cat { flex:0 1 auto; max-width:96px; }
.note-card .meta .mini-tag { flex:0 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.note-card .meta > span:last-child { flex:none; margin-left:auto; }
```

### 4.5 设置页长字段

内容列 640（窄窗 600/632），字段宽即内容列宽。

| 字段 | 风险 | 处置 |
|---|---|---|
| Base URL / 模型名 | 单行 input，600 宽约 46 个拉丁字符，超出后**框内横向滚动**（input 无法省略号） | 保留横向滚动；完整值放 `title`；不要改 textarea（会撑高） |
| 分类 pills | 640 宽约 9 个短 chip/行；20 个 = 3 行 = 87px | **不设 max-height**，允许自然增长，由 `.pane-scroll` 滚动（设内滚会把输入框滚出视野） |
| 长分类路径 chip | 单 chip > 40 汉字 | `.tag-chip { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }` |
| 额外请求头 / MCP key | 3 行 textarea 固定；key 长串 | 不自动增高（避免抖动）；`.kv-inline-note` 的 `word-break:break-all` 保留，前面加 `--font-mono 12.5` |

### 4.6 速记页在 640 高窗口的预算

视口高 **608**（A1）。逐段累加：

| 段 | 高 |
|---|---|
| `.pane-scroll` padding-top | 24 |
| `.pane-head` | 28 |
| head → card 间距 | 16 |
| `.composer-card` padding-top | 16 |
| 输入区 `min-height` | **220** |
| gap | 12 |
| 操作行（36，600 宽不换行） | 36 |
| gap | 12 |
| 提示 1 行（11.5/17） | 17 |
| gap | 12 |
| 提示 2 行（2×17） | 34 |
| card padding-bottom | 16 |
| `.pane-scroll` padding-bottom | 32 |
| **合计** | **475** |

- 608 − 475 = **133px 余量** ✓ 不溢出。
- **最小可用高度 = 515px**（475 + 40 呼吸）；低于此值由 `.pane-scroll` 滚动，**不允许 `.composer-card` 内滚**。
- 输入区必须封顶：`min-height:220px; max-height:min(38vh, 320px); resize:vertical`。否则用户拖高后卡片撑破视口，底部提示与主按钮被推出屏幕（见 §7-C8）。
- 操作行换行阈值：主按钮 110 + 直接存 76 + 语音 36 + checkbox 150 + 3×8 = **396**；内容列 < 420 时（即窗宽 < 1000，达不到）才换行 → 实际上永不换行，`flex-wrap:wrap` 只作兜底。

---

## 5. 动效与反馈规范

### 5.1 白名单内的微交互（保留 / 新增）

| 交互 | 属性 | 时长/曲线 | 备注 |
|---|---|---|---|
| 导航/列表行 hover | `background-color` | 160ms `--ease-out` | 保留 |
| 列表选中切换 | `background-color` | 120ms | 只过渡底色，竖条 `::before` 不做位移 |
| 按钮 hover | `background-color` / `border-color` | 120ms | 主按钮**不做** opacity 过渡，靠 `--accent-hover` |
| 分段控切换 | `background-color` + `box-shadow` | 160ms | 中性白药丸，不加位移 |
| 分类 caret | `transform: rotate(90deg)` | 140ms | 唯一允许的 transform 之一 |
| 弹层出现 | `opacity` + `transform: scale(.98)→1` | 200ms | 仅 `.keys-pop` |
| 提示条出现 | `opacity` 0→1 | 120ms | 不做高度动画（会引起列表跳动） |
| 搜索进度条 | `width` | 240ms | 见 §5.4 |
| 骨架脉冲 | `opacity` | 1.4s infinite | 见 §3.2 |
| 浮窗抖动 | `transform: translateX` | 240ms | `q-shake` 保留 |

**不做**：右栏视图切换过渡、列表行 hover 位移、任何 `filter: brightness()`、任何 `transition: all`。

### 5.2 切换笔记时右栏要不要过渡 —— 结论

**不要。** 三条理由：① `DetailPane` 以 `:key="note.id"` 重挂载（`App.vue:139`），任何淡入都会让"按 ↓ 快速扫读"变成"每按一次等 200ms"；② 组件已有 `scrollTo({top:0})`（`DetailPane.vue:33`），淡入会与之叠加成"先闪一下再跳顶"；③ ↑↓ 是高频连发操作，动画会累积成拖影。**唯一例外**：`.detail-scroll` 的滚动复位改瞬时（去掉平滑），保证"选中即见首行"。

### 5.3 追加成功后的 dock 行为

| 步骤 | 行为 |
|---|---|
| 点击"追加记录" | 按钮 `loading`（宽度不变，文字换 `loader` 12 旋转） |
| 成功 | textarea 清空、按钮恢复、`ElMessage.success('已追加')`；`.detail-scroll` **瞬时**滚到底部（新段落可见） |
| 失败 | textarea **保留原文**、toast `--danger`、按钮恢复 |
| 不做 | 不清空后失焦（用户可能连续追加）、不给新段落加高亮（需要给段落加类，成本 > 收益） |

### 5.4 搜索进度的呈现

视觉规格 §5.4 只说"可选 2px 细进度条"，这里定死：

- **有 `searchProgress`（AI 分批复核）**：确定性进度条，`width = done/total × 100%`，240ms 过渡，嵌在 `.search-hint-bar` 底部（`::after`，不新增 DOM）。
- **无 progress（字面搜索，通常 <300ms）**：不显示进度条，只显示文字"正在检索…"（闪一下就没，比假进度条诚实）。
- 错误态：进度条切 `--danger`，宽度 100%。

```css
.search-hint-bar { position:relative; overflow:hidden; }
.search-hint-bar::after { content:''; position:absolute; left:0; bottom:0; height:2px;
  width:var(--p,100%); background:var(--info); transition:width 240ms var(--ease-out); }
.search-hint-bar.err::after { background:var(--danger); }
```

模板绑 `:style="{ '--p': notes.searchProgress ? (notes.searchProgress.done / notes.searchProgress.total * 100) + '%' : '100%' }"`。

---

## 6. 交付给工程师的验收脚本

### 6.1 静态可查（`rg` 能得到结论）

| # | 检查 | 命令（仓库根执行） | 通过标准 |
|---|---|---|---|
| S1 | 无 emoji 图标 | `rg -n "[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}\x{2B00}-\x{2BFF}]" src/renderer/src` | 0 命中 |
| S2 | 无 `transition: all` / 无 brightness / 无 hover 位移 | `rg -n "transition:\s*all\|filter:\s*brightness\|translateY\(-\|scale\(1\.0[2-9]" src/renderer/src` | 0 命中（`q-shake` 的 `translateX` 除外） |
| S3 | 无 10px 中文、10.5px 仅 kbd | `rg -n "font-size:\s*(9\|10\|10\.5)px" src/renderer/src` | 10/9px 0 命中；10.5px 只允许 `styles/theme.css` 的 `kbd` |
| S4 | 无 ≥13px 圆角、无 uppercase、废弃令牌清零 | `rg -n "border-radius:\s*(1[3-9]\|[2-9][0-9])px\|text-transform:\s*uppercase\|var\(--accent-grad\)\|var\(--accent-glow\)\|var\(--accent-2\)\|var\(--chip" src/renderer/src` | 0 命中 |
| S5 | 三栏列宽 | `rg -n "grid-template-columns" src/renderer/src/styles/app.css` | 含 `236px 336px`、`236px 300px`、`0 320px` 三条 |
| S6 | 1px 结构线 ≤6 处 | `rg -n "1px solid var\(--line\)" src/renderer/src/styles` | ≤6，且全部属于白名单（中↔右、输入边、foot 边、代码块边等） |
| S7 | icon-only 按钮有可访问名 | `rg -c "aria-label" src/renderer/src/components` | 每个含 icon-only 按钮的文件 ≥1，总数 ≥12 |
| S8 | 列表行语义 | `rg -n "role=\"option\"|aria-activedescendant" src/renderer/src/components` | 各 1 命中（NoteCard / NoteList） |
| S9 | 骨架屏存在 | `rg -n "sk-row|@keyframes pulse" src/renderer/src` | ≥2 命中 |
| S10 | 行高一致 | `rg -n "min-height:\s*96px" src/renderer/src` | 1 命中（`.note-card`） |
| S11 | 焦点环覆盖 | `rg -n ":focus-visible" src/renderer/src/styles` | ≥6 个选择器（nav / cat / 按钮 / tool / icon / swatch） |

### 6.2 需截图确认（逐张判定）

| # | 场景 | 尺寸 | 判定标准 |
|---|---|---|---|
| V1-8 | 详情视图 × 4 主色 × 明暗 | 1320×860 | 标题 22px；面包屑不换行；4 图标等距 28px；选中行竖条可见；正文 560 居中 |
| V9 | 速记（浅 / 深） | 1320×860 | 输入区 220；操作行单行；提示恰好 2 行；主按钮唯一实色 |
| V10 | 状态（浅 / 深） | 1320×860 | 分组头 14.5/600；空态图标在 40 圆内；无 emoji |
| V11 | 设置（浅 / 深） | 1320×860 | 6 组无横线（只靠 28px 间距）；控件高 32；`.ai-state` 三态之一可见 |
| V12 | 三视图窄窗 | **1000×640** | 左栏消失；中 320；右 680；阅读列 560；面包屑 3 段折叠生效 |
| V13 | 焦点环 ×5 | 1320×860 | 分别 Tab 到 `.sys-nav-item` / `.cat-item` / `.tool-btn` / `.icon-btn` / `.seg-btn`，环完整不被裁；选中行环为中性色 |
| V14 | 骨架屏 | 1320×860（DevTools 限速） | 3 行高 96、圆角 8、底色 inset；无 shimmer |
| V15 | 批量 + 搜索中叠加 | 1320×860 | 头部总高 172；三块（搜索行 / 提示条 / 批量条）互不重叠；列表未被推出视口 |
| V16 | 长内容压力 | 1320×860 | 标题 60 字 + 6 级分类 + 5 标签 + 200 字 URL：标题单行省略、面包屑 3 段、meta 不换行、URL 框内滚动不撑高 |

---

## 7. 冲突处置（8 条）

### C1 · 宽度表自相矛盾，且断点造成"窗口变窄阅读列反而变宽"

**冲突点**：`spec-visual.md:422-424` 同时写了"<1100 → `0 / 320 / 1fr`（隐藏左栏）"和"1000px 宽时右栏 444 → 内容 364"。两者不可能同时成立。

**证据**：`app.css:1405-1412` 现网 `@media (max-width:1100px)` 隐藏左栏，故 1000 时右栏 = 1000 − 320 = **680**，不是 444。另：按原表 `1101px` 时右栏 = 1101 − 236 − 320 = 545（阅读列 465），`1100px` 时右栏 = 780（阅读列 560）—— **1px 之差阅读列跳 95px**；同理 `1179 → 1180`（336 换 320）会让阅读列从 543 变 528，**缩窗反而变宽 15px**。

**修正建议**：整表替换为 §4.1（1000/1100/1180/1212/1320/1440 六行），断点改为 `1211`（中栏 336→300）与 `1179`（左栏 →0），padding 断点 `1239`。三档阅读列恒为 560，无跳变。附带删掉规格中"内容 364"一句。

### C2 · 中栏头部 92px 未计入 28px 搜索提示条，与 §8 验收阈值冲突

**冲突点**：`spec-visual.md:452` 把 `.mid-top` 定为 `12+36+10+24+10=92`；`:462` 又规定 `.search-hint-bar` 高 28 且在 `.mid-top` 内；`:780` 验收要求"中栏头部高度 ≤92px（批量模式 ≤134px）"。三处不能同时满足。

**证据**：`NoteList.vue:156-165` 提示条与 `:184-189` 批量条都在 `.mid-top` 内，二者可**同时出现**（搜索中开批量）。实高 = 12 + 36 + 10 + 24 + 10 + (28+10) + (32+10) = **172**。批量单开 = 92+42 = 134 ✓，但搜索+批量 = 172 > 134。

**修正建议**：验收阈值改三档：**基准 92 / 单条 130（92+38）/ 双条 172**。同时 `.mid-top` 的 `gap` 由 10 降为 **8**，得 12+36+8+24+10 = 90，给提示条留 2px 余量；`.search-hint-bar` 高度 28 → **26**（文字 11.5/16 + 上下 5）。文案"≤92px"改为"≤90px"。

### C3 · 搜索中列表会闪出"没有匹配的笔记"错误空态

**冲突点**：视觉规格 §5.4 只定义了"加载中 = 骨架"，但没区分"首次加载"与"搜索中"；状态矩阵里"搜索中"在列表列是空的。

**证据**：`notes.ts:244-245` 在 `runSearch` 开头把 `searchNotes = []`、`searchActive = true`；`visible` 因此为空；`NoteList.vue:245-251` 的 `v-else` 分支立刻渲染"没有匹配的笔记，换个说法试试"。AI 搜索通常 3–15 秒，用户在这段时间看到的是**"搜不到"的结论**，会直接改词重搜。

**修正建议**：`NoteList.vue:200` 的 `v-if="notes.loading"` 改为 `v-if="notes.loading || notes.searching"`，渲染 §3.2 的 3 行骨架 + `.sk-label` 文案切为"正在检索…"（有 `searchProgress` 时追加"（第 n/m 批）"）。骨架行数与列表原行高 96 一致，结果返回时无跳动。零新增状态。

### C4 · 列表行 `min-height:96` 与 meta 换行：实际会到 112

**冲突点**：`spec-visual.md:473` 定 `min-height:96`；`:479-482` 又允许 5 个标签 + 分类（max 120）+ 时间同排。

**证据**：`.note-card .meta` 当前 `flex-wrap:wrap`（`app.css:621`），`NoteCard.vue:21` 取 `slice(0,3)`。中栏 336 时 meta 可用 **298**，需求 = 120 + 3×46 + 2×6 + 6×3 + 40 = **340** → 必然换行，行高 96 + 16 = **112**，列表密度波动；中栏 300 时更差（262）。

**修正建议**：① `.meta { flex-wrap:nowrap; overflow:hidden }`；② 分类 `max-width` 120 → **96**；③ 标签 `slice(0,3)` → `slice(0,2)`；④ 时间 `flex:none; margin-left:auto`；⑤ 批量态 `.note-card:has(.check) .cat { max-width:80px }`。改后预算 246 ≤ 276（最紧场景 240 差 6，由 ⑤ 兜住）。详见 §4.4。

### C5 · 详情头部去掉 `border-bottom` 后的三个连带问题

**冲突点**：`spec-visual.md:494` 要求 `.detail-head` "无 border-bottom"，`:495` 面包屑链接用 `--accent`，`:498` `.detail-scroll` 上内边距 20。

**证据**（三个独立问题）：① **无遮挡** —— `.detail-head` 与 `.detail-scroll` 是两个同级块（`DetailPane.vue:97,128`），滚动发生在 `.detail-scroll` 内部，内容不会真钻到头部下面，但滚动后正文首行紧贴头部末行（meta），中间只有 20px，**读起来像同一段**，加边框又违反"1px 线 ≤6"；② **两个高饱和区** —— 面包屑 3–5 个 accent 链接 + 4 个 accent hover 图标，全在 22px 标题上方 28px 内，抢标题；③ **换行撑高** —— `.breadcrumb { flex-wrap:wrap }`（`app.css:787`）在 6 级分类时换行，top-bar 28 → 56，4 个图标垂直居中在 56 里，标题被推低。

**修正建议**：① 不加边框，改**顶部渐隐遮罩** `.detail-scroll { mask-image: linear-gradient(to bottom, transparent 0, #000 12px) }`（纯 CSS、无新增 DOM；静止时不可见，因为 `padding-top:20` > 12）；② 面包屑按钮默认 `--fg-secondary`，hover 才 `--accent`，当前层级用 `--fg` 500，accent 只留给"可点"的即时反馈；③ `.breadcrumb { flex-wrap:nowrap; flex:1; min-width:0; overflow:hidden }` + 单段 `max-width:14ch` + ≥6 级折叠（§4.3）。

### C6 · 列表行的 `focus-visible` 规则是死代码，与验收清单冲突

**冲突点**：`spec-visual.md:477` 给 `.note-card` 写了 `outline:2px solid var(--accent); outline-offset:-2px`，同句又说"行本身不 `tabindex`"；`:591` 的状态矩阵与 `:785` 的验收"Tab 有 2px 焦点环"都暗示列表行有焦点态。

**证据**：`NoteCard.vue:25` 是 `<div class="note-card" @click>`，无 `tabindex`，`:focus-visible` 永不命中；键盘用户按 ↑↓ 后焦点仍在 `<body>`，屏幕阅读器读不到当前选中项。

**修正建议**：删除该行 CSS，改为语义化（§2.3）：`.note-card` 加 `tabindex="-1"` + `role="option"` + `aria-selected`，容器加 `role="listbox"` + `aria-activedescendant`。验收项从"列表行有焦点环"改为"↑↓ 后 `aria-activedescendant` 指向当前行"。**不要**改成 `tabindex="0"`（理由见 §2.3 三条）。

### C7 · 全局快捷键未按视图 / 弹窗分区，导致跨视图误触

**冲突点**：视觉规格只约束了"键盘说明与 Esc 层级"，没有定义"哪些视图下哪些键有效"；体验上这比任何像素问题都严重。

**证据**：`App.vue:51-131` 的 `isTyping()`（`:39-43`）只拦 `INPUT/TEXTAREA/contentEditable`，于是：编辑弹窗打开、焦点在 `el-select` 或按钮上时，按 `E` 会再次 `ui.edit()`（弹窗重挂载、表单回滚为原值，输入丢失），按 `C` 复制正文，按 `Enter` 把右栏切到 compose；设置页按 `Enter` → `notes.setView('detail')`（`:114`），用户正在改 Base URL 却被切走；`↑↓` → `notes.move()` 改选中并强制切 detail（`notes.ts:281`），状态页同理。

**修正建议**（6 行，`App.vue` 内）：

```ts
if (e.key === 'Escape') { /* …现有层级… */ }
if (ui.editingId || ui.showKeys) return          // 弹窗/说明层内，除 Esc 外全部短路
if (notes.view === 'settings' || notes.view === 'status') return  // 表单/列表页不接管 ↑↓ Enter E C
```

放在 `isTyping` 判断之后、`switch` 之前；`Ctrl+*` 分支在其上方不受影响。**不改变任何既有键位与 Esc 顺序**，只缩小作用域。

### C8 · 速记页 220px 输入 + `resize` 在 640 高窗口会顶出主按钮；语音 disabled 无法被键盘发现

**冲突点**：`spec-visual.md:528` 把输入区从 168 提到 `min-height:220`，`:530` 把提示合并为 2 行，`:573` 又要求浮窗 232；但没给主窗速记页的最大高度与滚动归属。

**证据**：`ComposePane.vue:96-105` 的 textarea 是 `resize:vertical`（`app.css:1122`）且无 `max-height`。按 §4.6 预算，608 视口下正常态 475（余 133）；用户把输入区拖到 380 时总高 635 > 608，`.pane-scroll` 出现滚动，**主按钮"AI 分析并保存"滚出首屏**——而它是本页唯一主操作。另：语音按钮 `:disabled="!voice.ready"`（`ComposePane.vue:116`）在 disabled 状态下不可聚焦，键盘用户 Tab 时"语音"凭空消失，也无从得知原因。

**修正建议**：① `.composer-card .plain-input { min-height:220px; max-height:min(38vh, 320px); resize:vertical }` —— 拖到顶就停；② 明确**滚动归属**：只有 `.pane-scroll` 滚动，`.composer-card` 不设 `overflow`，最小可用高 515px；③ 语音按钮保留 `disabled` 的**视觉**（40% + `cursor:not-allowed`）但必须让原因可见 —— 在提示第 2 行尾部追加"· 语音未启用"（`ComposePane.vue:124` 的 `micHint` 已有此文案，只需保证 2 行合并后仍保留），段控里的语音按钮同理（`NoteList.vue:144-152`）。

---

## 8. 给工程师的实现顺序（依赖驱动）

| 阶段 | 内容 | 为什么这个顺序 |
|---|---|---|
| **P0 · 先定骨架** | C1 宽度表与断点 → C2 头部三档高度 → C7 快捷键分区 → §2.3 列表行语义 → §3.2 骨架屏（含 C3） → §3.3 右栏空态 | 这四项决定所有后续像素计算；先改断点，后面的 padding/阅读列才不会白算两次 |
| **P1 · 再定密度** | C4 meta 收缩 + 标签限 2 → C5 详情头（mask + 面包屑中性色 + nowrap） → §2.4 焦点环全套 → §2.7 aria-label 全量 → §3.4 设置页 `.ai-state` → §5.4 搜索进度条 | 都是"局部替换"，不动结构，可并行 |
| **P2 · 收尾** | C8 速记 max-height + 语音提示 → §5.1 动效收敛（去 `transition:all`、去位移） → §2.1 K2 `scrollIntoView` → §2.6 弹窗回焦 → MdEditor 工具栏 Tab 精简（需产品确认） | 体验增益小、回归面大，放最后 |
| **验收** | §6.1 全部 `rg` 清零 → §6.2 16 张截图 → 1000×640 单独过一遍 | 静态检查可在每次提交跑，截图在 P1/P2 各做一轮 |

**给实现者的三条硬提醒**：

1. `:has()` 只用在 C4 的批量态（Chromium 105+，Electron 30 已满足），不要扩散到别处。
2. 任何新选择器都必须同时写浅/深两套验证（`--bg-active` 上不出现 `--muted`）。
3. 改 `grid-template-columns` 时，`minmax(0,1fr)` 的 `0` 不能省，否则右栏在长 URL 笔记上会被撑宽。
