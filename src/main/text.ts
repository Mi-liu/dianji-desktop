import type { Note } from '../shared/types'
import { normalizeCategoryPath } from './settings'

/* ============================ 基础文本工具 ============================ */

export function deriveTitle(text: string): string {
  const first =
    String(text || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)[0] || '无标题'
  return first.slice(0, 24)
}

/** AI 不可用时的关键词兜底：中文二元组词频 */
export function guessKeywords(text: string, n = 6): string[] {
  const counts = new Map<string, number>()
  const chunks = String(text).match(/[\u4e00-\u9fa5]{2,}/g) || []
  for (const chunk of chunks) {
    for (let i = 0; i + 2 <= chunk.length; i++) {
      const g = chunk.slice(i, i + 2)
      counts.set(g, (counts.get(g) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([g]) => g)
}

const TITLE_PREFIX_SKIP = new Set(['未分类', '工作', '学习', '生活', '灵感', '待办', '参考资料', '公司项目'])

function titlePrefixCandidates(category: string): string[] {
  const raw = normalizeCategoryPath(category)
  if (!raw || raw === '未分类') return []
  const segs = raw.split('/').filter(Boolean)
  const last = segs[segs.length - 1] || ''
  const parent = segs.length > 1 ? segs[segs.length - 2] : ''
  const out = new Set<string>()
  const add = (s?: string): void => {
    const v = String(s || '').trim()
    if (!v || TITLE_PREFIX_SKIP.has(v)) return
    out.add(v)
  }
  add(last)
  if (last.endsWith('项目')) add(last.slice(0, -2))
  add(raw)
  add(raw.replace(/\//g, ''))
  if (last.endsWith('项目')) add(raw.replace(/\//g, '').replace(/项目$/, ''))
  if (parent) {
    add(parent)
    add(parent + last)
    if (last.endsWith('项目')) add(parent + last.slice(0, -2))
  }
  return [...out].sort((a, b) => b.length - a.length)
}

/**
 * 分类已经表达了项目/客户/系统时，标题里不要再重复它。
 * 例：分类 客户A/项目A + 标题 客户A项目A账号密码 → 账号密码
 */
export function stripTitleCategoryPrefix(title: string, category: string): string {
  const original = String(title || '').trim()
  if (!original) return original
  for (const prefix of titlePrefixCandidates(category)) {
    if (!original.startsWith(prefix)) continue
    const rest = original
      .slice(prefix.length)
      .replace(/^[\s:：\-—–·・、,，.。]+/, '')
      .trim()
    // 剥完只剩一两个字时多半是误伤（如「项目A1」），保留原标题
    if (rest.length >= 2) return rest
  }
  return original
}

/** 标签规整：去 # 前缀、限长 12、去重、最多 max 个 */
export function normalizeTags(list: unknown, max = 5): string[] {
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const tag = String(item || '')
      .trim()
      .replace(/^#/, '')
    if (!tag || tag.length > 12) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= max) break
  }
  return out
}

export function fmtDateTime(ts: number): string {
  const v = new Date(Number(ts) || Date.now())
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())} ${p(v.getHours())}:${p(v.getMinutes())}`
}

/** 20261210-1032 */
export function stamp(ts?: number): string {
  const d = new Date(ts || Date.now())
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

export function iso(ts?: number): string {
  return new Date(ts || Date.now()).toISOString()
}

/** 文件名/目录名净化：Windows 非法字符 + 控制字符，压空格，限长 */
export function safeName(input: unknown, max = 50): string {
  const s = String(input || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return (s || '无标题').slice(0, max).replace(/[. ]+$/, '') || '无标题'
}

/* ============================ 本地检索：中文 bigram + 字段加权 ============================ */

export function tokenize(query: string): string[] {
  const q = String(query || '').toLowerCase()
  const tokens = new Set<string>()
  // 英文/数字整词
  for (const w of q.match(/[a-z0-9_+#@.\-]{2,}/g) || []) tokens.add(w)
  // 中文：整段 + 二元组（单字查询保留单字）
  for (const chunk of q.match(/[\u4e00-\u9fa5]+/g) || []) {
    if (chunk.length <= 2) tokens.add(chunk)
    else for (let i = 0; i + 2 <= chunk.length; i++) tokens.add(chunk.slice(i, i + 2))
  }
  return [...tokens].filter(Boolean).slice(0, 12)
}

export function scoreNote(note: Note, tokens: string[]): number {
  const title = String(note.title || '').toLowerCase()
  const text = String(note.text || '').toLowerCase()
  const category = String(note.category || '').toLowerCase()
  const tags = (note.tags || []).join(' ').toLowerCase()
  const keywords = (note.keywords || []).join(' ').toLowerCase()
  const summary = String(note.summary || '').toLowerCase()

  let score = 0
  let matched = 0
  for (const t of tokens) {
    let hit = 0
    if (tags.includes(t)) hit += 9
    if (keywords.includes(t)) hit += 8
    if (title.includes(t)) hit += 6
    if (category.includes(t)) hit += 5
    if (summary.includes(t)) hit += 3
    if (text.includes(t)) hit += 2
    if (hit > 0) matched++
    score += hit
  }
  if (!matched) return 0
  // 时间新鲜度：30 天内每近一天加一点，最多 +3
  const days = (Date.now() - (note.createdAt || 0)) / 86400000
  if (days >= 0) score += Math.max(0, 3 - days / 20)
  return score
}

/** 摘要片段：优先显示关键词命中的位置，前后各留一点上下文 */
export function excerptOf(note: Note, tokens: string[] = [], max = 400): string {
  const text = String((note && note.text) || '').replace(/\r\n/g, '\n')
  if (!text) return ''
  if (text.length <= max) return text
  const lower = text.toLowerCase()
  let pos = -1
  for (const t of tokens) {
    const i = lower.indexOf(String(t).toLowerCase())
    if (i >= 0 && (pos < 0 || i < pos)) pos = i
  }
  const start = pos < 0 ? 0 : Math.max(0, pos - Math.floor(max * 0.3))
  const body = text.slice(start, start + max)
  return `${start > 0 ? '…' : ''}${body}${start + max < text.length ? '…' : ''}`
}

export function uniqList(list: unknown[]): string[] {
  const out: string[] = []
  for (const x of list || []) {
    const s = String(x == null ? '' : x).trim()
    if (s && !out.includes(s)) out.push(s)
  }
  return out
}
