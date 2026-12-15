import type {
  AiStatus,
  AiTestResult,
  AppInfo,
  CategoryNode,
  ExportResult,
  McpStatus,
  ModelListResult,
  Note,
  NoteDraft,
  NotePatch,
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
    append(id: string, text: string): Promise<{ ok: true; note: Note; ai: boolean }>
    merge(ids: string[]): Promise<{ ok: true; note: Note; removed: string[] }>
    remove(id: string): Promise<{ ok: boolean; error?: string }>
    removeMany(ids: string[]): Promise<{ ok: boolean; removed: string[]; failed: Array<{ id: string; error: string }> }>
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
  }
  exporter: {
    markdown(): Promise<ExportResult>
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
    notesReloaded(cb: (p: { total: number }) => void): () => void
    settingsChanged(cb: (s: Settings) => void): () => void
    themeChanged(cb: (p: { dark: boolean }) => void): () => void
    searchProgress(cb: (p: { done: number; total: number }) => void): () => void
    navigate(cb: (p: { view?: string; noteId?: string }) => void): () => void
    updateStatus(cb: (s: UpdateStatus) => void): () => void
    mcpStatus(cb: (s: McpStatus) => void): () => void
    toast(cb: (p: { type: string; message: string }) => void): () => void
    quickFocus(cb: () => void): () => void
  }
}
