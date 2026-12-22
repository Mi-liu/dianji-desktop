import { describe, expect, it } from 'vitest'
import { buildTree, flattenTree, inCategory, normalizeCategoryPath } from '../src/renderer/src/utils/tree'
import type { Note } from '../src/shared/types'

function note(category: string, id = category): Note {
  return {
    id,
    title: id,
    category,
    tags: [],
    keywords: [],
    summary: '',
    text: '',
    createdAt: 1,
    updatedAt: 1,
    source: 'manual',
    ai: false,
    aiPending: false,
    aiError: '',
  }
}

describe('normalizeCategoryPath（渲染层）', () => {
  it('反斜杠转正斜杠、去空段、限制层数与段长', () => {
    expect(normalizeCategoryPath(' 客户A \\ 项目A ')).toBe('客户A/项目A')
    expect(normalizeCategoryPath('')).toBe('未分类')
    expect(normalizeCategoryPath('a/b/c/d/e/f/g')).toBe('a/b/c/d/e/f')
    expect(normalizeCategoryPath('x'.repeat(40))).toHaveLength(30)
  })
})

describe('inCategory', () => {
  it('自身与子分类都算命中，相似前缀不算', () => {
    expect(inCategory(note('客户A/项目A'), '客户A')).toBe(true)
    expect(inCategory(note('客户A/项目A'), '客户A/项目A')).toBe(true)
    expect(inCategory(note('客户AB/项目A'), '客户A')).toBe(false)
  })
})

describe('buildTree', () => {
  it('统计直属与含子级数量，并补齐中间层', () => {
    const tree = buildTree([note('客户A/项目A', '1'), note('客户A/项目A', '2'), note('客户A/项目B', '3'), note('工作', '4')])
    const work = tree.find((n) => n.name === '工作')
    const client = tree.find((n) => n.name === '客户A')
    expect(work?.direct).toBe(1)
    expect(work?.total).toBe(1)
    expect(client?.direct).toBe(0)
    expect(client?.total).toBe(3)
    const projectA = client?.children.find((n) => n.name === '项目A')
    expect(projectA?.direct).toBe(2)
    expect(projectA?.total).toBe(2)
  })

  it('空分类自动剪掉，但设置里声明的分类保留', () => {
    const empty = buildTree([], ['工作', '学习'])
    expect(empty).toEqual([])
    const withDeclared = buildTree([note('工作/项目A')], ['工作'])
    expect(withDeclared.map((n) => n.name)).toEqual(['工作'])
  })

  it('flattenTree 按深度优先拍平', () => {
    const tree = buildTree([note('客户A/项目A', '1'), note('工作', '2')])
    const names = flattenTree(tree).map((n) => n.name)
    expect(names).toEqual(['工作', '客户A', '项目A'])
  })
})
