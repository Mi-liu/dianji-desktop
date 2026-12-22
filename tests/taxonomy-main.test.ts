import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from '../src/shared/types'

const { tmpDir } = vi.hoisted(() => {
  const base = String(process.env.TEMP || process.env.TMPDIR || '/tmp')
  return { tmpDir: base + '/dianji-vitest-taxonomy-main' }
})

vi.mock('electron', () => ({
  app: { getPath: () => tmpDir },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
}))

import { deleteCategory, deleteTag, renameCategory, renameTag } from '../src/main/taxonomy'
import { allNotes, putNote, reloadNotes, trashedNotes } from '../src/main/store'
import { loadSettings, resetSettings, saveSettings } from '../src/main/settings'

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

describe('renameTag / deleteTag', () => {
  it('重命名标签同步所有笔记（含回收站），并保持 updatedAt 不变', () => {
    putNote(makeNote('note/1', { tags: ['重要', '工作'] }))
    putNote(makeNote('note/2', { tags: ['重要'] }))
    putNote(makeNote('note/3', { tags: ['重要'], deletedAt: 5000 }))

    const r = renameTag('重要', '紧急')
    expect(r).toEqual({ ok: true, updated: 3 })
    expect(allNotes().find((n) => n.id === 'note/1')?.tags).toEqual(['紧急', '工作'])
    expect(allNotes().find((n) => n.id === 'note/2')?.tags).toEqual(['紧急'])
    expect(trashedNotes()[0].tags).toEqual(['紧急'])
    expect(allNotes().every((n) => n.updatedAt === 1000)).toBe(true)
  })

  it('目标标签已存在时自动合并去重', () => {
    putNote(makeNote('note/1', { tags: ['工作', '重要'] }))
    putNote(makeNote('note/2', { tags: ['重要', '生活'] }))
    const r = renameTag('重要', '工作')
    expect(r.updated).toBe(2)
    expect(allNotes().find((n) => n.id === 'note/1')?.tags).toEqual(['工作'])
    expect(allNotes().find((n) => n.id === 'note/2')?.tags).toEqual(['工作', '生活'])
  })

  it('校验空标签与超长标签', () => {
    expect(renameTag('重要', '   ').ok).toBe(false)
    expect(renameTag('重要', 'x'.repeat(13)).ok).toBe(false)
    expect(renameTag('', '新').ok).toBe(false)
  })

  it('删除标签只移除标签，不删除笔记', () => {
    putNote(makeNote('note/1', { tags: ['重要', '工作'] }))
    putNote(makeNote('note/2', { tags: ['重要'] }))
    const r = deleteTag('重要')
    expect(r).toEqual({ ok: true, updated: 2 })
    expect(allNotes().map((n) => n.tags)).toEqual([['工作'], []])
    expect(allNotes()).toHaveLength(2)
  })
})

describe('renameCategory / deleteCategory', () => {
  it('重命名分类时同步子分类、回收站与设置清单', () => {
    putNote(makeNote('note/1', { category: '客户A/项目A' }))
    putNote(makeNote('note/2', { category: '客户A/项目B' }))
    putNote(makeNote('note/3', { category: '客户A/项目A', deletedAt: 5000 }))
    putNote(makeNote('note/4', { category: '工作' }))
    saveSettings({ categories: ['工作', '客户A/项目A', '客户A/项目B', '生活'] })

    const r = renameCategory('客户A', '客户B')
    expect(r).toEqual({ ok: true, updated: 3 })
    expect(allNotes().find((n) => n.id === 'note/1')?.category).toBe('客户B/项目A')
    expect(allNotes().find((n) => n.id === 'note/2')?.category).toBe('客户B/项目B')
    expect(trashedNotes()[0].category).toBe('客户B/项目A')
    expect(allNotes().find((n) => n.id === 'note/4')?.category).toBe('工作')
    expect(loadSettings().categories).toEqual(['工作', '客户B/项目A', '客户B/项目B', '生活'])
  })

  it('拒绝重命名未分类或移动到自己的子分类', () => {
    expect(renameCategory('未分类', '其他').ok).toBe(false)
    expect(renameCategory('客户A', '客户A/子分类').ok).toBe(false)
  })

  it('删除分类把自身及子分类笔记移动到上一级，并清理设置清单', () => {
    putNote(makeNote('note/1', { category: '客户A/项目A' }))
    putNote(makeNote('note/2', { category: '客户A/项目B/子项' }))
    putNote(makeNote('note/3', { category: '客户A' }))
    putNote(makeNote('note/4', { category: '工作' }))
    saveSettings({ categories: ['工作', '客户A', '客户A/项目A', '客户A/项目B'] })

    const r = deleteCategory('客户A/项目A')
    expect(r).toEqual({ ok: true, updated: 1, movedTo: '客户A' })
    expect(allNotes().find((n) => n.id === 'note/1')?.category).toBe('客户A')
    expect(loadSettings().categories).toEqual(['工作', '客户A', '客户A/项目B'])

    const top = deleteCategory('客户A')
    expect(top).toEqual({ ok: true, updated: 3, movedTo: '未分类' })
    expect(allNotes().every((n) => n.category === '未分类' || n.category === '工作')).toBe(true)
    expect(loadSettings().categories).toEqual(['工作'])
  })

  it('未分类不能删除', () => {
    expect(deleteCategory('未分类').ok).toBe(false)
  })
})
