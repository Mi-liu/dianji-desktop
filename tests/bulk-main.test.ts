import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from '../src/shared/types'

const { tmpDir } = vi.hoisted(() => {
  const base = String(process.env.TEMP || process.env.TMPDIR || '/tmp')
  return { tmpDir: base + '/dianji-vitest-bulk-main' }
})

vi.mock('electron', () => ({
  app: { getPath: () => tmpDir },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
}))

import { bulkUpdateNotes } from '../src/main/notes'
import { allNotes, getNote, putNote, reloadNotes } from '../src/main/store'
import { resetSettings } from '../src/main/settings'

function makeNote(id: string, patch: Partial<Note> = {}): Note {
  return {
    id,
    title: id,
    category: '工作',
    tags: [],
    keywords: [],
    summary: '',
    text: `正文 ${id}`,
    createdAt: 1000,
    updatedAt: 1000,
    source: 'manual',
    ai: false,
    aiPending: false,
    aiError: '',
    ...patch,
  }
}

beforeEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
  fs.mkdirSync(path.join(tmpDir, 'notes'), { recursive: true })
  resetSettings()
  reloadNotes()
})

describe('bulkUpdateNotes', () => {
  it('批量改分类只影响选中的笔记，并推进 updatedAt', () => {
    putNote(makeNote('note/1'))
    putNote(makeNote('note/2'))
    putNote(makeNote('note/3', { category: '生活' }))

    const r = bulkUpdateNotes({ ids: ['note/1', 'note/2'], category: '客户A/项目A' })
    expect(r).toEqual({ ok: true, updated: 2, skipped: 0 })
    expect(getNote('note/1')?.category).toBe('客户A/项目A')
    expect(getNote('note/2')?.category).toBe('客户A/项目A')
    expect(getNote('note/3')?.category).toBe('生活')
    expect(getNote('note/1')?.updatedAt).toBeGreaterThan(1000)
  })

  it('批量加标签忽略大小写去重，移除标签也忽略大小写', () => {
    putNote(makeNote('note/1', { tags: ['工作', '重要'] }))
    putNote(makeNote('note/2', { tags: ['生活'] }))

    const r = bulkUpdateNotes({ ids: ['note/1', 'note/2'], addTags: ['#示例', 'IMPORTANT'], removeTags: ['重要'] })
    expect(r.ok).toBe(true)
    expect(getNote('note/1')?.tags).toEqual(['工作', '示例', 'IMPORTANT'])
    expect(getNote('note/2')?.tags).toEqual(['生活', '示例', 'IMPORTANT'])

    const r2 = bulkUpdateNotes({ ids: ['note/1', 'note/2'], removeTags: ['important'] })
    expect(r2).toEqual({ ok: true, updated: 2, skipped: 0 })
    expect(getNote('note/1')?.tags).toEqual(['工作', '示例'])
    expect(getNote('note/2')?.tags).toEqual(['生活', '示例'])
  })

  it('同时改分类与标签，并保持标签数上限 5', () => {
    putNote(makeNote('note/1', { tags: ['a', 'b', 'c', 'd', 'e'] }))
    const r = bulkUpdateNotes({ ids: ['note/1'], category: '学习', addTags: ['f'] })
    expect(r.updated).toBe(1)
    expect(getNote('note/1')?.category).toBe('学习')
    expect(getNote('note/1')?.tags).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('不存在的 id 计为跳过，无实际变化时返回失败提示', () => {
    putNote(makeNote('note/1', { category: '工作', tags: ['重要'] }))
    const r = bulkUpdateNotes({ ids: ['note/1', 'note/missing'], category: '工作', addTags: ['重要'] })
    expect(r.ok).toBe(false)
    expect(r.updated).toBe(0)
    expect(r.skipped).toBe(2)
    expect(r.error).toBeTruthy()
    expect(getNote('note/1')?.updatedAt).toBe(1000)
  })

  it('空选或没有任何修改项时拒绝', () => {
    expect(bulkUpdateNotes({ ids: [] }).ok).toBe(false)
    putNote(makeNote('note/1'))
    const r = bulkUpdateNotes({ ids: ['note/1'] })
    expect(r.ok).toBe(false)
    expect(r.error).toBe('没有要修改的内容')
    expect(allNotes()).toHaveLength(1)
  })

  it('空分类归一化为未分类', () => {
    putNote(makeNote('note/1', { category: '工作' }))
    const r = bulkUpdateNotes({ ids: ['note/1'], category: '   ' })
    expect(r.ok).toBe(true)
    expect(getNote('note/1')?.category).toBe('未分类')
  })
})
