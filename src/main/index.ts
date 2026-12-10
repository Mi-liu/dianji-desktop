import { app, nativeTheme } from 'electron'
import { bootstrapServices, registerIpc } from './ipc'
import { createMainWindow, getMainWindow, setQuitting, showMainWindow, toggleQuickWindow } from './windows'
import { createTray, destroyTray, refreshTray } from './tray'
import { registerGlobalShortcut, unregisterShortcuts } from './shortcuts'
import { initUpdater } from './updater'
import { stopMcp } from './mcp'
import { loadSettings } from './settings'
import { EV, broadcast } from './events'

// 通知、任务栏分组都靠这个 id，必须和 electron-builder 的 appId 一致
app.setAppUserModelId('com.ainote.desktop')

process.on('uncaughtException', (e) => {
  console.error('[ai-notebook] 未捕获异常', e)
})
process.on('unhandledRejection', (e) => {
  console.error('[ai-notebook] 未处理的 Promise 拒绝', e)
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
