import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/dianji-test' },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
}))

import {
  deriveTitle,
  excerptOf,
  guessKeywords,
  normalizeTags,
  safeName,
  scoreNote,
  stripTitleCategoryPrefix,
  tokenize,
  uniqList,
} from '../src/main/text'
import type { Note } from '../src/shared/types'

function makeNote(over: Partial<Note> = {}): Note {
  return {
    id: 'note/test',
    title: '',
    category: '未分类',
    tags: [],
    keywords: [],
    summary: '',
    text: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    source: 'manual',
    ai: false,
    aiPending: false,
    aiError: '',
    ...over,
  }
}

describe('deriveTitle', () => {
  it('取第一行非空文本并限制 24 字', () => {
    expect(deriveTitle('\n\n  hello world\nsecond')).toBe('hello world')
    expect(deriveTitle('a'.repeat(50))).toHaveLength(24)
  })

  it('空文本回退为无标题', () => {
    expect(deriveTitle('   \n ')).toBe('无标题')
  })
})

describe('normalizeTags', () => {
  it('去掉 # 前缀、忽略大小写去重、过滤超长项并限制数量', () => {
    expect(normalizeTags(['#工作', '工作', 'React', 'react', 'x'.repeat(13), '学习'])).toEqual(['工作', 'React', '学习'])
    expect(normalizeTags(['a', 'b', 'c'], 2)).toEqual(['a', 'b'])
    expect(normalizeTags('not-array')).toEqual([])
  })
})

describe('stripTitleCategoryPrefix', () => {
  it('分类已包含项目名时从标题里剥掉', () => {
    expect(stripTitleCategoryPrefix('客户A项目A账号密码', '客户A/项目A')).toBe('账号密码')
    expect(stripTitleCategoryPrefix('项目A账号密码', '客户A/项目A')).toBe('账号密码')
  })

  it('不相关分类或标题不含项目名时保留原标题', () => {
    expect(stripTitleCategoryPrefix('账号密码', '客户A/项目A')).toBe('账号密码')
    expect(stripTitleCategoryPrefix('其他事项', '客户A/项目A')).toBe('其他事项')
    expect(stripTitleCategoryPrefix('任意标题', '未分类')).toBe('任意标题')
  })
})

describe('guessKeywords', () => {
  it('按中文二元组词频取前 n 个', () => {
    const kws = guessKeywords('数据库 数据库 备份', 2)
    expect(kws[0]).toBe('数据')
    expect(kws).toHaveLength(2)
  })
})

describe('tokenize', () => {
  it('英文整词 + 中文二元组', () => {
    const tokens = tokenize('GitLab 账号密码')
    expect(tokens).toContain('gitlab')
    expect(tokens).toContain('账号')
    expect(tokens).toContain('密码')
  })

  it('中文两字及以内保留整词', () => {
    expect(tokenize('发票')).toEqual(['发票'])
    expect(tokenize('票')).toEqual(['票'])
  })

  it('空查询返回空数组', () => {
    expect(tokenize('   ')).toEqual([])
  })
})

describe('scoreNote', () => {
  it('标签命中高于正文命中', () => {
    const tokens = tokenize('redis')
    const inTag = scoreNote(makeNote({ tags: ['redis'], createdAt: 0 }), tokens)
    const inText = scoreNote(makeNote({ text: 'redis 集群部署', createdAt: 0 }), tokens)
    expect(inTag).toBeGreaterThan(inText)
    expect(inText).toBeGreaterThan(0)
  })

  it('没有命中返回 0', () => {
    expect(scoreNote(makeNote({ text: '完全无关的内容' }), tokenize('redis'))).toBe(0)
  })
})

describe('excerptOf', () => {
  it('短文本原样返回', () => {
    expect(excerptOf(makeNote({ text: '短文本' }), ['短'])).toBe('短文本')
  })

  it('长文本围绕命中位置截取并加省略号', () => {
    const text = 'a'.repeat(100) + 'KEYWORD' + 'b'.repeat(100)
    const out = excerptOf(makeNote({ text }), ['keyword'], 40)
    expect(out).toContain('KEYWORD')
    expect(out.startsWith('…')).toBe(true)
    expect(out.endsWith('…')).toBe(true)
  })
})

describe('safeName / uniqList', () => {
  it('safeName 清理 Windows 非法字符和结尾点号', () => {
    expect(safeName('a/b:c*d?')).toBe('a b c d')
    expect(safeName('...')).toBe('无标题')
    expect(safeName('')).toBe('无标题')
  })

  it('uniqList 去空、trim、去重', () => {
    expect(uniqList([' a ', 'a', '', null, 'b'])).toEqual(['a', 'b'])
  })
})
