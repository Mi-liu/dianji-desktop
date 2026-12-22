import { app, dialog, type BrowserWindow } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import AdmZip from 'adm-zip'
import type { BackupResult, Note, RestoreResult, Settings } from '../shared/types'
import { allNotes, notesDir, replaceAllNotes, trashedNotes } from './store'
import { dataDir, loadSettings, saveSettings } from './settings'

/**
 * 一键备份与恢复：
 * - 备份是一个 zip：manifest.json + notes/*.json（含回收站）+ settings.json（不含任何 API Key / MCP key）
 * - 恢复会用备份里的笔记整体替换当前笔记库，并恢复非敏感设置；本机密钥与窗口位置保持不变
 * - 恢复前自动把当前数据另存为 userData/backups/pre-restore-<时间>.zip，误操作也能救回来
 */

const BACKUP_FORMAT = 1
const MAX_ENTRIES = 50000
const SECRET_KEYS = ['apiKey', 'asrApiKey', 'mcpKey'] as const

/** 恢复时允许从备份覆盖的设置项（排除密钥、会话 id 与窗口位置） */
const RESTORE_SETTING_KEYS: Array<keyof Settings> = [
  'providerId',
  'baseUrl',
  'model',
  'categories',
  'theme',
  'customThemes',
  'darkMode',
  'aiClassify',
  'timeoutMs',
  'extraHeaders',
  'asrProvider',
  'asrBaseUrl',
  'asrModel',
  'asrLanguage',
  'hotkey',
  'launchAtLogin',
  'closeToTray',
  'mcpEnabled',
  'mcpPort',
  'autoUpdate',
  'trashRetentionDays',
]

function stampFile(ts = Date.now()): string {
  const d = new Date(ts)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** 写进备份的设置副本：去掉密钥类字段 */
function sanitizedSettings(): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(loadSettings() as unknown as Record<string, unknown>) }
  for (const key of SECRET_KEYS) delete out[key]
  return out
}

/** 把当前数据写入指定 zip 路径（原子写入：先写 .tmp 再重命名） */
export function writeBackupTo(dest: string): BackupResult {
  const target = String(dest || '').trim()
  if (!target) return { ok: false, error: '备份路径为空' }
  try {
    const notes = allNotes()
    const trash = trashedNotes()
    const zip = new AdmZip()
    const manifest = {
      app: 'dianji-desktop',
      format: BACKUP_FORMAT,
      version: app.getVersion(),
      createdAt: new Date().toISOString(),
      noteCount: notes.length,
      trashCount: trash.length,
    }
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'))

    const dir = notesDir()
    let files: string[] = []
    try {
      files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
    } catch {
      files = []
    }
    for (const file of files) {
      try {
        zip.addFile(`notes/${file}`, fs.readFileSync(path.join(dir, file)))
      } catch (e) {
        console.warn('[dianji] 备份时跳过无法读取的笔记文件', file, e)
      }
    }
    zip.addFile('settings.json', Buffer.from(JSON.stringify(sanitizedSettings(), null, 2), 'utf8'))

    fs.mkdirSync(path.dirname(target), { recursive: true })
    const tmp = target + '.tmp'
    fs.writeFileSync(tmp, zip.toBuffer())
    fs.renameSync(tmp, target)
    const size = fs.statSync(target).size
    return { ok: true, path: target, noteCount: notes.length, trashCount: trash.length, size }
  } catch (e) {
    return { ok: false, error: '备份失败：' + String((e as Error)?.message || e) }
  }
}

/** 弹保存框并创建备份 */
export async function backupInteractive(win?: BrowserWindow | null): Promise<BackupResult> {
  const defaultPath = path.join(app.getPath('documents'), `dianji-backup-${stampFile()}.zip`)
  const opts = {
    title: '备份典记数据到 ZIP',
    defaultPath,
    filters: [{ name: '典记备份 (*.zip)', extensions: ['zip'] }],
  }
  const picked = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (picked.canceled || !picked.filePath) return { ok: false, canceled: true }
  let dest = picked.filePath
  if (!/\.zip$/i.test(dest)) dest += '.zip'
  return writeBackupTo(dest)
}

/** 从指定 zip 恢复（不弹窗，供测试与交互入口共用） */
export function restoreBackupFrom(file: string): RestoreResult {
  const src = String(file || '').trim()
  try {
    if (!src || !fs.existsSync(src)) return { ok: false, error: '备份文件不存在' }
    const zip = new AdmZip(src)
    const entries = zip.getEntries()
    if (entries.length > MAX_ENTRIES) return { ok: false, error: '备份文件条目过多，已拒绝恢复' }

    const manifestEntry = zip.getEntry('manifest.json')
    if (!manifestEntry) return { ok: false, error: '不是有效的典记备份（缺少 manifest.json）' }
    let manifest: Record<string, unknown>
    try {
      manifest = JSON.parse(manifestEntry.getData().toString('utf8')) as Record<string, unknown>
    } catch {
      return { ok: false, error: '备份清单损坏，无法解析' }
    }
    if (!manifest || manifest.app !== 'dianji-desktop') return { ok: false, error: '不是典记生成的备份文件' }
    if (Number(manifest.format) > BACKUP_FORMAT) {
      return { ok: false, error: '备份文件来自更新版本的典记，请先升级应用再恢复' }
    }

    const notes: Note[] = []
    const seenIds = new Set<string>()
    for (const entry of entries) {
      if (entry.isDirectory || !/^notes\/[^/]+\.json$/.test(entry.entryName)) continue
      try {
        const note = JSON.parse(entry.getData().toString('utf8')) as Note
        if (!note || typeof note.id !== 'string' || !note.id || typeof note.text !== 'string') continue
        if (seenIds.has(note.id)) continue
        seenIds.add(note.id)
        notes.push(note)
      } catch {
        /* 跳过损坏的笔记条目 */
      }
    }
    if (!notes.length && Number(manifest.noteCount) > 0) {
      return { ok: false, error: '备份里没有可恢复的笔记文件，文件可能已损坏' }
    }

    let backupSettings: Record<string, unknown> | null = null
    const settingsEntry = zip.getEntry('settings.json')
    if (settingsEntry) {
      try {
        const obj = JSON.parse(settingsEntry.getData().toString('utf8'))
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) backupSettings = obj as Record<string, unknown>
      } catch {
        backupSettings = null
      }
    }

    // 恢复前先自动备份当前数据，避免误操作造成不可逆丢失
    const safetyDir = path.join(dataDir(), 'backups')
    const safetyPath = path.join(safetyDir, `pre-restore-${stampFile()}.zip`)
    const safety = writeBackupTo(safetyPath)
    if (!safety.ok) return { ok: false, error: '创建恢复前安全备份失败：' + (safety.error || '未知错误') }

    replaceAllNotes(notes)

    let settingsRestored = false
    if (backupSettings) {
      const patch: Record<string, unknown> = {}
      for (const key of RESTORE_SETTING_KEYS) {
        if (Object.prototype.hasOwnProperty.call(backupSettings, key)) patch[key] = backupSettings[key]
      }
      if (Object.keys(patch).length) {
        // saveSettings 会做字段归一化，并保留当前内存里的 apiKey / asrApiKey / mcpKey（补丁未包含）
        saveSettings(patch as Partial<Settings>)
        settingsRestored = true
      }
    }

    return {
      ok: true,
      path: src,
      noteCount: allNotes().length,
      trashCount: trashedNotes().length,
      settingsRestored,
      safetyBackup: safetyPath,
    }
  } catch (e) {
    return { ok: false, error: '恢复失败：' + String((e as Error)?.message || e) }
  }
}

/** 弹文件选择框并从备份恢复 */
export async function restoreBackupInteractive(win?: BrowserWindow | null): Promise<RestoreResult> {
  const opts = {
    title: '选择典记备份文件（.zip）',
    properties: ['openFile' as const],
    filters: [{ name: '典记备份 (*.zip)', extensions: ['zip'] }],
  }
  const picked = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true }
  return restoreBackupFrom(picked.filePaths[0])
}
