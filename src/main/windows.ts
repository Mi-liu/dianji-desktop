import { BrowserWindow, nativeTheme, screen, shell } from 'electron'
import path from 'node:path'
import icon from '../../resources/icon.png?asset'
import { loadSettings, saveSettings } from './settings'
import { EV, broadcast } from './events'
import { maybeRunDevShot } from './devshot'

let mainWindow: BrowserWindow | null = null
let quickWindow: BrowserWindow | null = null
let quitting = false

export const rendererUrl = process.env['ELECTRON_RENDERER_URL']

export function setQuitting(v: boolean): void {
  quitting = v
}

export function isQuitting(): boolean {
  return quitting
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
}

export function getQuickWindow(): BrowserWindow | null {
  return quickWindow && !quickWindow.isDestroyed() ? quickWindow : null
}

function preloadPath(): string {
  return path.join(__dirname, '../preload/index.js')
}

function loadPage(win: BrowserWindow, page: string): void {
  if (rendererUrl) {
    void win.loadURL(`${rendererUrl}/${page}`)
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    void win.loadFile(path.join(__dirname, `../renderer/${page}`))
  }
}

function persistBounds(win: BrowserWindow): void {
  if (!win || win.isDestroyed()) return
  const b = win.getNormalBounds()
  saveSettings({ windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() } })
}

export function createMainWindow(): BrowserWindow {
  const saved = loadSettings().windowBounds
  const area = screen.getPrimaryDisplay().workAreaSize
  const width = Math.min(Math.max(saved?.width || 1320, 1000), area.width)
  const height = Math.min(Math.max(saved?.height || 860, 640), area.height)

  const win = new BrowserWindow({
    width,
    height,
    x: saved?.x,
    y: saved?.y,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'AI 记事本',
    icon,
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0f19' : '#f1f4f9',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })

  mainWindow = win
  if (saved?.maximized) win.maximize()

  win.once('ready-to-show', () => {
    win.show()
    maybeRunDevShot(win, () => toggleQuickWindow())
  })

  win.on('close', (e) => {
    persistBounds(win)
    if (!quitting && loadSettings().closeToTray) {
      e.preventDefault()
      win.hide()
    }
  })

  win.on('closed', () => {
    mainWindow = null
  })

  // 外链一律交给系统浏览器，不在应用内开新窗口
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  loadPage(win, 'index.html')
  return win
}

export function showMainWindow(view?: string, noteId?: string): void {
  const win = getMainWindow() || createMainWindow()
  if (win.isMinimized()) win.restore()
  if (!win.isVisible()) win.show()
  win.focus()
  if (view || noteId) {
    // 等页面就绪再发，避免首帧还没挂监听
    const send = (): void => broadcast(EV.navigate, { view, noteId })
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
    else send()
  }
}

/** 快速记一笔浮窗：无边框、置顶、失焦即隐藏 */
export function createQuickWindow(): BrowserWindow {
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const width = 680
  const height = 232
  const win = new BrowserWindow({
    width,
    height,
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + workArea.height * 0.22),
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    movable: true,
    title: '快速记一笔',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#151c2c' : '#ffffff',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })
  quickWindow = win
  win.setAlwaysOnTop(true, 'screen-saver')

  win.on('blur', () => {
    if (!win.isDestroyed() && !win.webContents.isDevToolsOpened()) win.hide()
  })
  win.on('closed', () => {
    quickWindow = null
  })

  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      win.hide()
    }
  })

  loadPage(win, 'quick.html')
  return win
}

export function toggleQuickWindow(): void {
  const win = getQuickWindow() || createQuickWindow()
  if (win.isVisible() && win.isFocused()) {
    win.hide()
    return
  }
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const b = win.getBounds()
  win.setPosition(Math.round(workArea.x + (workArea.width - b.width) / 2), Math.round(workArea.y + workArea.height * 0.22))
  win.show()
  win.focus()
  win.webContents.send('quick:focus')
}

export function hideQuickWindow(): void {
  getQuickWindow()?.hide()
}
