import { Menu, Tray, app, nativeImage } from 'electron'
import icon from '../../resources/icon.png?asset'
import { aiStatus } from './notes'
import { loadSettings } from './settings'
import { getMainWindow, showMainWindow, toggleQuickWindow } from './windows'
import { checkForUpdates } from './updater'
import { mcpStatus } from './mcp'

let tray: Tray | null = null

function quickLabel(): string {
  const key = loadSettings().hotkey
  return key ? `快速记一笔（${key.replace(/\+/g, '+')}）` : '快速记一笔'
}

function buildMenu(): Menu {
  const { pending, failed } = aiStatus()
  const waiting = pending.length + failed.length
  const mcp = mcpStatus()
  return Menu.buildFromTemplate([
    { label: '打开典记', click: () => showMainWindow() },
    { label: quickLabel(), click: () => toggleQuickWindow() },
    { type: 'separator' },
    {
      label: waiting ? `⏳ 待归类 / 异常（${waiting}）` : '⏳ 待归类 / 异常',
      click: () => showMainWindow('status'),
    },
    { label: '⚙️ 设置', click: () => showMainWindow('settings') },
    { type: 'separator' },
    {
      label: mcp.running ? `MCP 服务已开启 · 127.0.0.1:${mcp.port}` : 'MCP 服务未运行',
      enabled: false,
    },
    {
      label: '检查更新',
      click: () => {
        void checkForUpdates(true).then((s) => {
          // 窗口收在托盘里时，手动检查完把窗口唤出来展示结果（发现新版本 / 失败才有必要打扰）
          const win = getMainWindow()
          const visible = !!win && win.isVisible() && !win.isMinimized()
          if (visible) return
          if (s.state === 'available' || s.state === 'downloaded' || s.state === 'error' || s.state === 'not-configured') {
            showMainWindow('settings')
          }
        })
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.quit()
      },
    },
  ])
}

export function createTray(): Tray {
  if (tray) return tray
  const img = nativeImage.createFromPath(icon)
  tray = new Tray(img.isEmpty() ? icon : img.resize({ width: 20, height: 20 }))
  tray.setToolTip('典记')
  tray.setContextMenu(buildMenu())
  tray.on('click', () => showMainWindow())
  tray.on('double-click', () => showMainWindow())
  return tray
}

/** 笔记数量/归类状态变化时刷新托盘菜单与提示 */
export function refreshTray(): void {
  if (!tray) return
  try {
    tray.setContextMenu(buildMenu())
  } catch {
    /* 托盘可能已被销毁 */
  }
}

export function destroyTray(): void {
  if (tray) {
    tray.destroy()
    tray = null
  }
}
