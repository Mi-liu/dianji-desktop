import { contextBridge, ipcRenderer } from 'electron'
import type { NotebookApi } from '../shared/api'
import type { Note, NoteDraft, NotePatch, Settings } from '../shared/types'

/** 事件订阅：包一层 ipcRenderer.on，返回取消订阅函数（组件卸载时用） */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener as never)
  return () => ipcRenderer.removeListener(channel, listener as never)
}

const api: NotebookApi = {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (patch: Partial<Settings>) => ipcRenderer.invoke('settings:save', patch),
    reset: () => ipcRenderer.invoke('settings:reset'),
    applyProvider: (id: string) => ipcRenderer.invoke('settings:apply-provider', id),
    presets: () => ipcRenderer.invoke('settings:presets'),
  },
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    test: () => ipcRenderer.invoke('ai:test'),
    models: (overrides?: Partial<Settings>) => ipcRenderer.invoke('ai:models', overrides),
  },
  notes: {
    all: () => ipcRenderer.invoke('notes:all'),
    get: (id: string) => ipcRenderer.invoke('notes:get', id),
    create: (draft: NoteDraft) => ipcRenderer.invoke('notes:create', draft),
    update: (id: string, patch: NotePatch) => ipcRenderer.invoke('notes:update', id, patch),
    reclassify: (id: string) => ipcRenderer.invoke('notes:reclassify', id),
    append: (id: string, text: string) => ipcRenderer.invoke('notes:append', id, text),
    merge: (ids: string[]) => ipcRenderer.invoke('notes:merge', ids),
    remove: (id: string) => ipcRenderer.invoke('notes:remove', id),
    removeMany: (ids: string[]) => ipcRenderer.invoke('notes:remove-many', ids),
    markAiFailed: (id: string, message: string) => ipcRenderer.invoke('notes:mark-ai-failed', id, message),
    aiStatus: () => ipcRenderer.invoke('notes:ai-status'),
    stats: () => ipcRenderer.invoke('notes:stats'),
    tags: () => ipcRenderer.invoke('notes:tags'),
    reload: () => ipcRenderer.invoke('notes:reload'),
  },
  categories: {
    tree: () => ipcRenderer.invoke('categories:tree'),
    paths: () => ipcRenderer.invoke('categories:paths'),
    normalize: (path: string) => ipcRenderer.invoke('categories:normalize', path),
  },
  search: {
    local: (query: string, limit?: number) => ipcRenderer.invoke('search:local', query, limit),
    ai: (query: string, limit?: number) => ipcRenderer.invoke('search:ai', query, limit),
  },
  exporter: {
    markdown: () => ipcRenderer.invoke('export:markdown'),
  },
  asr: {
    ready: () => ipcRenderer.invoke('asr:ready'),
    transcribe: (input: { base64: string; mime?: string; filename?: string }) => ipcRenderer.invoke('asr:transcribe', input),
  },
  mcp: {
    status: () => ipcRenderer.invoke('mcp:status'),
    restart: () => ipcRenderer.invoke('mcp:restart'),
    info: () => ipcRenderer.invoke('mcp:info'),
  },
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    status: () => ipcRenderer.invoke('update:status'),
    install: () => ipcRenderer.invoke('update:install'),
  },
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    theme: () => ipcRenderer.invoke('theme:current'),
    setTheme: (mode: 'system' | 'light' | 'dark') => ipcRenderer.invoke('theme:set', mode),
    openPath: (target?: string) => ipcRenderer.invoke('util:open-path', target),
    openExternal: (url: string) => ipcRenderer.invoke('util:open-external', url),
    copy: (text: string) => ipcRenderer.invoke('util:copy', text),
    notify: (title: string, body: string) => ipcRenderer.invoke('util:notify', title, body),
    showMain: (view?: string, noteId?: string) => ipcRenderer.invoke('util:show-main', view, noteId),
    hideQuick: () => ipcRenderer.invoke('util:hide-quick'),
    submitQuick: (payload: { text: string; ai?: boolean }) => ipcRenderer.invoke('quick:submit', payload),
  },
  on: {
    noteChanged: (cb) => subscribe<{ kind: 'created' | 'updated'; note: Note }>('event:note-changed', cb),
    noteRemoved: (cb) => subscribe<{ ids: string[] }>('event:note-removed', cb),
    notesReloaded: (cb) => subscribe<{ total: number }>('event:notes-reloaded', cb),
    settingsChanged: (cb) => subscribe<Settings>('event:settings-changed', cb),
    themeChanged: (cb) => subscribe<{ dark: boolean }>('event:theme-changed', cb),
    searchProgress: (cb) => subscribe<{ done: number; total: number }>('event:search-progress', cb),
    navigate: (cb) => subscribe<{ view?: string; noteId?: string }>('event:navigate', cb),
    updateStatus: (cb) => subscribe('event:update-status', cb),
    mcpStatus: (cb) => subscribe('event:mcp-status', cb),
    toast: (cb) => subscribe<{ type: string; message: string }>('event:toast', cb),
    quickFocus: (cb) => subscribe<void>('quick:focus', () => cb()),
  },
}

contextBridge.exposeInMainWorld('api', api)
