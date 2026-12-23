import type { CategoryNode } from '@shared/types'

const MAX_DEPTH = 6

/** 与主进程同一套归一化规则（客户端只在展示/过滤时用） */
export function normalizeCategoryPath(input: unknown): string {
  const segs = String(input == null ? '' : input)
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, MAX_DEPTH)
    .map((s) => s.slice(0, 30))
  return segs.length ? segs.join('/') : '未分类'
}

export function inCategory(note: { category: string }, path: string): boolean {
  const want = String(path || '').replace(/\/+$/, '')
  if (!want) return true
  const own = normalizeCategoryPath(note.category)
  return own === want || own.startsWith(want + '/')
}

/** 用笔记 + 设置里的分类清单建树：每项带直属条数与含子级总数，空分类自动剪掉 */
export function buildTree(notes: Array<{ category: string }>, declared: string[] = []): CategoryNode[] {
  const counts = new Map<string, number>()
  for (const n of notes) {
    const p = normalizeCategoryPath(n.category)
    counts.set(p, (counts.get(p) || 0) + 1)
  }
  const all = new Set<string>(counts.keys())
  for (const c of declared) all.add(normalizeCategoryPath(c))
  // 补齐每一级祖先
  for (const p of [...all]) {
    const segs = p.split('/')
    for (let i = 1; i <= segs.length; i++) all.add(segs.slice(0, i).join('/'))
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
    list.map((n) => ({ ...n, children: prune(n.children) })).filter((n) => n.direct > 0 || n.children.length > 0)

  roots.forEach(sum)
  sortRec(roots)
  return prune(roots)
}

/** 分类树拍平（分类树分组视图用） */
export function flattenTree(list: CategoryNode[], out: CategoryNode[] = []): CategoryNode[] {
  for (const node of list) {
    out.push(node)
    flattenTree(node.children, out)
  }
  return out
}
