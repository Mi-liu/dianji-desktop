<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import CategoryTree from './CategoryTree.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()

const total = computed(() => notes.all.length)
const aiLabel = computed(() => {
  if (!settings.data) return 'AI 状态'
  return settings.aiReady ? `${settings.data.model || 'AI'} · 已就绪` : 'AI 未配置'
})

function pickCategory(path: string): void {
  notes.setCategory(path)
  notes.setView('compose')
}

function allNotes(): void {
  notes.setCategory(null)
  notes.setTag(null)
  notes.exitSearch()
}

function openStatus(): void {
  notes.setView('status')
}

function openSettings(): void {
  notes.setView('settings')
}

async function exportAll(): Promise<void> {
  try {
    const r = await window.api.exporter.markdown()
    if (r.canceled) return
    if (r.ok) {
      await ElMessageBox.alert(`已导出 ${r.count} 条到：\n${r.dir}`, '导出完成', { confirmButtonText: '好' })
    } else {
      ElMessage.error(r.error || '导出失败')
    }
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  }
}
</script>

<template>
  <aside class="col-left">
    <button type="button" class="new-note-btn" @click="notes.setView('compose')">
      <span>✍️ 新建速记</span>
      <span class="kbd">Ctrl+N</span>
    </button>

    <div class="left-scroll">
      <div class="nav-section">
        <button type="button" class="sys-nav-item" :class="{ active: !notes.category && !notes.tag && notes.view !== 'status' }" @click="allNotes">
          <span class="nm">📁 全部笔记</span>
          <span class="n">{{ total }}</span>
        </button>
        <button type="button" class="sys-nav-item" :class="{ active: notes.view === 'status' }" @click="openStatus">
          <span class="nm">⏳ 待归类 / 异常</span>
          <span class="n">{{ notes.abnormalCount }}</span>
        </button>
      </div>

      <div class="nav-section">
        <div class="nav-group-head"><span>分类目录</span></div>
        <CategoryTree
          v-if="notes.tree.length"
          :nodes="notes.tree"
          :active="notes.category"
          :collapsed="notes.collapsed"
          @pick="pickCategory"
          @toggle="notes.toggleCollapse"
        />
        <div v-else class="hint" style="padding: 4px 9px">
          {{ notes.loadError ? '读取笔记失败，看中栏提示' : '还没有分类，先记一条试试' }}
        </div>
      </div>
    </div>

    <div class="left-foot">
      <button type="button" class="ai-status-dot" title="打开设置（Ctrl+5）" @click="openSettings">
        <span class="dot" :class="settings.aiReady ? 'ok' : 'off'" />
        <span class="ai-label" :title="settings.data?.baseUrl || ''">{{ aiLabel }}</span>
        <span class="gear">⚙</span>
      </button>
      <button type="button" class="foot-btn" title="按分类导出全部笔记为 Markdown" @click="exportAll">📤 导出全部</button>
    </div>
  </aside>
</template>
