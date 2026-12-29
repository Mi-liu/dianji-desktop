import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from '../src/shared/types'

const { fetchMock, tmpDir } = vi.hoisted(() => {
  const base = String(process.env.TEMP || process.env.TMPDIR || '/tmp')
  return { fetchMock: vi.fn(), tmpDir: base + '/dianji-vitest-stream-ai' }
})

vi.mock('electron', () => ({
  net: { fetch: (...args: unknown[]) => fetchMock(...args) },
  app: { getPath: () => tmpDir, getVersion: () => '0.0.0-test' },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
}))

import { chatStream, organizeTextStream } from '../src/main/ai'
import { allNoteSummaries, getNote, putNote, reloadNotes, summarizeNote, trashedNoteSummaries } from '../src/main/store'

const encoder = new TextEncoder()

/** 把任意切分的字符串片段拼成 SSE 响应（用于模拟网络分包） */
function sseResponse(chunks: string[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(stream, { status, headers: { 'Content-Type': 'text/event-stream' } })
}

function sseLine(text: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`
}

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

beforeAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
  fs.mkdirSync(path.join(tmpDir, 'notes'), { recursive: true })
  fs.writeFileSync(
    path.join(tmpDir, 'settings.json'),
    JSON.stringify({ apiKey: 'sk-test', baseUrl: 'https://example.test/v1', model: 'test-model' }),
    'utf8',
  )
})

beforeEach(() => {
  fetchMock.mockReset()
})

describe('chatStream', () => {
  it('按 SSE 解析增量并返回完整文本（兼容被网络任意切分的行）', async () => {
    const full = sseLine('你好') + sseLine('，世界') + ': keep-alive\n\n' + 'data: [DONE]\n\n'
    // 故意在 JSON 行中间切开，验证跨 chunk 缓冲
    const chunks = [full.slice(0, 17), full.slice(17, 45), full.slice(45)]
    fetchMock.mockResolvedValueOnce(sseResponse(chunks))

    const deltas: string[] = []
    const text = await chatStream([{ role: 'user', content: 'hi' }], { onDelta: (d) => deltas.push(d) })
    expect(text).toBe('你好，世界')
    expect(deltas.join('')).toBe('你好，世界')

    const init = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(String(init.body)).stream).toBe(true)
  })

  it('服务端忽略 stream 直接返回 JSON 时降级为一次性读取', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: '整段返回' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    const deltas: string[] = []
    const text = await chatStream([{ role: 'user', content: 'hi' }], { onDelta: (d) => deltas.push(d) })
    expect(text).toBe('整段返回')
    expect(deltas).toEqual(['整段返回'])
  })

  it('HTTP 错误时抛出带状态码的错误', async () => {
    fetchMock.mockResolvedValueOnce(new Response('bad request', { status: 400 }))
    await expect(chatStream([{ role: 'user', content: 'hi' }])).rejects.toThrow(/AI 接口 400/)
  })
})

describe('organizeTextStream', () => {
  it('流式整理返回整理后的正文并通过 onDelta 推送增量', async () => {
    const raw = '服务器 postgresql 主机 10.0.0.1 端口 5432 用户 admin 密码 secret-pass 数据库 app'
    const organized = [
      '## postgresql 连接信息',
      '',
      '| 字段 | 值 |',
      '| --- | --- |',
      '| 主机 | 10.0.0.1 |',
      '| 端口 | 5432 |',
      '| 用户 | admin |',
      '| 密码 | secret-pass |',
      '| 数据库 | app |',
    ].join('\n')
    const half = Math.floor(organized.length / 2)
    fetchMock.mockResolvedValueOnce(sseResponse([sseLine(organized.slice(0, half)), sseLine(organized.slice(half)), 'data: [DONE]\n\n']))

    const deltas: string[] = []
    const out = await organizeTextStream(raw, { onDelta: (d) => deltas.push(d) })
    expect(out).toBe(organized)
    expect(deltas.join('')).toBe(organized)
  })

  it('模型仍按 JSON 返回时取出 organized 字段', async () => {
    const raw = 'VPN 账号 test 密码 123456 地址 vpn.example.com 端口 443'
    const organized = '## VPN\n\n- 账号：test\n- 密码：123456\n- 地址：vpn.example.com\n- 端口：443'
    const json = JSON.stringify({ organized })
    fetchMock.mockResolvedValueOnce(sseResponse([sseLine(json), 'data: [DONE]\n\n']))
    const out = await organizeTextStream(raw)
    expect(out).toBe(organized)
  })

  it('原文已很清晰时原样返回（不采用模型的无效改写）', async () => {
    const raw =
      '# 运维检查清单\n\n- 每周检查数据库备份任务是否成功执行\n- 每周检查磁盘剩余空间并记录\n- 每月轮换一次接口密钥与测试账号\n- 每月核对一遍告警通知联系人名单'
    fetchMock.mockResolvedValueOnce(sseResponse([sseLine('短'), 'data: [DONE]\n\n']))
    const out = await organizeTextStream(raw)
    expect(out).toBe(raw)
  })
})

describe('笔记摘要与全文分离', () => {
  it('摘要不含正文全文，只带开头片段与整理标记', () => {
    const longText = '第一行内容 ' + '很长'.repeat(100)
    const note = makeNote('note/a', { text: longText, aiOrganized: true })
    const sum = summarizeNote(note)
    expect('text' in sum).toBe(false)
    expect('rawText' in sum).toBe(false)
    expect(sum.aiOrganized).toBe(true)
    expect(sum.excerpt.startsWith('第一行内容')).toBe(true)
    expect(sum.excerpt.length).toBeLessThanOrEqual(140)

    reloadNotes()
    fs.rmSync(path.join(tmpDir, 'notes'), { recursive: true, force: true })
    fs.mkdirSync(path.join(tmpDir, 'notes'), { recursive: true })
    reloadNotes()
    putNote(note)
    putNote(makeNote('note/b', { text: '回收站里的内容', deletedAt: 5000 }))
    const list = allNoteSummaries()
    const trash = trashedNoteSummaries()
    expect(list.map((n) => n.id)).toEqual(['note/a'])
    expect('text' in list[0]).toBe(false)
    expect(list[0].aiOrganized).toBe(true)
    expect(trash[0].excerpt).toBe('回收站里的内容')
  })

  it('旧版 rawText 原始录入留底：加载时折算为已整理标记并从磁盘清除', () => {
    reloadNotes()
    fs.rmSync(path.join(tmpDir, 'notes'), { recursive: true, force: true })
    fs.mkdirSync(path.join(tmpDir, 'notes'), { recursive: true })
    reloadNotes()
    const legacy = { ...makeNote('note/legacy', { text: '## 整理后的正文' }), rawText: '原始录入' }
    const file = path.join(tmpDir, 'notes', 'legacy.json')
    fs.writeFileSync(file, JSON.stringify(legacy, null, 2), 'utf8')

    reloadNotes()
    const got = getNote('note/legacy')
    expect(got?.text).toBe('## 整理后的正文')
    expect(got && 'rawText' in got).toBe(false)
    expect(got?.aiOrganized).toBe(true)
    const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect('rawText' in onDisk).toBe(false)
    expect(onDisk.aiOrganized).toBe(true)
    expect(onDisk.text).toBe('## 整理后的正文')
  })
})
