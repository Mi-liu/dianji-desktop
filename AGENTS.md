# AGENTS.md — 给 AI 编程助手的项目须知

本文件适用于所有 AI 编程工具（Codex / Claude Code / Cursor / Copilot / WorkBuddy 等），不绑定特定工具。开始工作前请读完本文件；更完整的架构、环境坑与发布流程见 [docs/开发须知.md](docs/开发须知.md)。

## 项目

**典记（dianji-desktop）**：面向 Windows 10/11（x64）的本地优先 Electron 记事本。随手记 → 用户自己配置的模型服务自动归类、生成标题/摘要/标签 → AI 检索或关键词找回。数据全部在本机（`%APPDATA%\dianji-desktop`），无自建后端。

- 技术栈：Electron 45 + electron-vite 6 + Vue 3 + TypeScript + Pinia + Element Plus + md-editor-v3 + electron-updater；测试用 Vitest 5；Node >= 22
- 版本号以 `package.json` 为准（2026-12-23 为 `1.0.5`，最新发布见 GitHub Releases）
- 目录：`src/main`（全部业务，主进程）、`src/preload`（contextBridge）、`src/renderer`（Vue 3，主窗口 + 速记浮窗）、`src/shared`（类型与 IPC 契约）、`tests/`、`docs/`

## 常用命令

| 命令                | 用途                                                    |
| ------------------- | ------------------------------------------------------- |
| `npm ci`            | 安装依赖（按 lockfile）                                 |
| `npm run dev`       | 启动开发模式（先看下方「本机环境」清理变量）            |
| `npm run typecheck` | 主进程 + 渲染层类型检查                                 |
| `npm test`          | 运行 Vitest 单元测试（`tests/**/*.test.ts`，node 环境） |
| `npm run build`     | 类型检查 + 构建到 `out/`                                |
| `npm run pack:win`  | 本地打 Windows 安装包（产物在 `release/<version>/`）    |
| `npm run format`    | Prettier 写回（无分号、单引号、printWidth 140）         |

CI（`.github/workflows/ci.yml`）在 PR / push main 时跑 `npm run build` + `npm test`，是合并门槛。

## 必须遵守

1. **`main` 受保护**：不要直接 push `main`、不要强推/改写已推送历史。流程：从最新 `origin/main` 切分支 → 小步提交（Conventional Commits，如 `feat:`/`fix:`/`docs:`）→ 开 PR → CI 通过 → Squash 合并。
2. **改完必验证**：至少 `npm run typecheck` 和 `npm test`；涉及构建/发布配置再跑 `npm run build`。UI 改动单测覆盖不到，要手测或 devshot 截图，并在最终回复写清「验了什么、没验什么」。
3. **面向用户的文案用简体中文**；沿用现有目录结构与命名；纯逻辑优先拆成可单测的函数并补测试。
4. **不提交密钥、真实笔记、用户/客户敏感数据**；示例和测试数据必须脱敏。
5. **新增/修改 IPC 同步四处**：`src/shared/types.ts`、`src/shared/api.ts`、`src/preload/index.ts`、`src/main/ipc.ts`。渲染层只通过 `src/renderer/src/api.ts` 调 `window.api`（它负责 JSON 净化，避免 reactive Proxy 报 `An object could not be cloned`）。
6. **发版只走标签流程**：PR 升版本号（按下方「版本号规则」选 `patch` / `minor` / `major`，执行 `npm version <级别> --no-git-tag-version`）→ 合并 main → 在该提交上打 `vX.Y.Z` 标签并推送 → 等 Release 工作流转完 → 核对草稿资产后人工 Publish 为 Latest。详见 `docs/开发须知.md` 第 8 节。不要改回 `electron-builder --publish always`（会生成重复 Draft）。
7. **维护文档**：发现文档与代码不一致以代码为准，并在当次改动中顺手更新本文件或 `docs/开发须知.md`。

## 版本号规则（AI 助手必读）

当用户只说「构建/发布新版本」，没有给出具体版本号，也没有说明大更新/小更新时，**不要默认只升 patch**：先读取上一个发布标签到当前 `main` 的实际代码改动（`git log --oneline "$(git describe --tags --abbrev=0)..HEAD"`，必要时配合 `git diff --stat`），判断变更类型后再升版本：

- **patch**（`x.y.Z`）：纯修复、性能/稳定性优化、文案/样式/交互微调、依赖小升级等，不新增功能且兼容旧数据。
- **minor**（`x.Y.0`）：新增向后兼容的用户可见功能或能力（可同时含修复）；例如当前 `1.0.x` 的下一个功能版是 `v1.1.0`。
- **major**（`X.0.0`）：破坏性/不兼容变更，如数据/配置/存储格式不可逆迁移、IPC 或协议破坏性调整、移除既有能力、最低系统要求变化。

按「上一发布标签 → 本次发版」的全部提交判断，不只看最后一笔；混合变更按最高级别定级。用户明确指定版本号或大/小更新时，以用户要求为准。发版后在最终回复中写明新版本号与定级依据。

## 本机环境与常见坑

- 有的 AI 会话环境注入 `ELECTRON_RUN_AS_NODE=1` 与带 safe-delete 拦截器的 `NODE_OPTIONS`，会让 dev 启动失败或中途退出。先用下面命令清掉：
  - PowerShell：`$env:ELECTRON_RUN_AS_NODE = $null; $env:NODE_OPTIONS = $null; npm run dev`
  - bash：`env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS npm run dev`
- **同一时间只跑一个 dev**；新增/升级依赖后若 vite 重新优化依赖失败，先删 `node_modules/.vite`。
- **dev 运行时不要 `npm run build`**：会覆盖 `out/`，让运行中的实例 preload/main 错位，界面可能全空。
- **preload、electron.vite.config.ts 改动必须重启 dev**；Pinia store（`.ts`）的 HMR 也不可靠，行为不对先重启排除 HMR 残留。`.vue` 组件 HMR 一般生效。
- 默认 `closeToTray: true`，关窗口只是收进托盘；再启动一次 `electron.exe .` 可唤出主窗口。
- 界面自检：非打包环境用 `DIANJI_SHOT=<png 路径>`（`DIANJI_SHOT_JS` 注入脚本、`DIANJI_SHOT_TARGET=quick` 截速记浮窗、`--user-data-dir` 隔离 profile）；正式包已禁用。截图前清掉残留 Electron 根进程，避免单实例锁。
- 样式在 `src/renderer/src/styles/` 多个分区文件里；`@media` 必须放末尾；改样式要兼顾 4 主色 × 浅/深，参考 `docs/开发须知.md` 第 9 节与 `components/Icon.vue`（不用 emoji 图标）。
- 历史设计规格（更名前的旧版）归档在 `docs/design/`，只作设计细节参考；与 `docs/开发须知.md` 第 9 节或当前代码冲突时以后者为准。`docs/design/README.md` 列出了已失效的规则。

## 发布速查

```powershell
# 1) 从最新 main 切分支；按「版本号规则」把 patch 换成 patch / minor / major 后升版本号并开 PR
git checkout main; git pull --ff-only
git checkout -b chore/release-vX.Y.Z
npm version patch --no-git-tag-version   # 按变更类型三选一：patch / minor / major
git commit -am "chore: 发布 vX.Y.Z"; git push -u origin chore/release-vX.Y.Z
gh pr create --base main --title "chore: 发布 vX.Y.Z"
# 2) CI 通过、Squash 合并后，在合并后的 main 提交上打标签
git checkout main; git pull --ff-only
git tag vX.Y.Z; git push origin vX.Y.Z
# 3) 等 Release 工作流出 Draft，核对资产（exe / blockmap / latest.yml）后发布为 Latest
gh run list --workflow Release --limit 1
gh release view vX.Y.Z --json isDraft,assets
gh release edit vX.Y.Z --draft=false --latest
```

细节、原因与更多坑见 [docs/开发须知.md](docs/开发须知.md)。
