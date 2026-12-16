import type { AiStatus, Note, NoteDraft, NotePatch, OrganizeAllResult, OrganizeBatchProgress } from '../shared/types'
import { allNotes, deleteNoteFile, getNote, putNote } from './store'
import { normalizeCategoryPath } from './settings'
import { fmtDateTime, deriveTitle, guessKeywords, normalizeTags, stripTitleCategoryPrefix, uniqList } from './text'
import { classify, organizeText, aiConfigured, ORGANIZE_MAX_CHARS } from './ai'
import { broadcast, EV } from './events'

/* ============================ 笔记 CRUD ============================ */

const NOTE_PREFIX = 'note/'
const MAX_TEXT = 100000

function newId(): string {
  return `${NOTE_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function emitNote(note: Note, kind: 'created' | 'updated'): void {
  broadcast(EV.noteChanged, { kind, note })
}

/**
 * 新建一条笔记
 * - ai: true 且 background: true → 先按本地规则秒存，归类在后台跑，完成后推送更新
 * - ai: true → 等归类跑完再返回
 */
export async function createNote(draft: NoteDraft): Promise<Note> {
  const text = String((draft && draft.text) || '').trim()
  if (!text) throw new Error('内容为空')
  if (text.length > MAX_TEXT) throw new Error('内容太长（超过 10 万字符），请拆分后再存')

  let meta = {
    title: draft.title || deriveTitle(text),
    category: normalizeCategoryPath(draft.category),
    tags: normalizeTags(draft.tags),
    keywords: normalizeTags(draft.keywords, 8),
    summary: draft.summary || '',
    ai: false,
    aiError: '',
  }

  const wantAi = Boolean(draft.ai)
  const background = wantAi && Boolean(draft.background)
  // 是否让 AI 顺带把正文整理成 Markdown（仅新建时按需触发，已有笔记不会被改写）
  const organize = wantAi && Boolean(draft.aiOrganize)

  // 正文可能被 AI 整理；整理前的原始录入存进 rawText 留底
  let bodyText = text
  const draftRaw = String(draft.rawText || '').trim()
  let rawBody = draftRaw && draftRaw !== text ? draftRaw : ''

  if (wantAi && !background) {
    try {
      // 归类与整理分两个请求：整理失败/没把握时只影响正文，不拖累归类
      const [ai, organized] = await Promise.all([
        classify(text),
        organize ? organizeText(text).catch(() => '') : Promise.resolve(''),
      ])
      // 显式指定的标题/分类/标签优先，AI 只补空缺（关键词与摘要仍以 AI 为准）
      meta = {
        ...meta,
        ...ai,
        title: draft.title || ai.title || meta.title,
        category: draft.category ? meta.category : ai.category || meta.category,
        tags: meta.tags.length ? meta.tags : ai.tags || [],
        keywords: ai.keywords && ai.keywords.length ? ai.keywords : meta.keywords,
        summary: ai.summary || meta.summary,
        ai: true,
      }
      if (organized) {
        bodyText = organized
        rawBody = text
      }
    } catch (e) {
      // AI 挂了不影响入库：降级成本地规则，界面会提示可重新归类
      meta = { ...meta, keywords: meta.keywords.length ? meta.keywords : guessKeywords(text), ai: false }
      meta.aiError = String((e as Error)?.message || e)
    }
  }

  if (!meta.tags.length) meta.tags = []
  if (!meta.keywords.length) meta.keywords = guessKeywords(text)
  // 用户明确写了标题就尊重原样；自动生成的标题去掉分类里已有的项目/客户/系统名
  if (!draft.title) meta.title = stripTitleCategoryPrefix(meta.title, meta.category)

  const now = Date.now()
  const note: Note = {
    id: newId(),
    title: meta.title,
    category: meta.category,
    tags: meta.tags,
    keywords: meta.keywords,
    summary: meta.summary,
    text: bodyText,
    ...(rawBody ? { rawText: rawBody } : {}),
    createdAt: now,
    updatedAt: now,
    source: draft.source || 'manual',
    ai: meta.ai,
    aiPending: background,
    aiError: meta.aiError,
  }
  putNote(note)
  emitNote(note, 'created')

  if (background) void backgroundClassify(note.id, organize)
  return note
}

/** 后台归类：用户期间改过/追加过这条笔记就跳过，避免覆盖手改的内容 */
async function backgroundClassify(id: string, organize = false): Promise<void> {
  try {
    if (!aiConfigured()) {
      const note = getNote(id)
      if (!note) return
      const next = putNote({ ...note, aiPending: false, aiError: '还没有配置 AI（设置 → AI 服务），这条先按本地规则保存' })
      emitNote(next, 'updated')
      return
    }
    const note = await reclassify(id, { onlyIfUntouched: true, organize })
    if (note) emitNote(note, 'updated')
  } catch (e) {
    try {
      const note = markAiFailed(id, e)
      emitNote(note, 'updated')
    } catch {
      /* 笔记可能已被删除 */
    }
  }
}

export function updateNote(id: string, patch: NotePatch): Note {
  const doc = getNote(id)
  if (!doc) throw new Error('笔记不存在')
  if (patch.text !== undefined) {
    const t = String(patch.text).trim()
    if (!t) throw new Error('正文不能为空')
    if (t.length > MAX_TEXT) throw new Error('内容太长（超过 10 万字符），请拆分后再存')
  }
  const next: Note = {
    ...doc,
    ...patch,
    text: patch.text !== undefined ? String(patch.text).trim() : doc.text,
    title: patch.title !== undefined ? String(patch.title).trim().slice(0, 60) || doc.title : doc.title,
    category: patch.category !== undefined ? normalizeCategoryPath(patch.category) : doc.category,
    tags: patch.tags ? normalizeTags(patch.tags) : doc.tags,
    keywords: patch.keywords ? normalizeTags(patch.keywords, 8) : doc.keywords,
    // 保证严格递增：同一毫秒内的两次修改也能被后台归类识别为「用户动过」
    updatedAt: Math.max(Date.now(), (Number(doc.updatedAt) || 0) + 1),
  }
  const saved = putNote(next)
  emitNote(saved, 'updated')
  return saved
}

/**
 * 对已有笔记重跑一次 AI 分类
 * @param opts.onlyIfUntouched 后台归类用：用户期间改过/追加过就跳过
 * @param opts.organize 新建时的后台流程用：顺带把正文整理成 Markdown（原文留底到 rawText）
 */
export async function reclassify(id: string, opts: { onlyIfUntouched?: boolean; organize?: boolean } = {}): Promise<Note | null> {
  const note = getNote(id)
  if (!note) throw new Error('笔记不存在')
  // 创建后就没被用户动过（updatedAt === createdAt）才套用后台结果
  if (opts.onlyIfUntouched && note.updatedAt !== note.createdAt) return note
  const [meta, organized] = await Promise.all([
    classify(note.text),
    opts.organize ? organizeText(note.text).catch(() => '') : Promise.resolve(''),
  ])
  if (opts.onlyIfUntouched) {
    const latest = getNote(id)
    if (!latest) return null // 归类期间被删了
    if (latest.updatedAt !== note.updatedAt) return latest // 归类期间被编辑/追加，保留用户的版本
  }
  const patch: NotePatch = {
    title: meta.title,
    category: meta.category,
    tags: meta.tags,
    keywords: meta.keywords,
    summary: meta.summary,
    ai: true,
    aiPending: false,
    aiError: '',
  }
  if (organized) {
    patch.text = organized
    patch.rawText = note.rawText || note.text
  }
  return updateNote(id, patch)
}

/* ============================ 批量整理全部笔记 ============================ */

let organizeState: OrganizeBatchProgress | null = null
let organizeCancel = false

/** 当前 / 最近一次批量整理的状态（渲染层刷新后可恢复进度显示） */
export function organizeStatus(): OrganizeBatchProgress | null {
  return organizeState ? { ...organizeState } : null
}

export function cancelOrganizeAll(): { ok: boolean } {
  if (organizeState?.running) organizeCancel = true
  return { ok: true }
}

/**
 * 批量把现有笔记的正文整理成 Markdown：逐条串行调用 organizeText，原始录入留底到 rawText。
 * - 默认跳过已经有 rawText 的笔记；includeOrganized 为 true 时以原始录入为底稿重新整理
 * - 等待归类中的笔记（aiPending）先跳过，避免和后台归类撞车
 * - 超过 ORGANIZE_MAX_CHARS 或内容本身已清晰的直接跳过
 */
export async function organizeAllNotes(opts: { includeOrganized?: boolean } = {}): Promise<OrganizeAllResult> {
  if (organizeState?.running) return { ok: false, error: '已有整理任务在进行中' }
  if (!aiConfigured()) return { ok: false, error: '还没有配置 AI（设置 → AI 服务）' }
  const includeOrganized = Boolean(opts.includeOrganized)
  const targets = allNotes().filter((n) => !n.aiPending && (includeOrganized || !n.rawText))

  organizeCancel = false
  organizeState = {
    running: true,
    finished: false,
    total: targets.length,
    done: 0,
    organized: 0,
    skipped: 0,
    failed: 0,
    currentTitle: '',
    lastError: '',
  }
  broadcast(EV.organizeProgress, { ...organizeState })
  if (targets.length) void runOrganizeBatch(targets)
  else finishOrganizeBatch()
  return { ok: true }
}

function finishOrganizeBatch(): void {
  if (!organizeState) return
  organizeState.running = false
  organizeState.finished = true
  organizeState.currentTitle = ''
  broadcast(EV.organizeProgress, { ...organizeState })
}

async function runOrganizeBatch(targets: Note[]): Promise<void> {
  const state = organizeState as OrganizeBatchProgress
  for (const t of targets) {
    if (organizeCancel) break
    const note = getNote(t.id)
    if (!note) {
      state.done++
      state.skipped++
      broadcast(EV.organizeProgress, { ...state })
      continue
    }
    state.currentTitle = note.title || '无标题'
    broadcast(EV.organizeProgress, { ...state })

    const source = String(note.rawText || note.text || '').trim()
    if (!source || source.length > ORGANIZE_MAX_CHARS) {
      state.skipped++
    } else {
      try {
        const organized = await organizeText(source)
        if (organized && organized !== source) {
          const latest = getNote(t.id)
          if (!latest || latest.text !== note.text) {
            // 整理期间被删除或被用户改过：不覆盖用户的版本
            state.skipped++
          } else {
            updateNote(t.id, { text: organized, rawText: latest.rawText || note.text })
            state.organized++
          }
        } else {
          state.skipped++
        }
      } catch (e) {
        state.failed++
        state.lastError = String((e as Error)?.message || e).slice(0, 160)
      }
    }
    state.done++
    broadcast(EV.organizeProgress, { ...state })
  }
  finishOrganizeBatch()
}

export function removeNote(id: string): { ok: boolean; error?: string } {
  const doc = getNote(id)
  if (!doc) return { ok: false, error: '笔记不存在' }
  deleteNoteFile(id)
  broadcast(EV.noteRemoved, { ids: [id] })
  return { ok: true }
}

export function removeNotes(ids: string[]): { ok: boolean; removed: string[]; failed: Array<{ id: string; error: string }> } {
  const list = uniqList(ids)
  if (!list.length) throw new Error('请先勾选要删除的笔记')
  const removed: string[] = []
  const failed: Array<{ id: string; error: string }> = []
  for (const id of list) {
    const r = removeNote(id)
    if (r.ok) removed.push(id)
    else failed.push({ id, error: r.error || '删除失败' })
  }
  return { ok: removed.length > 0, removed, failed }
}

export function markAiFailed(id: string, message: unknown): Note {
  const reason = String((message as Error)?.message || message || '归类失败')
  return updateNote(id, { aiPending: false, aiError: reason })
}

/** 「归类」页数据：等待归类（aiPending）与归类失败（aiError 非空） */
export function aiStatus(): AiStatus {
  const all = allNotes()
  const byNewest = (a: Note, b: Note): number => (b.createdAt || 0) - (a.createdAt || 0)
  return {
    pending: all.filter((n) => n.aiPending === true).sort(byNewest),
    failed: all.filter((n) => n.aiPending !== true && !!n.aiError).sort(byNewest),
  }
}

/* ============================ 追加 / 合并 ============================ */

/**
 * 把一段新内容追加到已有笔记末尾：带时间戳分隔线，createdAt 不变，
 * 标题与分类保持不变；AI 可用时刷新摘要/关键词并合并标签。
 */
export async function appendToNote(id: string, text: string, opts: { ai?: boolean } = {}): Promise<{ ok: true; note: Note; ai: boolean }> {
  const note = getNote(id)
  if (!note) throw new Error('笔记不存在')
  const add = String(text || '').trim()
  if (!add) throw new Error('追加内容为空')
  const merged = `${note.text || ''}\n\n--- 追加于 ${fmtDateTime(Date.now())} ---\n${add}`
  const patch: NotePatch = { text: merged }
  const useAI = !opts || opts.ai !== false
  if (useAI && aiConfigured()) {
    try {
      const res = await classify(merged)
      patch.tags = uniqList([...(note.tags || []), ...(res.tags || [])])
      patch.keywords = res.keywords
      patch.summary = res.summary
      patch.ai = true
      patch.aiError = ''
    } catch (e) {
      patch.aiError = String((e as Error)?.message || e)
    }
  }
  const saved = updateNote(id, patch)
  return { ok: true, note: saved, ai: Boolean(patch.ai) }
}

/**
 * 把多条笔记合并成一条：正文按时间分段、每段保留各自时间与标题；
 * 新笔记 createdAt 取最早一条，原来几条删掉。
 */
export async function mergeNotes(ids: string[], opts: { ai?: boolean } = {}): Promise<{ ok: true; note: Note; removed: string[] }> {
  const list = uniqList(ids)
    .map((id) => getNote(id))
    .filter((n): n is Note => Boolean(n))
  if (list.length < 2) throw new Error('至少要选两条笔记才能合并')
  list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))

  const text = list.map((n) => `【${fmtDateTime(n.createdAt)}】${n.title || '无标题'}\n${n.text || ''}`).join('\n\n---\n\n')
  const tags = uniqList(list.flatMap((n) => n.tags || []))
  const keywords = uniqList(list.flatMap((n) => n.keywords || [])).slice(0, 8)
  let title = list[0].title || deriveTitle(text)
  let category = list[0].category || '未分类'
  let summary = ''
  let ai = false

  const useAI = !opts || opts.ai !== false
  if (useAI && aiConfigured()) {
    try {
      const res = await classify(text)
      title = res.title || title
      category = res.category || category
      summary = res.summary || ''
      for (const t of res.tags || []) if (!tags.includes(t)) tags.push(t)
      for (const k of res.keywords || []) if (!keywords.includes(k)) keywords.push(k)
      ai = true
    } catch {
      // 合并本身必须成功，AI 失败就用本地字段兜底
    }
  }

  const now = Date.now()
  const note: Note = {
    id: newId(),
    title,
    category,
    tags: normalizeTags(tags),
    keywords: uniqList(keywords).slice(0, 8),
    summary,
    text,
    createdAt: list[0].createdAt || now,
    updatedAt: now,
    source: 'merge',
    ai,
    aiPending: false,
    aiError: '',
  }
  putNote(note)
  const removed: string[] = []
  for (const n of list) {
    if (removeNote(n.id).ok) removed.push(n.id)
  }
  emitNote(note, 'created')
  return { ok: true, note, removed }
}
