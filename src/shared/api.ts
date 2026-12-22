import type {
  AiStatus,
  AiTestResult,
  AppInfo,
  CategoryNode,
  ExportResult,
  ImportResult,
  ImportScanResult,
  McpStatus,
  ModelListResult,
  Note,
  NoteDraft,
  NotePatch,
  OrganizeAllResult,
  OrganizeBatchProgress,
  OrganizeResult,
  ProviderPreset,
  SearchResult,
  Settings,
  Stats,
  UpdateStatus,
} from './types'

export interface TagCount {
  tag: string
  count: number
}

export interface HotkeyResult {
  ok: boolean
  key: string
  error?: string
}

/** preload 通过 contextBridge 暴露给渲染层的全部能力（window.api） */
export interface NotebookApi {
  settings: {
    get(): Promise<Settings>
    save(patch: Partial<Settings>): Promise<{ settings: Settings; hotkeyError?: string }>
    reset(): Promise<Settings>
    applyProvider(id: string): Promise<Settings>
    presets(): Promise<ProviderPreset[]>
  }
  ai: {
    status(): Promise<{ ready: boolean; model: string; baseUrl: string; providerId: string; hasKey: boolean }>
    test(): Promise<AiTestResult>
    models(overrides?: Partial<Settings>): Promise<ModelListResult>
    organize(text: string): Promise<OrganizeResult>
  }
  notes: {
    all(): Promise<Note[]>
    get(id: string): Promise<Note | null>
    create(draft: NoteDraft): Promise<Note>
    update(id: string, patch: NotePatch): Promise<Note>
    reclassify(id: string): Promise<Note | null>
    organizeAll(opts?: { includeOrganized?: boolean }): Promise<OrganizeAllResult>
    cancelOrganize(): Promise<{ ok: boolean }>
    organizeStatus(): Promise<OrganizeBatchProgress | null>
    append(id: string, text: string): Promise<{ ok: true; note: Note; ai: boolean }>
    merge(ids: string[]): Promise<{ ok: true; note: Note; removed: string[] }>
    remove(id: string): Promise<{ ok: boolean; error?: string }>
    removeMany(ids: string[]): Promise<{ ok: boolean; removed: string[]; failed: Array<{ id: string; error: string }> }>
    /** 回收站列表（最近删除的在前） */
    trash(): Promise<Note[]>
    restore(id: string): Promise<{ ok: boolean; note?: Note; error?: string }>
    restoreMany(ids: string[]): Promise<{ ok: boolean; restored: string[]; failed: Array<{ id: string; error: string }> }>
    /** 彻底删除回收站里的一条笔记 */
    purge(id: string): Promise<{ ok: boolean; error?: string }>
    purgeMany(ids: string[]): Promise<{ ok: boolean; purged: string[]; failed: Array<{ id: string; error: string }> }>
    /** 清空回收站 */
    emptyTrash(): Promise<{ ok: boolean; purged: number }>
    markAiFailed(id: string, message: string): Promise<Note>
    aiStatus(): Promise<AiStatus>
    stats(): Promise<Stats & { tags: TagCount[] }>
    tags(): Promise<string[]>
    reload(): Promise<number>
  }
  categories: {
    tree(): Promise<CategoryNode[]>
    paths(): Promise<string[]>
    normalize(path: string): Promise<string>
  }
  search: {
    local(query: string, limit?: number): Promise<SearchResult>
    ai(query: string, limit?: number): Promise<SearchResult>
    /** 取消正在进行的 AI 检索 */
    cancel(): Promise<{ ok: boolean }>
  }
  exporter: {
    markdown(): Promise<ExportResult>
  }
  importer: {
    /** 选一个本应用导出的目录，只扫描并返回预览，不写入 */
    pick(): Promise<ImportScanResult>
    /** 把指定 root 下选中的 rel 列表真正导入 */
    confirm(root: string, rels: string[]): Promise<ImportResult>
  }
  asr: {
    ready(): Promise<boolean>
    transcribe(input: { base64: string; mime?: string; filename?: string }): Promise<string>
  }
  mcp: {
    status(): Promise<McpStatus>
    restart(): Promise<McpStatus>
    info(): Promise<Record<string, unknown>>
  }
  update: {
    check(): Promise<UpdateStatus>
    status(): Promise<UpdateStatus>
    install(): Promise<{ ok: boolean }>
  }
  app: {
    info(): Promise<AppInfo>
    theme(): Promise<{ dark: boolean; source: string }>
    setTheme(mode: 'system' | 'light' | 'dark'): Promise<{ dark: boolean; source: string }>
    openPath(target?: string): Promise<{ ok: boolean; error?: string }>
    openExternal(url: string): Promise<{ ok: boolean }>
    copy(text: string): Promise<{ ok: boolean }>
    notify(title: string, body: string): Promise<{ ok: boolean }>
    showMain(view?: string, noteId?: string): Promise<{ ok: boolean }>
    hideQuick(): Promise<{ ok: boolean }>
    submitQuick(payload: { text: string; ai?: boolean }): Promise<{ ok: boolean; note: Note }>
  }
  on: {
    noteChanged(cb: (p: { kind: 'created' | 'updated'; note: Note }) => void): () => void
    noteRemoved(cb: (p: { ids: string[] }) => void): () => void
    /** 回收站内容变化（删除 / 还原 / 彻底删除 / 过期清理） */
    trashChanged(cb: () => void): () => void
    notesReloaded(cb: (p: { total: number }) => void): () => void
    settingsChanged(cb: (s: Settings) => void): () => void
    themeChanged(cb: (p: { dark: boolean }) => void): () => void
    searchProgress(cb: (p: { done: number; total: number }) => void): () => void
    organizeProgress(cb: (p: OrganizeBatchProgress) => void): () => void
    navigate(cb: (p: { view?: string; noteId?: string }) => void): () => void
    updateStatus(cb: (s: UpdateStatus) => void): () => void
    mcpStatus(cb: (s: McpStatus) => void): () => void
    toast(cb: (p: { type: string; message: string }) => void): () => void
    quickFocus(cb: () => void): () => void
  }
}
