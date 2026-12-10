import type { CategoryNode, Note, Stats } from '../shared/types'
import { allNotes } from './store'
import { loadSettings, normalizeCategoryPath } from './settings'

/** 分类 / 标签 / 统计的聚合视图（只读，供检索、设置、MCP、导出共用） */

export function inCategory(note: Note, category?: string): boolean {
  const want = String(category || '')
    .trim()
    .replace(/\/+$/, '')
  if (!want) return true
  const own = normalizeCategoryPath(note.category)
  return own === want || own.startsWith(want + '/')
}

/** 所有出现过的分类路径，连同它们的每一级祖先 */
export function categoryPaths(): string[] {
  const paths = new Set<string>()
  for (const c of loadSettings().categories || []) paths.add(normalizeCategoryPath(c))
  for (const n of allNotes()) paths.add(normalizeCategoryPath(n.category))
  const withAncestors = new Set<string>()
  for (const p of paths) {
    const segs = p.split('/')
    for (let i = 1; i <= segs.length; i++) withAncestors.add(segs.slice(0, i).join('/'))
  }
  return [...withAncestors].sort((a, b) => a.localeCompare(b, 'zh'))
}

/** 分类树：每个节点带直属笔记数 direct、含子级总数 total、子节点 children */
export function categoryTree(): CategoryNode[] {
  const counts = new Map<string, number>()
  for (const n of allNotes()) {
    const p = normalizeCategoryPath(n.category)
    counts.set(p, (counts.get(p) || 0) + 1)
  }
  const nodes = new Map<string, CategoryNode>()
  const ensure = (p: string): CategoryNode => {
    const hit = nodes.get(p)
    if (hit) return hit
    const segs = p.split('/')
    const node: CategoryNode = {
      path: p,
      name: segs[segs.length - 1],
      depth: segs.length - 1,
      direct: 0,
      total: 0,
      children: [],
    }
    nodes.set(p, node)
    return node
  }
  const roots: CategoryNode[] = []
  const all = new Set(categoryPaths())
  for (const p of counts.keys()) all.add(p)
  for (const p of all) {
    const node = ensure(p)
    const segs = p.split('/')
    if (segs.length === 1) roots.push(node)
    else {
      const parent = ensure(segs.slice(0, -1).join('/'))
      if (!parent.children.includes(node)) parent.children.push(node)
    }
  }
  for (const [p, c] of counts) ensure(p).direct = c
  const sum = (node: CategoryNode): number => {
    node.total = node.direct + node.children.reduce((s, c) => s + sum(c), 0)
    return node.total
  }
  const sortRec = (list: CategoryNode[]): void => {
    list.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
    list.forEach((n) => sortRec(n.children))
  }
  const prune = (list: CategoryNode[]): CategoryNode[] =>
    list
      .map((n) => ({ ...n, children: prune(n.children) }))
      .filter((n) => n.direct > 0 || n.children.length > 0)
  roots.forEach(sum)
  sortRec(roots)
  return prune(roots)
}

/** 高频标签（按出现次数排序） */
export function tagStats(): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const n of allNotes()) {
    for (const t of n.tags || []) counts.set(t, (counts.get(t) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh'))
}

export function collectTags(): string[] {
  return tagStats()
    .slice(0, 60)
    .map((t) => t.tag)
}

export function stats(): Stats {
  const notes = allNotes()
  const byCategory: Record<string, number> = {}
  for (const n of notes) {
    const key = n.category || '未分类'
    byCategory[key] = (byCategory[key] || 0) + 1
  }
  return { total: notes.length, byCategory }
}
