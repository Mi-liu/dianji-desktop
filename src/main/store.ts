import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Note } from '../shared/types'

/**
 * 笔记存储：一条笔记一个 JSON 文件（userData/notes/<时间戳>-<随机>.json）
 *
 * 为什么不用 SQLite：桌面版首版要零原生依赖、目录可直接备份/同步，
 * 而笔记正文本来就是「读全量进内存做检索」的用法（几千条几十毫秒）。
 * 单文件写入是原子的（先写 .tmp 再 rename），不会写坏库。
 */

let cache = new Map<string, Note>()
let loaded = false

export function notesDir(): string {
  return path.join(app.getPath('userData'), 'notes')
}

function fileNameOf(id: string): string {
  // id 形如 note/<ts>-<rand>，落盘时去掉前缀，避免出现目录分隔符
  return String(id).replace(/^note\//, '').replace(/[^\w.-]/g, '') || crypto.randomUUID()
}

function ensureLoaded(): void {
  if (loaded) return
  loaded = true
  const dir = notesDir()
  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch (e) {
    console.error('[ai-notebook] 无法创建笔记目录', e)
    return
  }
  let files: string[] = []
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
  } catch (e) {
    console.error('[ai-notebook] 读取笔记目录失败', e)
    return
  }
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(dir, file), 'utf8')
      const note = JSON.parse(raw) as Note
      if (!note || !note.id || !note.text) continue
      cache.set(note.id, normalizeNote(note))
    } catch (e) {
      console.warn('[ai-notebook] 跳过损坏的笔记文件', file, e)
    }
  }
}

function normalizeNote(note: Note): Note {
  return {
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
}

export function allNotes(): Note[] {
  ensureLoaded()
  return [...cache.values()]
}

export function getNote(id: string): Note | null {
  ensureLoaded()
  if (!id) return null
  return cache.get(String(id)) || null
}

export function putNote(note: Note): Note {
  ensureLoaded()
  const clean = normalizeNote(note)
  const dir = notesDir()
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, fileNameOf(clean.id) + '.json')
  const tmp = file + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  cache.set(clean.id, clean)
  return clean
}

export function deleteNoteFile(id: string): boolean {
  ensureLoaded()
  const existed = cache.delete(String(id))
  try {
    fs.rmSync(path.join(notesDir(), fileNameOf(id) + '.json'), { force: true })
  } catch (e) {
    console.warn('[ai-notebook] 删除笔记文件失败', id, e)
  }
  return existed
}

export function noteCount(): number {
  ensureLoaded()
  return cache.size
}

/** 外部改动了 notes 目录时（比如用户手动删文件）重新加载 */
export function reloadNotes(): number {
  cache = new Map()
  loaded = false
  ensureLoaded()
  return cache.size
}
