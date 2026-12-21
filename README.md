# 典记 · 桌面版

**随手记一句话，AI 自动归档归类、打标签；以后用一句话就能找回来。**

[![CI](https://github.com/Mi-liu/dianji-desktop/actions/workflows/ci.yml/badge.svg)](https://github.com/Mi-liu/dianji-desktop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Mi-liu/dianji-desktop?label=release)](https://github.com/Mi-liu/dianji-desktop/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D4?logo=windows11&logoColor=white)](#下载安装)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](#license)

![典记主界面](docs/screenshots/main.png)

## 这是什么

典记是一款面向 Windows 的本地桌面记事本。它想解决的是「记的时候不想分类，找的时候又找不到」：

- **记的时候不用管结构**：`Alt+Space` 唤起速记浮窗，写完一句按回车就收下；
- **归类交给 AI**：保存后在后台自动生成标题、摘要、分类路径和标签，失败也能随时重试；
- **找的时候直接问**：像问同事一样描述「上次那个露营装备清单放哪了」，AI 检索会翻出对应笔记；也支持关键词字面搜索兜底；
- **数据全在本地**：一条笔记一个 JSON 文件，放在自己的电脑上，不依赖任何云端账号。

它是 uTools 插件版的重写，从「宿主插件」变成了独立桌面应用，技术栈为 Electron + Vue 3 + TypeScript。

## 功能特性

### 随手记，不打断思路
- 全局快捷键 `Alt+Space` 随时唤起速记浮窗，`Enter` 保存、`Esc` 关闭
- 主界面 `Ctrl+N` 新建笔记，新建时可让 AI 先把正文整理成易读的 Markdown
- 支持语音转写（Windows 系统听写或 OpenAI 兼容转写接口）

### AI 自动归类，不用手动建目录
- 保存后后台调用模型，自动产出标题、摘要、分类路径与标签
- 归类中的笔记有独立状态，失败可在「待归类 / 异常」里批量重试
- 「AI 整理正文」可以逐条把已有笔记整理成 Markdown（表格、小标题等），原始录入自动留底、随时回看

### 一句话找回
- **AI 检索**：用自然语言描述要找什么，由模型从笔记里检索并作答
- **字面检索**：关键词直接过滤，速度更快，也能和分类、标签叠加
- 侧栏分类目录自动从笔记里聚合，标签随笔记维护

### 整理、回收与迁移
- **回收站**：删除先进回收站，可设置保留 5 / 15 / 30 天或永不保留；支持单条/全部还原、彻底删除与清空
- **导入导出**：按分类导出为 Markdown 目录；也可以把之前导出的目录再导入回来
- **旧版迁移**：启动时自动从旧版数据目录补齐缺失的笔记与设置，不覆盖新数据

### 用起来舒服的细节
- Markdown 渲染与编辑，支持代码高亮、公式与表格；整理后的正文与原始录入可一键切换
- 内置静蓝、青碧、暖橙、玫红四套配色，支持自定义主题、暗色模式与跟随系统
- 底部状态栏显示当前版本号与更新状态，应用内可直接检查、下载并重启更新
- 单实例运行、系统托盘、全局快捷键

### 和 AI 客户端打通
- 内置 MCP HTTP 服务，Claude Code、Cursor 等支持 MCP 的客户端可以直接搜索、读取、写入你的笔记

## 界面预览

### 主界面：三栏工作台

左侧分类导航，中间笔记列表，右侧阅读与编辑；底部状态栏显示版本号与更新入口。

![主界面](docs/screenshots/main.png)

### 速记浮窗：想到什么先写下来

`Alt+Space` 唤起，`Enter` 直接保存，AI 会在后台完成归类。

![速记浮窗](docs/screenshots/quick-capture.png)

### AI 归类状态：等待归类与失败重试

集中查看等待归类和归类失败的笔记，也可以在这里一键用 AI 整理全部笔记正文。

![AI 归类状态](docs/screenshots/ai-status.png)

## 下载安装

1. 前往 [GitHub Releases](https://github.com/Mi-liu/dianji-desktop/releases/latest) 下载最新版安装包 `dianji-desktop-setup-<version>.exe`
2. 系统要求：Windows 10 / 11（x64）
3. 运行安装包，可选择安装目录，按需创建桌面与开始菜单快捷方式

**关于更新**

- 应用启动后会自动检查新版本，也可以在底部状态栏点「检查更新」手动检查
- 新版本会在后台下载，就绪后点「重启更新」自动覆盖安装并重启；直接运行新安装包覆盖安装也可以
- 安装包目前没有做代码签名，首次运行时 Windows SmartScreen 可能提示「未知发布者」，选择「仍要运行」即可

## 快捷键

| 场景 | 按键 |
| --- | --- |
| 任意位置唤起速记浮窗 | `Alt+Space`（可在设置里修改） |
| 保存当前输入 | `Enter`（浮窗 / 主界面输入框） |
| 输入框内换行 | `Shift+Enter` / `Ctrl+Enter` |
| 新建笔记 | `Ctrl+N` |
| 搜索 | `Ctrl+F` 或 `/` |
| 设置 | `Ctrl+5` |
| 关闭浮窗 | `Esc` |

## 数据与隐私

- **笔记**：`%APPDATA%\dianji-desktop\notes\<id>.json`，一条笔记一个文件；写入先写 `.tmp` 再重命名，避免写坏
- **设置**：`%APPDATA%\dianji-desktop\settings.json`，API Key 只保存在本机这个文件里
- **备份 / 同步**：直接拷贝 `notes` 目录即可（放进坚果云、OneDrive 之类的同步盘就能跨设备）
- **回收站**：删除的笔记默认不立刻删文件，而是写入 `deletedAt` 留在 `notes` 目录；保留天数在「设置 → 数据」里选择（永不保留 / 5 天 / 15 天 / 30 天，默认 30 天），到期自动彻底删除
- 所有 AI 请求由你自己的模型服务地址发出，应用没有自建后端

## 连接 MCP（让 Claude Code / Cursor 读写笔记）

在「设置 → 桌面集成」里可以看到端口和密钥，把下面这段贴进客户端的 MCP 配置：

```json
{
  "mcpServers": {
    "dianji": {
      "type": "http",
      "url": "http://127.0.0.1:3777/mcp",
      "headers": { "x-mcp-key": "<设置里的 key>" }
    }
  }
}
```

提供 9 个工具：`search_notes` / `get_note` / `list_notes` / `list_categories` / `save_note` / `append_note` / `update_note` / `delete_note` / `note_stats`。
服务只监听 `127.0.0.1`，且必须携带 `Authorization: Bearer <key>` 或 `x-mcp-key`。

## 从 uTools 插件版迁移旧笔记

utools.db 底层是 PouchDB（LevelDB），不能直接读文件，所以带了一个一次性迁移脚本：

```bash
npm i -D classic-level                # 只有迁移需要，不进打包产物
npm run import:utools -- --dry-run    # 先看能导多少条
npm run import:utools                 # 真正写入 %APPDATA%\dianji-desktop\notes
```

脚本做的事：

- 自动扫描 `%APPDATA%\uTools\database\*`，**先复制副本再读**（uTools 正在运行时 LOCK 被占用，直接读会失败，也保证不动原库）
- 从 `document-store` 取所有未删除的 `/note/` 文档，再按 winning rev 去 `by-sequence` 拼回正文
- 只认带有 `text` / `createdAt` 字段的文档，其他插件的数据会跳过并在输出里标 `×`
- 开发版和正式版两个命名空间会各存一份，按笔记后缀去重，保留更新时间新的
- 写入时带 `--overwrite` 才覆盖同名笔记，默认跳过已存在的，可反复执行

可选参数：`--db <目录>` 指定某个 database 子目录，`--namespace <ns>` 只导某个插件命名空间，`--out <目录>` 导到别处（先备份成 JSON）。

为什么不做成界面里的按钮：读 LevelDB 需要原生模块（`classic-level`），一旦变成运行期依赖，整个应用就要为 Electron ABI 重新编译，破坏「零原生依赖、目录可直接拷」的设计。迁移是一次性动作，脚本更合适。

## 开发

技术栈：Electron 45 + Vue 3 + TypeScript + Vite（electron-vite）+ Element Plus + Pinia。

### 跑起来

```bash
npm install
npm run dev          # 开发模式，热更新
npm run build        # 类型检查 + 构建到 out/
npm run pack:win     # 构建 + 打 NSIS 安装包到 release/<version>/
npm run pack:dir     # 只出免安装目录（调试用，启动快）
```

首次 `npm install` 会触发 `electron-builder install-app-deps`（本项目无原生依赖，几乎瞬间完成）。

想先看看有数据的样子：把仓库里 `samples/*.json` 拷进 `notes` 目录再启动即可（5 条演示笔记，可随时删）。

### 目录结构

```
src/
├─ main/                 主进程：所有 IO、AI 调用、桌面能力
│  ├─ index.ts           启动入口（单实例、托盘、快捷键、MCP、更新）
│  ├─ settings.ts        设置读写（userData/settings.json），默认值与模型预设
│  ├─ store.ts           笔记存储：一条笔记一个 JSON 文件 + 内存索引
│  ├─ notes.ts           增删改查、合并、批量操作、后台归类任务
│  ├─ search.ts          AI 检索 / 字面检索的统一入口
│  ├─ ai.ts              归类 prompt、检索打分、模型列表拉取
│  ├─ text.ts            标题推导、摘要、分类路径归一化、中文分词式打分
│  ├─ catalog.ts         分类树与标签统计
│  ├─ export.ts          导出 Markdown（按分类建目录）
│  ├─ import.ts          导入已导出的 Markdown 目录
│  ├─ asr.ts             语音转写（系统听写 / OpenAI 兼容接口）
│  ├─ mcp.ts             内置 MCP HTTP 服务（127.0.0.1 + Bearer 鉴权）
│  ├─ windows.ts         主窗口 / 速记浮窗的创建与显隐
│  ├─ tray.ts            托盘菜单
│  ├─ shortcuts.ts       全局快捷键（Alt+Space 唤起速记）
│  ├─ updater.ts         electron-updater 检查更新
│  └─ devshot.ts         开发自检截图（仅在设置 DIANJI_SHOT 时生效）
├─ preload/              contextBridge 暴露 window.api（唯一 IPC 出入口）
├─ renderer/             Vue 三栏工作台 + 速记浮窗两套页面
└─ shared/               三端共用的类型与 API 契约
```

### 分支与发布（GitHub Flow）

只保留一个长期分支 `main`，所有改动走短期分支 + PR，合并后删除分支。

1. 从最新 `main` 切分支：`git checkout main && git pull && git checkout -b feat/xxx`（修复用 `fix/xxx`）
2. 提交并推送分支：`git push -u origin feat/xxx`
3. 开 PR 到 `main`，等 CI（GitHub Actions `CI`：`npm run build`）通过后合并
4. 需要发版时在 `main` 上打 tag：

```bash
npm version patch        # 或 minor / major；会改 package.json 并打 v1.0.2 等标签
git push --follow-tags
```

推送 `v*` 标签后，Actions 的 `Release` 工作流会在 `windows-latest` 上云端打包 `dianji-desktop-setup-<version>.exe`：

- 用 `gh` CLI 创建**单个** GitHub **Draft Release**（避免 electron-builder 并行上传产生重复草稿），上传安装包、`latest.yml`、`.blockmap`
- 自动根据 `上一标签..当前标签` 之间的提交生成中文更新说明，标题为「典记 vX.Y.Z」；所以发版前先提交 `feat:` / `fix:` 之类的改动，再单独提交版本号，说明里就能列出变化
- 到仓库 Releases 页面检查后点 **Publish release**，应用内自动更新即可发现新版本
- 想完全自动发布，把 `Release` 工作流里创建草稿那步的 `--draft` 去掉即可

也可以在 Actions 页面手动运行 `Release`（Run workflow）：只打包并把安装包传到本次运行的 Artifacts，不创建 Release。

注意：`Release` 工作流用 `GITHUB_TOKEN` 发布，仓库需允许 Actions 读写（Settings → Actions → General → Workflow permissions 选 Read and write，或保持工作流里的 `permissions: contents: write`）。私有仓库在 GitHub Free 下每月有 2000 分钟额度，Windows 运行器按 2 倍计费。

### 自动更新说明

`electron-builder.yml` 的 `publish` 已指向 GitHub Releases（`Mi-liu/dianji-desktop`）。安装包发布到 GitHub Releases（且已「Publish release」而非草稿）后，应用内「检查更新」即可通过 `electron-updater` 下载并提示重启安装：

- 只有 NSIS 安装版会检查更新，开发模式与 `pack:dir` 免安装目录会跳过
- 每次发版必须提升 `package.json` 版本号，否则客户端会认为已是最新
- 仓库需要是公开的，客户端才能匿名读取 `latest.yml` 与安装包

## 已知边界

- 旧的 uTools 数据走 `npm run import:utools` 迁移（见上文），不再需要手动处理。
- Windows 系统听写依赖 `System.Speech`（PowerShell 调 WinRT），中文识别质量取决于系统语音包，建议使用 OpenAI 兼容的转写接口替代。
- 目前只提供 Windows x64 安装包。

## License

MIT
