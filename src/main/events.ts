import { BrowserWindow } from 'electron'

/** 把事件推给所有窗口（主窗口 + 速记浮窗），窗口关了也不报错 */
export function broadcast(channel: string, payload?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    try {
      win.webContents.send(channel, payload)
    } catch {
      /* 窗口正在销毁，忽略 */
    }
  }
}

export const EV = {
  noteChanged: 'event:note-changed',
  noteRemoved: 'event:note-removed',
  trashChanged: 'event:trash-changed',
  notesReloaded: 'event:notes-reloaded',
  settingsChanged: 'event:settings-changed',
  themeChanged: 'event:theme-changed',
  searchProgress: 'event:search-progress',
  organizeProgress: 'event:organize-progress',
  navigate: 'event:navigate',
  updateStatus: 'event:update-status',
  mcpStatus: 'event:mcp-status',
  toast: 'event:toast',
  aiStream: 'event:ai-stream',
} as const
