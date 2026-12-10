import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'
import { loadSettings } from './settings'
import { broadcast, EV } from './events'

let status: UpdateStatus = { state: 'idle', message: '', version: '', percent: 0 }
let wired = false

export function updateStatus(): UpdateStatus {
  return status
}

function set(next: Partial<UpdateStatus>): UpdateStatus {
  status = { ...status, ...next }
  broadcast(EV.updateStatus, status)
  return status
}

function wire(): void {
  if (wired) return
  wired = true
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('checking-for-update', () => set({ state: 'checking', message: '正在检查更新…' }))
  autoUpdater.on('update-available', (info) => set({ state: 'available', version: info.version, message: `发现新版本 ${info.version}，正在后台下载` }))
  autoUpdater.on('update-not-available', () => set({ state: 'not-available', message: '已经是最新版本' }))
  autoUpdater.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p.percent), message: `下载中 ${Math.round(p.percent)}%` }))
  autoUpdater.on('update-downloaded', (info) => set({ state: 'downloaded', version: info.version, message: `新版本 ${info.version} 已下载，重启后安装` }))
  autoUpdater.on('error', (e) => {
    const msg = String((e as Error)?.message || e)
    // 没配发布源（publish）时 electron-updater 会报找不到 app-update.yml，这属于「还没配置」
    const notConfigured = /app-update\.yml|ENOENT|Cannot find/i.test(msg)
    set({
      state: notConfigured ? 'not-configured' : 'error',
      message: notConfigured ? '还没有配置更新源（electron-builder 的 publish 字段），打包时补上 GitHub Releases 或静态服务器地址即可' : msg.slice(0, 300),
    })
  })
}

export async function checkForUpdates(manual = false): Promise<UpdateStatus> {
  if (!app.isPackaged) {
    return set({ state: 'not-configured', message: '开发环境不检查更新，打包安装后才生效' })
  }
  if (!loadSettings().autoUpdate && !manual) {
    return set({ state: 'idle', message: '自动更新已关闭（设置 → 桌面集成）' })
  }
  wire()
  try {
    set({ state: 'checking', message: '正在检查更新…' })
    await autoUpdater.checkForUpdates()
  } catch (e) {
    const msg = String((e as Error)?.message || e)
    const notConfigured = /app-update\.yml|ENOENT|Cannot find/i.test(msg)
    set({
      state: notConfigured ? 'not-configured' : 'error',
      message: notConfigured ? '还没有配置更新源（electron-builder 的 publish 字段）' : msg.slice(0, 300),
    })
  }
  return status
}

export function installUpdate(): void {
  if (status.state !== 'downloaded') return
  try {
    autoUpdater.quitAndInstall(false, true)
  } catch {
    /* 安装器可能被占用 */
  }
}

/** 启动后延迟检查一次，不阻塞窗口 */
export function initUpdater(): void {
  if (!loadSettings().autoUpdate) return
  setTimeout(() => {
    void checkForUpdates(false)
  }, 12000)
}
