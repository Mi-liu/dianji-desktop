/** 主进程 / preload / 渲染进程三方共用的数据结构 */

export type BuiltinThemeName = 'blue' | 'teal' | 'amber' | 'rose'
export type CustomThemeId = `custom:${string}`
export type ThemeName = BuiltinThemeName | CustomThemeId
export type DarkMode = 'system' | 'light' | 'dark'
export type AsrProvider = 'off' | 'system' | 'openai'
/** 主色上的文字颜色：auto 按亮度自动 / white 白字 / black 黑字 */
export type ThemeTextMode = 'auto' | 'white' | 'black'

/** 用户自己添加的主题色，可添加多个并排显示在配色行里 */
export interface CustomTheme {
  /** 形如 custom:ab12cd34，同时是 Settings.theme 的取值 */
  id: CustomThemeId
  name: string
  /** 主色 #rrggbb */
  color: string
  /** 主色上的文字颜色，默认 auto 自动按对比度选择 */
  text: ThemeTextMode
}

export interface Note {
  /** 形如 note/1764....-ab12c */
  id: string
  title: string
  /** 分类路径：用 / 分层，如 客户A/项目A */
  category: string
  tags: string[]
  keywords: string[]
  summary: string
  text: string
  /** 正文被 AI 整理过（整理结果已直接覆盖正文，不保留原稿） */
  aiOrganized?: boolean
  createdAt: number
  updatedAt: number
  /** manual | quick | capture | merge | mcp */
  source: string
  /** 元数据是否由 AI 生成 */
  ai: boolean
  /** 后台归类还没跑完 */
  aiPending: boolean
  /** 归类失败原因 */
  aiError: string
  /** 是否置顶（置顶笔记在列表中优先显示） */
  pinned?: boolean
  /** 检索命中的相关度（只在检索结果里出现） */
  score?: number
  /** 移入回收站的时间；存在即表示在回收站中（不参与列表、搜索与统计），到期后自动彻底删除 */
  deletedAt?: number
}

/** 列表 / 侧栏用的笔记摘要：不含正文全文，减少主进程到渲染层的传输量 */
export type NoteSummary = Omit<Note, 'text'> & {
  /** 正文开头片段（列表卡片在 summary 为空时兜底显示） */
  excerpt: string
  /** 是否被 AI 整理过（整理结果已直接覆盖正文） */
  aiOrganized: boolean
}

export interface NoteDraft {
  text: string
  title?: string
  category?: string
  tags?: string[]
  keywords?: string[]
  summary?: string
  /** 用 AI 归类（false / 省略 = 只用本地规则） */
  ai?: boolean
  /** 先秒存、归类在后台跑（配合 ai: true） */
  background?: boolean
  /** 让 AI 顺带把正文整理成易读的 Markdown（配合 ai: true；整理结果直接覆盖正文，不保留原文） */
  aiOrganize?: boolean
  /** 调用方已经用 AI 整理好正文（如弹窗里预览后手动应用），保存后直接记为已整理，不再重复整理 */
  aiOrganized?: boolean
  source?: string
}

export interface NotePatch {
  title?: string
  text?: string
  aiOrganized?: boolean
  category?: string
  tags?: string[]
  keywords?: string[]
  summary?: string
  ai?: boolean
  aiPending?: boolean
  aiError?: string
  pinned?: boolean
}

export interface CategoryNode {
  path: string
  name: string
  depth: number
  /** 直属笔记数 */
  direct: number
  /** 含子级总数 */
  total: number
  children: CategoryNode[]
}

export interface Stats {
  total: number
  byCategory: Record<string, number>
}

export interface AiStatus {
  pending: Note[]
  failed: Note[]
}

export interface SearchResult {
  ok: true
  mode: 'ai' | 'local'
  query: string
  notes: NoteSummary[]
  reason?: string
  scanned?: number
  batches?: number
}

export interface ProviderPreset {
  id: string
  group: string
  name: string
  baseUrl: string
  models: string[]
  note: string
}

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
  maximized?: boolean
}

export interface Settings {
  /** 选中的服务商预设（只影响界面自动填充） */
  providerId: string
  baseUrl: string
  apiKey: string
  model: string
  categories: string[]
  theme: ThemeName
  /** 用户自己添加的自定义主题（可多个） */
  customThemes: CustomTheme[]
  darkMode: DarkMode
  aiClassify: boolean
  timeoutMs: number
  extraHeaders: string
  /** 连 opencode.ai 时作为 x-opencode-session 的稳定会话 id */
  sessionId: string
  asrProvider: AsrProvider
  asrBaseUrl: string
  asrApiKey: string
  asrModel: string
  asrLanguage: string

  /* ---------- 桌面端 ---------- */
  /** 全局唤起速记浮窗的快捷键，空字符串表示不注册 */
  hotkey: string
  launchAtLogin: boolean
  /** 关闭窗口时缩到托盘而不是退出 */
  closeToTray: boolean
  mcpEnabled: boolean
  mcpPort: number
  mcpKey: string
  autoUpdate: boolean
  /** 用户选择忽略的更新版本号（如 1.0.5）；自动检查不再提示该版本，可在设置中取消忽略 */
  ignoredUpdateVersion: string
  /** 每天自动备份一次到 userData/backups/（保留最近若干份） */
  autoBackup: boolean
  /** 自动备份保留份数（可选 3 / 7 / 14 / 30） */
  autoBackupKeep: number
  windowBounds: WindowBounds | null
  /** 回收站保留天数：移入回收站的笔记超过这个天数后自动彻底删除（可选 5 / 15 / 30）；0 表示「永不保留」，删除时不进回收站、直接彻底删除 */
  trashRetentionDays: number
}

export interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
  packaged: boolean
  dataDir: string
  settingsFile: string
}

export interface McpStatus {
  running: boolean
  enabled: boolean
  port: number
  url: string
  key: string
  error: string
  /** 累计处理过的 tools/call 次数 */
  calls: number
}

export type UpdateState = 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'not-configured'

export interface UpdateStatus {
  state: UpdateState
  message: string
  version: string
  percent: number
  /** 新版本更新说明（纯文本，由 GitHub Release 正文转换而来） */
  notes: string
  /** 新版本对应的 GitHub Release 页面地址 */
  releaseUrl: string
  /** 上次检查更新的时间戳（毫秒），0 表示本次启动后还没检查过 */
  lastCheckedAt: number
}

export interface KvItem {
  label: string
  value: string
}

export interface OrganizeResult {
  /** 整理后的 Markdown 正文（没把握或无需调整时等于原文） */
  text: string
  /** 是否相对原文有变化 */
  changed: boolean
}

/** 批量整理里失败的一条笔记：保留标题与原因，支持只重试失败项 */
export interface OrganizeFailedItem {
  id: string
  title: string
  error: string
}

/** 批量整理全部笔记的选项 */
export interface OrganizeAllOptions {
  /** 连同已经整理过的笔记一起重新整理（以当前正文为输入） */
  includeOrganized?: boolean
  /** 只重试上一轮失败的笔记 */
  retryFailed?: boolean
}

/** 批量整理全部笔记的进度（主进程 → 渲染层广播） */
export interface OrganizeBatchProgress {
  running: boolean
  /** 本轮已结束（含手动停止） */
  finished: boolean
  /** 本轮是否在重试上一轮的失败项 */
  retryingFailed: boolean
  total: number
  done: number
  organized: number
  skipped: number
  failed: number
  /** 本轮失败的笔记（按失败顺序）；失败项单独整理成功后也会从这里移除 */
  failedItems: OrganizeFailedItem[]
  /** 正在处理的那条标题 */
  currentTitle: string
  /** 最近一次失败原因 */
  lastError: string
}

export interface OrganizeAllResult {
  ok: boolean
  error?: string
}

/** 详情页单条「AI 整理正文」的结果；真正的接口/配置错误走异常提示 */
export interface OrganizeNoteResult {
  ok: boolean
  /** 正文是否已更新（false 表示无需调整、期间被改动或已删除） */
  changed: boolean
  note: Note | null
  message: string
}

export interface AiTestResult {
  ok: boolean
  ms: number
  text: string
}

export interface ModelListResult {
  models: string[]
  base: string
  count: number
  raw: number
}

export interface ExportResult {
  ok: boolean
  canceled?: boolean
  dir?: string
  indexFile?: string
  count?: number
  error?: string
}

/** 导入预览里的一条候选笔记（尚未写入库） */
export interface ImportItem {
  /** 相对导出根目录的路径（posix 分隔），作为勾选与导入的键 */
  rel: string
  title: string
  category: string
  tags: string[]
  keywords: string[]
  summary: string
  /** 正文开头片段，仅用于预览 */
  preview: string
  chars: number
  createdAt: number
  updatedAt: number
  /** 库里已有同一条（标题 + 创建时间 + 正文都一致），导入时会跳过 */
  duplicate: boolean
}

export interface ImportScanResult {
  ok: boolean
  canceled?: boolean
  /** 实际解析的导出根目录 */
  root?: string
  items: ImportItem[]
  total: number
  duplicates: number
  /** 解析失败被跳过的文件数 */
  invalid?: number
  error?: string
}

export interface ImportResult {
  ok: boolean
  added: number
  skipped: number
  failed: Array<{ rel: string; error: string }>
  error?: string
}

/** 标签 / 分类批量维护结果 */
export interface TaxonomyResult {
  ok: boolean
  /** 受影响的笔记条数 */
  updated: number
  error?: string
}

/** 删除分类的结果：分类下笔记会移动到 movedTo */
export interface CategoryRemoveResult extends TaxonomyResult {
  movedTo: string
}

/** 批量编辑：改分类 / 加标签 / 移除标签（只应用传入的字段） */
export interface BulkUpdate {
  ids: string[]
  /** 目标分类路径（省略表示不改分类） */
  category?: string
  /** 追加的标签（已有同名标签自动去重） */
  addTags?: string[]
  /** 移除的标签（忽略大小写） */
  removeTags?: string[]
}

export interface BulkUpdateResult {
  ok: boolean
  /** 实际发生变化的笔记数 */
  updated: number
  /** 不存在或无需改动的笔记数 */
  skipped: number
  error?: string
}

/** 导出诊断信息的结果 */
export interface DiagnosticsResult {
  ok: boolean
  canceled?: boolean
  path?: string
  error?: string
}

/** 一键备份结果 */
export interface BackupResult {
  ok: boolean
  canceled?: boolean
  path?: string
  noteCount?: number
  trashCount?: number
  size?: number
  error?: string
}

/** 从备份恢复的结果 */
export interface RestoreResult {
  ok: boolean
  canceled?: boolean
  path?: string
  noteCount?: number
  trashCount?: number
  /** 是否同时恢复了设置（API Key 等本机密钥始终保留当前值） */
  settingsRestored?: boolean
  /** 恢复前自动生成的当前数据安全备份路径 */
  safetyBackup?: string
  error?: string
}

/** JSON 导入结果：合并模式（已存在的笔记 id 跳过，不覆盖现有数据） */
export interface JsonImportResult {
  ok: boolean
  canceled?: boolean
  path?: string
  added?: number
  skipped?: number
  error?: string
}

/** 自动备份状态（设置页展示用） */
export interface AutoBackupStatus {
  enabled: boolean
  keep: number
  dir: string
  /** 目录里已有的自动备份份数 */
  count: number
  /** 最近一次自动备份时间戳（没有则为 0） */
  latestAt: number
  latestPath: string
}

/** AI 整理流式输出事件（主进程 → 渲染层） */
export interface AiStreamEvent {
  id: string
  kind: 'delta' | 'done' | 'error'
  /** kind === 'delta' 时新增的文本 */
  delta?: string
  /** kind === 'done' 时的最终文本 */
  text?: string
  /** kind === 'done' 时是否有变化（没有则等于原文） */
  changed?: boolean
  /** kind === 'error' 时的错误信息 */
  error?: string
}
