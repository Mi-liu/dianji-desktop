import { dialog, type BrowserWindow } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { ImportItem, ImportResult, ImportScanResult, Note } from '../shared/types'
import { allNotes, getNoteAny, putNote } from './store'
import { loadSettings, normalizeCategoryPath, saveSettings } from './settings'
import { normalizeTags } from './text'
import { broadcast, EV } from './events'

/**
 * 导入本应用「导出全部为 Markdown」产出的目录。
 *
 * 导出结构：典记-<时间戳>/<分类路径>/<时间>-<标题>.md，每条带 front matter
 * （title / category / summary / tags / keywords / createdAt / updatedAt）。
 * 导入时以 front matter 为准，缺失字段用文件名与相对目录兜底；导出时额外写出的
 * 一级标题与摘要引用块会被剥掉，只保留正文。
 */

const MAX_SCAN_FILES = 5000
const MAX_TEXT = 100000
const INDEX_FILE = 'index.md'

interface ParsedNote {
  title: string
  category: string
  tags: string[]
  keywords: string[]
  summary: string
  text: string
  createdAt: number
  updatedAt: number
  pinned: boolean
}

/* ============================ front matter / 正文解析 ============================ */

function parseScalar(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  if (s.startsWith('"')) {
    try {
      const v = JSON.parse(s)
      if (typeof v === 'string') return v
    } catch {
      /* 不是合法 JSON 字符串就按原文处理 */
    }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) return s.slice(1, -1).replace(/''/g, "'")
  return s
}

function parseList(raw: string): string[] {
  const s = raw.trim()
  if (!s) return []
  if (s.startsWith('[') && s.endsWith(']')) {
    try {
      const arr = JSON.parse(s)
      if (Array.isArray(arr)) return arr.map((x) => String(x)).filter((x) => x.trim() !== '')
    } catch {
      /* 宽松解析 */
    }
    return s
      .slice(1, -1)
      .split(',')
      .map((x) => parseScalar(x))
      .filter(Boolean)
  }
  return [parseScalar(s)].filter(Boolean)
}

function leadingBlankCount(lines: string[]): number {
  let i = 0
  while (i < lines.length && !lines[i].trim()) i++
  return i
}

/** 解析一个导出的 .md 文件；front matter 可选，缺失时用 fallback 兜底 */
function parseMarkdown(raw: string, fallback: { title: string; category: string; createdAt: number; updatedAt: number }): ParsedNote {
  const content = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const meta: Record<string, string> = {}
  let body = content

  if (content.startsWith('---\n')) {
    const lines = content.split('\n')
    let end = -1
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---') {
        end = i
        break
      }
    }
    if (end > 0) {
      for (let i = 1; i < end; i++) {
        const line = lines[i]
        const m = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
        if (!m) continue
        meta[m[1]] = m[2]
      }
      body = lines.slice(end + 1).join('\n')
    }
  }

  let lines = body.split('\n')
  lines = lines.slice(leadingBlankCount(lines))

  const hasMetaTitle = Object.prototype.hasOwnProperty.call(meta, 'title')
  let title = hasMetaTitle ? parseScalar(meta.title) : ''

  // 导出固定写 `# <标题>` 作为正文第一行；与元数据标题一致就剥掉，避免标题重复
  const first = lines[0] || ''
  const heading = first.match(/^#\s+(.+)$/)
  if (heading) {
    const headingText = heading[1].trim()
    if (!title && !hasMetaTitle) {
      title = headingText
      lines = lines.slice(1)
    } else if (headingText === title.trim()) {
      lines = lines.slice(1)
    }
  }
  lines = lines.slice(leadingBlankCount(lines))

  // 新版导出会把 summary 写进 front matter 并在正文前放 `> 摘要` 引用块；
  // 旧版导出没有 summary 字段，此时保留引用块不猜，避免误删正文。
  let summary = Object.prototype.hasOwnProperty.call(meta, 'summary') ? parseScalar(meta.summary) : ''
  if (Object.prototype.hasOwnProperty.call(meta, 'summary') && summary.trim()) {
    const quote: string[] = []
    let i = 0
    while (i < lines.length && /^>/.test(lines[i])) {
      quote.push(lines[i].replace(/^>\s?/, ''))
      i++
    }
    if (i > 0 && quote.join('\n').trim() === summary.trim()) {
      lines = lines.slice(i)
      lines = lines.slice(leadingBlankCount(lines))
    }
  }

  let text = lines.join('\n').trim()
  if (!text) text = title.trim() || fallback.title
  if (!title.trim()) title = fallback.title

  const created = Object.prototype.hasOwnProperty.call(meta, 'createdAt') ? Date.parse(parseScalar(meta.createdAt)) : NaN
  const updated = Object.prototype.hasOwnProperty.call(meta, 'updatedAt') ? Date.parse(parseScalar(meta.updatedAt)) : NaN
  const createdAt = Number.isFinite(created) && created > 0 ? created : fallback.createdAt
  const updatedAt = Number.isFinite(updated) && updated > 0 ? Math.max(updated, createdAt) : Math.max(fallback.updatedAt, createdAt)

  const categoryRaw = Object.prototype.hasOwnProperty.call(meta, 'category') ? parseScalar(meta.category) : ''
  const category = normalizeCategoryPath(categoryRaw || fallback.category)

  const pinnedRaw = Object.prototype.hasOwnProperty.call(meta, 'pinned') ? parseScalar(meta.pinned).toLowerCase() : ''
  const pinned = pinnedRaw === 'true' || pinnedRaw === '1' || pinnedRaw === 'yes'

  return {
    title: title.trim().slice(0, 60) || '无标题',
    category,
    tags: Object.prototype.hasOwnProperty.call(meta, 'tags') ? parseList(meta.tags) : [],
    keywords: Object.prototype.hasOwnProperty.call(meta, 'keywords') ? parseList(meta.keywords) : [],
    summary: summary.trim(),
    text,
    createdAt,
    updatedAt,
    pinned,
  }
}

/* ============================ 目录扫描 ============================ */

function isExportRootName(name: string): boolean {
  // 同时认旧版（AI记事本-）与现版（典记-）导出的目录，保证历史备份还能导回来
  return /^(AI记事本|典记)-/.test(name)
}

function hasIndexFile(dir: string): boolean {
  try {
    return fs.readdirSync(dir).some((f) => f.toLowerCase() === 'index.md')
  } catch {
    return false
  }
}

/** 用户选中的可能是导出文件夹本身，也可能是它的上级目录，统一解析出实际导出根 */
function resolveRoot(picked: string): string {
  const base = path.basename(picked)
  if (isExportRootName(base) || hasIndexFile(picked)) return picked
  let children: fs.Dirent[] = []
  try {
    children = fs.readdirSync(picked, { withFileTypes: true })
  } catch {
    return picked
  }
  const dirs = children.filter((d) => d.isDirectory()).map((d) => d.name)
  const candidates = dirs.filter((name) => isExportRootName(name))
  if (candidates.length === 1) return path.join(picked, candidates[0])
  const withIndex = dirs.filter((name) => hasIndexFile(path.join(picked, name)))
  if (withIndex.length === 1) return path.join(picked, withIndex[0])
  return picked
}

function collectMarkdown(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    if (out.length >= MAX_SCAN_FILES) return
    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
    for (const entry of entries) {
      if (out.length >= MAX_SCAN_FILES) return
      if (entry.isSymbolicLink()) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
        walk(full)
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        if (entry.name.toLowerCase() === INDEX_FILE) continue
        out.push(full)
      }
    }
  }
  walk(root)
  return out
}

function relPosix(root: string, full: string): string {
  return path.relative(root, full).split(path.sep).join('/')
}

function fileStat(full: string): { mtime: number } {
  try {
    return { mtime: fs.statSync(full).mtimeMs }
  } catch {
    return { mtime: Date.now() }
  }
}

function titleFromFile(rel: string): string {
  const base = path.posix.basename(rel, path.posix.extname(rel))
  // 导出文件名形如 20261210-0932-标题
  const stripped = base.replace(/^\d{8}-\d{4}-/, '').trim()
  return stripped || base || '无标题'
}

function categoryFromRel(rel: string): string {
  const dir = path.posix.dirname(rel)
  if (!dir || dir === '.') return '未分类'
  const segs = dir
    .split('/')
    .filter((s) => s && s !== '.' && !isExportRootName(s))
  return normalizeCategoryPath(segs.join('/') || '未分类')
}

function readNoteFile(root: string, rel: string): { full: string; parsed: ParsedNote; statMtime: number } {
  const full = path.resolve(root, rel)
  const raw = fs.readFileSync(full, 'utf8')
  const st = fileStat(full)
  const parsed = parseMarkdown(raw, {
    title: titleFromFile(rel),
    category: categoryFromRel(rel),
    createdAt: st.mtime,
    updatedAt: st.mtime,
  })
  if (!parsed.category) parsed.category = normalizeCategoryPath(categoryFromRel(rel))
  return { full, parsed, statMtime: st.mtime }
}

function signatureOf(title: string, createdAt: number, text: string): string {
  return crypto.createHash('sha1').update(`${title}\u0000${createdAt}\u0000${text}`).digest('hex')
}

function noteSignature(n: Note): string {
  return signatureOf(n.title || '无标题', Number(n.createdAt) || 0, String(n.text || '').trim())
}

/* ============================ 对外：预览扫描 / 确认导入 ============================ */

/** 弹出目录选择框并扫描，只返回预览数据，不写库 */
export async function pickImport(win?: BrowserWindow | null): Promise<ImportScanResult> {
  const opts = {
    title: '选择要导入的导出文件夹（典记-…）',
    properties: ['openDirectory'] as Array<'openDirectory'>,
  }
  const picked = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (picked.canceled || !picked.filePaths.length) {
    return { ok: false, canceled: true, items: [], total: 0, duplicates: 0 }
  }

  const root = resolveRoot(picked.filePaths[0])
  const files = collectMarkdown(root)
  if (!files.length) {
    return { ok: false, root, items: [], total: 0, duplicates: 0, error: '这个目录里没有找到可导入的 .md 文件' }
  }

  const existing = new Set(allNotes().map(noteSignature))
  const items: ImportItem[] = []
  let invalid = 0
  for (const full of files) {
    const rel = relPosix(root, full)
    try {
      const { parsed } = readNoteFile(root, rel)
      const sig = signatureOf(parsed.title, parsed.createdAt, parsed.text)
      items.push({
        rel,
        title: parsed.title,
        category: parsed.category,
        tags: parsed.tags,
        keywords: parsed.keywords,
        summary: parsed.summary,
        preview: parsed.text.replace(/\s+/g, ' ').trim().slice(0, 160),
        chars: parsed.text.length,
        createdAt: parsed.createdAt,
        updatedAt: parsed.updatedAt,
        duplicate: existing.has(sig),
      })
    } catch {
      invalid++
    }
  }

  if (!items.length) {
    return { ok: false, root, items: [], total: 0, duplicates: 0, invalid, error: '扫描到的文件都解析失败了' }
  }

  const duplicates = items.filter((it) => it.duplicate).length
  return { ok: true, root, items, total: items.length, duplicates, invalid }
}

function makeId(): string {
  let id = `note/${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  for (let i = 0; i < 5 && getNoteAny(id); i++) id = `note/${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  return id
}

/** 把 root 下用户勾选的 rel 列表写入笔记库；库里已存在的按签名跳过 */
export function confirmImport(root: string, rels: string[]): ImportResult {
  const fail = (error: string): ImportResult => ({ ok: false, added: 0, skipped: 0, failed: [], error })
  const rootDir = path.resolve(String(root || ''))
  try {
    if (!fs.statSync(rootDir).isDirectory()) return fail('导出目录不存在')
  } catch {
    return fail('导出目录不存在或无法读取')
  }
  const list = Array.isArray(rels) ? [...new Set(rels.map((r) => String(r)))] : []
  if (!list.length) return fail('请先勾选要导入的笔记')

  const seen = new Set(allNotes().map(noteSignature))
  const result: ImportResult = { ok: true, added: 0, skipped: 0, failed: [] }
  /** 导入成功后新出现、设置里还没有的分类路径 */
  const newCategories = new Set<string>()

  for (const rel of list) {
    try {
      const full = path.resolve(rootDir, rel)
      if (full !== rootDir && !full.startsWith(rootDir + path.sep)) {
        result.failed.push({ rel, error: '路径超出导出目录' })
        continue
      }
      if (!/\.md$/i.test(full)) {
        result.failed.push({ rel, error: '不是 .md 文件' })
        continue
      }
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
        result.failed.push({ rel, error: '文件不存在' })
        continue
      }
      const { parsed } = readNoteFile(rootDir, rel)
      if (parsed.text.length > MAX_TEXT) {
        result.failed.push({ rel, error: '正文超过 10 万字符' })
        continue
      }
      const sig = signatureOf(parsed.title, parsed.createdAt, parsed.text)
      if (seen.has(sig)) {
        result.skipped++
        continue
      }
      const note: Note = {
        id: makeId(),
        title: parsed.title || '无标题',
        category: parsed.category || '未分类',
        tags: normalizeTags(parsed.tags, 12),
        keywords: normalizeTags(parsed.keywords, 8),
        summary: parsed.summary,
        text: parsed.text,
        createdAt: parsed.createdAt,
        updatedAt: parsed.updatedAt,
        source: 'import',
        ai: false,
        aiPending: false,
        aiError: '',
        ...(parsed.pinned ? { pinned: true } : {}),
      }
      const saved = putNote(note)
      seen.add(sig)
      result.added++
      if (note.category && note.category !== '未分类') newCategories.add(note.category)
      broadcast(EV.noteChanged, { kind: 'created', note: saved })
    } catch (e) {
      result.failed.push({ rel, error: String((e as Error)?.message || e).slice(0, 160) })
    }
  }

  // 导入的分类路径同步进「设置 → 分类体系」清单，新机器上也能直接看到/复用这些分类
  if (newCategories.size) {
    const cfg = loadSettings()
    const existing = new Set(cfg.categories)
    const additions = [...newCategories].filter((c) => !existing.has(c))
    if (additions.length) {
      const next = saveSettings({ categories: [...cfg.categories, ...additions] })
      broadcast(EV.settingsChanged, next)
    }
  }

  result.ok = result.added > 0 || result.failed.length === 0
  if (!result.added && result.failed.length) result.error = '所选文件都没有导入成功'
  return result
}
