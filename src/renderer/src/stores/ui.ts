import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useNotesStore } from './notes'

/** 跨组件的小交互信号：新建/编辑弹窗、聚焦搜索框、列表回顶 */
export const useUiStore = defineStore('ui', () => {
  const notes = useNotesStore()
  const editingId = ref<string | null>(null)
  const composing = ref(false)
  const focusSearchAt = ref(0)
  const scrollTopAt = ref(0)
  const showKeys = ref(false)
  /** 导入预览弹窗是否打开 */
  const importing = ref(false)
  /** 标签 / 分类管理弹窗 */
  const taxonomyOpen = ref(false)
  const taxonomyTab = ref<'tag' | 'category'>('tag')

  const editing = computed(() => notes.all.find((n) => n.id === editingId.value) || null)

  function edit(id: string): void {
    editingId.value = id
  }

  function closeEdit(): void {
    editingId.value = null
  }

  function openCompose(): void {
    composing.value = true
  }

  function closeCompose(): void {
    composing.value = false
  }

  function focusSearch(): void {
    focusSearchAt.value++
  }

  function scrollTop(): void {
    scrollTopAt.value++
  }

  function openImport(): void {
    importing.value = true
  }

  function closeImport(): void {
    importing.value = false
  }

  function openTaxonomy(tab: 'tag' | 'category' = 'tag'): void {
    taxonomyTab.value = tab
    taxonomyOpen.value = true
  }

  function closeTaxonomy(): void {
    taxonomyOpen.value = false
  }

  return {
    editingId,
    editing,
    composing,
    focusSearchAt,
    scrollTopAt,
    showKeys,
    importing,
    taxonomyOpen,
    taxonomyTab,
    edit,
    closeEdit,
    openCompose,
    closeCompose,
    focusSearch,
    scrollTop,
    openImport,
    closeImport,
    openTaxonomy,
    closeTaxonomy,
  }
})
