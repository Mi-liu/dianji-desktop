import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/dianji-test' },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
}))

import { normalizeCategoryPath } from '../src/main/settings'

describe('normalizeCategoryPath（主进程）', () => {
  it('反斜杠转正斜杠、压缩空白、去掉空段', () => {
    expect(normalizeCategoryPath(' 客户A \\  项目A ')).toBe('客户A/项目A')
    expect(normalizeCategoryPath('//a///b//')).toBe('a/b')
  })

  it('空值回退为未分类', () => {
    expect(normalizeCategoryPath('')).toBe('未分类')
    expect(normalizeCategoryPath(null)).toBe('未分类')
    expect(normalizeCategoryPath(undefined)).toBe('未分类')
  })

  it('限制最多 6 层、每段最多 30 字', () => {
    expect(normalizeCategoryPath('a/b/c/d/e/f/g/h')).toBe('a/b/c/d/e/f')
    expect(normalizeCategoryPath('x'.repeat(50))).toHaveLength(30)
  })
})
