import type { Note } from '../shared/types'
import { allNotes } from './store'
import { scoreNote, tokenize } from './text'

/** 本地字面检索：查询切成 token（英文整词 + 中文二元组），按字段加权打分 */
export function searchLocal(query: string, limit = 20): Note[] {
  const tokens = tokenize(query)
  if (!tokens.length) return []
  const max = Math.max(1, Math.min(Number(limit) || 20, 50))
  return allNotes()
    .map((note) => ({ note, score: scoreNote(note, tokens) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((r) => ({ ...r.note, score: Math.round(r.score * 10) / 10 }))
}
