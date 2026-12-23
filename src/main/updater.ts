import { Notification, app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { Settings, UpdateStatus } from '../shared/types'
import { loadSettings, saveSettings } from './settings'
import { broadcast, EV } from './events'
import { getMainWindow } from './windows'

/** 切到前台时的静默自动检查最短间隔：30 分钟 */
export const AUTO_CHECK_INTERVAL = 30 * 60 * 1000
const RELEASE_PAGE_BASE = 'https://github.com/Mi-liu/dianji-desktop/releases/tag/v'

let status: UpdateStatus = {
  state: 'idle',
  message: '',
  version: '',
  percent: 0,
  notes: '',
  releaseUrl: '',
  lastCheckedAt: 0,
}
let wired = false
/** 最近一次检查更新的时间（手动或自动都算），用于 30 分钟节流 */
let lastCheckAt = 0
/** 正在进行的检查；silent 为 true 表示自动触发的静默检查 */
let activeCheck: { silent: boolean; promise: Promise<UpdateStatus> } | null = null
let downloading = false

export function updateStatus(): UpdateStatus {
  return status
}

function set(next: Partial<UpdateStatus>): UpdateStatus {
  status = { ...status, ...next }
  broadcast(EV.updateStatus, status)
  return status
}

function isNotConfigured(msg: string): boolean {
  // 没配发布源（publish）时 electron-updater 会报找不到 app-update.yml，这属于「还没配置」
  return /app-update\.yml|ENOENT|Cannot find/i.test(msg)
}

function errorMessage(e: unknown): string {
  return String((e as Error)?.message || e)
}

function stripVersion(version: string): string {
  return String(version || '')
    .trim()
    .replace(/^v/i, '')
}

function releaseUrlFor(version: string): string {
  return version ? `${RELEASE_PAGE_BASE}${stripVersion(version)}` : ''
}

function isIgnored(version: string): boolean {
  const ignored = String(loadSettings().ignoredUpdateVersion || '').trim()
  return !!ignored && stripVersion(ignored) === stripVersion(version)
}

function decodeEntities(text: string): string {
  const fromCode = (code: number): string => {
    try {
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    } catch {
      return ''
    }
  }
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => fromCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => fromCode(Number(dec)))
    .replace(/&amp;/gi, '&')
}

/**
 * 把 electron-updater 从 GitHub Releases 拿到的 HTML 更新说明转成纯文本：
 * 列表项转成「• 」，标题/段落保留换行，去掉全部标签与多余空行。
 */
export function notesToText(input: unknown): string {
  let raw = ''
  if (typeof input === 'string') raw = input
  else if (Array.isArray(input)) {
    raw = input
      .map((item) =>
        item && typeof item === 'object' && typeof (item as { note?: unknown }).note === 'string' ? (item as { note: string }).note : '',
      )
      .filter(Boolean)
      .join('\n')
  }
  if (!raw.trim()) return ''
  const text = decodeEntities(
    raw
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\s*li[^>]*>/gi, '\n• ')
      .replace(/<\s*\/\s*(p|div|li|h[1-6]|ul|ol|pre|blockquote)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
  const lines = text.split(/\r?\n/).map((line) => line.replace(/[ \t]+/g, ' ').trim())
  const out: string[] = []
  for (const line of lines) {
    if (!line && (!out.length || !out[out.length - 1])) continue
    out.push(line)
  }
  return out.join('\n').trim().slice(0, 4000)
}

/**
 * 统一处理检查/下载失败：
 * - 静默检查失败只写日志（initLogger 会落到 dianji.log），不改界面状态，只顺带刷新上次检查时间；
 * - 手动检查或下载失败才把错误展示到界面。
 */
function handleError(e: unknown): UpdateStatus {
  const msg = errorMessage(e)
  const silent = !!activeCheck?.silent && !downloading
  if (silent) {
    console.warn('[dianji] 静默检查更新失败：', msg)
    status = { ...status, lastCheckedAt: lastCheckAt || Date.now() }
    broadcast(EV.updateStatus, status)
    return status
  }
  downloading = false
  if (status.state === 'error' && status.message === msg.slice(0, 300)) return status
  const notConfigured = isNotConfigured(msg)
  return set({
    state: notConfigured ? 'not-configured' : 'error',
    message: notConfigured
      ? '还没有配置更新源（electron-builder 的 publish 字段），打包时补上 GitHub Releases 或静态服务器地址即可'
      : msg.slice(0, 300),
  })
}

/** 下载完成时如果主窗口收在托盘/最小化，发系统通知提醒；点击通知直接重启安装 */
function notifyReady(version: string): void {
  const win = getMainWindow()
  const visible = !!win && win.isVisible() && !win.isMinimized()
  if (visible) return
  if (!Notification.isSupported()) return
  try {
    const n = new Notification({ title: '典记', body: `新版本 v${version} 已就绪，点击重启更新` })
    n.on('click', () => installUpdate())
    n.show()
  } catch (e) {
    console.warn('[dianji] 发送更新就绪通知失败', e)
  }
}

function wire(): void {
  if (wired) return
  wired = true
  // 关键：检查更新只负责「发现」，下载必须由用户显式触发（点「下载更新」）
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  // electron-updater 的内部日志也走 console，由 initLogger 一并落到日志文件，方便诊断导出排查
  autoUpdater.logger = console

  autoUpdater.on('checking-for-update', () => {
    // 静默检查不展示「正在检查更新…」
    if (activeCheck?.silent) return
    set({ state: 'checking', message: '正在检查更新…' })
  })
  autoUpdater.on('update-available', (info) => {
    const version = String(info.version || '')
    if (isIgnored(version)) {
      if (activeCheck?.silent) {
        // 已忽略版本的自动检查：完全不提示，只刷新上次检查时间
        status = { ...status, lastCheckedAt: lastCheckAt || Date.now() }
        broadcast(EV.updateStatus, status)
      } else {
        // 手动检查碰到已忽略版本：告诉用户已忽略，可在设置中取消忽略，不引导下载
        set({
          state: 'not-available',
          version: '',
          percent: 0,
          notes: '',
          releaseUrl: '',
          message: `已忽略版本 ${version}，可在设置中取消忽略`,
        })
      }
      return
    }
    set({
      state: 'available',
      version,
      percent: 0,
      notes: notesToText(info.releaseNotes),
      releaseUrl: releaseUrlFor(version),
      message: `发现新版本 ${version}`,
    })
  })
  autoUpdater.on('update-not-available', () => {
    set({ state: 'not-available', version: '', percent: 0, notes: '', releaseUrl: '', message: '已经是最新版本' })
  })
  autoUpdater.on('download-progress', (p) => {
    const percent = Math.round(p.percent)
    set({ state: 'downloading', percent, message: `正在下载 ${percent}%` })
  })
  autoUpdater.on('update-downloaded', (info) => {
    downloading = false
    const version = String(info.version || status.version || '')
    set({ state: 'downloaded', version, percent: 100, message: `新版本 ${version} 已下载，重启后安装` })
    notifyReady(version)
  })
  autoUpdater.on('error', (e) => {
    handleError(e)
  })
}

/**
 * 检查更新。
 * - manual=true：用户主动点击「检查更新」，展示检查中与失败原因，但发现新版本后不会自动下载；
 * - manual=false：静默检查（切到前台/获得焦点时触发），不展示检查中状态，失败只写日志。
 */
export async function checkForUpdates(manual = false): Promise<UpdateStatus> {
  if (!app.isPackaged) {
    return set({ state: 'not-configured', message: '开发环境不检查更新，打包安装后才生效' })
  }
  if (!manual && !loadSettings().autoUpdate) return status
  // 新版本已经下载好、等待重启安装，不必再检查
  if (status.state === 'downloaded') return status
  if (activeCheck) {
    // 静默检查进行中用户又手动点了一次：升级为可见检查，共用同一次请求
    if (manual && activeCheck.silent) {
      activeCheck.silent = false
      set({
        state: 'checking',
        version: '',
        percent: 0,
        notes: '',
        releaseUrl: '',
        lastCheckedAt: lastCheckAt || Date.now(),
        message: '正在检查更新…',
      })
    }
    return activeCheck.promise
  }
  if (downloading) return status

  wire()
  lastCheckAt = Date.now()
  const active: { silent: boolean; promise: Promise<UpdateStatus> } = { silent: !manual, promise: Promise.resolve(status) }
  activeCheck = active
  active.promise = (async (): Promise<UpdateStatus> => {
    if (active.silent) {
      status = { ...status, lastCheckedAt: lastCheckAt }
    } else {
      set({
        state: 'checking',
        version: '',
        percent: 0,
        notes: '',
        releaseUrl: '',
        lastCheckedAt: lastCheckAt,
        message: '正在检查更新…',
      })
    }
    try {
      await autoUpdater.checkForUpdates()
    } catch (e) {
      handleError(e)
    } finally {
      if (activeCheck === active) activeCheck = null
    }
    return status
  })()
  return active.promise
}

/**
 * 自动检查入口：应用切到前台/主窗口获得焦点时调用。
 * 静默执行；30 分钟内最多真正请求一次；下载中/已下载好待重启时不打扰。
 */
export function autoCheckForUpdates(): Promise<UpdateStatus> | null {
  if (!app.isPackaged) return null
  if (!loadSettings().autoUpdate) return null
  if (activeCheck || downloading) return null
  if (status.state === 'downloaded') return null
  if (lastCheckAt && Date.now() - lastCheckAt < AUTO_CHECK_INTERVAL) return null
  return checkForUpdates(false)
}

/** 用户点击「下载更新」后调用；下载进度与完成通过 updateStatus 事件推送 */
export async function downloadUpdate(): Promise<UpdateStatus> {
  if (!app.isPackaged) {
    return set({ state: 'not-configured', message: '开发环境不下载更新，打包安装后才生效' })
  }
  if (downloading || status.state === 'downloaded') return status
  // 只有已经检查到新版本（或上次下载失败、版本号还在）才允许下载
  if (!status.version) return status
  wire()
  downloading = true
  set({ state: 'downloading', percent: 0, message: '准备下载…' })
  try {
    await autoUpdater.downloadUpdate()
  } catch (e) {
    handleError(e)
  } finally {
    downloading = false
  }
  return status
}

/** 忽略当前发现的新版本：记录版本号并回到空闲状态，之后自动检查不再提示该版本 */
export function ignoreUpdate(): UpdateStatus {
  const version = status.version
  if (!version) return status
  const next = saveSettings({ ignoredUpdateVersion: version })
  broadcast(EV.settingsChanged, next)
  return set({ state: 'idle', version: '', percent: 0, notes: '', releaseUrl: '', message: '' })
}

/** 取消忽略已跳过的版本，返回最新设置 */
export function clearIgnoredUpdate(): Settings {
  const next = saveSettings({ ignoredUpdateVersion: '' })
  broadcast(EV.settingsChanged, next)
  if (status.state === 'not-available' && status.message.includes('已忽略')) {
    set({ state: 'idle', version: '', percent: 0, notes: '', releaseUrl: '', message: '' })
  }
  return next
}

export function installUpdate(): void {
  if (status.state !== 'downloaded') return
  try {
    autoUpdater.quitAndInstall(false, true)
  } catch {
    /* 安装器可能被占用 */
  }
}

/**
 * 启动时注册自动检查：
 * - 主窗口获得焦点（应用切到前台、托盘/快捷键唤出窗口）时静默检查，30 分钟节流；
 * - 12 秒后兜底检查一次，覆盖启动后窗口未获得焦点的情况（例如开机自启后直接收进托盘）。
 */
export function initUpdater(): void {
  if (!app.isPackaged) return
  app.on('browser-window-focus', (_e, win) => {
    if (win !== getMainWindow()) return
    void autoCheckForUpdates()
  })
  setTimeout(() => {
    void autoCheckForUpdates()
  }, 12000)
}
