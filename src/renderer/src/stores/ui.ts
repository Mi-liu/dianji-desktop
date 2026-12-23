import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useNotesStore } from './notes'

export interface OnboardingState {
  /** 是否成功完成过一次「测试连接」 */
  tested: boolean
  /** 用户是否跳过了引导 */
  dismissed: boolean
}

const ONBOARDING_KEY = 'dianji.onboarding.v1'

function loadOnboarding(): OnboardingState {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY)
    if (raw) {
      const obj = JSON.parse(raw) as Partial<OnboardingState>
      return { tested: Boolean(obj?.tested), dismissed: Boolean(obj?.dismissed) }
    }
  } catch {
    /* localStorage 不可用或内容损坏时重新开始 */
  }
  return { tested: false, dismissed: false }
}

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
  /** 批量编辑弹窗 */
  const bulkDialogOpen = ref(false)
  /** 首次使用引导的持久化状态（本地保存，不上传） */
  const onboarding = ref<OnboardingState>(loadOnboarding())

  function persistOnboarding(): void {
    try {
      localStorage.setItem(ONBOARDING_KEY, JSON.stringify(onboarding.value))
    } catch {
      /* ignore */
    }
  }

  /** 设置页 / 引导卡片里「测试连接」成功时调用 */
  function markConnectionTested(): void {
    if (onboarding.value.tested) return
    onboarding.value = { ...onboarding.value, tested: true }
    persistOnboarding()
  }

  function dismissOnboarding(): void {
    if (onboarding.value.dismissed) return
    onboarding.value = { ...onboarding.value, dismissed: true }
    persistOnboarding()
  }

  // 编辑弹窗需要正文全文：只有当前选中且全文已加载的笔记才能打开编辑
  const editing = computed(() => {
    const n = notes.selected
    return n && n.id === editingId.value ? n : null
  })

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

  function openBulkDialog(): void {
    bulkDialogOpen.value = true
  }

  function closeBulkDialog(): void {
    bulkDialogOpen.value = false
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
    bulkDialogOpen,
    onboarding,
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
    openBulkDialog,
    closeBulkDialog,
    markConnectionTested,
    dismissOnboarding,
  }
})
