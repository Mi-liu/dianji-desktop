# 参与贡献

感谢你愿意为典记出一份力！无论是修 Bug、加功能、改文档还是反馈问题都很欢迎。

## 开始之前

- 提交 Issue 前请先搜索是否已有相同问题；Bug 请尽量附上系统版本、应用版本与复现步骤
- 涉及较大改动的功能，建议先开 Issue 讨论方案，避免白做
- 安全问题请不要公开提 Issue，按 [SECURITY.md](SECURITY.md) 的流程私下报告

## 开发环境

环境要求：Node.js 22+、Windows 10/11（应用目前主要面向 Windows）

```bash
npm ci
npm run dev          # 启动开发模式
npm run typecheck    # 类型检查（主进程 + 渲染进程）
npm run build        # 类型检查并构建产物
npm run pack:dir     # 本地打包免安装目录版
npm run pack:win     # 本地打包 Windows 安装包
```

更完整的架构说明、本机环境坑与协作约定见 [docs/开发须知.md](docs/开发须知.md)（AI 编程工具请先读 [AGENTS.md](AGENTS.md)）。

## 分支与提交

`main` 分支已开启保护，**不能直接推送**，所有改动请走 Pull Request：

1. 从 `main` 切出分支，例如 `feat/xxx`、`fix/xxx`
2. 本地通过 `npm run typecheck`（或 `npm run build`）并手测相关功能
3. 提交 PR 到 `main`，填写 PR 模板中的变更说明与验证方式
4. CI（`Typecheck & build`）通过后由维护者合并

提交信息建议使用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/) 风格，例如：

- `feat: 支持批量导出选中笔记`
- `fix: 修复分类路径为空时归类失败`
- `docs: 补充 MCP 配置说明`

## 代码约定

- TypeScript + Vue 3 `<script setup>`，沿用现有目录结构与命名
- 文案使用简体中文，与界面现有风格保持一致
- 不引入与现有功能重复的重型依赖；新依赖请说明用途
- 改动涉及界面时，建议在 PR 中附上修改前后的截图

## 发布流程（维护者）

发版级别按上一个发布标签以来的实际代码改动选择：纯修复/优化 → `patch`；新增兼容功能 → `minor`；破坏性变更 → `major`。AI 助手被要求构建/发布新版本、但用户未指定具体版本号或大小更新时，也按此规则先读取改动再定级（详见 [docs/开发须知.md](docs/开发须知.md) 第 8 节）。

```bash
# 1) 从最新 main 切分支，按上面的级别三选一升版本号（package.json + package-lock.json）并提 PR
git checkout -b chore/release-vX.Y.Z
npm version patch --no-git-tag-version   # 按变更类型三选一：patch / minor / major
git commit -am "chore: 发布 vX.Y.Z"
git push -u origin chore/release-vX.Y.Z  # 然后开 PR，等 CI 通过后 Squash 合并

# 2) 在合并后的 main 提交上打标签并推送，触发 Release 工作流
git checkout main && git pull --ff-only
git tag vX.Y.Z
git push origin vX.Y.Z
```

推送 `v*` 标签后，GitHub Actions 会自动构建安装包并创建 Draft Release；确认资产（exe、blockmap、latest.yml）齐全并核对版本号后手动 Publish（设为 Latest），应用内「检查更新」即可发现新版本。常见坑与详细步骤见 [docs/开发须知.md](docs/开发须知.md) 第 8 节。

## 协议

提交贡献即表示你同意以 [MIT License](LICENSE) 授权你的贡献。
