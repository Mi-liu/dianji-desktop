import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from '../src/shared/types'

const { fetchMock, tmpDir } = vi.hoisted(() => {
  const base = String(process.env.TEMP || process.env.TMPDIR || '/tmp')
  return { fetchMock: vi.fn(), tmpDir: base + '/dianji-vitest-organize-main' }
})

vi.mock('electron', () => ({
  net: { fetch: (...args: unknown[]) => fetchMock(...args) },
  app: { getPath: () => tmpDir, getVersion: () => '0.0.0-test' },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
}))

import { createNote, organizeAllNotes, organizeNote, organizeStatus, reclassify } from '../src/main/notes'
import { saveSettings } from '../src/main/settings'
import { allNotes, getNote, putNote, reloadNotes } from '../src/main/store'

const RAW = '主机 10.0.0.1 用户 admin 备注 demo-only'
const ORGANIZED_A = '## 主机信息\n\n- 主机：10.0.0.1\n- 用户：admin\n- 备注：demo-only'
const ORGANIZED_B = '## 主机信息（已重新整理）\n\n- 主机：10.0.0.1\n- 用户：admin\n- 备注：demo-only'

function jsonResponse(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

let failOnce = true

/** 模拟模型服务：整理请求按输入是否已是 Markdown 返回 A / B；含 FAIL_ME 的源文第一次返回 400；归类请求返回固定元数据 */
function installFetchMock(): void {
  failOnce = true
  fetchMock.mockImplementation(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}')) as { messages?: Array<{ content?: string }> }
    const user = String(body.messages?.[1]?.content || '')
    if (user.includes('整理规则（只整理、不改事实）')) {
      const source = user.split('"""')[1] || ''
      if (source.includes('FAIL_ME') && failOnce) {
        failOnce = false
        return new Response('bad-flaky', { status: 400 })
      }
      const organized = source.includes('## ') ? ORGANIZED_B : ORGANIZED_A
      return jsonResponse(JSON.stringify({ organized }))
    }
    return jsonResponse(
      JSON.stringify({ title: '主机信息', category: '工作', tags: ['运维'], keywords: ['主机'], summary: '记录主机信息' }),
    )
  })
}

function makeNote(id: string, patch: Partial<Note> = {}): Note {
  return {
    id,
    title: id,
    category: '工作',
    tags: [],
    keywords: [],
    summary: '',
    text: RAW,
    createdAt: 1000,
    updatedAt: 1000,
    source: 'manual',
    ai: false,
    aiPending: false,
    aiError: '',
    ...patch,
  }
}

function noteFilesOnDisk(): string[] {
  const dir = path.join(tmpDir, 'notes')
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
}

function persistedNote(id: string): Record<string, unknown> | undefined {
  return noteFilesOnDisk()
    .map((raw) => JSON.parse(raw) as Record<string, unknown>)
    .find((n) => n.id === id)
}

async function waitForBatch(): Promise<ReturnType<typeof organizeStatus>> {
  for (let i = 0; i < 300; i++) {
    const st = organizeStatus()
    if (st && !st.running) return st
    await new Promise((r) => setTimeout(r, 10))
  }
  throw new Error('批量整理超时未结束')
}

beforeAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
  fs.mkdirSync(path.join(tmpDir, 'notes'), { recursive: true })
  saveSettings({ apiKey: 'sk-test', baseUrl: 'https://example.test/v1', model: 'test-model' })
})

beforeEach(() => {
  fetchMock.mockReset()
  installFetchMock()
  fs.rmSync(path.join(tmpDir, 'notes'), { recursive: true, force: true })
  fs.mkdirSync(path.join(tmpDir, 'notes'), { recursive: true })
  reloadNotes()
})

describe('AI 整理不再保留原始笔记', () => {
  it('新建时同步整理：整理结果直接作为正文，不产生 rawText', async () => {
    const note = await createNote({ text: RAW, ai: true, aiOrganize: true, background: false, source: 'manual' })

    expect(note.text).toBe(ORGANIZED_A)
    expect(note.aiOrganized).toBe(true)
    expect('rawText' in note).toBe(false)

    const saved = getNote(note.id)
    expect(saved?.text).toBe(ORGANIZED_A)
    expect(saved?.aiOrganized).toBe(true)
    expect(saved && 'rawText' in saved).toBe(false)

    const files = noteFilesOnDisk()
    expect(files).toHaveLength(1)
    const onDisk = JSON.parse(files[0]) as Record<string, unknown>
    expect(onDisk.text).toBe(ORGANIZED_A)
    expect(onDisk.aiOrganized).toBe(true)
    expect('rawText' in onDisk).toBe(false)
  })

  it('预览后手动应用整理结果：保存时直接记为已整理，不再重复请求整理', async () => {
    const note = await createNote({
      text: ORGANIZED_A,
      ai: true,
      aiOrganize: false,
      aiOrganized: true,
      background: false,
      source: 'manual',
    })

    expect(note.text).toBe(ORGANIZED_A)
    expect(note.aiOrganized).toBe(true)
    expect('rawText' in note).toBe(false)
    const saved = getNote(note.id)
    expect(saved?.text).toBe(ORGANIZED_A)
    expect(saved?.aiOrganized).toBe(true)
    // 只发了归类请求，没有再让模型整理一次
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const files = noteFilesOnDisk()
    const onDisk = JSON.parse(files[0]) as Record<string, unknown>
    expect('rawText' in onDisk).toBe(false)
    expect(onDisk.aiOrganized).toBe(true)
  })

  it('后台归类顺带整理：整理结果覆盖正文并标记已整理，不留原文', async () => {
    const id = putNote(makeNote('note/r')).id
    const note = await reclassify(id, { organize: true })

    expect(note?.text).toBe(ORGANIZED_A)
    expect(note?.aiOrganized).toBe(true)
    expect(note && 'rawText' in note).toBe(false)
    const onDisk = JSON.parse(noteFilesOnDisk()[0]) as Record<string, unknown>
    expect(onDisk.text).toBe(ORGANIZED_A)
    expect(onDisk.aiOrganized).toBe(true)
    expect('rawText' in onDisk).toBe(false)
  })

  it('批量整理：默认跳过已整理过的笔记；勾选包含后以当前正文重新整理并覆盖，不保留原文', async () => {
    putNote(makeNote('note/plain', { text: RAW }))
    putNote(makeNote('note/done', { text: '## 已整理过的笔记\n\n- 内容 A', aiOrganized: true }))

    expect((await organizeAllNotes()).ok).toBe(true)
    const first = await waitForBatch()
    expect(first).toMatchObject({ finished: true, total: 1, done: 1, organized: 1, skipped: 0, failed: 0 })
    expect(getNote('note/plain')?.text).toBe(ORGANIZED_A)
    expect(getNote('note/plain')?.aiOrganized).toBe(true)
    expect(getNote('note/done')?.text).toBe('## 已整理过的笔记\n\n- 内容 A')
    expect('rawText' in (getNote('note/plain') as object)).toBe(false)

    expect((await organizeAllNotes({ includeOrganized: true })).ok).toBe(true)
    const second = await waitForBatch()
    expect(second).toMatchObject({ finished: true, total: 2, done: 2, organized: 2, skipped: 0, failed: 0 })
    expect(allNotes().map((n) => n.text)).toEqual([ORGANIZED_B, ORGANIZED_B])
    for (const n of allNotes()) {
      expect(n.aiOrganized).toBe(true)
      expect('rawText' in n).toBe(false)
    }
    for (const raw of noteFilesOnDisk()) {
      const onDisk = JSON.parse(raw) as Record<string, unknown>
      expect(onDisk.text).toBe(ORGANIZED_B)
      expect(onDisk.aiOrganized).toBe(true)
      expect('rawText' in onDisk).toBe(false)
    }
  })

  it('批量整理失败时记录失败清单，重试只重跑失败项并收口', async () => {
    putNote(makeNote('note/ok', { text: RAW }))
    putNote(makeNote('note/flaky', { title: '网络抖动的那条', text: `${RAW} FAIL_ME`, aiOrganized: true }))
    putNote(makeNote('note/fine', { text: ORGANIZED_A, aiOrganized: true }))

    expect((await organizeAllNotes({ includeOrganized: true })).ok).toBe(true)
    const first = await waitForBatch()
    expect(first).toMatchObject({
      finished: true,
      retryingFailed: false,
      total: 3,
      done: 3,
      organized: 2,
      skipped: 0,
      failed: 1,
    })
    expect(first?.failedItems).toHaveLength(1)
    expect(first?.failedItems[0]).toMatchObject({ id: 'note/flaky', title: '网络抖动的那条' })
    expect(first?.failedItems[0].error).toContain('400')
    // 失败的那条原样保留，已成功的照常落盘
    expect(getNote('note/flaky')?.text).toBe(`${RAW} FAIL_ME`)
    expect(getNote('note/flaky')?.aiOrganized).toBe(true)
    expect(getNote('note/ok')?.text).toBe(ORGANIZED_A)
    expect(getNote('note/fine')?.text).toBe(ORGANIZED_B)
    expect(fetchMock).toHaveBeenCalledTimes(3)

    expect((await organizeAllNotes({ retryFailed: true })).ok).toBe(true)
    const second = await waitForBatch()
    expect(second).toMatchObject({
      finished: true,
      retryingFailed: true,
      total: 1,
      done: 1,
      organized: 1,
      skipped: 0,
      failed: 0,
      failedItems: [],
    })
    expect(getNote('note/flaky')?.text).toBe(ORGANIZED_A)
    expect(getNote('note/flaky')?.aiOrganized).toBe(true)
    expect(getNote('note/ok')?.text).toBe(ORGANIZED_A)
    expect(getNote('note/fine')?.text).toBe(ORGANIZED_B)
    expect(fetchMock).toHaveBeenCalledTimes(4)

    expect(await organizeAllNotes({ retryFailed: true })).toEqual({ ok: false, error: '没有可重试的失败笔记' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('详情页单条整理：只覆盖正文，保留标题/分类/标签，落盘不留原文', async () => {
    putNote(makeNote('note/manual', { title: '主机信息', category: '工作/运维', tags: ['运维', '主机'], text: RAW }))
    putNote(makeNote('note/other', { text: RAW }))

    const result = await organizeNote('note/manual')
    expect(result).toMatchObject({ ok: true, changed: true, message: 'AI 整理完成' })
    expect(result.note).toMatchObject({
      id: 'note/manual',
      title: '主机信息',
      category: '工作/运维',
      tags: ['运维', '主机'],
      text: ORGANIZED_A,
      aiOrganized: true,
    })
    expect(getNote('note/manual')?.text).toBe(ORGANIZED_A)
    expect(getNote('note/manual')).not.toHaveProperty('rawText')
    expect(getNote('note/other')).toMatchObject({ text: RAW })
    expect(getNote('note/other')?.aiOrganized).toBeFalsy()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const onDisk = persistedNote('note/manual')
    expect(onDisk?.text).toBe(ORGANIZED_A)
    expect(onDisk?.aiOrganized).toBe(true)
    expect(onDisk).not.toHaveProperty('rawText')
    expect(persistedNote('note/other')?.text).toBe(RAW)
  })

  it('单条整理结果与当前正文一致时不覆盖、不标已整理', async () => {
    putNote(makeNote('note/clean', { text: ORGANIZED_B }))

    const result = await organizeNote('note/clean')
    expect(result).toMatchObject({ ok: true, changed: false, message: '正文无需调整，未做改动' })
    expect(getNote('note/clean')?.text).toBe(ORGANIZED_B)
    expect(getNote('note/clean')?.aiOrganized).toBeFalsy()
  })

  it('单条整理失败时抛出错误，正文与状态不被改动', async () => {
    putNote(makeNote('note/manual-fail', { text: `${RAW} FAIL_ME` }))

    await expect(organizeNote('note/manual-fail')).rejects.toThrow(/400/)
    expect(getNote('note/manual-fail')?.text).toBe(`${RAW} FAIL_ME`)
    expect(getNote('note/manual-fail')?.aiOrganized).toBeFalsy()
    expect(persistedNote('note/manual-fail')?.text).toBe(`${RAW} FAIL_ME`)
  })

  it('批量整理进行中时拒绝单条整理，结束后恢复', async () => {
    putNote(makeNote('note/q1'))
    putNote(makeNote('note/q2'))
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const baseImpl = fetchMock.getMockImplementation()
    if (!baseImpl) throw new Error('缺省 mock 未安装')
    fetchMock.mockImplementation(async (...args: unknown[]) => {
      await gate
      return baseImpl(...args)
    })

    expect((await organizeAllNotes()).ok).toBe(true)
    await expect(organizeNote('note/q1')).rejects.toThrow('批量整理正在进行中')
    release()
    const done = await waitForBatch()
    expect(done).toMatchObject({ finished: true, organized: 2, failed: 0 })
    expect((await organizeNote('note/q1')).ok).toBe(true)
  })
})
