import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import type { Note, NoteDraft, NotePatch } from '@shared/types'
import { api } from '../api'
import { buildTree, inCategory } from '../utils/tree'
import { useSettingsStore } from './settings'

export type PaneView = 'detail' | 'compose' | 'status' | 'settings'

export const useNotesStore = defineStore('notes', () => {
  const settings = useSettingsStore()

  const all = ref<Note[]>([])
  const loading = ref(false)
  const loadError = ref('')
  const view = ref<PaneView>('compose')
  const selectedId = ref<string | null>(null)

  const category = ref<string | null>(null)
  const tag = ref<string | null>(null)

  const query = ref('')
  const searchMode = ref<'ai' | 'local'>('ai')
  const searchActive = ref(false)
  const searching = ref(false)
  const searchError = ref('')
  const searchReason = ref('')
  const searchNotes = ref<Note[]>([])
  const searchProgress = ref<{ done: number; total: number } | null>(null)

  const treeMode = ref(false)
  const batchMode = ref(false)
  const checked = ref<string[]>([])
  const collapsed = ref<string[]>([])

  /* ---------------- 派生数据 ---------------- */

  const sorted = computed(() => [...all.value].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)))

  const tree = computed(() => buildTree(all.value, settings.categories))

  const tags = computed(() => {
    const counts = new Map<string, number>()
    for (const n of all.value) for (const t of n.tags || []) counts.set(t, (counts.get(t) || 0) + 1)
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'))
      .slice(0, 24)
  })

  const pending = computed(() => sorted.value.filter((n) => n.aiPending === true))
  const failed = computed(() => sorted.value.filter((n) => !n.aiPending && !!n.aiError))
  const abnormalCount = computed(() => pending.value.length + failed.value.length)

  const visible = computed<Note[]>(() => {
    if (searchActive.value) return searchNotes.value
    let list = sorted.value
    if (category.value) list = list.filter((n) => inCategory(n, category.value as string))
    if (tag.value) list = list.filter((n) => (n.tags || []).includes(tag.value as string))
    return list
  })

  const selected = computed<Note | null>(() => all.value.find((n) => n.id === selectedId.value) || null)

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
      all.value = await api.notes.all()
    } catch (e) {
      // 读取失败以前是静默吞掉的，界面表现为「0 条 + 分类空」，很像数据丢了
      loadError.value = String((e as Error)?.message || e)
      ElMessage.error(`读取笔记失败：${loadError.value}`)
    } finally {
      loading.value = false
    }
  }

  function upsert(note: Note): void {
    const i = all.value.findIndex((n) => n.id === note.id)
    if (i >= 0) all.value[i] = note
    else all.value.push(note)
    // 搜索结果里也同步这条（归类完成后分数/摘要会变）
    const si = searchNotes.value.findIndex((n) => n.id === note.id)
    if (si >= 0) searchNotes.value[si] = { ...note, score: searchNotes.value[si].score }
  }

  function removeIds(ids: string[]): void {
    const set = new Set(ids)
    all.value = all.value.filter((n) => !set.has(n.id))
    searchNotes.value = searchNotes.value.filter((n) => !set.has(n.id))
    checked.value = checked.value.filter((id) => !set.has(id))
    if (selectedId.value && set.has(selectedId.value)) {
      selectedId.value = null
      if (view.value === 'detail') view.value = 'compose'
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

  async function removeChecked(): Promise<number> {
    const ids = [...checked.value]
    if (!ids.length) return 0
    const r = await api.notes.removeMany(ids)
    removeIds(r.removed)
    checked.value = []
    batchMode.value = false
    return r.removed.length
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

  async function runSearch(mode: 'ai' | 'local' = searchMode.value): Promise<void> {
    const q = query.value.trim()
    if (!q) {
      ElMessage.info('输入关键词或一句话')
      return
    }
    searchMode.value = mode
    searchActive.value = true
    searching.value = true
    searchError.value = ''
    searchReason.value = ''
    searchProgress.value = null
    searchNotes.value = []
    try {
      const r = mode === 'ai' ? await api.search.ai(q, 20) : await api.search.local(q, 20)
      searchNotes.value = r.notes
      searchReason.value = r.reason || ''
      if (!r.notes.length) searchError.value = mode === 'ai' ? 'AI 没挑出相关的笔记，换个说法或点「字面」试试' : '没有字面匹配的笔记'
    } catch (e) {
      searchError.value = String((e as Error)?.message || e)
    } finally {
      searching.value = false
      searchProgress.value = null
    }
  }

  function exitSearch(): void {
    searchActive.value = false
    searchError.value = ''
    searchReason.value = ''
    searchNotes.value = []
    searching.value = false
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
    view.value = view.value === 'settings' || view.value === 'status' ? 'compose' : view.value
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

  function toggleChecked(id: string): void {
    checked.value = checked.value.includes(id) ? checked.value.filter((x) => x !== id) : [...checked.value, id]
  }

  function toggleCollapse(path: string): void {
    collapsed.value = collapsed.value.includes(path) ? collapsed.value.filter((p) => p !== path) : [...collapsed.value, path]
  }

  function setView(next: PaneView): void {
    view.value = next
  }

  /* ---------------- 主进程事件 ---------------- */

  function bindEvents(): void {
    window.api.on.noteChanged(({ note }) => {
      upsert(note)
    })
    window.api.on.noteRemoved(({ ids }) => {
      removeIds(ids)
    })
    window.api.on.notesReloaded(() => {
      void load()
    })
    window.api.on.searchProgress((p) => {
      searchProgress.value = p
    })
  }

  return {
    all,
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
    treeMode,
    batchMode,
    checked,
    collapsed,
    sorted,
    tree,
    tags,
    pending,
    failed,
    abnormalCount,
    visible,
    selected,
    scopeLabel,
    categoryCount,
    load,
    upsert,
    removeIds,
    create,
    update,
    reclassify,
    append,
    merge,
    remove,
    removeChecked,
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
    toggleChecked,
    toggleCollapse,
    setView,
    bindEvents,
  }
})
