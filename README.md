# 典记 · 桌面版

**随手记一句话，AI 自动归档归类、打标签；以后用一句话就能找回来。**

[![Release](https://img.shields.io/github/v/release/Mi-liu/dianji-desktop?label=latest)](https://github.com/Mi-liu/dianji-desktop/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D4?logo=windows11&logoColor=white)](#下载安装)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](#license)

![典记主界面](docs/screenshots/main.png)

## 这是什么

典记是一款面向 Windows 的本地桌面记事本。它想解决的是「记的时候不想分类，找的时候又找不到」：

- **记的时候不用管结构**：`Alt+Space` 唤起速记浮窗，写完一句按回车就收下；
- **归类交给 AI**：保存后在后台自动生成标题、摘要、分类路径和标签，失败也能随时重试；
- **找的时候直接问**：像问同事一样描述「上次那个露营装备清单放哪了」，AI 检索会翻出对应笔记；也支持关键词字面搜索兜底；
- **数据全在本地**：一条笔记一个 JSON 文件，放在自己的电脑上，不依赖任何云端账号。

## 功能特性

### 随手记，不打断思路
- 全局快捷键 `Alt+Space` 随时唤起速记浮窗，`Enter` 保存、`Esc` 关闭
- 主界面 `Ctrl+N` 新建笔记，新建时可让 AI 先把正文整理成易读的 Markdown
- 支持语音转写（Windows 系统听写或 OpenAI 兼容转写接口）

### AI 自动归类，不用手动建目录
- 保存后后台调用模型，自动产出标题、摘要、分类路径与标签
- 归类中的笔记有独立状态，失败可在「待归类 / 异常」里批量重试
- 「AI 整理正文」可以逐条（详情页顶部的 AI 整理按钮）或批量把已有笔记整理成 Markdown（表格、小标题等），整理结果直接覆盖正文，不保留原始笔记

### 一句话找回
- **AI 检索**：用自然语言描述要找什么，由模型从笔记里检索并作答
- **字面检索**：关键词直接过滤，速度更快，也能和分类、标签叠加
- 侧栏分类目录自动从笔记里聚合，标签随笔记维护

### 整理、回收与迁移
- **回收站**：删除先进回收站，可设置保留 5 / 15 / 30 天或永久保留；支持单条/全部还原、彻底删除与清空
- **导入导出**：按分类导出为 Markdown 目录；也可以把之前导出的目录再导入回来
- **旧版升级**：启动时自动把旧版本的笔记与设置补齐过来，不覆盖现有数据

### 用起来舒服的细节
- Markdown 渲染与编辑，支持代码高亮、公式与表格；AI 整理过的正文直接作为笔记内容
- 内置静蓝、青碧、暖橙、玫红四套配色，支持自定义主题、暗色模式与跟随系统
- 底部状态栏显示当前版本号与更新状态，应用内可直接检查、下载并重启更新
- 单实例运行、系统托盘、全局快捷键

### 和 AI 客户端打通
- 内置 MCP 服务，Claude Code、Cursor 等支持 MCP 的客户端可以直接搜索、读取、写入你的笔记

## 界面预览

**速记浮窗**：`Alt+Space` 唤起，`Enter` 直接保存，AI 会在后台完成归类。

![速记浮窗](docs/screenshots/quick-capture.png)

**AI 归类状态**：集中查看等待归类和归类失败的笔记，也可以在这里一键用 AI 整理全部笔记正文；整理失败的笔记会列出原因，并支持只重试失败项。

![AI 归类状态](docs/screenshots/ai-status.png)

## 下载安装

1. 前往 [GitHub Releases](https://github.com/Mi-liu/dianji-desktop/releases/latest) 下载最新版安装包 `dianji-desktop-setup-<version>.exe`
2. 系统要求：Windows 10 / 11（x64）
3. 运行安装包，可选择安装目录，按需创建桌面与开始菜单快捷方式

**关于更新**

- 应用切到前台（主窗口获得焦点）时会静默检查新版本，30 分钟内最多检查一次；启动后也会兜底检查一次
- 发现新版本后只做提示，不会自动下载：在底部状态栏或设置页点「下载更新」，下载就绪后再点「重启更新」覆盖安装并重启
- 也可以随时在底部状态栏点「检查更新」手动检查；直接运行新安装包覆盖安装也可以
- 设置页会展示新版本的更新说明与「查看发布说明」链接，并显示上次检查时间；不想升级某个版本可以点「忽略」，之后自动检查不再提示（可在设置页取消忽略）
- 下载完成时如果窗口收在托盘，会发系统通知，点击通知即可重启安装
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
- **回收站**：删除的笔记默认不立刻删文件，而是写入 `deletedAt` 留在 `notes` 目录；保留天数在「设置 → 数据」里选择（永久保留 / 5 天 / 15 天 / 30 天，默认 30 天），到期自动彻底删除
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

提供 9 个工具：`search_notes` / `get_note` / `list_notes` / `list_categories` / `export_notes` / `save_note` / `append_note` / `update_note` / `delete_note`，可直接让 AI 客户端搜索、读取、写入和导出你的笔记。服务只监听 `127.0.0.1`，需要携带设置里的密钥。

## 常见问题

- **首次打开被 SmartScreen 拦截？** 安装包暂未做代码签名，点「更多信息 → 仍要运行」即可。
- **支持哪些系统？** 目前只提供 Windows 10 / 11（x64）安装包。
- **语音转写识别不准？** Windows 自带听写依赖系统语音包，中文效果一般，建议在设置里改用 OpenAI 兼容的转写接口。
- **不配置 AI 能用吗？** 可以，记笔记、搜索、分类管理都不受影响；配置自己的模型接口后才会启用 AI 归类与 AI 检索。

## 贡献与反馈

- 遇到问题或有功能建议？欢迎提交 [Issue](https://github.com/Mi-liu/dianji-desktop/issues)（提交前请先搜索是否已有相同问题）
- 想参与开发？请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，所有改动通过 Pull Request 合入 `main`
- 参与社区即表示同意遵守 [贡献者行为准则](CODE_OF_CONDUCT.md)
- 安全漏洞请按 [SECURITY.md](SECURITY.md) 私下报告，不要公开提 Issue

## License

本项目基于 [MIT License](LICENSE) 开源。
