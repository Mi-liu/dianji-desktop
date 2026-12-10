import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useNotesStore } from './notes'

/** 跨组件的小交互信号：编辑弹窗、聚焦搜索框、列表回顶 */
export const useUiStore = defineStore('ui', () => {
  const notes = useNotesStore()
  const editingId = ref<string | null>(null)
  const focusSearchAt = ref(0)
  const scrollTopAt = ref(0)
  const showKeys = ref(false)

  const editing = computed(() => notes.all.find((n) => n.id === editingId.value) || null)

  function edit(id: string): void {
    editingId.value = id
  }

  function closeEdit(): void {
    editingId.value = null
  }

  function focusSearch(): void {
    focusSearchAt.value++
  }

  function scrollTop(): void {
    scrollTopAt.value++
  }

  return { editingId, editing, focusSearchAt, scrollTopAt, showKeys, edit, closeEdit, focusSearch, scrollTop }
})
