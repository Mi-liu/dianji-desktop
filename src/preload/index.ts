import { contextBridge, ipcRenderer } from 'electron'
import type { NotebookApi } from '../shared/api'
import type {
  AiStreamEvent,
  BulkUpdate,
  Note,
  NoteDraft,
  NotePatch,
  OrganizeAllOptions,
  OrganizeBatchProgress,
  Settings,
} from '../shared/types'

/** 事件订阅：包一层 ipcRenderer.on，返回取消订阅函数（组件卸载时用） */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener as never)
  return () => ipcRenderer.removeListener(channel, listener as never)
}

/**
 * 包一层 invoke，泛型透传返回类型，保持 NotebookApi 契约。
 * 参数净化（把 Vue reactive Proxy 转成纯数据）统一由渲染层的 renderer/src/api.ts 完成，
 * 这里不再重复 JSON 往返，避免大对象被序列化两次。
 */
function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args) as Promise<T>
}

const api: NotebookApi = {
  settings: {
    get: () => invoke('settings:get'),
    save: (patch: Partial<Settings>) => invoke('settings:save', patch),
    reset: () => invoke('settings:reset'),
    applyProvider: (id: string) => invoke('settings:apply-provider', id),
    presets: () => invoke('settings:presets'),
  },
  ai: {
    status: () => invoke('ai:status'),
    test: () => invoke('ai:test'),
    models: (overrides?: Partial<Settings>) => invoke('ai:models', overrides),
    organize: (text: string) => invoke('ai:organize', text),
    organizeStream: (input: { id: string; text: string }) => invoke('ai:organize-stream', input),
    cancelOrganizeStream: (id: string) => invoke('ai:organize-cancel', id),
  },
  notes: {
    all: () => invoke('notes:all'),
    get: (id: string) => invoke('notes:get', id),
    create: (draft: NoteDraft) => invoke('notes:create', draft),
    update: (id: string, patch: NotePatch) => invoke('notes:update', id, patch),
    reclassify: (id: string) => invoke('notes:reclassify', id),
    organizeNote: (id: string) => invoke('notes:organize-note', id),
    organizeAll: (opts?: OrganizeAllOptions) => invoke('notes:organize-all', opts),
    cancelOrganize: () => invoke('notes:cancel-organize'),
    organizeStatus: () => invoke('notes:organize-status'),
    append: (id: string, text: string) => invoke('notes:append', id, text),
    merge: (ids: string[]) => invoke('notes:merge', ids),
    bulkUpdate: (input: BulkUpdate) => invoke('notes:bulk-update', input),
    remove: (id: string) => invoke('notes:remove', id),
    removeMany: (ids: string[]) => invoke('notes:remove-many', ids),
    trash: () => invoke('notes:trash'),
    restore: (id: string) => invoke('notes:restore', id),
    restoreMany: (ids: string[]) => invoke('notes:restore-many', ids),
    purge: (id: string) => invoke('notes:purge', id),
    purgeMany: (ids: string[]) => invoke('notes:purge-many', ids),
    emptyTrash: () => invoke('notes:empty-trash'),
    markAiFailed: (id: string, message: string) => invoke('notes:mark-ai-failed', id, message),
    aiStatus: () => invoke('notes:ai-status'),
    stats: () => invoke('notes:stats'),
    tags: () => invoke('notes:tags'),
    reload: () => invoke('notes:reload'),
  },
  categories: {
    tree: () => invoke('categories:tree'),
    paths: () => invoke('categories:paths'),
    normalize: (path: string) => invoke('categories:normalize', path),
  },
  taxonomy: {
    renameTag: (oldTag: string, newTag: string) => invoke('taxonomy:rename-tag', oldTag, newTag),
    deleteTag: (tag: string) => invoke('taxonomy:delete-tag', tag),
    renameCategory: (oldPath: string, newPath: string) => invoke('taxonomy:rename-category', oldPath, newPath),
    deleteCategory: (path: string) => invoke('taxonomy:delete-category', path),
  },
  search: {
    local: (query: string, limit?: number) => invoke('search:local', query, limit),
    ai: (query: string, limit?: number) => invoke('search:ai', query, limit),
    cancel: () => invoke('search:cancel'),
  },
  exporter: {
    markdown: () => invoke('export:markdown'),
  },
  importer: {
    pick: () => invoke('import:pick'),
    confirm: (root: string, rels: string[]) => invoke('import:confirm', root, rels),
  },
  backup: {
    create: () => invoke('backup:create'),
    restore: () => invoke('backup:restore'),
    exportJson: () => invoke('backup:export-json'),
    importJson: () => invoke('backup:import-json'),
    status: () => invoke('backup:status'),
    runNow: () => invoke('backup:run-now'),
  },
  diagnostics: {
    export: () => invoke('diagnostics:export'),
  },
  asr: {
    ready: () => invoke('asr:ready'),
    transcribe: (input: { base64: string; mime?: string; filename?: string }) => invoke('asr:transcribe', input),
  },
  mcp: {
    status: () => invoke('mcp:status'),
    restart: () => invoke('mcp:restart'),
    info: () => invoke('mcp:info'),
  },
  update: {
    check: () => invoke('update:check'),
    download: () => invoke('update:download'),
    ignore: () => invoke('update:ignore'),
    clearIgnored: () => invoke('update:clear-ignored'),
    status: () => invoke('update:status'),
    install: () => invoke('update:install'),
  },
  app: {
    info: () => invoke('app:info'),
    theme: () => invoke('theme:current'),
    setTheme: (mode: 'system' | 'light' | 'dark') => invoke('theme:set', mode),
    openPath: (target?: string) => invoke('util:open-path', target),
    openExternal: (url: string) => invoke('util:open-external', url),
    copy: (text: string) => invoke('util:copy', text),
    notify: (title: string, body: string) => invoke('util:notify', title, body),
    showMain: (view?: string, noteId?: string) => invoke('util:show-main', view, noteId),
    hideQuick: () => invoke('util:hide-quick'),
    submitQuick: (payload: { text: string; ai?: boolean }) => invoke('quick:submit', payload),
  },
  on: {
    noteChanged: (cb) => subscribe<{ kind: 'created' | 'updated'; note: Note }>('event:note-changed', cb),
    noteRemoved: (cb) => subscribe<{ ids: string[] }>('event:note-removed', cb),
    trashChanged: (cb) => subscribe('event:trash-changed', () => cb()),
    notesReloaded: (cb) => subscribe<{ total: number }>('event:notes-reloaded', cb),
    settingsChanged: (cb) => subscribe<Settings>('event:settings-changed', cb),
    themeChanged: (cb) => subscribe<{ dark: boolean }>('event:theme-changed', cb),
    searchProgress: (cb) => subscribe<{ done: number; total: number }>('event:search-progress', cb),
    organizeProgress: (cb) => subscribe<OrganizeBatchProgress>('event:organize-progress', cb),
    navigate: (cb) => subscribe<{ view?: string; noteId?: string }>('event:navigate', cb),
    updateStatus: (cb) => subscribe('event:update-status', cb),
    mcpStatus: (cb) => subscribe('event:mcp-status', cb),
    toast: (cb) => subscribe<{ type: string; message: string }>('event:toast', cb),
    quickFocus: (cb) => subscribe<void>('quick:focus', () => cb()),
    aiStream: (cb) => subscribe<AiStreamEvent>('event:ai-stream', cb),
  },
}

contextBridge.exposeInMainWorld('api', api)
