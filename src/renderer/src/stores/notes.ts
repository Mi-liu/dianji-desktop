import { computed, ref, watch } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import type {
  BulkUpdate,
  Note,
  NoteDraft,
  NotePatch,
  NoteSummary,
  OrganizeAllOptions,
  OrganizeBatchProgress,
  OrganizeNoteResult,
} from '@shared/types'
import { api } from '../api'
import { buildTree, inCategory } from '../utils/tree'
import { useSettingsStore } from './settings'

export type PaneView = 'detail' | 'status' | 'settings' | 'trash'
export type SortBy = 'created' | 'updated' | 'title'

const SORT_STORAGE_KEY = 'dianji.sortBy'
const titleCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

function loadSortBy(): SortBy {
  try {
    const v = localStorage.getItem(SORT_STORAGE_KEY)
    if (v === 'created' || v === 'updated' || v === 'title') return v
  } catch {
    /* localStorage 不可用时用默认值 */
  }
  return 'created'
}

export const useNotesStore = defineStore('notes', () => {
  const settings = useSettingsStore()

  const all = ref<NoteSummary[]>([])
  /** 回收站里的笔记（主进程按删除时间倒序返回；摘要形式，不含正文全文） */
  const trash = ref<NoteSummary[]>([])
  /** 已取到的笔记全文缓存（列表只拿摘要，选中某条时才按需取全文） */
  const details = ref<Record<string, Note>>({})
  const loading = ref(false)
  const loadError = ref('')
  const view = ref<PaneView>('detail')
  const selectedId = ref<string | null>(null)

  const category = ref<string | null>(null)
  const tag = ref<string | null>(null)

  const query = ref('')
  const searchMode = ref<'ai' | 'local'>('ai')
  const searchActive = ref(false)
  const searching = ref(false)
  const searchError = ref('')
  const searchReason = ref('')
  const searchNotes = ref<NoteSummary[]>([])
  const searchProgress = ref<{ done: number; total: number } | null>(null)
  const organizeProgress = ref<OrganizeBatchProgress | null>(null)
  const organizing = computed(() => Boolean(organizeProgress.value?.running))

  const treeMode = ref(false)
  const batchMode = ref(false)
  const checked = ref<string[]>([])
  const collapsed = ref<string[]>([])
  const sortBy = ref<SortBy>(loadSortBy())

  /** 设为「永不保留」（0 天）时回收站入口隐藏，若正停在回收站页则回到详情页 */
  watch(
    () => settings.data?.trashRetentionDays,
    (days) => {
      if (Number(days) === 0 && view.value === 'trash') view.value = 'detail'
    },
  )

  /* ---------------- 派生数据 ---------------- */

  /** 置顶优先，其次按用户选择的排序方式（默认最新创建在前） */
  const sorted = computed(() => {
    const cmp = (a: NoteSummary, b: NoteSummary): number => {
      const pin = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      if (pin) return pin
      if (sortBy.value === 'updated') return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)
      if (sortBy.value === 'title') return titleCollator.compare(a.title || '', b.title || '')
      return (b.createdAt || 0) - (a.createdAt || 0)
    }
    return [...all.value].sort(cmp)
  })

  /** 不受排序偏好影响的时间倒序（待归类 / 异常页保持最新在前） */
  const newest = computed(() => [...all.value].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)))

  const tree = computed(() => buildTree(all.value, settings.categories))

  const allTags = computed(() => {
    const counts = new Map<string, number>()
    for (const n of all.value) for (const t of n.tags || []) counts.set(t, (counts.get(t) || 0) + 1)
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'))
  })

  const tags = computed(() => allTags.value.slice(0, 24))

  const pending = computed(() => newest.value.filter((n) => n.aiPending === true))
  const failed = computed(() => newest.value.filter((n) => !n.aiPending && !!n.aiError))
  const abnormalCount = computed(() => pending.value.length + failed.value.length)
  const trashCount = computed(() => trash.value.length)

  const visible = computed<NoteSummary[]>(() => {
    if (searchActive.value) return searchNotes.value
    let list = sorted.value
    if (category.value) list = list.filter((n) => inCategory(n, category.value as string))
    if (tag.value) list = list.filter((n) => (n.tags || []).includes(tag.value as string))
    return list
  })

  /**
   * 当前选中的笔记（全文）。
   * 全文按需通过 api.notes.get 拉取并缓存在 details 里；摘要的 updatedAt 变了（如外部修改）视为过期重新拉。
   */
  const selected = computed<Note | null>(() => {
    const id = selectedId.value
    if (!id) return null
    const sum = all.value.find((n) => n.id === id)
    if (!sum) return null
    const full = details.value[id]
    if (full && full.updatedAt === sum.updatedAt) return full
    return null
  })

  const scopeLabel = computed(() => {
    if (searchActive.value) return `搜索：${query.value}`
    if (tag.value) return `#${tag.value}`
    if (category.value) return category.value
    return '全部笔记'
  })

  const categoryCount = computed(() => {
    const m = new Map<string, number>()
    for (const n of all.value) m.set(n.category, (m.get(n.category) || 0) + 1)
    return m
  })

  /* ---------------- 数据加载 ---------------- */

  async function load(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
      const [list, trashed] = await Promise.all([api.notes.all(), api.notes.trash()])
      all.value = list
      trash.value = trashed
      // 摘要刷新后，当前选中项的全文若已过期则重新拉取
      if (selectedId.value) ensureDetail(selectedId.value)
    } catch (e) {
      // 读取失败以前是静默吞掉的，界面表现为「0 条 + 分类空」，很像数据丢了
      loadError.value = String((e as Error)?.message || e)
      ElMessage.error(`读取笔记失败：${loadError.value}`)
    } finally {
      loading.value = false
    }
  }

  /** 仅刷新回收站列表（删除 / 还原 / 过期清理后由事件触发） */
  async function loadTrash(): Promise<void> {
    try {
      trash.value = await api.notes.trash()
    } catch (e) {
      console.warn('[dianji] 读取回收站失败', e)
    }
  }

  /** 按需拉取某条笔记的全文，写入缓存 */
  async function loadDetail(id: string): Promise<void> {
    if (!id) return
    try {
      const note = await api.notes.get(id)
      if (note) details.value[note.id] = note
    } catch (e) {
      console.warn('[dianji] 读取笔记全文失败', e)
    }
  }

  /** 选中的笔记全文不在缓存里或已过期时拉取 */
  function ensureDetail(id: string): void {
    const sum = all.value.find((n) => n.id === id)
    if (!sum) return
    const full = details.value[id]
    if (full && full.updatedAt === sum.updatedAt) return
    void loadDetail(id)
  }

  watch(selectedId, (id) => {
    if (id) ensureDetail(id)
  })

  /** 完整笔记 → 列表摘要（去掉正文全文） */
  function summaryOf(note: Note): NoteSummary {
    const { text, ...rest } = note
    const flat = String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
    return { ...rest, excerpt: flat.length > 140 ? flat.slice(0, 140) : flat, aiOrganized: Boolean(note.aiOrganized) }
  }

  function upsert(note: Note): void {
    // 主进程推送 / 增删改接口返回的都是完整笔记：全文进缓存，列表里放摘要
    details.value[note.id] = note
    const sum = summaryOf(note)
    const i = all.value.findIndex((n) => n.id === note.id)
    if (i >= 0) all.value[i] = sum
    else all.value.push(sum)
    // 搜索结果里也同步这条（归类完成后分数/摘要会变）
    const si = searchNotes.value.findIndex((n) => n.id === note.id)
    if (si >= 0) searchNotes.value[si] = { ...sum, score: searchNotes.value[si].score }
  }

  function removeIds(ids: string[]): void {
    const set = new Set(ids)
    all.value = all.value.filter((n) => !set.has(n.id))
    searchNotes.value = searchNotes.value.filter((n) => !set.has(n.id))
    checked.value = checked.value.filter((id) => !set.has(id))
    for (const id of ids) {
      if (details.value[id]) delete details.value[id]
    }
    if (selectedId.value && set.has(selectedId.value)) {
      selectedId.value = null
      view.value = 'detail'
    }
  }

  /* ---------------- 增删改 ---------------- */

  async function create(draft: NoteDraft): Promise<Note | null> {
    try {
      const note = await api.notes.create(draft)
      upsert(note)
      return note
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return null
    }
  }

  async function update(id: string, patch: NotePatch): Promise<Note | null> {
    try {
      const note = await api.notes.update(id, patch)
      upsert(note)
      return note
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return null
    }
  }

  /** 切换置顶：不修改内容，也不影响 updatedAt */
  async function togglePin(id: string): Promise<void> {
    const note = all.value.find((n) => n.id === id)
    if (!note) return
    const next = !note.pinned
    const r = await update(id, { pinned: next })
    if (r) ElMessage.success(next ? '已置顶' : '已取消置顶')
  }

  function setSortBy(next: SortBy): void {
    if (next !== 'created' && next !== 'updated' && next !== 'title') return
    sortBy.value = next
    try {
      localStorage.setItem(SORT_STORAGE_KEY, next)
    } catch {
      /* ignore */
    }
  }

  async function reclassify(id: string): Promise<void> {
    const close = ElMessage({ message: '正在让 AI 重新归类…', type: 'info', duration: 0 })
    try {
      const note = await api.notes.reclassify(id)
      if (note) upsert(note)
      close.close()
      ElMessage.success('重新归类完成')
    } catch (e) {
      close.close()
      ElMessage.error(String((e as Error)?.message || e))
    }
  }

  /** 启动批量整理（进度通过事件回写 organizeProgress） */
  async function startOrganize(opts: OrganizeAllOptions = {}): Promise<void> {
    try {
      const r = await api.notes.organizeAll(opts)
      if (!r.ok) ElMessage.warning(r.error || '无法开始整理')
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
    }
  }

  /** 批量用 AI 整理所有笔记正文 */
  async function organizeAll(includeOrganized = false): Promise<void> {
    await startOrganize({ includeOrganized })
  }

  /** 只重试上一轮整理失败的笔记 */
  async function retryFailedOrganize(): Promise<void> {
    await startOrganize({ retryFailed: true })
  }

  /** 用 AI 整理单条笔记正文（详情页按钮）：直接覆盖正文，不保留原文 */
  async function organizeNote(id: string): Promise<OrganizeNoteResult | null> {
    const close = ElMessage({ message: '正在用 AI 整理正文…', type: 'info', duration: 0 })
    try {
      const r = await api.notes.organizeNote(id)
      if (r.note) upsert(r.note)
      close.close()
      if (!r.ok) ElMessage.warning(r.message || '没有整理这条笔记')
      else if (r.changed) ElMessage.success(r.message || 'AI 整理完成')
      else ElMessage.info(r.message || '正文无需调整，未做改动')
      return r
    } catch (e) {
      close.close()
      ElMessage.error(String((e as Error)?.message || e))
      return null
    }
  }

  async function cancelOrganize(): Promise<void> {
    try {
      await api.notes.cancelOrganize()
    } catch {
      /* 任务可能刚好结束 */
    }
  }

  async function append(id: string, text: string): Promise<boolean> {
    try {
      const r = await api.notes.append(id, text)
      upsert(r.note)
      return true
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return false
    }
  }

  async function merge(ids: string[]): Promise<Note | null> {
    try {
      const r = await api.notes.merge(ids)
      removeIds(r.removed)
      upsert(r.note)
      checked.value = []
      batchMode.value = false
      ElMessage.success(`已合并为一条：${r.note.title}`)
      select(r.note.id)
      return r.note
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return null
    }
  }

  async function remove(id: string): Promise<void> {
    const r = await api.notes.remove(id)
    if (r.ok) removeIds([id])
    else ElMessage.error(r.error || '删除失败')
  }

  /** 批量编辑勾选的笔记：改分类 / 加标签 / 移除标签 */
  async function bulkUpdate(input: BulkUpdate): Promise<boolean> {
    try {
      const r = await api.notes.bulkUpdate(input)
      if (!r.ok) {
        ElMessage.warning(r.error || '没有需要修改的笔记')
        return false
      }
      await load()
      checked.value = []
      batchMode.value = false
      const extra = r.skipped ? `，跳过 ${r.skipped} 条` : ''
      ElMessage.success(`已更新 ${r.updated} 条笔记${extra}`)
      return true
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return false
    }
  }

  /** 批量用 AI 重新归类选中的笔记（逐条执行，失败的标记为异常供之后重试） */
  async function bulkReclassify(ids: string[]): Promise<{ done: number; failed: number }> {
    let done = 0
    let failed = 0
    for (const id of ids) {
      try {
        const note = await api.notes.reclassify(id)
        if (note) upsert(note)
        done++
      } catch (e) {
        failed++
        const msg = String((e as Error)?.message || e)
        const note = await api.notes.markAiFailed(id, msg).catch(() => null)
        if (note) upsert(note)
      }
    }
    return { done, failed }
  }

  async function removeChecked(): Promise<number> {
    const ids = [...checked.value]
    if (!ids.length) return 0
    const r = await api.notes.removeMany(ids)
    removeIds(r.removed)
    checked.value = []
    batchMode.value = false
    return r.removed.length
  }

  /* ---------------- 回收站 ---------------- */

  async function restore(id: string): Promise<boolean> {
    try {
      const r = await api.notes.restore(id)
      if (!r.ok || !r.note) {
        ElMessage.error(r.error || '还原失败')
        void loadTrash()
        return false
      }
      trash.value = trash.value.filter((n) => n.id !== id)
      upsert(r.note)
      ElMessage.success('已还原到全部笔记')
      return true
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return false
    }
  }

  async function restoreAll(): Promise<number> {
    const ids = trash.value.map((n) => n.id)
    if (!ids.length) return 0
    try {
      const r = await api.notes.restoreMany(ids)
      if (r.failed.length) ElMessage.warning(`已还原 ${r.restored.length} 条，${r.failed.length} 条失败`)
      else ElMessage.success(`已还原 ${r.restored.length} 条`)
      await load()
      void loadTrash()
      return r.restored.length
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return 0
    }
  }

  async function purge(id: string): Promise<boolean> {
    try {
      const r = await api.notes.purge(id)
      if (!r.ok) {
        ElMessage.error(r.error || '彻底删除失败')
        void loadTrash()
        return false
      }
      trash.value = trash.value.filter((n) => n.id !== id)
      ElMessage.success('已彻底删除')
      return true
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return false
    }
  }

  async function emptyTrash(): Promise<number> {
    try {
      const r = await api.notes.emptyTrash()
      trash.value = []
      return r.purged
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return 0
    }
  }

  async function retryAi(id: string): Promise<void> {
    try {
      const note = await api.notes.reclassify(id)
      if (note) upsert(note)
      ElMessage.success('归类完成')
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
    }
  }

  async function retryAll(): Promise<void> {
    const targets = [...pending.value, ...failed.value]
    if (!targets.length) {
      ElMessage.info('没有等待归类的笔记')
      return
    }
    let ok = 0
    let bad = 0
    for (const n of targets) {
      try {
        const note = await api.notes.reclassify(n.id)
        if (note) upsert(note)
        ok++
      } catch (e) {
        bad++
        const msg = String((e as Error)?.message || e)
        const note = await api.notes.markAiFailed(n.id, msg).catch(() => null)
        if (note) upsert(note)
      }
    }
    ElMessage({
      type: bad ? 'warning' : 'success',
      message: bad ? `完成 ${ok} 条，失败 ${bad} 条` : `已重新归类 ${ok} 条`,
    })
  }

  /* ---------------- 检索 ---------------- */

  // 搜索请求序号：只有最新一次请求的结果才允许写回状态，避免慢的旧请求覆盖新结果
  let searchSeq = 0

  async function runSearch(mode: 'ai' | 'local' = searchMode.value): Promise<void> {
    const q = query.value.trim()
    if (!q) {
      ElMessage.info('输入关键词或一句话')
      return
    }
    const seq = ++searchSeq
    // 先取消上一次还没跑完的 AI 检索，避免继续消耗 token
    void api.search.cancel().catch(() => {})
    searchMode.value = mode
    searchActive.value = true
    searching.value = true
    searchError.value = ''
    searchReason.value = ''
    searchProgress.value = null
    searchNotes.value = []
    try {
      const r = mode === 'ai' ? await api.search.ai(q, 20) : await api.search.local(q, 20)
      if (seq !== searchSeq) return
      searchNotes.value = r.notes
      searchReason.value = r.reason || ''
      if (!r.notes.length) searchError.value = mode === 'ai' ? 'AI 没挑出相关的笔记，换个说法或点「字面」试试' : '没有字面匹配的笔记'
    } catch (e) {
      if (seq !== searchSeq) return
      searchError.value = String((e as Error)?.message || e)
    } finally {
      if (seq === searchSeq) {
        searching.value = false
        searchProgress.value = null
      }
    }
  }

  function exitSearch(): void {
    searchSeq++
    void api.search.cancel().catch(() => {})
    searchActive.value = false
    searchError.value = ''
    searchReason.value = ''
    searchNotes.value = []
    searching.value = false
    searchProgress.value = null
    query.value = ''
  }

  /* ---------------- 选择与筛选 ---------------- */

  function select(id: string, openDetail = true): void {
    selectedId.value = id
    if (openDetail) view.value = 'detail'
  }

  function move(delta: number): void {
    const list = visible.value
    if (!list.length) return
    const i = list.findIndex((n) => n.id === selectedId.value)
    const next = i < 0 ? (delta > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, i + delta))
    selectedId.value = list[next].id
    if (view.value !== 'detail') view.value = 'detail'
  }

  function setCategory(path: string | null): void {
    category.value = path
    tag.value = null
    if (searchActive.value) exitSearch()
    view.value = view.value === 'settings' || view.value === 'status' || view.value === 'trash' ? 'detail' : view.value
  }

  function setTag(name: string | null): void {
    tag.value = tag.value === name ? null : name
    category.value = null
    if (searchActive.value) exitSearch()
  }

  function toggleTree(): void {
    treeMode.value = !treeMode.value
  }

  function toggleBatch(): void {
    batchMode.value = !batchMode.value
    if (!batchMode.value) checked.value = []
  }

  /* 批量勾选：全选只作用于当前列表可见的笔记（筛选/搜索结果范围内） */
  const checkedVisibleIds = computed<string[]>(() => {
    const set = new Set(checked.value)
    return visible.value.filter((n) => set.has(n.id)).map((n) => n.id)
  })

  const allVisibleChecked = computed(() => visible.value.length > 0 && checkedVisibleIds.value.length === visible.value.length)

  const someVisibleChecked = computed(() => checkedVisibleIds.value.length > 0 && !allVisibleChecked.value)

  function toggleCheckAll(): void {
    const ids = visible.value.map((n) => n.id)
    if (!ids.length) return
    if (allVisibleChecked.value) {
      const drop = new Set(ids)
      checked.value = checked.value.filter((id) => !drop.has(id))
    } else {
      const next = new Set(checked.value)
      for (const id of ids) next.add(id)
      checked.value = [...next]
    }
  }

  function toggleChecked(id: string): void {
    checked.value = checked.value.includes(id) ? checked.value.filter((x) => x !== id) : [...checked.value, id]
  }

  function toggleCollapse(path: string): void {
    collapsed.value = collapsed.value.includes(path) ? collapsed.value.filter((p) => p !== path) : [...collapsed.value, path]
  }

  function setView(next: PaneView): void {
    view.value = next
    if (next === 'trash') void loadTrash()
  }

  /* ---------------- 主进程事件 ---------------- */

  function bindEvents(): void {
    window.api.on.noteChanged(({ note }) => {
      upsert(note)
    })
    window.api.on.noteRemoved(({ ids }) => {
      removeIds(ids)
    })
    window.api.on.trashChanged(() => {
      void loadTrash()
    })
    window.api.on.notesReloaded(() => {
      void load()
    })
    window.api.on.searchProgress((p) => {
      if (searching.value) searchProgress.value = p
    })
    window.api.on.organizeProgress((p) => {
      const wasRunning = Boolean(organizeProgress.value?.running)
      organizeProgress.value = p
      if (p.finished && wasRunning) {
        const prefix = p.retryingFailed ? '重试' : '整理'
        if (p.failed) ElMessage.warning(`${prefix}结束：整理 ${p.organized} 条，跳过 ${p.skipped} 条，失败 ${p.failed} 条，可重试失败项`)
        else ElMessage.success(`${prefix}完成：整理 ${p.organized} 条，跳过 ${p.skipped} 条`)
      }
    })
    // 重新打开窗口时恢复正在跑（或刚跑完）的批量整理进度
    void api.notes
      .organizeStatus()
      .then((s) => {
        if (s) organizeProgress.value = s
      })
      .catch(() => {})
  }

  return {
    all,
    trash,
    trashCount,
    loading,
    loadError,
    view,
    selectedId,
    category,
    tag,
    query,
    searchMode,
    searchActive,
    searching,
    searchError,
    searchReason,
    searchNotes,
    searchProgress,
    organizeProgress,
    organizing,
    treeMode,
    batchMode,
    checked,
    collapsed,
    sortBy,
    sorted,
    tree,
    tags,
    allTags,
    pending,
    failed,
    abnormalCount,
    visible,
    selected,
    scopeLabel,
    categoryCount,
    load,
    loadTrash,
    upsert,
    removeIds,
    create,
    update,
    togglePin,
    setSortBy,
    reclassify,
    organizeAll,
    retryFailedOrganize,
    organizeNote,
    cancelOrganize,
    append,
    merge,
    remove,
    bulkUpdate,
    bulkReclassify,
    removeChecked,
    restore,
    restoreAll,
    purge,
    emptyTrash,
    retryAi,
    retryAll,
    runSearch,
    exitSearch,
    select,
    move,
    setCategory,
    setTag,
    toggleTree,
    toggleBatch,
    checkedVisibleIds,
    allVisibleChecked,
    someVisibleChecked,
    toggleCheckAll,
    toggleChecked,
    toggleCollapse,
    setView,
    bindEvents,
  }
})

// dev 下改动 store 时热更新已有实例，避免「模板已更新、旧实例缺新方法」的半更新状态
if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useNotesStore, import.meta.hot))
}
