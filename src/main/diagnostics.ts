import { app, dialog, type BrowserWindow } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import type { DiagnosticsResult } from '../shared/types'
import { allNotes, notesDir, trashedNotes } from './store'
import { dataDir, loadSettings, settingsFile } from './settings'
import { mcpStatus } from './mcp'
import { logFile, readRecentLogs } from './logger'

/**
 * 诊断信息导出：
 * 把版本、运行环境、数据统计、脱敏后的配置摘要与最近主进程日志打包成一份文本文件，
 * 用户反馈问题时直接附上，不含 API Key / asrApiKey / mcpKey 等任何密钥。
 */

function stampFile(ts = Date.now()): string {
  const d = new Date(ts)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** 去掉 URL 里的账号密码、查询串与锚点，避免 &key= 之类的凭据混进诊断信息 */
export function sanitizeUrl(input: unknown): string {
  const raw = String(input == null ? '' : input).trim()
  if (!raw) return ''
  try {
    const u = new URL(raw)
    u.username = ''
    u.password = ''
    u.search = ''
    u.hash = ''
    return u.toString().replace(/\/+$/, '') || u.origin
  } catch {
    return raw
      .replace(/[?#].*$/, '')
      .replace(/\/\/[^/@]+@/, '//')
      .replace(/\/+$/, '')
  }
}

/** 把已知密钥原值与常见令牌格式统一替换成 *** */
export function redactSecrets(input: string, secrets: string[] = []): string {
  let out = String(input == null ? '' : input)
  for (const secret of secrets) {
    const value = String(secret || '').trim()
    if (value.length < 4) continue
    out = out.split(value).join('***')
  }
  out = out.replace(/\bsk-[A-Za-z0-9_-]{6,}/g, 'sk-***')
  out = out.replace(/\bnb_[a-f0-9]{8,}\b/gi, 'nb_***')
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***')
  out = out.replace(/(x-mcp-key\s*[:=]\s*)[^\s"',}]+/gi, '$1***')
  return out
}

/** 生成诊断文本（纯读取，不修改任何状态） */
export function buildDiagnosticsText(now = Date.now()): string {
  const cfg = loadSettings()
  const active = allNotes()
  const trash = trashedNotes()
  const mcp = mcpStatus()
  const tagSet = new Set<string>()
  for (const n of active) for (const t of n.tags || []) tagSet.add(t)
  const extraHeaderLines = String(cfg.extraHeaders || '')
    .split(/\r?\n/)
    .filter((l) => l.trim()).length

  const lines: string[] = [
    '典记诊断信息',
    `生成时间: ${new Date(now).toISOString()}`,
    `应用版本: ${app.getVersion()}${app.isPackaged ? '（正式包）' : '（开发模式）'}`,
    `Electron: ${process.versions.electron} / Chrome: ${process.versions.chrome} / Node: ${process.versions.node}`,
    `系统: ${process.platform} ${process.arch} / ${os.release()}`,
    `数据目录: ${dataDir()}`,
    `笔记目录: ${notesDir()}`,
    `设置文件: ${settingsFile()}`,
    `日志文件: ${logFile()}`,
    '',
    '== 数据统计 ==',
    `笔记: ${active.length} 条（回收站 ${trash.length} 条）`,
    `分类: ${new Set(active.map((n) => n.category || '未分类')).size} 个 / 标签: ${tagSet.size} 个`,
    `置顶: ${active.filter((n) => n.pinned).length} 条 / 待归类: ${active.filter((n) => n.aiPending).length} 条 / 归类失败: ${active.filter((n) => !n.aiPending && !!n.aiError).length} 条`,
    '',
    '== 配置摘要（已脱敏，不含任何密钥） ==',
    `providerId: ${cfg.providerId}`,
    `baseUrl: ${sanitizeUrl(cfg.baseUrl) || '（空）'}`,
    `model: ${cfg.model || '（空）'}`,
    `apiKey: ${cfg.apiKey ? '已配置' : '未配置'}`,
    `asrApiKey: ${cfg.asrApiKey ? '已配置' : '未配置'}`,
    `mcpKey: ${cfg.mcpKey ? '已配置' : '未配置'}`,
    `extraHeaders: ${extraHeaderLines ? `已配置（${extraHeaderLines} 行，内容已省略）` : '未配置'}`,
    `theme: ${cfg.theme} / darkMode: ${cfg.darkMode} / customThemes: ${cfg.customThemes.length}`,
    `aiClassify: ${cfg.aiClassify} / timeoutMs: ${cfg.timeoutMs}`,
    `asrProvider: ${cfg.asrProvider} / asrBaseUrl: ${sanitizeUrl(cfg.asrBaseUrl) || '（复用 AI 服务）'} / asrModel: ${cfg.asrModel} / asrLanguage: ${cfg.asrLanguage}`,
    `hotkey: ${cfg.hotkey || '（未设置）'}`,
    `launchAtLogin: ${cfg.launchAtLogin} / closeToTray: ${cfg.closeToTray} / autoUpdate: ${cfg.autoUpdate}`,
    `mcpEnabled: ${cfg.mcpEnabled} / mcpPort: ${cfg.mcpPort} / running: ${mcp.running} / calls: ${mcp.calls}${mcp.error ? ' / error: ' + mcp.error : ''}`,
    `trashRetentionDays: ${cfg.trashRetentionDays}`,
    `categories: ${cfg.categories.join('、') || '（空）'}`,
    `windowBounds: ${cfg.windowBounds ? JSON.stringify(cfg.windowBounds) : '（默认）'}`,
    '',
    '== 最近日志 ==',
  ]
  const logs = readRecentLogs(200)
  if (logs.length) lines.push(...logs)
  else lines.push('（暂无日志）')
  return redactSecrets(lines.join('\n'), [cfg.apiKey, cfg.asrApiKey, cfg.mcpKey])
}

/** 把诊断文本写入指定路径（供测试与交互入口共用） */
export function writeDiagnosticsTo(dest: string): DiagnosticsResult {
  const target = String(dest || '').trim()
  if (!target) return { ok: false, error: '导出路径为空' }
  try {
    const text = buildDiagnosticsText()
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, text, 'utf8')
    return { ok: true, path: target }
  } catch (e) {
    return { ok: false, error: '导出诊断信息失败：' + String((e as Error)?.message || e) }
  }
}

/** 弹保存框并导出诊断信息 */
export async function exportDiagnosticsInteractive(win?: BrowserWindow | null): Promise<DiagnosticsResult> {
  const defaultPath = path.join(app.getPath('documents'), `dianji-diagnostics-${stampFile()}.txt`)
  const opts = {
    title: '导出诊断信息',
    defaultPath,
    filters: [{ name: '文本文件 (*.txt)', extensions: ['txt'] }],
  }
  const picked = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (picked.canceled || !picked.filePath) return { ok: false, canceled: true }
  let dest = picked.filePath
  if (!/\.txt$/i.test(dest)) dest += '.txt'
  return writeDiagnosticsTo(dest)
}
