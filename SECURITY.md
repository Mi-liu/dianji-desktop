# 安全政策

## 支持的版本

| 版本 | 是否提供安全更新 |
| --- | --- |
| 1.0.x | ✅ |
| < 1.0 | ❌ |

## 报告漏洞

请**不要**在公开的 Issue 中披露安全漏洞。

推荐通过 GitHub 的私密漏洞报告功能提交：

1. 打开仓库的 [Security Advisories 页面](https://github.com/Mi-liu/dianji-desktop/security/advisories/new)
2. 填写复现步骤、影响范围与可能的修复建议
3. 我们会尽快确认并在修复后与你协调披露时间

如果无法使用私密报告，也可以发送邮件至 `1710178776@qq.com`，标题注明「[Security] dianji-desktop」。

## 报告时请尽量包含

- 受影响的版本与操作系统
- 复现步骤或概念验证（PoC）
- 漏洞可能造成的影响（例如：本地数据泄露、任意代码执行、MCP 服务越权访问等）

## 范围说明

以下内容属于设计预期，不属于安全漏洞：

- API Key 以明文保存在本机 `%APPDATA%\dianji-desktop\settings.json`（应用本身不联网同步该文件）
- 笔记以明文 JSON 文件保存在本机 `%APPDATA%\dianji-desktop\notes\`
- MCP 服务监听 `127.0.0.1`，需要请求头携带设置中的密钥
- 安装包暂未进行代码签名，Windows SmartScreen 可能出现「未知发布者」提示

## 响应时间

- 收到报告后 **3 个工作日内**确认
- 确认后视严重程度尽快发布修复版本，并在 Release Notes 中说明
