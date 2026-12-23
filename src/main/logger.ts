import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

/**
 * 轻量主进程日志：把 console.* 的输出同时落到 userData/logs/dianji.log，
 * 供「导出诊断信息」附带最近日志，方便用户反馈问题时定位原因。
 * - 内存里保留最近 400 行；文件超过 1MB 时滚动为 dianji.log.1
 * - 写盘失败（无权限 / 磁盘满）只保留内存日志，不影响主流程
 */

const MAX_MEMORY_LINES = 400
const MAX_LOG_BYTES = 1024 * 1024
const MAX_LINE_CHARS = 2000

let installed = false
const buffer: string[] = []

export function logFile(): string {
  return path.join(app.getPath('userData'), 'logs', 'dianji.log')
}

function formatArg(arg: unknown): string {
  if (arg instanceof Error) return arg.stack || arg.message || String(arg)
  if (typeof arg === 'string') return arg
  if (arg === null || arg === undefined || typeof arg === 'number' || typeof arg === 'boolean') return String(arg)
  try {
    return JSON.stringify(arg)
  } catch {
    return String(arg)
  }
}

export function recordLog(level: string, args: unknown[]): void {
  const line = `[${new Date().toISOString()}] [${level}] ${args.map(formatArg).join(' ')}`
    .replace(/\r?\n/g, ' ')
    .slice(0, MAX_LINE_CHARS)
  buffer.push(line)
  if (buffer.length > MAX_MEMORY_LINES) buffer.splice(0, buffer.length - MAX_MEMORY_LINES)
  try {
    const file = logFile()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    try {
      const size = fs.statSync(file).size
      if (size > MAX_LOG_BYTES) {
        const old = file + '.1'
        try {
          fs.rmSync(old, { force: true })
        } catch {
          /* ignore */
        }
        fs.renameSync(file, old)
      }
    } catch {
      /* 文件还不存在或无法 stat：直接追加 */
    }
    fs.appendFileSync(file, line + '\n', 'utf8')
  } catch {
    /* 磁盘不可写时只保留内存日志 */
  }
}

/** 在应用启动最早阶段调用一次，接管主进程 console 输出 */
export function initLogger(): void {
  if (installed) return
  installed = true
  const orig = {
    log: console.log.bind(console),
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  }
  console.log = (...args: unknown[]): void => {
    recordLog('INFO', args)
    orig.log(...args)
  }
  console.info = (...args: unknown[]): void => {
    recordLog('INFO', args)
    orig.info(...args)
  }
  console.warn = (...args: unknown[]): void => {
    recordLog('WARN', args)
    orig.warn(...args)
  }
  console.error = (...args: unknown[]): void => {
    recordLog('ERROR', args)
    orig.error(...args)
  }
}

/** 最近日志（优先读磁盘文件，能带上上次启动的记录；读不到时退回内存） */
export function readRecentLogs(limit = 200): string[] {
  const n = Math.max(1, Math.min(1000, Math.floor(limit) || 200))
  try {
    const raw = fs.readFileSync(logFile(), 'utf8')
    const lines = raw.split(/\r?\n/).filter(Boolean)
    if (lines.length) return lines.slice(-n)
  } catch {
    /* 日志文件不存在时用内存缓冲 */
  }
  return buffer.slice(-n)
}
