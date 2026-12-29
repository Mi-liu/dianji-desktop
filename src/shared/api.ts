import type {
  AiStatus,
  AiStreamEvent,
  AiTestResult,
  AppInfo,
  AutoBackupStatus,
  BackupResult,
  BulkUpdate,
  BulkUpdateResult,
  CategoryNode,
  CategoryRemoveResult,
  DiagnosticsResult,
  ExportResult,
  ImportResult,
  ImportScanResult,
  JsonImportResult,
  McpStatus,
  ModelListResult,
  Note,
  NoteDraft,
  NotePatch,
  NoteSummary,
  OrganizeAllOptions,
  OrganizeAllResult,
  OrganizeBatchProgress,
  OrganizeNoteResult,
  OrganizeResult,
  ProviderPreset,
  RestoreResult,
  SearchResult,
  Settings,
  Stats,
  TaxonomyResult,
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
    /** 流式整理正文：最终结果由 Promise 返回，增量文本通过 on.aiStream 推送 */
    organizeStream(input: { id: string; text: string }): Promise<OrganizeResult>
    /** 取消正在进行的流式整理 */
    cancelOrganizeStream(id: string): Promise<{ ok: boolean }>
  }
  notes: {
    /** 列表摘要（不含正文全文；全文用 get 按需取） */
    all(): Promise<NoteSummary[]>
    get(id: string): Promise<Note | null>
    create(draft: NoteDraft): Promise<Note>
    update(id: string, patch: NotePatch): Promise<Note>
    reclassify(id: string): Promise<Note | null>
    /** 只整理这一条笔记的正文：直接覆盖正文并标记 aiOrganized，不改归类元数据 */
    organizeNote(id: string): Promise<OrganizeNoteResult>
    organizeAll(opts?: OrganizeAllOptions): Promise<OrganizeAllResult>
    cancelOrganize(): Promise<{ ok: boolean }>
    organizeStatus(): Promise<OrganizeBatchProgress | null>
    append(id: string, text: string): Promise<{ ok: true; note: Note; ai: boolean }>
    merge(ids: string[]): Promise<{ ok: true; note: Note; removed: string[] }>
    remove(id: string): Promise<{ ok: boolean; error?: string }>
    removeMany(ids: string[]): Promise<{ ok: boolean; removed: string[]; failed: Array<{ id: string; error: string }> }>
    /** 回收站列表（最近删除的在前；摘要形式，不含正文全文） */
    trash(): Promise<NoteSummary[]>
    restore(id: string): Promise<{ ok: boolean; note?: Note; error?: string }>
    restoreMany(ids: string[]): Promise<{ ok: boolean; restored: string[]; failed: Array<{ id: string; error: string }> }>
    /** 彻底删除回收站里的一条笔记 */
    purge(id: string): Promise<{ ok: boolean; error?: string }>
    purgeMany(ids: string[]): Promise<{ ok: boolean; purged: string[]; failed: Array<{ id: string; error: string }> }>
    /** 清空回收站 */
    emptyTrash(): Promise<{ ok: boolean; purged: number }>
    /** 批量改分类 / 加标签 / 移除标签 */
    bulkUpdate(input: BulkUpdate): Promise<BulkUpdateResult>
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
  /** 标签与分类的批量管理：重命名 / 合并 / 删除 */
  taxonomy: {
    /** 重命名标签（所有笔记同步替换；目标标签已存在时自动合并） */
    renameTag(oldTag: string, newTag: string): Promise<TaxonomyResult>
    /** 从所有笔记中移除标签（笔记本身不删除） */
    deleteTag(tag: string): Promise<TaxonomyResult>
    /** 重命名分类（含子分类），目标分类已存在时自动合并 */
    renameCategory(oldPath: string, newPath: string): Promise<TaxonomyResult>
    /** 删除分类：分类及子分类下的笔记移到父分类（顶级分类移到「未分类」） */
    deleteCategory(path: string): Promise<CategoryRemoveResult>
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
  /** 一键备份与恢复（zip 包含全部笔记与脱敏设置） */
  backup: {
    create(): Promise<BackupResult>
    restore(): Promise<RestoreResult>
    /** 导出完整数据为单个 JSON 文件（笔记 + 回收站 + 脱敏设置） */
    exportJson(): Promise<BackupResult>
    /** 从 JSON 文件合并导入（已存在的笔记 id 跳过） */
    importJson(): Promise<JsonImportResult>
    /** 自动备份状态（目录、份数、最近一次时间） */
    status(): Promise<AutoBackupStatus>
    /** 立即在自动备份目录生成一份备份（并清理超出保留份数的旧备份） */
    runNow(): Promise<BackupResult>
  }
  /** 导出诊断信息（版本、日志、脱敏配置摘要，不含任何密钥） */
  diagnostics: {
    export(): Promise<DiagnosticsResult>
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
    /** 下载已发现的新版本（检查更新不会自动下载） */
    download(): Promise<UpdateStatus>
    /** 忽略当前发现的新版本，之后自动检查不再提示该版本 */
    ignore(): Promise<UpdateStatus>
    /** 取消忽略已跳过的版本，返回最新设置 */
    clearIgnored(): Promise<Settings>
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
    /** AI 流式整理增量 */
    aiStream(cb: (p: AiStreamEvent) => void): () => void
  }
}
