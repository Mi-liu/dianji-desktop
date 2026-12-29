import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Note, NoteSummary } from '../shared/types'

/**
 * 笔记存储：一条笔记一个 JSON 文件（userData/notes/<时间戳>-<随机>.json）
 *
 * 为什么不用 SQLite：桌面版首版要零原生依赖、目录可直接备份/同步，
 * 而笔记正文本来就是「读全量进内存做检索」的用法（几千条几十毫秒）。
 * 单文件写入是原子的（先写 .tmp 再 rename），不会写坏库。
 *
 * 回收站：默认删除不立刻删文件，而是写入 deletedAt 留在原目录；allNotes() 只返回
 * 未删除的笔记，trashedNotes() 返回回收站里的，超过保留天数再由 notes.ts 清掉。
 * 保留天数设为 0（永不保留）时，notes.ts 会直接删文件，不产生 deletedAt。
 */

let cache = new Map<string, Note>()
let loaded = false

export function notesDir(): string {
  return path.join(app.getPath('userData'), 'notes')
}

function fileNameOf(id: string): string {
  // id 形如 note/<ts>-<rand>，落盘时去掉前缀，避免出现目录分隔符
  return (
    String(id)
      .replace(/^note\//, '')
      .replace(/[^\w.-]/g, '') || crypto.randomUUID()
  )
}

function ensureLoaded(): void {
  if (loaded) return
  const dir = notesDir()
  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch (e) {
    console.error('[dianji] 无法创建笔记目录', e)
    return
  }
  let files: string[] = []
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
  } catch (e) {
    console.error('[dianji] 读取笔记目录失败', e)
    return
  }
  const legacyToClean: Note[] = []
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(dir, file), 'utf8')
      const note = JSON.parse(raw) as Note
      if (!note || !note.id || !note.text) continue
      const clean = normalizeNote(note)
      cache.set(clean.id, clean)
      // 旧版本整理正文时留下的 rawText：内存里已折算为 aiOrganized，磁盘文件稍后重写去掉原文
      if (Object.prototype.hasOwnProperty.call(note, 'rawText')) legacyToClean.push(clean)
    } catch (e) {
      console.warn('[dianji] 跳过损坏的笔记文件', file, e)
    }
  }
  // 目录读取成功后才标记已加载；失败时保持未加载，下次调用会重试，而不是永久空列表
  loaded = true
  // 不再保留原始笔记：把清理掉 rawText 的旧文件写回磁盘；写失败不影响本次加载
  for (const clean of legacyToClean) {
    try {
      writeNoteFile(clean)
    } catch (e) {
      console.warn('[dianji] 清理旧版原文留底失败', clean.id, e)
    }
  }
}

function normalizeNote(note: Note): Note {
  const legacy = note as Note & { rawText?: unknown }
  // 旧版本整理正文时会把原始录入留底在 rawText；现已不保留原文：
  // 读到时把留底折算成「已整理」标记，并从对象里去掉 rawText。
  const hadRawText = typeof legacy.rawText === 'string' && legacy.rawText.trim().length > 0
  const out: Note = {
    ...note,
    title: note.title || '无标题',
    category: note.category || '未分类',
    tags: Array.isArray(note.tags) ? note.tags : [],
    keywords: Array.isArray(note.keywords) ? note.keywords : [],
    summary: note.summary || '',
    ai: Boolean(note.ai),
    aiPending: Boolean(note.aiPending),
    aiError: note.aiError || '',
    source: note.source || 'manual',
    createdAt: Number(note.createdAt) || Date.now(),
    updatedAt: Number(note.updatedAt) || Number(note.createdAt) || Date.now(),
  }
  delete (out as Note & { rawText?: unknown }).rawText
  if (note.aiOrganized || hadRawText) out.aiOrganized = true
  else delete out.aiOrganized
  const deletedAt = Number(note.deletedAt)
  if (Number.isFinite(deletedAt) && deletedAt > 0) out.deletedAt = deletedAt
  else delete out.deletedAt
  // 只保留 true，避免旧文件被批量写入无意义的 pinned: false
  if (note.pinned) out.pinned = true
  else delete out.pinned
  return out
}

/** 正常笔记（不含回收站里的） */
export function allNotes(): Note[] {
  ensureLoaded()
  return [...cache.values()].filter((n) => !n.deletedAt)
}

/** 回收站里的笔记，最近删除的在前 */
export function trashedNotes(): Note[] {
  ensureLoaded()
  return [...cache.values()].filter((n) => Boolean(n.deletedAt)).sort((a, b) => (Number(b.deletedAt) || 0) - (Number(a.deletedAt) || 0))
}

/** 列表 / 侧栏用的摘要：去掉正文全文，只带开头片段与「是否整理过」标记 */
export function summarizeNote(note: Note): NoteSummary {
  const { text, ...rest } = note
  const flat = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  return {
    ...rest,
    excerpt: flat.length > 140 ? flat.slice(0, 140) : flat,
    aiOrganized: Boolean(note.aiOrganized),
  }
}

/** 全部正常笔记的摘要（notes:all 用，避免把每条正文都序列化传给渲染层） */
export function allNoteSummaries(): NoteSummary[] {
  return allNotes().map(summarizeNote)
}

/** 回收站笔记的摘要（notes:trash 用） */
export function trashedNoteSummaries(): NoteSummary[] {
  return trashedNotes().map(summarizeNote)
}

/** 只取正常笔记；回收站里的笔记对普通读写（编辑、追加、检索）不可见 */
export function getNote(id: string): Note | null {
  ensureLoaded()
  if (!id) return null
  const note = cache.get(String(id))
  return note && !note.deletedAt ? note : null
}

/** 连同回收站一起查找（还原 / 彻底删除 / 清理时用） */
export function getNoteAny(id: string): Note | null {
  ensureLoaded()
  if (!id) return null
  return cache.get(String(id)) || null
}

export function putNote(note: Note): Note {
  ensureLoaded()
  const clean = normalizeNote(note)
  writeNoteFile(clean)
  cache.set(clean.id, clean)
  return clean
}

function writeNoteFile(note: Note): void {
  const dir = notesDir()
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, fileNameOf(note.id) + '.json')
  const tmp = file + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(note, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

/** 彻底删除笔记文件（回收站清空 / 过期清理 / 还原后再次删除时由 notes.ts 调用） */
export function deleteNoteFile(id: string): boolean {
  ensureLoaded()
  const existed = cache.delete(String(id))
  try {
    fs.rmSync(path.join(notesDir(), fileNameOf(id) + '.json'), { force: true })
  } catch (e) {
    console.warn('[dianji] 删除笔记文件失败', id, e)
  }
  return existed
}

/** 正常笔记数量（不含回收站） */
export function noteCount(): number {
  ensureLoaded()
  let n = 0
  for (const note of cache.values()) if (!note.deletedAt) n++
  return n
}

/** 外部改动了 notes 目录时（比如用户手动删文件）重新加载；返回正常笔记数量 */
export function reloadNotes(): number {
  cache = new Map()
  loaded = false
  ensureLoaded()
  return noteCount()
}

/**
 * 用一批笔记整体替换笔记库（从备份恢复用）。
 * 先逐个原子写入新文件，再删除不在新集合里的旧笔记文件；最后同步内存缓存。
 * 返回写入的笔记总数（含回收站）。
 */
export function replaceAllNotes(notes: Note[]): number {
  const dir = notesDir()
  fs.mkdirSync(dir, { recursive: true })
  const next = new Map<string, Note>()
  const desired = new Map<string, Note>()
  for (const raw of notes || []) {
    if (!raw || !raw.id || typeof raw.text !== 'string') continue
    const clean = normalizeNote(raw)
    next.set(clean.id, clean)
    desired.set(fileNameOf(clean.id) + '.json', clean)
  }
  for (const [file, note] of desired) {
    const full = path.join(dir, file)
    const tmp = full + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(note, null, 2), 'utf8')
    fs.renameSync(tmp, full)
  }
  let existing: string[] = []
  try {
    existing = fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
  } catch (e) {
    console.warn('[dianji] 清理旧笔记文件失败', e)
  }
  for (const f of existing) {
    if (desired.has(f)) continue
    try {
      fs.rmSync(path.join(dir, f), { force: true })
    } catch (e) {
      console.warn('[dianji] 删除旧笔记文件失败', f, e)
    }
  }
  cache = next
  loaded = true
  return next.size
}
