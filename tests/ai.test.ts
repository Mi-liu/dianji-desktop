import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const { fetchMock, tmpDir } = vi.hoisted(() => {
  const base = String(process.env.TEMP || process.env.TMPDIR || '/tmp')
  return { fetchMock: vi.fn(), tmpDir: base + '/dianji-vitest-ai' }
})

vi.mock('electron', () => ({
  net: { fetch: (...args: unknown[]) => fetchMock(...args) },
  app: { getPath: () => tmpDir },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: vi.fn(), decryptString: vi.fn() },
}))

import { aiSearch, classify, parseJsonLoose } from '../src/main/ai'

function chatResponse(content: string, status = 200): Response {
  const body = JSON.stringify({ choices: [{ message: { content } }] })
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } })
}

beforeAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
  fs.mkdirSync(path.join(tmpDir, 'notes'), { recursive: true })
  fs.writeFileSync(
    path.join(tmpDir, 'settings.json'),
    JSON.stringify({ apiKey: 'sk-test', baseUrl: 'https://example.test/v1', model: 'test-model' }),
    'utf8'
  )
  // 写入 130 条笔记，让 AI 检索分成 2 批（每批 120 条）
  for (let i = 0; i < 130; i++) {
    const note = {
      id: `note/t-${i}`,
      title: `笔记 ${i}`,
      category: '工作',
      tags: [],
      keywords: [],
      summary: '',
      text: `内容 ${i}`,
      createdAt: 1000 + i,
      updatedAt: 1000 + i,
      source: 'manual',
      ai: false,
      aiPending: false,
      aiError: '',
    }
    fs.writeFileSync(path.join(tmpDir, 'notes', `t-${i}.json`), JSON.stringify(note), 'utf8')
  }
})

describe('parseJsonLoose', () => {
  it('解析纯 JSON、代码块包裹和前后带说明的输出', () => {
    expect(parseJsonLoose('{"title":"A"}')).toEqual({ title: 'A' })
    expect(parseJsonLoose('```json\n{"title":"A"}\n```')).toEqual({ title: 'A' })
    expect(parseJsonLoose('好的：\n{"title":"A","nested":{"x":1}}\n以上')).toEqual({ title: 'A', nested: { x: 1 } })
  })

  it('无法解析时返回 null', () => {
    expect(parseJsonLoose('')).toBeNull()
    expect(parseJsonLoose('完全不是 JSON')).toBeNull()
    expect(parseJsonLoose('{broken')).toBeNull()
  })
})

describe('classify 结果校验', () => {
  it('模型返回非 JSON 时抛出错误，而不是当成归类成功', async () => {
    fetchMock.mockResolvedValueOnce(chatResponse('抱歉，我无法处理这段内容。'))
    await expect(classify('随便一段笔记')).rejects.toThrow(/不是有效的归类结果/)
  })

  it('JSON 里没有任何有效字段时同样视为失败', async () => {
    fetchMock.mockResolvedValueOnce(chatResponse('{"foo":"bar"}'))
    await expect(classify('随便一段笔记')).rejects.toThrow(/不是有效的归类结果/)
  })

  it('返回有效字段时正常解析并规整', async () => {
    fetchMock.mockResolvedValueOnce(
      chatResponse(
        JSON.stringify({
          title: '客户A项目A账号密码',
          category: '客户A/项目A',
          tags: ['#账号', '账号'],
          keywords: ['账号', '密码'],
          summary: '项目A的账号信息',
        })
      )
    )
    const res = await classify('客户A项目A的账号密码')
    expect(res.title).toBe('账号密码')
    expect(res.category).toBe('客户A/项目A')
    expect(res.tags).toEqual(['账号'])
    expect(res.ai).toBe(true)
  })

  it('429 时自动退避重试', async () => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
    fetchMock.mockResolvedValueOnce(
      chatResponse(JSON.stringify({ title: '标题', category: '工作', tags: [], keywords: [], summary: '' }))
    )
    const res = await classify('内容')
    expect(res.category).toBe('工作')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('aiSearch 批次容错', () => {
  it('单批失败时保留其余批次结果', async () => {
    fetchMock.mockReset()
    // 两批并发：一批 500（重试 3 次后失败），一批成功
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const prompt = String(JSON.parse(String(init.body)).messages[1].content)
      if (prompt.includes('第 1/2 批')) return new Response('boom', { status: 500 })
      return chatResponse(JSON.stringify({ matches: [{ key: 'n1', score: 9 }], reason: '第二批命中' }))
    })
    const res = await aiSearch('内容', { limit: 5 })
    expect(res.batches).toBe(2)
    expect(res.notes.length).toBeGreaterThan(0)
    expect(res.notes[0].score).toBe(9)
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(4)
  })
})
