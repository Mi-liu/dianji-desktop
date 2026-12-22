import { describe, expect, it } from 'vitest'
import {
  cleanTag,
  inCategoryPath,
  parentCategoryPath,
  removeCategoryFromList,
  removeTagFromList,
  renameCategoryInList,
  renameTagInList,
  replaceCategoryPrefix,
} from '../src/shared/taxonomy'

describe('标签工具', () => {
  it('cleanTag 去掉 # 前缀与空白并限制 12 字', () => {
    expect(cleanTag('  #重要  ')).toBe('重要')
    expect(cleanTag('##a#b')).toBe('a#b')
    expect(cleanTag('x'.repeat(20))).toHaveLength(12)
    expect(cleanTag(null)).toBe('')
  })

  it('renameTagInList 替换并忽略大小写去重合并', () => {
    const r = renameTagInList(['工作', '重要', 'Work'], '重要', '紧急')
    expect(r).toEqual({ tags: ['工作', '紧急', 'Work'], changed: true })

    const merge = renameTagInList(['工作', '紧急', '生活'], '紧急', '工作')
    expect(merge.tags).toEqual(['工作', '生活'])
    expect(merge.changed).toBe(true)

    const caseMerge = renameTagInList(['Work', 'work'], 'Work', 'work')
    expect(caseMerge.tags).toEqual(['work'])

    const none = renameTagInList(['工作'], '不存在', '新')
    expect(none.changed).toBe(false)
    expect(none.tags).toEqual(['工作'])
  })

  it('removeTagFromList 忽略大小写移除', () => {
    expect(removeTagFromList(['Work', '生活', 'work'], 'work')).toEqual({ tags: ['生活'], changed: true })
    expect(removeTagFromList(['生活'], '工作').changed).toBe(false)
  })
})

describe('分类工具', () => {
  it('inCategoryPath 判断自身与子分类，相似前缀不算', () => {
    expect(inCategoryPath('A/B', 'A')).toBe(true)
    expect(inCategoryPath('A', 'A')).toBe(true)
    expect(inCategoryPath('AB', 'A')).toBe(false)
    expect(inCategoryPath('任意', '')).toBe(true)
  })

  it('parentCategoryPath 顶级分类回退到未分类', () => {
    expect(parentCategoryPath('A/B/C')).toBe('A/B')
    expect(parentCategoryPath('A')).toBe('未分类')
  })

  it('replaceCategoryPrefix 只替换 from 自身及其子路径', () => {
    expect(replaceCategoryPrefix('A', 'A', 'B')).toBe('B')
    expect(replaceCategoryPrefix('A/B/C', 'A', 'X/Y')).toBe('X/Y/B/C')
    expect(replaceCategoryPrefix('AB/C', 'A', 'X')).toBeNull()
    expect(replaceCategoryPrefix('C/D', 'A', 'X')).toBeNull()
  })

  it('renameCategoryInList / removeCategoryFromList 同步设置里的分类清单', () => {
    const list = ['工作', '客户A/项目A', '客户A/项目B', '生活']
    expect(renameCategoryInList(list, '客户A', '客户B')).toEqual(['工作', '客户B/项目A', '客户B/项目B', '生活'])
    expect(renameCategoryInList(['客户A', '客户B'], '客户A', '客户B')).toEqual(['客户B'])
    expect(removeCategoryFromList(list, '客户A')).toEqual(['工作', '生活'])
    expect(removeCategoryFromList(list, '客户A/项目A')).toEqual(['工作', '客户A/项目B', '生活'])
  })
})
