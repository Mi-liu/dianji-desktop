import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Settings, CustomTheme, ThemeTextMode, DarkMode } from '../shared/types'

export const DEFAULT_CATEGORIES = ['工作', '学习', '生活', '灵感', '待办', '参考资料', '未分类']

const BUILTIN_THEMES = ['blue', 'teal', 'amber', 'rose']
const MAX_CUSTOM_THEMES = 24
const MAX_THEME_NAME = 16
const CUSTOM_THEME_ID_RE = /^custom:[a-z0-9]{4,32}$/

function normalizeHexColor(input: unknown): string | null {
  if (typeof input !== 'string') return null
  let s = input.trim().toLowerCase()
  if (!s) return null
  if (!s.startsWith('#')) s = '#' + s
  if (/^#[0-9a-f]{3}$/.test(s)) {
    s =
      '#' +
      s
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('')
  }
  return /^#[0-9a-f]{6}$/.test(s) ? s : null
}

function makeCustomThemeId(): CustomTheme['id'] {
  return `custom:${crypto.randomBytes(4).toString('hex')}`
}

/** 规范化自定义主题列表：校验色值 / id / 名称，去重并限数量 */
function normalizeCustomThemes(input: unknown): CustomTheme[] {
  const list = Array.isArray(input) ? input : []
  const out: CustomTheme[] = []
  const seenIds = new Set<string>()
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const color = normalizeHexColor(item.color)
    if (!color) continue
    let id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!CUSTOM_THEME_ID_RE.test(id) || seenIds.has(id)) id = makeCustomThemeId()
    seenIds.add(id)
    let name = typeof item.name === 'string' ? item.name.trim().slice(0, MAX_THEME_NAME) : ''
    if (!name) name = `自定义 ${out.length + 1}`
    const text: ThemeTextMode = item.text === 'white' || item.text === 'black' ? item.text : 'auto'
    out.push({ id: id as CustomTheme['id'], name, color, text })
    if (out.length >= MAX_CUSTOM_THEMES) break
  }
  return out
}

/** 兼容上一版单一自定义色 / 收藏色盘的旧设置，转成多条自定义主题 */
function migrateLegacyCustomThemes(saved: Record<string, unknown>, merged: Settings): void {
  if (Array.isArray(saved['customThemes'])) return
  const colors: string[] = []
  const legacyTheme = saved['theme'] === 'custom'
  const legacyColor = normalizeHexColor(saved['customColor'])
  if (legacyTheme && legacyColor) colors.push(legacyColor)
  if (Array.isArray(saved['customPalette'])) {
    for (const item of saved['customPalette']) {
      const hex = normalizeHexColor(item)
      if (hex) colors.push(hex)
    }
  }
  const seen = new Set<string>()
  const list: CustomTheme[] = []
  for (const color of colors) {
    if (seen.has(color)) continue
    seen.add(color)
    list.push({ id: makeCustomThemeId(), name: `自定义 ${list.length + 1}`, color, text: 'auto' })
    if (list.length >= MAX_CUSTOM_THEMES) break
  }
  merged.customThemes = list
  if (legacyTheme && legacyColor) {
    const hit = list.find((t) => t.color === legacyColor)
    if (hit) merged.theme = hit.id
  }
}

function isValidTheme(theme: string, themes: CustomTheme[]): boolean {
  return BUILTIN_THEMES.includes(theme) || themes.some((t) => t.id === theme)
}

const DEFAULTS: Settings = {
  providerId: 'custom',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  categories: DEFAULT_CATEGORIES,
  theme: 'blue',
  customThemes: [],
  darkMode: 'system',
  aiClassify: true,
  timeoutMs: 25000,
  extraHeaders: '',
  sessionId: '',
  asrProvider: 'off',
  asrBaseUrl: '',
  asrApiKey: '',
  asrModel: 'whisper-1',
  asrLanguage: 'zh',
  hotkey: 'Alt+Space',
  launchAtLogin: false,
  closeToTray: true,
  mcpEnabled: true,
  mcpPort: 3777,
  mcpKey: '',
  autoUpdate: true,
  ignoredUpdateVersion: '',
  autoBackup: true,
  autoBackupKeep: 7,
  windowBounds: null,
  trashRetentionDays: 30,
}

const AUTO_BACKUP_KEEP_DEFAULT = 7
const AUTO_BACKUP_KEEP_ALLOWED = [3, 7, 14, 30] as const

/** 自动备份保留份数只接受 3 / 7 / 14 / 30，其它值就近对齐 */
function normalizeAutoBackupKeep(input: unknown): number {
  if (input === null || input === undefined || input === '') return AUTO_BACKUP_KEEP_DEFAULT
  const n = Math.floor(Number(input))
  if (!Number.isFinite(n) || n <= 0) return AUTO_BACKUP_KEEP_DEFAULT
  let best: number = AUTO_BACKUP_KEEP_DEFAULT
  let bestDiff = Infinity
  for (const d of AUTO_BACKUP_KEEP_ALLOWED) {
    const diff = Math.abs(d - n)
    if (diff < bestDiff) {
      best = d
      bestDiff = diff
    }
  }
  return best
}

const TRASH_DAYS_DEFAULT = 30
const TRASH_DAYS_ALLOWED = [0, 5, 15, 30] as const

/**
 * 0 表示「永不保留」：删除时不进回收站，直接彻底删除。
 * 非 0 只接受 5 / 15 / 30；旧版本保存的其他天数就近对齐到可选值。
 */
function normalizeTrashRetentionDays(input: unknown): number {
  if (input === null || input === undefined || input === '') return TRASH_DAYS_DEFAULT
  const n = Math.floor(Number(input))
  if (!Number.isFinite(n)) return TRASH_DAYS_DEFAULT
  if (n <= 0) return 0
  let best: number = TRASH_DAYS_DEFAULT
  let bestDiff = Infinity
  for (const d of TRASH_DAYS_ALLOWED) {
    if (d === 0) continue
    const diff = Math.abs(d - n)
    if (diff < bestDiff) {
      best = d
      bestDiff = diff
    }
  }
  return best
}

let cache: Settings | null = null

/* ============================ API Key 加密存储 ============================ */
// 磁盘上的 apiKey / asrApiKey 用系统凭据加密（Windows DPAPI / macOS Keychain / Linux keyring）；
// 内存与渲染层拿到的仍是明文。旧版本留下的明文值在读取时原样兼容，下次保存时自动加密。

const SECRET_FIELDS = ['apiKey', 'asrApiKey'] as const
const SECRET_PREFIX = 'enc:v1:'

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

/** 写盘前加密；系统不支持加密时退回明文，避免 Key 丢失 */
function encryptSecret(value: unknown): string {
  const s = String(value == null ? '' : value)
  if (!s || !encryptionAvailable()) return s
  try {
    return SECRET_PREFIX + safeStorage.encryptString(s).toString('base64')
  } catch (e) {
    console.warn('[dianji] 加密 API Key 失败，按明文保存', e)
    return s
  }
}

/** 读取时解密；没有前缀视为旧版明文直接返回 */
function decryptSecret(value: unknown): string {
  const s = typeof value === 'string' ? value : ''
  if (!s || !s.startsWith(SECRET_PREFIX)) return s
  if (!encryptionAvailable()) {
    console.warn('[dianji] 系统凭据服务不可用，无法解密已保存的 API Key，请在设置里重新填写')
    return ''
  }
  try {
    return safeStorage.decryptString(Buffer.from(s.slice(SECRET_PREFIX.length), 'base64'))
  } catch (e) {
    console.warn('[dianji] 解密 API Key 失败，请在设置里重新填写', e)
    return ''
  }
}

export function dataDir(): string {
  return app.getPath('userData')
}

export function settingsFile(): string {
  return path.join(dataDir(), 'settings.json')
}

function normalizeCategories(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[\n,，]+/) : []
  const out: string[] = []
  for (const item of list) {
    const p = normalizeCategoryPath(item)
    if (!p || out.includes(p)) continue
    out.push(p)
  }
  if (!out.length) return DEFAULT_CATEGORIES.slice()
  return out
}

export function loadSettings(): Settings {
  if (cache) return cache
  let saved: Record<string, unknown> = {}
  try {
    const file = settingsFile()
    if (fs.existsSync(file)) saved = JSON.parse(fs.readFileSync(file, 'utf8')) || {}
  } catch (e) {
    console.warn('[dianji] 读取设置失败', e)
  }
  const merged = { ...DEFAULTS, ...saved } as Settings
  for (const field of SECRET_FIELDS) {
    merged[field] = decryptSecret((saved as Record<string, unknown>)[field])
  }
  merged.categories = normalizeCategories(merged.categories)
  migrateLegacyCustomThemes(saved, merged)
  delete (merged as unknown as Record<string, unknown>).customColor
  delete (merged as unknown as Record<string, unknown>).customPalette
  merged.customThemes = normalizeCustomThemes(merged.customThemes)
  if (!isValidTheme(merged.theme, merged.customThemes)) merged.theme = 'blue'
  if (!merged.mcpKey) merged.mcpKey = 'nb_' + crypto.randomBytes(12).toString('hex')
  if (!merged.sessionId) merged.sessionId = 'ses_' + crypto.randomBytes(12).toString('hex')
  merged.trashRetentionDays = normalizeTrashRetentionDays(merged.trashRetentionDays)
  merged.autoBackup = merged.autoBackup !== false
  merged.autoBackupKeep = normalizeAutoBackupKeep(merged.autoBackupKeep)
  merged.ignoredUpdateVersion = typeof merged.ignoredUpdateVersion === 'string' ? merged.ignoredUpdateVersion.trim() : ''
  cache = merged
  return merged
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const base = loadSettings()
  const next = { ...base, ...(patch || {}) } as Settings
  next.categories = normalizeCategories(next.categories)
  next.customThemes = normalizeCustomThemes(next.customThemes)
  if (!isValidTheme(next.theme, next.customThemes)) next.theme = 'blue'
  if (!['system', 'light', 'dark'].includes(next.darkMode)) next.darkMode = 'system' as DarkMode
  const port = Number(next.mcpPort)
  next.mcpPort = Number.isFinite(port) && port > 1024 && port < 65536 ? Math.floor(port) : 3777
  const timeout = Number(next.timeoutMs)
  next.timeoutMs = Number.isFinite(timeout) && timeout >= 3000 ? Math.floor(timeout) : 25000
  next.trashRetentionDays = normalizeTrashRetentionDays(next.trashRetentionDays)
  next.autoBackup = next.autoBackup !== false
  next.autoBackupKeep = normalizeAutoBackupKeep(next.autoBackupKeep)
  next.ignoredUpdateVersion = typeof next.ignoredUpdateVersion === 'string' ? next.ignoredUpdateVersion.trim() : ''
  cache = next
  try {
    fs.mkdirSync(dataDir(), { recursive: true })
    const file = settingsFile()
    const tmp = file + '.tmp'
    // 写盘的是加密副本，内存 cache 仍保留明文供主进程直接使用
    const toDisk: Record<string, unknown> = { ...next }
    for (const field of SECRET_FIELDS) toDisk[field] = encryptSecret(next[field])
    fs.writeFileSync(tmp, JSON.stringify(toDisk, null, 2), 'utf8')
    fs.renameSync(tmp, file)
  } catch (e) {
    console.error('[dianji] 保存设置失败', e)
    throw new Error('保存设置失败：' + ((e as Error)?.message || e))
  }
  return next
}

export function resetSettings(): Settings {
  cache = null
  try {
    fs.rmSync(settingsFile(), { force: true })
  } catch {
    /* 文件本来就不存在 */
  }
  return loadSettings()
}

/** 稳定会话 id（OpenCode Go 靠它做路由优化与 prompt 缓存） */
export function sessionId(): string {
  const cfg = loadSettings()
  if (cfg.sessionId) return cfg.sessionId
  const id = 'ses_' + crypto.randomBytes(12).toString('hex')
  saveSettings({ sessionId: id })
  return id
}

/** 分类路径归一化：反斜杠转正斜杠、去空段、压空格、限层数与每段长度 */
export function normalizeCategoryPath(input: unknown): string {
  const MAX_DEPTH = 6
  const segs = String(input == null ? '' : input)
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, MAX_DEPTH)
    .map((s) => s.slice(0, 30))
  return segs.length ? segs.join('/') : '未分类'
}
