import { globalShortcut } from 'electron'
import { loadSettings } from './settings'
import { toggleQuickWindow } from './windows'

let registered = ''

export function registerGlobalShortcut(): { ok: boolean; key: string; error?: string } {
  const key = String(loadSettings().hotkey || '').trim()
  if (registered && registered === key) return { ok: true, key }
  if (registered) {
    try {
      globalShortcut.unregister(registered)
    } catch {
      /* ignore */
    }
    registered = ''
  }
  if (!key) return { ok: true, key }
  try {
    const ok = globalShortcut.register(key, () => toggleQuickWindow())
    if (!ok) return { ok: false, key, error: `快捷键 ${key} 被其它程序占用了，换一个组合试试（如 Alt+N / Ctrl+Alt+N）` }
    registered = key
    return { ok: true, key }
  } catch (e) {
    return { ok: false, key, error: `快捷键 ${key} 格式不合法：${(e as Error)?.message || e}` }
  }
}

export function unregisterShortcuts(): void {
  if (registered) {
    try {
      globalShortcut.unregister(registered)
    } catch {
      /* ignore */
    }
    registered = ''
  }
}
