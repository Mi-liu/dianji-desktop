import { globalShortcut } from 'electron'
import { loadSettings } from './settings'
import { toggleQuickWindow } from './windows'

let registered = ''

export function registerGlobalShortcut(): { ok: boolean; key: string; error?: string } {
  const key = String(loadSettings().hotkey || '').trim()
  if (registered && registered === key) return { ok: true, key }
  if (!key) {
    unregisterShortcuts()
    return { ok: true, key }
  }
  // 先注册新快捷键、成功后再注销旧的：新键被其它程序占用时旧键仍然可用，不会出现「一个都没生效」
  try {
    const ok = globalShortcut.register(key, () => toggleQuickWindow())
    if (!ok) return { ok: false, key, error: `快捷键 ${key} 被其它程序占用了，换一个组合试试（如 Alt+N / Ctrl+Alt+N）` }
  } catch (e) {
    return { ok: false, key, error: `快捷键 ${key} 格式不合法：${(e as Error)?.message || e}` }
  }
  const prev = registered
  registered = key
  if (prev && prev !== key) {
    try {
      globalShortcut.unregister(prev)
    } catch {
      /* ignore */
    }
  }
  return { ok: true, key }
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
