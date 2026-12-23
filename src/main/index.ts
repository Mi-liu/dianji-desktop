import { app, nativeTheme } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { bootstrapServices, registerIpc } from './ipc'
import { createMainWindow, getMainWindow, setQuitting, showMainWindow, toggleQuickWindow } from './windows'
import { createTray, destroyTray, refreshTray } from './tray'
import { registerGlobalShortcut, unregisterShortcuts } from './shortcuts'
import { initUpdater } from './updater'
import { stopMcp } from './mcp'
import { loadSettings } from './settings'
import { EV, broadcast } from './events'
import { initLogger } from './logger'

// 尽早接管 console：启动、迁移和异常日志都会落到 userData/logs/dianji.log，供诊断导出使用
initLogger()

// 通知、任务栏分组都靠这个 id，必须和 electron-builder 的 appId 一致
app.setAppUserModelId('com.dianji.desktop')

/**
 * 旧版数据目录迁移：%APPDATA%\ai-notebook-desktop → 当前应用名（dianji-desktop）。
 * 注意：Electron 在加载主进程脚本前就会创建当前 userData 目录（lockfile / 缓存等），
 * 所以不能以「当前目录是否存在」判断是否已迁移，而是按条目补齐缺失的笔记与设置，
 * 完成后写标记文件，避免用户主动清空笔记后被旧数据回填。
 * 必须在 requestSingleInstanceLock / loadSettings 之前执行，否则会以空数据启动。
 */
function migrateLegacyUserData(): void {
  try {
    const current = app.getPath('userData')
    const legacy = path.join(app.getPath('appData'), 'ai-notebook-desktop')
    if (path.resolve(current).toLowerCase() === path.resolve(legacy).toLowerCase()) return
    if (!fs.existsSync(legacy)) return

    const marker = path.join(current, '.legacy-migrated')
    if (fs.existsSync(marker)) return

    fs.mkdirSync(current, { recursive: true })
    let copied = 0

    // 设置文件：当前还没有设置时才复制，不覆盖新设置
    const legacySettings = path.join(legacy, 'settings.json')
    const currentSettings = path.join(current, 'settings.json')
    if (fs.existsSync(legacySettings) && !fs.existsSync(currentSettings)) {
      fs.copyFileSync(legacySettings, currentSettings)
      copied++
    }

    // 笔记目录：当前目录可能已被 ensureLoaded 建成空目录，需逐个文件补齐
    const legacyNotes = path.join(legacy, 'notes')
    const currentNotes = path.join(current, 'notes')
    if (fs.existsSync(legacyNotes)) {
      fs.mkdirSync(currentNotes, { recursive: true })
      for (const file of fs.readdirSync(legacyNotes)) {
        if (!file.endsWith('.json')) continue
        const dest = path.join(currentNotes, file)
        if (fs.existsSync(dest)) continue
        fs.copyFileSync(path.join(legacyNotes, file), dest)
        copied++
      }
    }

    // 旧版的自动备份目录也一并带过来
    for (const name of fs.readdirSync(legacy)) {
      if (!name.startsWith('notes-backup-')) continue
      const dest = path.join(current, name)
      if (fs.existsSync(dest)) continue
      fs.cpSync(path.join(legacy, name), dest, { recursive: true })
    }

    fs.writeFileSync(marker, new Date().toISOString(), 'utf8')
    console.log('[dianji] 已从旧版数据目录迁移', copied, '个文件：', legacy, '→', current)
  } catch (e) {
    console.error('[dianji] 旧版数据迁移失败', e)
  }
}
migrateLegacyUserData()

process.on('uncaughtException', (e) => {
  console.error('[dianji] 未捕获异常', e)
})
process.on('unhandledRejection', (e) => {
  console.error('[dianji] 未处理的 Promise 拒绝', e)
})

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(() => {
    const cfg = loadSettings()
    nativeTheme.themeSource = cfg.darkMode
    nativeTheme.on('updated', () => broadcast(EV.themeChanged, { dark: nativeTheme.shouldUseDarkColors }))

    registerIpc(getMainWindow)
    createMainWindow()
    createTray()
    bootstrapServices()

    const r = registerGlobalShortcut()
    if (!r.ok && r.error) {
      broadcast(EV.toast, { type: 'warning', message: r.error })
    }

    initUpdater()
    refreshTray()

    app.on('activate', () => {
      showMainWindow()
    })
  })

  app.on('before-quit', () => {
    setQuitting(true)
    unregisterShortcuts()
    stopMcp()
    destroyTray()
  })

  app.on('window-all-closed', () => {
    // 关窗口默认只是收进托盘；用户把「关闭即退出」打开时正常退出
    if (process.platform !== 'darwin') app.quit()
  })

  // 托盘菜单里的「快速记一笔」在无窗口时也能用
  app.on('browser-window-created', () => {
    refreshTray()
  })
}

export { toggleQuickWindow }
