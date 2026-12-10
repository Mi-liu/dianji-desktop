<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useNotesStore } from './stores/notes'
import { useSettingsStore } from './stores/settings'
import { useUiStore } from './stores/ui'
import SidebarNav from './components/SidebarNav.vue'
import NoteList from './components/NoteList.vue'
import DetailPane from './components/DetailPane.vue'
import ComposePane from './components/ComposePane.vue'
import StatusPane from './components/StatusPane.vue'
import SettingsPane from './components/SettingsPane.vue'
import EditDialog from './components/EditDialog.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()

onMounted(async () => {
  await settings.init()
  await notes.load()
  notes.bindEvents()

  window.api.on.navigate(({ view, noteId }) => {
    if (noteId) notes.select(noteId)
    else if (view === 'status' || view === 'settings' || view === 'compose') notes.setView(view)
  })
  window.api.on.toast(({ type, message }) => {
    ElMessage({ type: (type as 'success' | 'warning' | 'error' | 'info') || 'info', message })
  })

  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
}

async function copySelected(): Promise<void> {
  if (!notes.selected) return
  await window.api.app.copy(notes.selected.text)
  ElMessage.success('已复制全文')
}

function onKeydown(e: KeyboardEvent): void {
  // Esc 逐层关闭：键盘说明 → 编辑弹窗 → 搜索结果 → 批量模式
  if (e.key === 'Escape') {
    if (ui.showKeys) {
      ui.showKeys = false
      return
    }
    if (ui.editingId) {
      ui.closeEdit()
      return
    }
    if (notes.searchActive) {
      notes.exitSearch()
      return
    }
    if (notes.batchMode) notes.toggleBatch()
    return
  }

  if (e.ctrlKey || e.metaKey) {
    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault()
      notes.setView('compose')
      return
    }
    if (e.key === 'Home') {
      e.preventDefault()
      ui.scrollTop()
      return
    }
    const map: Record<string, () => void> = {
      '1': () => notes.setView('compose'),
      '2': () => ui.focusSearch(),
      '3': () => {
        notes.setCategory(null)
        notes.setTag(null)
        notes.exitSearch()
      },
      '4': () => notes.setView('status'),
      '5': () => notes.setView('settings'),
    }
    if (map[e.key]) {
      e.preventDefault()
      map[e.key]()
    }
    return
  }

  // 正在输入时不抢键
  if (isTyping(e.target)) return

  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      notes.move(1)
      break
    case 'ArrowUp':
      e.preventDefault()
      notes.move(-1)
      break
    case 'Enter':
      if (!notes.selected) break
      e.preventDefault()
      notes.setView(notes.view === 'detail' ? 'compose' : 'detail')
      break
    case '/':
      e.preventDefault()
      ui.focusSearch()
      break
    case 'c':
    case 'C':
      void copySelected()
      break
    case 'e':
    case 'E':
      if (notes.selected) ui.edit(notes.selected.id)
      break
    default:
      break
  }
}
</script>

<template>
  <div class="workspace">
    <SidebarNav />
    <NoteList />
    <main class="col-right">
      <DetailPane v-if="notes.view === 'detail' && notes.selected" :key="notes.selected.id" :note="notes.selected" />
      <div v-else-if="notes.view === 'detail'" class="right-pane">
        <div class="empty"><span class="big">📄</span>在中间列表里选一条笔记开始阅读</div>
      </div>
      <ComposePane v-show="notes.view === 'compose'" />
      <StatusPane v-if="notes.view === 'status'" />
      <SettingsPane v-if="notes.view === 'settings'" />
    </main>
  </div>

  <EditDialog />
</template>
