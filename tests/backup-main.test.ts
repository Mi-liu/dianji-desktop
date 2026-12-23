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

import { autoBackupStatus, exportJsonTo, importJsonFrom, restoreBackupFrom, runAutoBackup, writeBackupTo } from '../src/main/backup'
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

describe('自动备份', () => {
  it('生成到 backups 目录，按保留份数清理旧备份', () => {
    putNote(makeNote('note/1'))
    saveSettings({ autoBackupKeep: 3 })
    const dir = path.join(tmpDir, 'backups')
    fs.mkdirSync(dir, { recursive: true })
    // 预置 3 份更早的自动备份：保留 3 份时，新备份写入后最早的一份应被清掉
    for (const name of ['auto-20250101-000001.zip', 'auto-20250101-000002.zip', 'auto-20250101-000003.zip']) {
      fs.writeFileSync(path.join(dir, name), 'old')
    }
    // 手动放入的 pre-restore 安全备份不参与自动备份数量统计与清理
    fs.writeFileSync(path.join(dir, 'pre-restore-20250101-000000.zip'), 'keep')

    const r = runAutoBackup(true)
    expect(r.ok).toBe(true)
    expect(r.path && path.dirname(r.path)).toBe(dir)

    const autoFiles = fs.readdirSync(dir).filter((f) => /^auto-/.test(f))
    expect(autoFiles).toHaveLength(3)
    expect(autoFiles).not.toContain('auto-20250101-000001.zip')
    expect(autoFiles).toContain('auto-20250101-000003.zip')
    expect(fs.existsSync(path.join(dir, 'pre-restore-20250101-000000.zip'))).toBe(true)

    const st = autoBackupStatus()
    expect(st.enabled).toBe(true)
    expect(st.keep).toBe(3)
    expect(st.count).toBe(3)
    expect(st.latestAt).toBeGreaterThan(0)
    expect(st.latestPath).toContain('auto-')
  })

  it('关闭自动备份后非强制调用不备份，强制调用仍可手动备份', () => {
    putNote(makeNote('note/1'))
    saveSettings({ autoBackup: false })
    const off = runAutoBackup()
    expect(off.ok).toBe(false)
    expect(autoBackupStatus().enabled).toBe(false)

    const forced = runAutoBackup(true)
    expect(forced.ok).toBe(true)
    expect(autoBackupStatus().count).toBe(1)
  })
})

describe('完整 JSON 导出 / 导入', () => {
  it('导出包含笔记、回收站与脱敏设置，导入时合并追加且跳过已存在 id', () => {
    putNote(makeNote('note/1', { title: '已有', text: '本地正文' }))
    putNote(makeNote('note/2', { deletedAt: 5000 }))
    saveSettings({ apiKey: 'sk-secret', asrApiKey: 'asr-secret', categories: ['工作', '生活'], mcpKey: 'nb_secret' })

    const file = path.join(tmpDir, 'export', 'notes.json')
    const exp = exportJsonTo(file)
    expect(exp.ok).toBe(true)
    expect(exp.noteCount).toBe(1)
    expect(exp.trashCount).toBe(1)
    expect(fs.existsSync(file + '.tmp')).toBe(false)
    const json = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(json.app).toBe('dianji-desktop')
    expect(json.kind).toBe('notes-export')
    expect(json.notes).toHaveLength(1)
    expect(json.trash).toHaveLength(1)
    expect(json.settings.apiKey).toBeUndefined()
    expect(json.settings.asrApiKey).toBeUndefined()
    expect(json.settings.mcpKey).toBeUndefined()

    // 本地改掉 note/1 内容，再删除 note/2，模拟「另一台设备」
    putNote(makeNote('note/1', { title: '本地标题', text: '改过的正文' }))
    fs.rmSync(path.join(tmpDir, 'notes', '2.json'), { force: true })
    reloadNotes()
    expect(allNotes().map((n) => n.id)).toEqual(['note/1'])

    const imp = importJsonFrom(file)
    expect(imp.ok).toBe(true)
    expect(imp.added).toBe(1) // 只追加回收站里的 note/2
    expect(imp.skipped).toBe(1) // note/1 已存在，跳过不覆盖
    expect(allNotes().map((n) => n.id)).toEqual(['note/1'])
    expect(allNotes()[0].title).toBe('本地标题')
    expect(trashedNotes().map((n) => n.id)).toEqual(['note/2'])
  })

  it('拒绝非法 JSON、非典记导出文件与未来格式', () => {
    expect(importJsonFrom(path.join(tmpDir, 'none.json')).ok).toBe(false)

    const bad = path.join(tmpDir, 'bad.json')
    fs.writeFileSync(bad, '{oops', 'utf8')
    expect(importJsonFrom(bad).ok).toBe(false)

    const other = path.join(tmpDir, 'other.json')
    fs.writeFileSync(other, JSON.stringify({ app: 'other', kind: 'notes-export', format: 1 }), 'utf8')
    expect(importJsonFrom(other).ok).toBe(false)

    const future = path.join(tmpDir, 'future.json')
    fs.writeFileSync(future, JSON.stringify({ app: 'dianji-desktop', kind: 'notes-export', format: 99, notes: [] }), 'utf8')
    expect(importJsonFrom(future).error).toContain('更新版本')
  })
})
