import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from '../src/shared/types'

const { tmpDir } = vi.hoisted(() => {
  const base = String(process.env.TEMP || process.env.TMPDIR || '/tmp')
  return { tmpDir: base + '/dianji-vitest-diagnostics' }
})

vi.mock('electron', () => ({
  app: { getPath: () => tmpDir, getVersion: () => '9.9.9-test', isPackaged: false },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showSaveDialog: vi.fn(), showOpenDialog: vi.fn() },
}))

import { buildDiagnosticsText, redactSecrets, sanitizeUrl, writeDiagnosticsTo } from '../src/main/diagnostics'
import { recordLog } from '../src/main/logger'
import { putNote, reloadNotes } from '../src/main/store'
import { resetSettings, saveSettings } from '../src/main/settings'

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

describe('sanitizeUrl / redactSecrets', () => {
  it('去掉 URL 中的查询串、锚点与账号密码', () => {
    expect(sanitizeUrl('https://user:pass@api.example.com/v1?key=secret#frag')).toBe('https://api.example.com/v1')
    expect(sanitizeUrl('')).toBe('')
    expect(sanitizeUrl('not a url?token=abc')).toBe('not a url')
  })

  it('替换已知密钥与常见令牌格式', () => {
    const text = 'key=sk-abcdef123456 mcp=nb_0123456789abcdef Authorization: Bearer abc.def-123 x-mcp-key: mykey'
    const out = redactSecrets(text, ['abcdef123456'])
    expect(out).not.toContain('sk-abcdef123456')
    expect(out).not.toContain('nb_0123456789abcdef')
    expect(out).not.toContain('abc.def-123')
    expect(out).not.toContain('mykey')
    expect(out).toContain('sk-***')
    expect(out).toContain('nb_***')
  })
})

describe('buildDiagnosticsText / writeDiagnosticsTo', () => {
  it('包含版本、数据统计与脱敏配置，不泄露密钥', () => {
    putNote(makeNote('note/1', { tags: ['重要'], pinned: true }))
    putNote(makeNote('note/2', { deletedAt: 5000 }))
    saveSettings({
      apiKey: 'sk-config-secret-123456',
      asrApiKey: 'asr-secret-value',
      mcpKey: 'nb_abcdef1234567890',
      baseUrl: 'https://api.example.com/v1?key=urlsecret',
      extraHeaders: 'Authorization: Bearer header-secret\nx-opencode-session: ses_123',
      model: 'gpt-test',
    })
    recordLog('ERROR', ['测试错误 sk-log-secret-987654'])

    const text = buildDiagnosticsText()
    expect(text).toContain('典记诊断信息')
    expect(text).toContain('应用版本: 9.9.9-test')
    expect(text).toContain('笔记: 1 条（回收站 1 条）')
    expect(text).toContain('model: gpt-test')
    expect(text).toContain('apiKey: 已配置')
    expect(text).toContain('baseUrl: https://api.example.com/v1')
    expect(text).toContain('extraHeaders: 已配置（2 行，内容已省略）')
    expect(text).not.toContain('sk-config-secret-123456')
    expect(text).not.toContain('asr-secret-value')
    expect(text).not.toContain('nb_abcdef1234567890')
    expect(text).not.toContain('urlsecret')
    expect(text).not.toContain('header-secret')
    expect(text).not.toContain('sk-log-secret-987654')
    expect(text).toContain('== 最近日志 ==')
  })

  it('写入指定文本文件', () => {
    const dest = path.join(tmpDir, 'out', 'diag.txt')
    const r = writeDiagnosticsTo(dest)
    expect(r).toEqual({ ok: true, path: dest })
    expect(fs.readFileSync(dest, 'utf8')).toContain('典记诊断信息')
    expect(writeDiagnosticsTo('  ').ok).toBe(false)
  })
})
