# 典记 · 桌面版

随手记一句话，AI 自动归档归类打标；以后用一句话就能找回来。这是 uTools 插件版的重写，从「宿主插件」变成独立桌面应用。

技术栈：Electron 45 + Vue 3 + TypeScript + Vite（electron-vite）+ Element Plus + Pinia。

## 跑起来

```bash
npm install
npm run dev          # 开发模式，热更新
npm run build        # 类型检查 + 构建到 out/
npm run pack:win     # 构建 + 打 NSIS 安装包到 release/<version>/
npm run pack:dir     # 只出免安装目录（调试用，启动快）
```

首次 `npm install` 会触发 `electron-builder install-app-deps`（本项目无原生依赖，几乎瞬间完成）。

## 分支与发布（GitHub Flow）

只保留一个长期分支 `main`，所有改动走短期分支 + PR，合并后删除分支。

1. 从最新 `main` 切分支：`git checkout main && git pull && git checkout -b feat/xxx`（修复用 `fix/xxx`）
2. 提交并推送分支：`git push -u origin feat/xxx`
3. 开 PR 到 `main`，等 CI（GitHub Actions `CI`：`npm run build`）通过后合并
4. 需要发版时在 `main` 上打 tag：

```bash
npm version patch        # 或 minor / major；会改 package.json 并打 v0.1.1 等标签
git push --follow-tags
```

推送 `v*` 标签后，Actions 的 `Release` 工作流会在 `windows-latest` 上云端打包 `dianji-desktop-setup-<version>.exe`：

- 创建单个 GitHub **Draft Release**（由 `gh` CLI 串行上传，避免 electron-builder 并行上传产生重复草稿），并上传安装包、`latest.yml`、`.blockmap`
- 到仓库 Releases 页面检查后点击 **Publish release**，应用内自动更新即可发现新版本
- 想完全自动发布，把 `electron-builder.yml` 里 `publish.releaseType` 改成 `release`

也可以在 Actions 页面手动运行 `Release`（Run workflow）：只打包并把安装包传到本次运行的 Artifacts，不创建 Release。

注意：`Release` 工作流用 `GITHUB_TOKEN` 发布，仓库需允许 Actions 读写（Settings → Actions → General → Workflow permissions 选 Read and write，或保持工作流里的 `permissions: contents: write`）。私有仓库在 GitHub Free 下每月有 2000 分钟额度，Windows 运行器按 2 倍计费。

## 目录结构

```
src/
├─ main/                 主进程：所有 IO、AI 调用、桌面能力
│  ├─ index.ts           启动入口（单实例、托盘、快捷键、MCP、更新）
│  ├─ settings.ts        设置读写（userData/settings.json），默认值与模型预设
│  ├─ store.ts           笔记存储：一条笔记一个 JSON 文件 + 内存索引
│  ├─ notes.ts           增删改查、合并、批量操作、后台归类任务
│  ├─ search.ts          AI 检索 / 字面检索的统一入口
│  ├─ ai.ts              归类 prompt、检索打分、模型列表拉取
│  ├─ text.ts           标题推导、摘要、分类路径归一化、中文分词式打分
│  ├─ catalog.ts         分类树与标签统计
│  ├─ export.ts          导出 Markdown（按分类建目录）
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

## 数据放在哪

- 笔记：`%APPDATA%\dianji-desktop\notes\<id>.json`，一条一个文件，先写 `.tmp` 再 rename，写不坏。
- 设置：`%APPDATA%\dianji-desktop\settings.json`，API Key 只存这里，不上传。
- 备份/同步：直接拷 `notes` 目录即可（丢进坚果云/OneDrive 就是跨设备同步）。
- 回收站：删除的笔记默认不立刻删文件，而是写入 `deletedAt` 留在 `notes` 目录；保留天数在「设置 → 数据」里单选（永不保留 / 5 天 / 15 天 / 30 天，默认 30 天），到期自动彻底删除。侧栏「回收站」里可以单条/全部还原、彻底删除或清空；列表、搜索、统计只包含未删除的笔记。选「永不保留」后删除不会进回收站（直接彻底删除、确认框会提示不可恢复），侧栏隐藏回收站入口，回收站里已有的笔记也会被清空。

想先看看有数据的样子：把仓库里 `samples/*.json` 拷进 `notes` 目录再启动即可（5 条演示笔记，可随时删）。

## 从 uTools 插件版迁移旧笔记

utools.db 底层是 PouchDB（LevelDB），不能直接读文件，所以带了一个一次性迁移脚本：

```bash
npm i -D classic-level          # 只有迁移需要，不进打包产物
npm run import:utools -- --dry-run   # 先看能导多少条
npm run import:utools                # 真正写入 %APPDATA%\dianji-desktop\notes
```

脚本做的事：

- 自动扫描 `%APPDATA%\uTools\database\*`，**先复制副本再读**（uTools 正在运行时 LOCK 被占用，直接读会失败，也保证不动原库）。
- 从 `document-store` 取所有未删除的 `/note/` 文档，再按 winning rev 去 `by-sequence` 拼回正文。
- 一个库里往往有别的插件也用 `<ns>/note/id` 这种 id，所以只认「文档带 `text` / `createdAt` 字段」的那批，其余跳过并在输出里标 `×`。
- 开发版和正式版两个命名空间会各存一份，按笔记后缀去重，留更新时间新的。
- 写入时 `--overwrite` 才覆盖同名笔记，默认跳过已存在的，可反复执行。

可选参数：`--db <目录>` 指定某个 database 子目录，`--namespace <ns>` 只导某个插件命名空间，`--out <目录>` 导到别处（先备份成 JSON）。

为什么不把它做成界面里的按钮：读 LevelDB 需要原生模块（`classic-level`），一旦变成运行期依赖，整个应用就要为 Electron ABI 重新编译，破坏「零原生依赖、目录可直接拷」的设计。迁移是一次性动作，脚本更合适。

## 快捷键

| 场景 | 按键 |
| --- | --- |
| 随便什么地方唤起速记浮窗 | `Alt+Space`（可在设置里改） |
| 保存当前输入 | `Enter`（浮窗 / 主界面输入框） |
| 输入框内换行 | `Shift+Enter` / `Ctrl+Enter` |
| 新建笔记 | `Ctrl+N` |
| 搜索 | `Ctrl+F` |
| 设置 | `Ctrl+5` |
| 关闭浮窗 | `Esc` |

## 接 MCP（让 Claude Code / Cursor 读写这些笔记）

设置 → 桌面集成里能看到端口和密钥，把这段贴进客户端的 MCP 配置：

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
服务只监听 `127.0.0.1`，且必须带 `Authorization: Bearer <key>` 或 `x-mcp-key`。

## 自动更新

`electron-builder.yml` 的 `publish` 已指向 GitHub Releases（`Mi-liu/dianji-desktop`）。安装包发布到 GitHub Releases（且已「Publish release」而非草稿）后，应用内「检查更新」即可通过 `electron-updater` 下载并提示重启安装。

## 已知边界

- 旧的 uTools 数据走 `npm run import:utools` 迁移（见上文），不再需要手动处理。
- Windows 系统听写依赖 `System.Speech`（PowerShell 调 WinRT），中文识别质量取决于系统语音包，建议用 OpenAI 兼容的转写接口替代。
