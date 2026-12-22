import http from 'node:http'
import type { McpStatus, Note } from '../shared/types'
import { loadSettings, normalizeCategoryPath } from './settings'
import { allNotes, getNote } from './store'
import { categoryTree, collectTags, inCategory } from './catalog'
import { excerptOf, iso, tokenize, uniqList } from './text'
import { appendToNote, createNote, removeNote, updateNote } from './notes'
import { exportNotesTo } from './export'
import { searchLocal } from './search'

/**
 * 内置 MCP 服务（Streamable HTTP）：让 Claude Code / Codex / Cursor 之类的客户端
 * 通过 http://127.0.0.1:<port>/mcp + x-mcp-key 直接读写典记里的笔记。
 */

const PROTOCOL_VERSION = '2025-06-18'

let server: http.Server | null = null
let calls = 0
let status: McpStatus = {
  running: false,
  enabled: false,
  port: 3777,
  url: '',
  key: '',
  error: '',
  calls: 0,
}

export function mcpStatus(): McpStatus {
  const cfg = loadSettings()
  return { ...status, enabled: cfg.mcpEnabled, port: cfg.mcpPort, key: cfg.mcpKey }
}

/* ============================ 工具定义 ============================ */

const TOOLS = [
  {
    name: 'search_notes',
    description:
      '在用户的「典记」里按关键词或问题检索笔记，返回相关笔记的 id、标题、分类、标签、摘要和命中片段（excerpt）。当用户提到「我之前记过…」「帮我找一下…」「这个事有没有记录」，或者想让当前工作参考以前整理的资料时使用。需要完整正文时，再用 get_note 按 id 读取。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词或自然语言问题，例如「差旅报销」「客户A 接口联调」' },
        limit: { type: 'integer', description: '返回条数，默认 5，最多 20' },
        with_content: { type: 'boolean', description: 'true 时直接返回完整正文（长文可能很大）；默认 false 只返回 400 字以内的命中片段' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_note',
    description:
      '按 id 读取一条笔记的完整内容。笔记正文可能很长，超过 max_chars 会分页返回，用返回的 next_offset 继续读下一页。通常先用 search_notes 或 list_notes 拿到 id。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '笔记 id，从 search_notes 或 list_notes 的返回里取，形如 note/1764....-ab12c' },
        offset: { type: 'integer', description: '从第几个字符开始读，默认 0' },
        max_chars: { type: 'integer', description: '本次最多返回多少字符，默认 6000，最大 20000' },
      },
      required: ['id'],
    },
  },
  {
    name: 'list_notes',
    description: '按分类或关键词列出笔记的标题、摘要和片段（不含完整正文），用来浏览用户都积累了哪些资料。拿到 id 后可用 get_note 读全文。',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: '分类路径，例如「工作/客户A」，会包含子分类；留空表示全部' },
        keyword: { type: 'string', description: '可选的过滤词，匹配标题/标签/摘要/正文' },
        order: { type: 'string', enum: ['newest', 'oldest', 'title'], description: '排序方式，默认 newest' },
        limit: { type: 'integer', description: '每页条数，默认 20，最多 100' },
        offset: { type: 'integer', description: '分页偏移，默认 0' },
      },
    },
  },
  {
    name: 'list_categories',
    description: '列出用户典记里的分类树、每类笔记数量和常用标签，用来先了解资料都分布在哪些方向，再决定查什么。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'export_notes',
    description:
      '把笔记导出成 Markdown 文件（按分类分目录 + index.md 索引），适合给不支持 MCP 的工具或人直接阅读、也可以直接放进别的项目的仓库里。不传 target_dir 时导出到系统下载目录。',
    inputSchema: {
      type: 'object',
      properties: {
        target_dir: { type: 'string', description: '导出到哪个目录（绝对路径）；留空则用系统下载目录' },
        category: { type: 'string', description: '只导出某个分类（含子分类）；留空导出全部' },
      },
    },
  },
  {
    name: 'save_note',
    description:
      '把一段文本存进用户的典记：自动分类归档、打标签、生成摘要。传了 category / tags 时以传入值为准（适合把当前项目的结论精确归档到指定分类），没传才交给 AI 归类。',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要保存的原文，最长 10 万字符' },
        title: { type: 'string', description: '可选标题；传了就用它，不传由 AI 或首行生成' },
        category: { type: 'string', description: '可选分类路径，例如「工作/客户A」，用 / 分层；传了就不会被 AI 改' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选标签；传了就不会被 AI 改' },
      },
      required: ['text'],
    },
  },
  {
    name: 'append_note',
    description:
      '把新内容追加到一条已有笔记末尾（带时间戳分隔，标题和分类不变），适合「同一个项目的跟进记录越记越长」。先用 search_notes / list_notes 拿到 id。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '笔记 id，形如 note/1764....-ab12c' },
        text: { type: 'string', description: '要追加的内容' },
      },
      required: ['id', 'text'],
    },
  },
  {
    name: 'update_note',
    description: '修改一条笔记的标题 / 正文 / 分类 / 标签 / 置顶状态（只改传了的字段）。适合修正 AI 归类错的位置，或更新写错的内容。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '要修改的笔记 id' },
        title: { type: 'string', description: '新标题' },
        text: { type: 'string', description: '新正文（会整体替换旧正文）' },
        category: { type: 'string', description: '新分类路径，例如「工作/客户A」' },
        tags: { type: 'array', items: { type: 'string' }, description: '新标签列表（整体替换旧标签）' },
        pinned: { type: 'boolean', description: '是否置顶' },
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_note',
    description: '删除一条笔记（移入回收站，可在应用内回收站还原，超过保留天数后自动彻底删除）。只在用户明确要求删除时调用；调用前先用 get_note 确认标题和内容是不是那一条。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: '要删除的笔记 id' } },
      required: ['id'],
    },
  },
]

/* ============================ 工具实现 ============================ */

function noteBrief(note: Note, tokens: string[] = [], withContent = false, excerptMax = 400): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: note.id,
    title: note.title || '无标题',
    category: note.category || '未分类',
    tags: note.tags || [],
    keywords: note.keywords || [],
    summary: note.summary || '',
    pinned: Boolean(note.pinned),
    createdAt: iso(note.createdAt),
    updatedAt: iso(note.updatedAt || note.createdAt),
    chars: String(note.text || '').length,
  }
  if (note.score != null) out.score = note.score
  if (withContent) out.text = note.text || ''
  else out.excerpt = excerptOf(note, tokens, excerptMax)
  return out
}

function readNoteSlice(id: string, offset = 0, maxChars = 6000): Record<string, unknown> {
  const note = getNote(String(id || ''))
  if (!note) return { ok: false, error: `找不到 id 为 ${id} 的笔记` }
  const text = String(note.text || '').replace(/\r\n/g, '\n')
  const total = text.length
  const start = Math.max(0, Math.min(Number(offset) || 0, total))
  const size = Math.max(200, Math.min(Number(maxChars) || 6000, 20000))
  const end = Math.min(start + size, total)
  return {
    ok: true,
    id: note.id,
    title: note.title || '无标题',
    category: note.category || '未分类',
    tags: note.tags || [],
    keywords: note.keywords || [],
    summary: note.summary || '',
    createdAt: iso(note.createdAt),
    updatedAt: iso(note.updatedAt || note.createdAt),
    total_chars: total,
    offset: start,
    chars: end - start,
    truncated: end < total,
    next_offset: end < total ? end : null,
    text: text.slice(start, end),
  }
}

function listNotesForAi(params: { category?: string; keyword?: string; order?: string; limit?: number; offset?: number }): Record<string, unknown> {
  const kw = String(params.keyword || '').trim().toLowerCase()
  const tokens = kw ? tokenize(kw) : []
  let rows = allNotes().filter((n) => inCategory(n, params.category))
  if (kw) {
    rows = rows.filter((n) => {
      const hay = [n.title, n.summary, n.category, (n.tags || []).join(' '), (n.keywords || []).join(' '), n.text].join('\n').toLowerCase()
      return hay.includes(kw) || tokens.some((t) => hay.includes(t))
    })
  }
  const ord = String(params.order || 'newest')
  rows.sort((a, b) => {
    if (ord === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0)
    if (ord === 'title') return String(a.title || '').localeCompare(String(b.title || ''), 'zh')
    return (b.createdAt || 0) - (a.createdAt || 0)
  })
  const total = rows.length
  const size = Math.max(1, Math.min(Number(params.limit) || 20, 100))
  const start = Math.max(0, Number(params.offset) || 0)
  const page = rows.slice(start, start + size)
  return {
    total,
    offset: start,
    limit: size,
    has_more: start + page.length < total,
    notes: page.map((n) => noteBrief(n, tokens, false, 300)),
  }
}

function categoriesForAi(): Record<string, unknown> {
  const rows: Array<{ path: string; depth: number; direct: number; total: number }> = []
  const walk = (list: ReturnType<typeof categoryTree>): void => {
    for (const node of list) {
      rows.push({ path: node.path, depth: node.depth, direct: node.direct, total: node.total })
      walk(node.children || [])
    }
  }
  walk(categoryTree())
  return { total_notes: allNotes().length, categories: rows, top_tags: collectTags() }
}

async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  calls++
  status.calls = calls
  switch (name) {
    case 'search_notes': {
      const query = String(args.query || '').trim()
      if (!query) return { query, total: 0, notes: [], hint: 'query 为空，请给出关键词' }
      const limit = Math.max(1, Math.min(Number(args.limit) || 5, 20))
      const withContent = Boolean(args.with_content)
      const tokens = tokenize(query)
      const hits = searchLocal(query, limit)
      return {
        query,
        total: hits.length,
        notes: hits.map((n) => noteBrief(n, tokens, withContent)),
        hint: withContent ? '已返回完整正文' : 'excerpt 只是命中片段；需要全文时用 get_note(id)',
      }
    }
    case 'get_note':
      return readNoteSlice(String(args.id || ''), Number(args.offset) || 0, Number(args.max_chars) || 6000)
    case 'list_notes':
      return listNotesForAi(args as Record<string, string>)
    case 'list_categories':
      return categoriesForAi()
    case 'export_notes':
      return exportNotesTo(args.target_dir as string, args.category as string)
    case 'save_note': {
      const text = String(args.text || '').trim()
      if (!text) return { ok: false, error: 'text 不能为空' }
      try {
        const note = await createNote({
          text,
          ai: true,
          source: 'mcp',
          title: typeof args.title === 'string' ? args.title.trim() : '',
          category: typeof args.category === 'string' ? args.category : '',
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : [],
        })
        return { ok: true, id: note.id, title: note.title, category: note.category, tags: note.tags, ai: note.ai }
      } catch (e) {
        return { ok: false, error: String((e as Error)?.message || e) }
      }
    }
    case 'append_note': {
      const id = String(args.id || '').trim()
      const text = String(args.text || '').trim()
      if (!id) return { ok: false, error: '缺少 id（先用 search_notes / list_notes 拿）' }
      if (!text) return { ok: false, error: 'text 不能为空' }
      try {
        const r = await appendToNote(id, text)
        return { ok: true, id: r.note.id, title: r.note.title, category: r.note.category, chars: (r.note.text || '').length, ai: r.ai }
      } catch (e) {
        return { ok: false, error: String((e as Error)?.message || e) }
      }
    }
    case 'update_note': {
      const id = String(args.id || '').trim()
      if (!id) return { ok: false, error: '缺少 id' }
      if (!getNote(id)) return { ok: false, error: '笔记不存在：' + id }
      const patch: Record<string, unknown> = {}
      if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim().slice(0, 40)
      if (typeof args.text === 'string') {
        const t = args.text.trim()
        if (!t) return { ok: false, error: '正文不能为空（要清空请用 delete_note）' }
        if (t.length > 100000) return { ok: false, error: '内容太长（超过 10 万字符），请拆分后再存' }
        patch.text = t
      }
      if (typeof args.category === 'string' && args.category.trim()) patch.category = args.category.trim()
      if (Array.isArray(args.tags)) patch.tags = uniqList(args.tags as string[])
      if (typeof args.pinned === 'boolean') patch.pinned = args.pinned
      if (!Object.keys(patch).length) return { ok: false, error: '没有要改的字段，允许 title / text / category / tags / pinned' }
      try {
        const note = updateNote(id, patch)
        return { ok: true, id: note.id, title: note.title, category: note.category, tags: note.tags, pinned: Boolean(note.pinned) }
      } catch (e) {
        return { ok: false, error: String((e as Error)?.message || e) }
      }
    }
    case 'delete_note': {
      const id = String(args.id || '').trim()
      if (!id) return { ok: false, error: '缺少 id' }
      const r = removeNote(id)
      return r.ok ? { ok: true, id, deleted: true } : { ok: false, error: r.error || '删除失败' }
    }
    default:
      throw Object.assign(new Error('未知工具：' + name), { code: -32602 })
  }
}

/* ============================ JSON-RPC 分发 ============================ */

interface RpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

async function handleRpc(msg: RpcRequest): Promise<Record<string, unknown> | null> {
  const isNotification = msg.id === undefined || msg.id === null
  const id = msg.id === undefined ? null : msg.id
  const method = String(msg.method || '')

  const ok = (result: unknown): Record<string, unknown> => ({ jsonrpc: '2.0', id, result })
  const fail = (code: number, message: string): Record<string, unknown> => ({ jsonrpc: '2.0', id, error: { code, message } })

  if (isNotification) {
    // notifications/initialized、notifications/cancelled 等一律不回应
    return null
  }

  switch (method) {
    case 'initialize': {
      const asked = String((msg.params as Record<string, unknown>)?.protocolVersion || '')
      return ok({
        protocolVersion: asked || PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'dianji', version: '1.0.0' },
        instructions:
          '这是用户的私人典记（会自己归档的笔记库）。推荐用法链：list_categories（可选）→ search_notes 定位 → get_note 读全文。写入用 save_note / append_note，删除前先用 get_note 确认。',
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list': {
      const neverKeep = loadSettings().trashRetentionDays === 0
      const tools = TOOLS.map((t) =>
        t.name === 'delete_note'
          ? {
              ...t,
              description: neverKeep
                ? '彻底删除一条笔记（当前应用设置为「永不保留」，删除后不可恢复）。只在用户明确要求删除时调用；调用前先用 get_note 确认标题和内容是不是那一条。'
                : '删除一条笔记（移入回收站，可在应用内回收站还原，超过保留天数后自动彻底删除）。只在用户明确要求删除时调用；调用前先用 get_note 确认标题和内容是不是那一条。',
            }
          : t
      )
      return ok({ tools })
    }
    case 'tools/call': {
      const params = (msg.params || {}) as Record<string, unknown>
      const name = String(params.name || '')
      const args = (params.arguments || {}) as Record<string, unknown>
      try {
        const result = await callTool(name, args)
        return ok({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] })
      } catch (e) {
        return ok({
          content: [{ type: 'text', text: JSON.stringify({ ok: false, error: String((e as Error)?.message || e) }) }],
          isError: true,
        })
      }
    }
    case 'resources/list':
      return ok({ resources: [] })
    case 'prompts/list':
      return ok({ prompts: [] })
    default:
      return fail(-32601, '不认识的方法：' + method)
  }
}

/* ============================ HTTP 层 ============================ */

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > 8 * 1024 * 1024) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function authed(req: http.IncomingMessage, key: string): boolean {
  const direct = String(req.headers['x-mcp-key'] || '')
  if (direct && direct === key) return true
  const auth = String(req.headers.authorization || '')
  return Boolean(key) && auth === 'Bearer ' + key
}

export function stopMcp(): void {
  if (server) {
    try {
      server.close()
    } catch {
      /* 已关闭 */
    }
    server = null
  }
  status = { ...status, running: false, url: '' }
}

export async function startMcp(): Promise<McpStatus> {
  stopMcp()
  const cfg = loadSettings()
  status = { ...status, enabled: cfg.mcpEnabled, port: cfg.mcpPort, key: cfg.mcpKey, error: '' }
  if (!cfg.mcpEnabled) return mcpStatus()

  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const url = String(req.url || '')
      const pathname = url.split('?')[0]

      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Headers', 'content-type, x-mcp-key, authorization, mcp-session-id, mcp-protocol-version')
      res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS')
      res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id')

      if (req.method === 'OPTIONS') {
        res.writeHead(204).end()
        return
      }
      if (pathname !== '/mcp') {
        res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'not found' }))
        return
      }
      if (!authed(req, cfg.mcpKey)) {
        res
          .writeHead(401, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ error: 'unauthorized', hint: '请在请求头带上 x-mcp-key: <设置页里的 key>' }))
        return
      }
      if (req.method === 'GET') {
        // 不提供 SSE 事件流：按 Streamable HTTP 规范返回 405，客户端会走普通 POST
        res.writeHead(405, { Allow: 'POST, DELETE' }).end()
        return
      }
      if (req.method === 'DELETE') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true }))
        return
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST, GET, DELETE' }).end()
        return
      }

      void (async () => {
        let payload: unknown
        try {
          payload = JSON.parse(await readBody(req))
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON 解析失败' } }))
          return
        }
        try {
          if (Array.isArray(payload)) {
            const out: unknown[] = []
            for (const msg of payload) {
              const r = await handleRpc(msg as RpcRequest)
              if (r) out.push(r)
            }
            if (!out.length) {
              res.writeHead(202).end()
              return
            }
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out))
            return
          }
          const result = await handleRpc(payload as RpcRequest)
          if (!result) {
            res.writeHead(202).end()
            return
          }
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result))
        } catch (e) {
          res
            .writeHead(500, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: String((e as Error)?.message || e) } }))
        }
      })()
    })

    srv.on('error', (e: NodeJS.ErrnoException) => {
      status = {
        ...status,
        running: false,
        url: '',
        error:
          e.code === 'EADDRINUSE'
            ? `端口 ${cfg.mcpPort} 已被占用，换个端口再试（设置 → 桌面集成）`
            : String(e.message || e),
      }
      server = null
      resolve(mcpStatus())
    })

    srv.listen(cfg.mcpPort, '127.0.0.1', () => {
      server = srv
      status = {
        ...status,
        running: true,
        enabled: cfg.mcpEnabled,
        port: cfg.mcpPort,
        key: cfg.mcpKey,
        url: `http://127.0.0.1:${cfg.mcpPort}/mcp`,
        error: '',
      }
      resolve(mcpStatus())
    })
  })
}

export async function restartMcp(): Promise<McpStatus> {
  stopMcp()
  return startMcp()
}

export function mcpConnectionInfo(): Record<string, unknown> {
  const cfg = loadSettings()
  return {
    mcpServers: {
      'dianji': {
        type: 'http',
        url: `http://127.0.0.1:${cfg.mcpPort}/mcp`,
        headers: { 'x-mcp-key': cfg.mcpKey },
      },
    },
  }
}

/** 归一化分类路径（给 MCP / 渲染层复用） */
export { normalizeCategoryPath }
