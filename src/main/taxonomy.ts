import type { CategoryRemoveResult, Note, TaxonomyResult } from '../shared/types'
import {
  cleanTag,
  inCategoryPath,
  MAX_TAG_LENGTH,
  parentCategoryPath,
  removeCategoryFromList,
  removeTagFromList,
  renameCategoryInList,
  renameTagInList,
  replaceCategoryPrefix,
} from '../shared/taxonomy'
import { allNotes, putNote, trashedNotes } from './store'
import { loadSettings, normalizeCategoryPath, saveSettings } from './settings'
import { broadcast, EV } from './events'

/** 标签与分类的批量管理：重命名 / 合并 / 删除（回收站里的笔记也一起同步） */

function allWithTrash(): Note[] {
  return [...allNotes(), ...trashedNotes()]
}

function notifyReload(): void {
  broadcast(EV.notesReloaded, { total: allNotes().length })
}

/** 去掉 # 前缀与首尾空白后的原始输入，用于校验长度 */
function rawTag(input: unknown): string {
  return String(input == null ? '' : input)
    .trim()
    .replace(/^#+/, '')
    .trim()
}

/**
 * 重命名标签：所有笔记（含回收站）里的旧标签替换为新标签；
 * 若新标签已存在（或同一笔记里已有同名标签）则自动合并去重。
 */
export function renameTag(oldTag: string, newTag: string): TaxonomyResult {
  const from = cleanTag(oldTag)
  const rawTo = rawTag(newTag)
  if (!from) return { ok: false, updated: 0, error: '原标签为空' }
  if (!rawTo) return { ok: false, updated: 0, error: '新标签不能为空' }
  if (rawTo.length > MAX_TAG_LENGTH) return { ok: false, updated: 0, error: `标签最长 ${MAX_TAG_LENGTH} 个字符` }
  const to = cleanTag(rawTo)
  if (from === to) return { ok: true, updated: 0 }

  let updated = 0
  for (const n of allWithTrash()) {
    const r = renameTagInList(n.tags || [], from, to)
    if (!r.changed) continue
    putNote({ ...n, tags: r.tags })
    updated++
  }
  if (updated) notifyReload()
  return { ok: true, updated }
}

/** 从所有笔记（含回收站）里移除某个标签；笔记本身不删除 */
export function deleteTag(tag: string): TaxonomyResult {
  const target = cleanTag(tag)
  if (!target) return { ok: false, updated: 0, error: '标签为空' }
  let updated = 0
  for (const n of allWithTrash()) {
    const r = removeTagFromList(n.tags || [], target)
    if (!r.changed) continue
    putNote({ ...n, tags: r.tags })
    updated++
  }
  if (updated) notifyReload()
  return { ok: true, updated }
}

/**
 * 重命名分类（含子分类）：所有笔记（含回收站）的分类前缀同步替换，
 * 设置里的分类清单也一起改；目标分类已存在时自动合并。
 */
export function renameCategory(oldPath: string, newPath: string): TaxonomyResult {
  const from = normalizeCategoryPath(oldPath)
  const to = normalizeCategoryPath(newPath)
  if (from === '未分类') return { ok: false, updated: 0, error: '「未分类」不能重命名' }
  if (from === to) return { ok: true, updated: 0 }
  if (inCategoryPath(to, from)) return { ok: false, updated: 0, error: '不能把分类移动到它自己的子分类下' }

  let updated = 0
  for (const n of allWithTrash()) {
    const own = normalizeCategoryPath(n.category)
    const next = replaceCategoryPrefix(own, from, to)
    if (!next) continue
    const normalized = normalizeCategoryPath(next)
    if (normalized === own) continue
    putNote({ ...n, category: normalized })
    updated++
  }

  const cfg = loadSettings()
  const oldCats = cfg.categories || []
  const newCats = renameCategoryInList(oldCats, from, to)
  const settingsChanged = JSON.stringify(newCats) !== JSON.stringify(oldCats)
  if (settingsChanged) {
    const next = saveSettings({ categories: newCats.length ? newCats : ['未分类'] })
    broadcast(EV.settingsChanged, next)
  }
  if (updated || settingsChanged) notifyReload()
  return { ok: true, updated }
}

/**
 * 删除分类：该分类及其子分类下的笔记全部移动到上一级分类（顶级分类移到「未分类」），
 * 并从设置里的分类清单中移除该分类及其子分类。
 */
export function deleteCategory(pathRaw: string): CategoryRemoveResult {
  const path = normalizeCategoryPath(pathRaw)
  if (path === '未分类') return { ok: false, updated: 0, movedTo: '', error: '「未分类」不能删除' }
  const target = parentCategoryPath(path)

  let updated = 0
  for (const n of allWithTrash()) {
    const own = normalizeCategoryPath(n.category)
    if (!inCategoryPath(own, path)) continue
    putNote({ ...n, category: target })
    updated++
  }

  const cfg = loadSettings()
  const oldCats = cfg.categories || []
  const remaining = removeCategoryFromList(oldCats, path)
  const newCats = remaining.length ? remaining : ['未分类']
  const settingsChanged = JSON.stringify(newCats) !== JSON.stringify(oldCats)
  if (settingsChanged) {
    const next = saveSettings({ categories: newCats })
    broadcast(EV.settingsChanged, next)
  }
  if (updated || settingsChanged) notifyReload()
  return { ok: true, updated, movedTo: target }
}
