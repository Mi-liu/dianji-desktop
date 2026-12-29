import type {
  AiStatus,
  BulkUpdate,
  BulkUpdateResult,
  Note,
  NoteDraft,
  NotePatch,
  OrganizeAllOptions,
  OrganizeAllResult,
  OrganizeBatchProgress,
  OrganizeNoteResult,
} from '../shared/types'
import { allNotes, deleteNoteFile, getNote, getNoteAny, putNote, trashedNotes } from './store'
import { loadSettings, normalizeCategoryPath } from './settings'
import { fmtDateTime, deriveTitle, guessKeywords, normalizeTags, stripTitleCategoryPrefix, uniqList } from './text'
import { cleanTag } from '../shared/taxonomy'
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

  // 正文可能被 AI 整理；整理结果直接作为正文，不保留原始笔记
  let bodyText = text
  let aiOrganized = Boolean(draft.aiOrganized)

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
        aiOrganized = true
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
    ...(aiOrganized ? { aiOrganized: true } : {}),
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
  const p = (patch || {}) as NotePatch
  if (p.text !== undefined) {
    const t = String(p.text).trim()
    if (!t) throw new Error('正文不能为空')
    if (t.length > MAX_TEXT) throw new Error('内容太长（超过 10 万字符），请拆分后再存')
  }
  // 只改置顶不算内容编辑：保持 updatedAt 不变，不影响「最近更新」排序与后台归类判断
  const contentTouched =
    p.text !== undefined ||
    p.title !== undefined ||
    p.category !== undefined ||
    Array.isArray(p.tags) ||
    Array.isArray(p.keywords) ||
    p.summary !== undefined ||
    p.ai !== undefined ||
    p.aiPending !== undefined ||
    p.aiError !== undefined ||
    p.aiOrganized !== undefined
  const next: Note = {
    // 只接受 NotePatch 白名单里的字段，避免调用方夹带 id / createdAt / deletedAt 等意外覆盖
    ...doc,
    text: p.text !== undefined ? String(p.text).trim() : doc.text,
    title: p.title !== undefined ? String(p.title).trim().slice(0, 60) || doc.title : doc.title,
    category: p.category !== undefined ? normalizeCategoryPath(p.category) : doc.category,
    tags: Array.isArray(p.tags) ? normalizeTags(p.tags) : doc.tags,
    keywords: Array.isArray(p.keywords) ? normalizeTags(p.keywords, 8) : doc.keywords,
    summary: p.summary !== undefined ? String(p.summary).trim().slice(0, 120) : doc.summary,
    ai: p.ai !== undefined ? Boolean(p.ai) : doc.ai,
    aiPending: p.aiPending !== undefined ? Boolean(p.aiPending) : doc.aiPending,
    aiError: p.aiError !== undefined ? String(p.aiError) : doc.aiError,
    aiOrganized: p.aiOrganized !== undefined ? Boolean(p.aiOrganized) : doc.aiOrganized,
    pinned: p.pinned !== undefined ? Boolean(p.pinned) : doc.pinned,
    // 保证严格递增：同一毫秒内的两次修改也能被后台归类识别为「用户动过」
    updatedAt: contentTouched ? Math.max(Date.now(), (Number(doc.updatedAt) || 0) + 1) : doc.updatedAt,
  }
  const saved = putNote(next)
  emitNote(saved, 'updated')
  return saved
}

/**
 * 批量编辑选中的笔记：改分类、追加标签、移除标签（可同时生效）。
 * - 只更新真正发生变化的笔记，未变化的计为 skipped，不修改 updatedAt
 * - 完成后广播一次 notesReloaded，避免逐条事件刷屏
 */
export function bulkUpdateNotes(input: BulkUpdate): BulkUpdateResult {
  const ids = uniqList(Array.isArray(input?.ids) ? input.ids : [])
  if (!ids.length) return { ok: false, updated: 0, skipped: 0, error: '请先勾选要修改的笔记' }
  const hasCategory = input?.category !== undefined && input?.category !== null
  const category = hasCategory ? normalizeCategoryPath(input.category) : ''
  const addTags = normalizeTags(
    (Array.isArray(input?.addTags) ? input.addTags : []).map((t) => cleanTag(t)).filter(Boolean),
    50
  )
  const removeSet = new Set(
    (Array.isArray(input?.removeTags) ? input.removeTags : [])
      .map((t) => cleanTag(t).toLowerCase())
      .filter(Boolean)
  )
  if (!hasCategory && !addTags.length && !removeSet.size) {
    return { ok: false, updated: 0, skipped: 0, error: '没有要修改的内容' }
  }

  let updated = 0
  let skipped = 0
  for (const id of ids) {
    const doc = getNote(id)
    if (!doc) {
      skipped++
      continue
    }
    const prevTags = Array.isArray(doc.tags) ? doc.tags : []
    let tags = [...prevTags]
    if (removeSet.size) tags = tags.filter((t) => !removeSet.has(String(t).toLowerCase()))
    for (const t of addTags) {
      if (!tags.some((x) => String(x).toLowerCase() === t.toLowerCase())) tags.push(t)
    }
    tags = normalizeTags(tags)
    const nextCategory = hasCategory ? category || '未分类' : doc.category
    const changed = nextCategory !== doc.category || tags.length !== prevTags.length || tags.some((t, i) => t !== prevTags[i])
    if (!changed) {
      skipped++
      continue
    }
    const now = Date.now()
    putNote({
      ...doc,
      category: nextCategory,
      tags,
      updatedAt: Math.max(now, (Number(doc.updatedAt) || 0) + 1),
    })
    updated++
  }
  if (updated) broadcast(EV.notesReloaded, { total: allNotes().length })
  return updated
    ? { ok: true, updated, skipped }
    : { ok: false, updated: 0, skipped, error: '所选笔记没有需要修改的变化' }
}

/**
 * 对已有笔记重跑一次 AI 分类
 * @param opts.onlyIfUntouched 后台归类用：用户期间改过/追加过就跳过
 * @param opts.organize 新建时的后台流程用：顺带把正文整理成 Markdown（整理结果直接覆盖正文，不保留原文）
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
    patch.aiOrganized = true
  }
  return updateNote(id, patch)
}

/* ============================ 批量整理全部笔记 ============================ */

let organizeState: OrganizeBatchProgress | null = null
let organizeCancel = false
/** 正在单独整理（详情页按钮）的笔记 id，避免重复点击或与批量任务互相覆盖 */
const singleOrganizing = new Set<string>()

function organizeSnapshot(state: OrganizeBatchProgress): OrganizeBatchProgress {
  return { ...state, failedItems: state.failedItems.map((item) => ({ ...item })) }
}

/** 当前 / 最近一次批量整理的状态（渲染层刷新后可恢复进度显示） */
export function organizeStatus(): OrganizeBatchProgress | null {
  return organizeState ? organizeSnapshot(organizeState) : null
}

export function cancelOrganizeAll(): { ok: boolean } {
  if (organizeState?.running) organizeCancel = true
  return { ok: true }
}

/**
 * 批量把现有笔记的正文整理成 Markdown：逐条串行调用 organizeText，整理结果直接覆盖当前正文，不保留原始笔记。
 * - 默认跳过已经整理过的笔记（aiOrganized）；includeOrganized 为 true 时在当前正文基础上重新整理
 * - 等待归类中的笔记（aiPending）先跳过，避免和后台归类撞车
 * - 超过 ORGANIZE_MAX_CHARS 或内容本身已清晰的直接跳过
 * - 出错的笔记记入 failedItems；retryFailed 为 true 时只重试上一轮的失败项，不碰其他笔记
 */
export async function organizeAllNotes(opts: OrganizeAllOptions = {}): Promise<OrganizeAllResult> {
  if (organizeState?.running) return { ok: false, error: '已有整理任务在进行中' }
  if (singleOrganizing.size) return { ok: false, error: '有笔记正在单独整理，请稍后再试' }
  if (!aiConfigured()) return { ok: false, error: '还没有配置 AI（设置 → AI 服务）' }
  const retryFailed = Boolean(opts.retryFailed)
  const includeOrganized = Boolean(opts.includeOrganized)
  let targets: Note[]
  if (retryFailed) {
    // 只重试上一轮明确失败的笔记：即使它之前已带 aiOrganized（用「包含已整理过的」重跑时失败），也要能重试
    const failedIds = [...new Set((organizeState?.failedItems || []).map((item) => item.id))]
    targets = failedIds.map((id) => getNote(id)).filter((n): n is Note => Boolean(n && !n.aiPending))
    if (!targets.length) return { ok: false, error: '没有可重试的失败笔记' }
  } else {
    targets = allNotes().filter((n) => !n.aiPending && (includeOrganized || !n.aiOrganized))
  }

  organizeCancel = false
  organizeState = {
    running: true,
    finished: false,
    retryingFailed: retryFailed,
    total: targets.length,
    done: 0,
    organized: 0,
    skipped: 0,
    failed: 0,
    failedItems: [],
    currentTitle: '',
    lastError: '',
  }
  broadcast(EV.organizeProgress, organizeSnapshot(organizeState))
  if (targets.length) void runOrganizeBatch(targets)
  else finishOrganizeBatch()
  return { ok: true }
}

function finishOrganizeBatch(): void {
  if (!organizeState) return
  organizeState.running = false
  organizeState.finished = true
  organizeState.currentTitle = ''
  broadcast(EV.organizeProgress, organizeSnapshot(organizeState))
}

/** 单条整理成功后，把这条从上一轮批量整理的失败清单里移除，并同步本轮统计（避免重试时又重复整理） */
function resolveBatchFailure(id: string, outcome: 'organized' | 'skipped'): void {
  const state = organizeState
  if (!state || state.running) return
  const index = state.failedItems.findIndex((item) => item.id === id)
  if (index < 0) return
  state.failedItems.splice(index, 1)
  state.failed = Math.max(0, state.failed - 1)
  if (outcome === 'organized') state.organized++
  else state.skipped++
  state.lastError = state.failedItems.length ? state.failedItems[state.failedItems.length - 1].error : ''
  broadcast(EV.organizeProgress, organizeSnapshot(state))
}

async function runOrganizeBatch(targets: Note[]): Promise<void> {
  const state = organizeState as OrganizeBatchProgress
  for (const t of targets) {
    if (organizeCancel) break
    const note = getNote(t.id)
    if (!note) {
      state.done++
      state.skipped++
      broadcast(EV.organizeProgress, organizeSnapshot(state))
      continue
    }
    state.currentTitle = note.title || '无标题'
    broadcast(EV.organizeProgress, organizeSnapshot(state))

    const source = String(note.text || '').trim()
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
            updateNote(t.id, { text: organized, aiOrganized: true })
            state.organized++
          }
        } else {
          state.skipped++
        }
      } catch (e) {
        const message = String((e as Error)?.message || e).slice(0, 160) || '未知错误'
        state.failed++
        state.lastError = message
        state.failedItems.push({ id: note.id, title: note.title || '无标题', error: message })
      }
    }
    state.done++
    broadcast(EV.organizeProgress, organizeSnapshot(state))
  }
  finishOrganizeBatch()
}

/**
 * 手动整理单条笔记正文（详情页「AI 整理」按钮）：
 * 只改正文并标记 aiOrganized，不动标题 / 分类 / 标签；结果直接覆盖当前正文，不保留原始笔记。
 * 接口或配置错误直接抛出；整理期间被删除、正文被改动、无需调整通过结果返回且不覆盖当前正文。
 */
export async function organizeNote(id: string): Promise<OrganizeNoteResult> {
  const note = getNote(id)
  if (!note) throw new Error('笔记不存在')
  if (organizeState?.running) throw new Error('批量整理正在进行中，请等它结束或停下后再试')
  if (note.aiPending) throw new Error('这条笔记还在等待归类，请归类完成后再整理')
  if (singleOrganizing.has(id)) throw new Error('这条笔记正在整理中，请稍候')
  singleOrganizing.add(id)
  try {
    const source = String(note.text || '').trim()
    if (!source) throw new Error('正文为空，无法整理')
    const organized = await organizeText(source)
    const latest = getNote(id)
    if (!latest) return { ok: false, changed: false, note: null, message: '整理期间这条笔记已被删除' }
    if (latest.text !== note.text) {
      return { ok: false, changed: false, note: latest, message: '整理期间正文有改动，未覆盖你的修改' }
    }
    if (!organized || organized === source) {
      resolveBatchFailure(id, 'skipped')
      return { ok: true, changed: false, note: latest, message: '正文无需调整，未做改动' }
    }
    const saved = updateNote(id, { text: organized, aiOrganized: true })
    resolveBatchFailure(id, 'organized')
    return { ok: true, changed: true, note: saved, message: 'AI 整理完成' }
  } finally {
    singleOrganizing.delete(id)
  }
}

/* ============================ 回收站 ============================ */

const DAY_MS = 24 * 60 * 60 * 1000
const TRASH_CLEANUP_INTERVAL_MS = 30 * 60 * 1000

/**
 * 删除一条笔记：
 * - 默认移入回收站（只写 deletedAt，文件保留），到期自动清理、手动「彻底删除 / 清空回收站」时才真正删文件；
 * - 保留天数设为 0（永不保留）时直接彻底删除文件，不进回收站。
 */
export function removeNote(id: string): { ok: boolean; error?: string } {
  const doc = getNote(id)
  if (!doc) return { ok: false, error: '笔记不存在' }
  if (loadSettings().trashRetentionDays === 0) {
    deleteNoteFile(id)
    broadcast(EV.noteRemoved, { ids: [id] })
    return { ok: true }
  }
  const now = Date.now()
  putNote({
    ...doc,
    deletedAt: now,
    // 后台归类任务在笔记进回收站后会自行停止，回收站里不保留「归类中」状态
    aiPending: false,
    updatedAt: Math.max(now, (Number(doc.updatedAt) || 0) + 1),
  })
  broadcast(EV.noteRemoved, { ids: [id] })
  broadcast(EV.trashChanged, {})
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

/** 回收站列表（最近删除的在前） */
export function trashList(): Note[] {
  return trashedNotes()
}

/** 从回收站还原一条笔记：清掉 deletedAt，重新出现在全部笔记里 */
export function restoreNote(id: string): { ok: boolean; note?: Note; error?: string } {
  const doc = getNoteAny(id)
  if (!doc) return { ok: false, error: '笔记不存在' }
  if (!doc.deletedAt) return { ok: false, error: '这条笔记不在回收站里' }
  const now = Date.now()
  const next: Note = {
    ...doc,
    aiPending: false,
    updatedAt: Math.max(now, (Number(doc.updatedAt) || 0) + 1),
  }
  delete next.deletedAt
  const saved = putNote(next)
  emitNote(saved, 'created')
  broadcast(EV.trashChanged, {})
  return { ok: true, note: saved }
}

export function restoreNotes(ids: string[]): { ok: boolean; restored: string[]; failed: Array<{ id: string; error: string }> } {
  const list = uniqList(ids)
  if (!list.length) throw new Error('请先勾选要还原的笔记')
  const restored: string[] = []
  const failed: Array<{ id: string; error: string }> = []
  for (const id of list) {
    const r = restoreNote(id)
    if (r.ok) restored.push(id)
    else failed.push({ id, error: r.error || '还原失败' })
  }
  return { ok: restored.length > 0, restored, failed }
}

/** 彻底删除回收站里的一条笔记（不可恢复；正常笔记不允许走这里） */
export function purgeNote(id: string): { ok: boolean; error?: string } {
  const doc = getNoteAny(id)
  if (!doc) return { ok: false, error: '笔记不存在' }
  if (!doc.deletedAt) return { ok: false, error: '只能彻底删除回收站里的笔记' }
  deleteNoteFile(id)
  broadcast(EV.trashChanged, {})
  return { ok: true }
}

export function purgeNotes(ids: string[]): { ok: boolean; purged: string[]; failed: Array<{ id: string; error: string }> } {
  const list = uniqList(ids)
  if (!list.length) return { ok: false, purged: [], failed: [] }
  const purged: string[] = []
  const failed: Array<{ id: string; error: string }> = []
  for (const id of list) {
    const r = purgeNote(id)
    if (r.ok) purged.push(id)
    else failed.push({ id, error: r.error || '彻底删除失败' })
  }
  return { ok: purged.length > 0, purged, failed }
}

/** 清空回收站：永久删除所有已删除笔记 */
export function emptyTrash(): { ok: boolean; purged: number } {
  const list = trashedNotes()
  let purged = 0
  for (const n of list) {
    if (deleteNoteFile(n.id)) purged++
  }
  if (purged) broadcast(EV.trashChanged, {})
  return { ok: true, purged }
}

/**
 * 清理超过保留天数的回收站笔记；保留天数为 0（永不保留）时清空全部回收站笔记。
 * 返回实际彻底删除的数量；有删除时通知界面刷新回收站并轻提示。
 */
export function purgeExpiredTrash(now = Date.now()): { purged: number; ids: string[] } {
  const days = loadSettings().trashRetentionDays
  const cutoff = now - days * DAY_MS
  const ids: string[] = []
  for (const n of trashedNotes()) {
    const at = Number(n.deletedAt) || 0
    if (at > 0 && at <= cutoff && deleteNoteFile(n.id)) ids.push(n.id)
  }
  if (ids.length) {
    broadcast(EV.trashChanged, {})
    const message =
      days === 0
        ? `已按「永不保留」设置彻底删除回收站里的 ${ids.length} 条笔记`
        : `回收站已自动清理 ${ids.length} 条过期笔记`
    broadcast(EV.toast, { type: 'info', message })
  }
  return { purged: ids.length, ids }
}

let trashCleanupTimer: ReturnType<typeof setInterval> | null = null

/** 启动时清理一次，之后每 30 分钟检查一次；重复调用安全 */
export function startTrashCleanup(): void {
  purgeExpiredTrash()
  if (trashCleanupTimer) return
  trashCleanupTimer = setInterval(() => purgeExpiredTrash(), TRASH_CLEANUP_INTERVAL_MS)
  trashCleanupTimer.unref?.()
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
