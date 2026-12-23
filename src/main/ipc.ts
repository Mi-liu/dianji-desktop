import { Notification, app, clipboard, ipcMain, nativeTheme, shell, type BrowserWindow } from 'electron'
import path from 'node:path'
import type { AppInfo, BulkUpdate, NoteDraft, NotePatch, Settings } from '../shared/types'
import { dataDir, loadSettings, normalizeCategoryPath, resetSettings, saveSettings, settingsFile } from './settings'
import { allNotes, getNote, reloadNotes } from './store'
import { categoryPaths, categoryTree, collectTags, stats, tagStats } from './catalog'
import {
  aiStatus,
  appendToNote,
  bulkUpdateNotes,
  cancelOrganizeAll,
  createNote,
  emptyTrash,
  markAiFailed,
  mergeNotes,
  organizeAllNotes,
  organizeStatus,
  purgeExpiredTrash,
  purgeNote,
  purgeNotes,
  reclassify,
  removeNote,
  removeNotes,
  restoreNote,
  restoreNotes,
  startTrashCleanup,
  trashList,
  updateNote,
} from './notes'
import { aiConfigured, aiSearch, applyProviderPreset, listModels, organizeText, testAi, PROVIDER_PRESETS } from './ai'
import { searchLocal } from './search'
import { exportMarkdownInteractive } from './export'
import { confirmImport, pickImport } from './import'
import { backupInteractive, restoreBackupInteractive } from './backup'
import { exportDiagnosticsInteractive } from './diagnostics'
import { deleteCategory, deleteTag, renameCategory, renameTag } from './taxonomy'
import { asrReady, transcribe } from './asr'
import { mcpConnectionInfo, mcpStatus, restartMcp, startMcp } from './mcp'
import { registerGlobalShortcut } from './shortcuts'
import { hideQuickWindow, showMainWindow } from './windows'
import { EV, broadcast } from './events'
import { checkForUpdates, installUpdate, updateStatus } from './updater'
import { refreshTray } from './tray'

/** 设置变更后需要立刻生效的副作用：主题、全局快捷键、开机自启、MCP、托盘文案 */
export function applySettingsSideEffects(prev: Settings, next: Settings): { hotkeyError?: string; settings: Settings } {
  nativeTheme.themeSource = next.darkMode
  broadcast(EV.themeChanged, { dark: nativeTheme.shouldUseDarkColors })

  let settings = next
  let hotkeyError: string | undefined
  if (prev.hotkey !== next.hotkey) {
    const r = registerGlobalShortcut()
    if (!r.ok && r.error) {
      hotkeyError = r.error
      // 新快捷键没生效（被占用 / 格式不对）：旧快捷键仍在工作，把设置回滚到旧值，
      // 避免界面显示的组合和实际生效的不一致
      try {
        settings = saveSettings({ hotkey: prev.hotkey })
      } catch {
        /* 回滚失败时保持新值，仅提示错误 */
      }
    }
  }

  // 只比较前后值：之前条件写反，Windows 上每次保存设置都会重写开机自启项
  if (prev.launchAtLogin !== next.launchAtLogin) {
    try {
      app.setLoginItemSettings({ openAtLogin: next.launchAtLogin })
    } catch {
      /* 某些系统策略下不允许写注册表 */
    }
  }

  if (prev.mcpEnabled !== next.mcpEnabled || prev.mcpPort !== next.mcpPort || prev.mcpKey !== next.mcpKey) {
    void restartMcp().then((s) => broadcast(EV.mcpStatus, s))
  }
  // 调小回收站保留天数后立即清理已超期笔记；设为 0（永不保留）则直接清空回收站
  if (prev.trashRetentionDays !== next.trashRetentionDays) purgeExpiredTrash()
  return hotkeyError ? { hotkeyError, settings } : { settings }
}

function notify(title: string, body: string): void {
  if (!Notification.isSupported()) return
  try {
    new Notification({ title, body }).show()
  } catch {
    /* 通知被系统屏蔽时忽略 */
  }
}

export function registerIpc(getWin: () => BrowserWindow | null): void {
  /* ---------------- 设置 ---------------- */
  ipcMain.handle('settings:get', () => loadSettings())
  ipcMain.handle('settings:save', (_e, patch: Partial<Settings>) => {
    const prev = loadSettings()
    const next = saveSettings(patch || {})
    const side = applySettingsSideEffects(prev, next)
    broadcast(EV.settingsChanged, side.settings)
    refreshTray()
    return side.hotkeyError ? { settings: side.settings, hotkeyError: side.hotkeyError } : { settings: side.settings }
  })
  ipcMain.handle('settings:reset', () => {
    const prev = loadSettings()
    const next = resetSettings()
    const side = applySettingsSideEffects(prev, next)
    broadcast(EV.settingsChanged, side.settings)
    return side.settings
  })
  ipcMain.handle('settings:apply-provider', (_e, id: string) => {
    const prev = loadSettings()
    const next = applyProviderPreset(String(id || ''))
    broadcast(EV.settingsChanged, next)
    broadcast(EV.themeChanged, { dark: nativeTheme.shouldUseDarkColors })
    void prev
    return next
  })
  ipcMain.handle('settings:presets', () => PROVIDER_PRESETS)

  /* ---------------- AI ---------------- */
  ipcMain.handle('ai:status', () => {
    const cfg = loadSettings()
    return {
      ready: aiConfigured(),
      model: cfg.model,
      baseUrl: cfg.baseUrl,
      providerId: cfg.providerId,
      hasKey: Boolean(cfg.apiKey),
    }
  })
  ipcMain.handle('ai:test', () => testAi())
  ipcMain.handle('ai:models', (_e, overrides?: Partial<Settings>) => listModels(overrides))
  ipcMain.handle('ai:organize', async (_e, text: string) => {
    const raw = String(text ?? '').trim()
    if (!raw) throw new Error('先写点什么再整理')
    const organized = await organizeText(raw)
    return { text: organized, changed: organized !== raw }
  })

  /* ---------------- 笔记 ---------------- */
  ipcMain.handle('notes:all', () => allNotes())
  ipcMain.handle('notes:get', (_e, id: string) => getNote(String(id || '')))
  ipcMain.handle('notes:create', async (_e, draft: NoteDraft) => {
    const note = await createNote(draft || ({} as NoteDraft))
    refreshTray()
    return note
  })
  ipcMain.handle('notes:update', (_e, id: string, patch: NotePatch) => {
    const note = updateNote(String(id || ''), patch || {})
    refreshTray()
    return note
  })
  ipcMain.handle('notes:reclassify', async (_e, id: string) => {
    const note = await reclassify(String(id || ''))
    refreshTray()
    return note
  })
  ipcMain.handle('notes:organize-all', (_e, opts?: { includeOrganized?: boolean }) => organizeAllNotes(opts || {}))
  ipcMain.handle('notes:cancel-organize', () => cancelOrganizeAll())
  ipcMain.handle('notes:organize-status', () => organizeStatus())
  ipcMain.handle('notes:append', (_e, id: string, text: string) => appendToNote(String(id || ''), String(text || '')))
  ipcMain.handle('notes:merge', (_e, ids: string[]) => mergeNotes(ids || []))
  ipcMain.handle('notes:bulk-update', (_e, input: BulkUpdate) => {
    const r = bulkUpdateNotes(input || ({} as BulkUpdate))
    if (r.updated) refreshTray()
    return r
  })
  ipcMain.handle('notes:remove', (_e, id: string) => {
    const r = removeNote(String(id || ''))
    refreshTray()
    return r
  })
  ipcMain.handle('notes:remove-many', (_e, ids: string[]) => {
    const r = removeNotes(ids || [])
    refreshTray()
    return r
  })
  ipcMain.handle('notes:trash', () => trashList())
  ipcMain.handle('notes:restore', (_e, id: string) => {
    const r = restoreNote(String(id || ''))
    if (r.ok) refreshTray()
    return r
  })
  ipcMain.handle('notes:restore-many', (_e, ids: string[]) => {
    const r = restoreNotes(ids || [])
    if (r.restored.length) refreshTray()
    return r
  })
  ipcMain.handle('notes:purge', (_e, id: string) => purgeNote(String(id || '')))
  ipcMain.handle('notes:purge-many', (_e, ids: string[]) => purgeNotes(ids || []))
  ipcMain.handle('notes:empty-trash', () => emptyTrash())
  ipcMain.handle('notes:mark-ai-failed', (_e, id: string, message: string) => {
    const note = markAiFailed(String(id || ''), message)
    refreshTray()
    return note
  })
  ipcMain.handle('notes:ai-status', () => aiStatus())
  ipcMain.handle('notes:stats', () => ({ ...stats(), tags: tagStats() }))
  ipcMain.handle('notes:tags', () => collectTags())
  ipcMain.handle('notes:reload', () => {
    const n = reloadNotes()
    broadcast(EV.notesReloaded, { total: n })
    refreshTray()
    return n
  })

  /* ---------------- 分类 ---------------- */
  ipcMain.handle('categories:tree', () => categoryTree())
  ipcMain.handle('categories:paths', () => categoryPaths())
  ipcMain.handle('categories:normalize', (_e, p: string) => normalizeCategoryPath(p))

  /* ---------------- 标签 / 分类管理 ---------------- */
  ipcMain.handle('taxonomy:rename-tag', (_e, oldTag: string, newTag: string) => renameTag(String(oldTag || ''), String(newTag || '')))
  ipcMain.handle('taxonomy:delete-tag', (_e, tag: string) => deleteTag(String(tag || '')))
  ipcMain.handle('taxonomy:rename-category', (_e, oldPath: string, newPath: string) =>
    renameCategory(String(oldPath || ''), String(newPath || ''))
  )
  ipcMain.handle('taxonomy:delete-category', (_e, path: string) => deleteCategory(String(path || '')))

  /* ---------------- 检索 ---------------- */
  ipcMain.handle('search:local', (_e, query: string, limit?: number) => ({
    ok: true,
    mode: 'local',
    query: String(query || ''),
    notes: searchLocal(String(query || ''), Number(limit) || 20),
  }))
  let activeAiSearch: AbortController | null = null
  ipcMain.handle('search:ai', async (_e, query: string, limit?: number) => {
    // 新搜索开始时取消上一次还没跑完的 AI 检索，避免旧请求继续耗 token 或覆盖新结果
    activeAiSearch?.abort()
    const controller = new AbortController()
    activeAiSearch = controller
    try {
      return await aiSearch(String(query || ''), {
        limit: Number(limit) || 20,
        signal: controller.signal,
        onBatch: (done, total) => broadcast(EV.searchProgress, { done, total }),
      })
    } finally {
      if (activeAiSearch === controller) activeAiSearch = null
    }
  })
  ipcMain.handle('search:cancel', () => {
    activeAiSearch?.abort()
    activeAiSearch = null
    return { ok: true }
  })

  /* ---------------- 导出 / 导入 ---------------- */
  ipcMain.handle('export:markdown', () => exportMarkdownInteractive(getWin()))
  ipcMain.handle('import:pick', () => pickImport(getWin()))
  ipcMain.handle('import:confirm', (_e, root: string, rels: string[]) => {
    const r = confirmImport(String(root || ''), Array.isArray(rels) ? rels : [])
    if (r.added > 0) refreshTray()
    return r
  })

  /* ---------------- 备份 / 恢复 ---------------- */
  ipcMain.handle('backup:create', () => backupInteractive(getWin()))
  ipcMain.handle('backup:restore', async () => {
    const prev = loadSettings()
    const r = await restoreBackupInteractive(getWin())
    if (!r.ok) return r
    // 恢复后让主题、快捷键、开机自启、MCP 等设置副作用立即生效，并通知界面重新加载
    const next = loadSettings()
    applySettingsSideEffects(prev, next)
    broadcast(EV.settingsChanged, next)
    broadcast(EV.notesReloaded, { total: allNotes().length })
    refreshTray()
    return r
  })

  /* ---------------- 诊断信息 ---------------- */
  ipcMain.handle('diagnostics:export', () => exportDiagnosticsInteractive(getWin()))

  /* ---------------- 语音 ---------------- */
  ipcMain.handle('asr:ready', () => asrReady())
  ipcMain.handle('asr:transcribe', (_e, input: { base64?: string; mime?: string; filename?: string }) => transcribe(input || {}))

  /* ---------------- 桌面集成 ---------------- */
  ipcMain.handle('mcp:status', () => mcpStatus())
  ipcMain.handle('mcp:restart', () => restartMcp())
  ipcMain.handle('mcp:info', () => mcpConnectionInfo())
  ipcMain.handle('update:check', () => checkForUpdates(true))
  ipcMain.handle('update:status', () => updateStatus())
  ipcMain.handle('update:install', () => {
    installUpdate()
    return { ok: true }
  })

  /* ---------------- 工具 ---------------- */
  ipcMain.handle('app:info', (): AppInfo => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    packaged: app.isPackaged,
    dataDir: dataDir(),
    settingsFile: settingsFile(),
  }))
  ipcMain.handle('util:copy', (_e, text: string) => {
    clipboard.writeText(String(text ?? ''))
    return { ok: true }
  })
  ipcMain.handle('util:open-external', async (_e, url: string) => {
    const href = String(url || '').trim()
    if (!/^https?:\/\//i.test(href)) throw new Error('只支持 http/https 链接')
    await shell.openExternal(href)
    return { ok: true }
  })
  ipcMain.handle('util:open-path', async (_e, target?: string) => {
    const p = String(target || '').trim() || dataDir()
    const r = await shell.openPath(path.isAbsolute(p) ? p : dataDir())
    return { ok: !r, error: r || '' }
  })
  ipcMain.handle('util:notify', (_e, title: string, body: string) => {
    notify(String(title || '典记'), String(body || ''))
    return { ok: true }
  })
  ipcMain.handle('util:show-main', (_e, view?: string, noteId?: string) => {
    showMainWindow(view, noteId)
    return { ok: true }
  })
  ipcMain.handle('util:hide-quick', () => {
    hideQuickWindow()
    return { ok: true }
  })

  /* ---------------- 速记浮窗 ---------------- */
  ipcMain.handle('quick:submit', async (_e, payload: { text: string; ai?: boolean }) => {
    const note = await createNote({
      text: String(payload?.text || ''),
      ai: payload?.ai !== false,
      background: true,
      source: 'quick',
    })
    hideQuickWindow()
    notify('已存入典记', `${note.title} · 归类在后台进行`)
    refreshTray()
    return { ok: true, note }
  })

  /* ---------------- 主题 ---------------- */
  ipcMain.handle('theme:current', () => ({
    dark: nativeTheme.shouldUseDarkColors,
    source: nativeTheme.themeSource,
  }))
  ipcMain.handle('theme:set', (_e, mode: 'system' | 'light' | 'dark') => {
    saveSettings({ darkMode: mode })
    nativeTheme.themeSource = mode
    broadcast(EV.themeChanged, { dark: nativeTheme.shouldUseDarkColors })
    return { dark: nativeTheme.shouldUseDarkColors, source: nativeTheme.themeSource }
  })
}

/** 启动时把 MCP 拉起来（失败不阻塞启动） */
export function bootstrapServices(): void {
  const cfg = loadSettings()
  startTrashCleanup()
  if (cfg.mcpEnabled) {
    void startMcp().then((s) => broadcast(EV.mcpStatus, s))
  }
  try {
    app.setLoginItemSettings({ openAtLogin: cfg.launchAtLogin })
  } catch {
    /* ignore */
  }
}
