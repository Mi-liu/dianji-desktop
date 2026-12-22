/**
 * 标签与分类批量维护的纯函数（主进程与单元测试共用）。
 * 约定：分类路径入参均已由 normalizeCategoryPath 归一化。
 */

export const MAX_TAG_LENGTH = 12

/** 清理单个标签：去空白、去 # 前缀、限长；无效返回空串 */
export function cleanTag(input: unknown): string {
  return String(input == null ? '' : input)
    .trim()
    .replace(/^#+/, '')
    .trim()
    .slice(0, MAX_TAG_LENGTH)
}

/** 两个标签是否相同（忽略大小写） */
export function sameTag(a: string, b: string): boolean {
  return String(a || '').toLowerCase() === String(b || '').toLowerCase()
}

/** 分类是否等于 path 或位于 path 的子分类下 */
export function inCategoryPath(category: string, path: string): boolean {
  const c = String(category || '')
  const p = String(path || '')
  if (!p) return true
  return c === p || c.startsWith(p + '/')
}

/** 分类的上一级；顶级分类的上一级是「未分类」 */
export function parentCategoryPath(path: string): string {
  const segs = String(path || '')
    .split('/')
    .filter(Boolean)
  if (segs.length <= 1) return '未分类'
  return segs.slice(0, -1).join('/')
}

/**
 * 把标签列表里的 from 替换为 to（忽略大小写匹配，替换后忽略大小写去重，保持原顺序）。
 * changed=false 表示列表里没有 from。
 */
export function renameTagInList(tags: string[], from: string, to: string): { tags: string[]; changed: boolean } {
  const src = Array.isArray(tags) ? tags : []
  let changed = false
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of src) {
    const tag = String(raw == null ? '' : raw).trim()
    if (!tag) continue
    const hit = sameTag(tag, from)
    if (hit) changed = true
    const next = hit ? to : tag
    const key = next.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(next)
  }
  return { tags: out, changed }
}

/** 从标签列表移除 tag（忽略大小写） */
export function removeTagFromList(tags: string[], tag: string): { tags: string[]; changed: boolean } {
  const src = Array.isArray(tags) ? tags : []
  const out: string[] = []
  let changed = false
  for (const raw of src) {
    const item = String(raw == null ? '' : raw).trim()
    if (!item) continue
    if (sameTag(item, tag)) {
      changed = true
      continue
    }
    out.push(item)
  }
  return { tags: out, changed }
}

/**
 * 把 category 从 from 前缀改到 to 前缀（含子分类）。
 * 不在 from 下时返回 null。
 */
export function replaceCategoryPrefix(category: string, from: string, to: string): string | null {
  const c = String(category || '')
  if (c === from) return to
  if (c.startsWith(from + '/')) return to + c.slice(from.length)
  return null
}

/** 设置里的分类清单：重命名前缀并去重（保留原顺序） */
export function renameCategoryInList(list: string[], from: string, to: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of list || []) {
    const item = String(raw || '')
    const next = replaceCategoryPrefix(item, from, to) ?? item
    if (!next || seen.has(next)) continue
    seen.add(next)
    out.push(next)
  }
  return out
}

/** 设置里的分类清单：移除 path 及其子分类 */
export function removeCategoryFromList(list: string[], path: string): string[] {
  return (list || []).filter((item) => !inCategoryPath(String(item || ''), path))
}
