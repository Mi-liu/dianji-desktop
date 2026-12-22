import fs from 'node:fs'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from '../src/shared/types'

const { tmpDir } = vi.hoisted(() => {
  const base = String(process.env.TEMP || process.env.TMPDIR || '/tmp')
  return { tmpDir: base + '/dianji-vitest-backup-main' }
})

vi.mock('electron', () => ({
  app: { getPath: () => tmpDir, getVersion: () => '0.0.0-test' },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showSaveDialog: vi.fn(), showOpenDialog: vi.fn() },
}))

import { restoreBackupFrom, writeBackupTo } from '../src/main/backup'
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

describe('writeBackupTo', () => {
  it('打包笔记（含回收站）与脱敏设置，不含密钥', () => {
    putNote(makeNote('note/1', { tags: ['重要'] }))
    putNote(makeNote('note/2', { deletedAt: 5000 }))
    saveSettings({ apiKey: 'sk-secret', asrApiKey: 'asr-secret', categories: ['工作', '生活'] })

    const dest = path.join(tmpDir, 'out', 'backup.zip')
    const r = writeBackupTo(dest)
    expect(r.ok).toBe(true)
    expect(r.noteCount).toBe(1)
    expect(r.trashCount).toBe(1)
    expect(fs.existsSync(dest)).toBe(true)
    expect(fs.existsSync(dest + '.tmp')).toBe(false)

    const zip = new AdmZip(dest)
    const manifest = JSON.parse(zip.readAsText('manifest.json'))
    expect(manifest.app).toBe('dianji-desktop')
    expect(manifest.format).toBe(1)
    const noteEntries = zip.getEntries().filter((e) => /^notes\/[^/]+\.json$/.test(e.entryName))
    expect(noteEntries).toHaveLength(2)
    const settings = JSON.parse(zip.readAsText('settings.json'))
    expect(settings.apiKey).toBeUndefined()
    expect(settings.asrApiKey).toBeUndefined()
    expect(settings.categories).toEqual(['工作', '生活'])
  })

  it('拒绝空路径', () => {
    expect(writeBackupTo('  ').ok).toBe(false)
  })
})

describe('restoreBackupFrom', () => {
  it('恢复后整体替换笔记库、恢复非敏感设置、保留本机密钥，并生成安全备份', () => {
    putNote(makeNote('note/1', { title: '旧笔记' }))
    putNote(makeNote('note/2', { deletedAt: 5000 }))
    saveSettings({ apiKey: 'sk-local', asrApiKey: 'asr-local', categories: ['工作'], theme: 'teal' })

    const dest = path.join(tmpDir, 'backup.zip')
    expect(writeBackupTo(dest).ok).toBe(true)

    // 备份之后本地数据发生变化
    putNote(makeNote('note/3', { title: '新笔记' }))
    saveSettings({ apiKey: 'sk-local-2', categories: ['工作', '临时'], theme: 'amber' })

    const r = restoreBackupFrom(dest)
    expect(r.ok).toBe(true)
    expect(r.noteCount).toBe(1)
    expect(r.trashCount).toBe(1)
    expect(r.settingsRestored).toBe(true)
    expect(r.safetyBackup && fs.existsSync(r.safetyBackup)).toBe(true)

    expect(allNotes().map((n) => n.id)).toEqual(['note/1'])
    expect(trashedNotes().map((n) => n.id)).toEqual(['note/2'])
    const s = loadSettings()
    expect(s.apiKey).toBe('sk-local-2')
    expect(s.asrApiKey).toBe('asr-local')
    expect(s.categories).toEqual(['工作'])
    expect(s.theme).toBe('teal')
  })

  it('拒绝不存在、非典记备份与未来格式的文件', () => {
    expect(restoreBackupFrom(path.join(tmpDir, 'nope.zip')).ok).toBe(false)

    const notBackup = path.join(tmpDir, 'other.zip')
    const z1 = new AdmZip()
    z1.addFile('readme.txt', Buffer.from('hi'))
    z1.writeZip(notBackup)
    expect(restoreBackupFrom(notBackup).ok).toBe(false)

    const wrongApp = path.join(tmpDir, 'wrong-app.zip')
    const z2 = new AdmZip()
    z2.addFile('manifest.json', Buffer.from(JSON.stringify({ app: 'other', format: 1 })))
    z2.writeZip(wrongApp)
    expect(restoreBackupFrom(wrongApp).ok).toBe(false)

    const future = path.join(tmpDir, 'future.zip')
    const z3 = new AdmZip()
    z3.addFile('manifest.json', Buffer.from(JSON.stringify({ app: 'dianji-desktop', format: 99, noteCount: 0 })))
    z3.writeZip(future)
    const rf = restoreBackupFrom(future)
    expect(rf.ok).toBe(false)
    expect(rf.error).toContain('更新版本')
  })

  it('清单有笔记但 zip 内无有效笔记时拒绝恢复且不改动现有数据', () => {
    putNote(makeNote('note/1', { title: '保留' }))
    const broken = path.join(tmpDir, 'broken.zip')
    const z = new AdmZip()
    z.addFile('manifest.json', Buffer.from(JSON.stringify({ app: 'dianji-desktop', format: 1, noteCount: 2 })))
    z.addFile('notes/bad.json', Buffer.from('{not json'))
    z.writeZip(broken)

    const r = restoreBackupFrom(broken)
    expect(r.ok).toBe(false)
    expect(allNotes().map((n) => n.id)).toEqual(['note/1'])
  })
})
