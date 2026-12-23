<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useNotesStore } from './stores/notes'
import { useSettingsStore } from './stores/settings'
import { useUiStore } from './stores/ui'
import { usePaneLayout } from './composables/usePaneLayout'
import { LIST_MIN, SIDEBAR_MAX, SIDEBAR_MIN } from './utils/paneLayout'
import SidebarNav from './components/SidebarNav.vue'
import NoteList from './components/NoteList.vue'
import DetailPane from './components/DetailPane.vue'
import ComposeDialog from './components/ComposeDialog.vue'
import StatusPane from './components/StatusPane.vue'
import SettingsPane from './components/SettingsPane.vue'
import TrashPane from './components/TrashPane.vue'
import EditDialog from './components/EditDialog.vue'
import ImportDialog from './components/ImportDialog.vue'
import TaxonomyDialog from './components/TaxonomyDialog.vue'
import BulkEditDialog from './components/BulkEditDialog.vue'
import MainFooter from './components/MainFooter.vue'
import Icon from './components/Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()
const {
  sidebarWidth,
  listWidth,
  maxList,
  dragging,
  startDrag,
  onResizerKeydown,
  resetPane,
} = usePaneLayout()

onMounted(async () => {
  await settings.init()
  await notes.load()
  notes.bindEvents()

  window.api.on.navigate(({ view, noteId }) => {
    if (noteId) notes.select(noteId)
    else if (view === 'compose') ui.openCompose()
    else if (view === 'status' || view === 'settings') notes.setView(view)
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
  // Esc 逐层关闭：键盘说明 → 新建/编辑弹窗 → 搜索结果 → 批量模式
  if (e.key === 'Escape') {
    // 批量编辑弹窗由 el-dialog 自己处理 Esc（进行中时禁止关闭），这里只拦住其它全局快捷键
    if (ui.bulkDialogOpen) return
    if (ui.taxonomyOpen) {
      ui.closeTaxonomy()
      return
    }
    if (ui.importing) {
      ui.closeImport()
      return
    }
    if (ui.showKeys) {
      ui.showKeys = false
      return
    }
    if (ui.composing) {
      ui.closeCompose()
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

  // 弹窗 / 键盘说明层内：除 Esc 外全部短路，避免误触 E/C/Enter
  if (ui.composing || ui.editingId || ui.showKeys || ui.importing || ui.taxonomyOpen || ui.bulkDialogOpen) return

  if (e.ctrlKey || e.metaKey) {
    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault()
      ui.openCompose()
      return
    }
    if (e.key === 'Home') {
      e.preventDefault()
      ui.scrollTop()
      return
    }
    const map: Record<string, () => void> = {
      '1': () => ui.openCompose(),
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

  // / 直达搜索：任何非输入场景都保留
  if (e.key === '/') {
    e.preventDefault()
    ui.focusSearch()
    return
  }

  // 表单页 / 状态页 / 回收站不接管 ↑↓ Enter E C
  if (notes.view === 'settings' || notes.view === 'status' || notes.view === 'trash') return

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
      notes.select(notes.selected.id)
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
  <div
    class="workspace"
    :style="{ '--sidebar-w': `${sidebarWidth}px`, '--list-w': `${listWidth}px` }"
  >
    <SidebarNav />
    <div
      class="pane-resizer pane-resizer-sidebar"
      :class="{ dragging: dragging === 'sidebar' }"
      role="separator"
      aria-orientation="vertical"
      aria-label="调整侧边栏宽度"
      :aria-valuenow="sidebarWidth"
      :aria-valuemin="SIDEBAR_MIN"
      :aria-valuemax="SIDEBAR_MAX"
      tabindex="0"
      title="拖动调整侧边栏宽度，双击恢复默认"
      @pointerdown="startDrag('sidebar', $event)"
      @keydown="onResizerKeydown('sidebar', $event)"
      @dblclick="resetPane('sidebar')"
    />
    <div class="main-surface">
      <NoteList />
      <div
        class="pane-resizer pane-resizer-list"
        :class="{ dragging: dragging === 'list' }"
        role="separator"
        aria-orientation="vertical"
        aria-label="调整笔记列表宽度"
        :aria-valuenow="listWidth"
        :aria-valuemin="LIST_MIN"
        :aria-valuemax="maxList"
        tabindex="0"
        title="拖动调整笔记列表宽度，双击恢复默认"
        @pointerdown="startDrag('list', $event)"
        @keydown="onResizerKeydown('list', $event)"
        @dblclick="resetPane('list')"
      />
      <main class="col-right">
        <DetailPane v-if="notes.view === 'detail' && notes.selected" :key="notes.selected.id" :note="notes.selected" />
        <div v-else-if="notes.view === 'detail' && notes.selectedId" class="right-pane">
          <div class="right-empty">
            <div class="d">正在读取笔记…</div>
          </div>
        </div>
        <div v-else-if="notes.view === 'detail'" class="right-pane">
          <div class="right-empty">
            <span class="ic"><Icon name="file-text" :size="20" /></span>
            <div class="t">还没有打开笔记</div>
            <div class="d">在中间列表里选一条开始阅读，或新建一条开始记录</div>
            <el-button type="primary" class="right-empty-btn" @click="ui.openCompose()">
              <Icon name="square-pen" />
              <span>新建笔记</span>
            </el-button>
          </div>
        </div>
        <StatusPane v-if="notes.view === 'status'" />
        <SettingsPane v-if="notes.view === 'settings'" />
        <TrashPane v-if="notes.view === 'trash'" />
      </main>
    </div>
    <MainFooter />
  </div>

  <ComposeDialog />
  <EditDialog />
  <ImportDialog />
  <TaxonomyDialog />
  <BulkEditDialog />
</template>
