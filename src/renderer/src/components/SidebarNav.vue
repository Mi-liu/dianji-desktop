<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import CategoryTree from './CategoryTree.vue'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()

const total = computed(() => notes.all.length)
/** 保留天数设为 0（永不保留）时删除不进回收站，隐藏侧栏入口 */
const trashEnabled = computed(() => {
  const n = Number(settings.data?.trashRetentionDays)
  return !Number.isFinite(n) || n > 0
})
const aiLabel = computed(() => {
  if (!settings.data) return 'AI 状态'
  return settings.aiReady ? `${settings.data.model || 'AI'} · 已就绪` : 'AI 未配置'
})

function pickCategory(path: string): void {
  notes.setCategory(path)
  // 选中分类后直接把该分类下的笔记内容显示到右栏，不必再点中栏卡片
  const list = notes.visible
  if (!list.length) {
    notes.selectedId = null
    notes.setView('detail')
    return
  }
  // 当前选中的笔记仍属于该分类就保留，否则自动打开第一条
  if (list.some((n) => n.id === notes.selectedId)) {
    notes.setView('detail')
  } else {
    notes.select(list[0].id)
  }
}

function pickTag(name: string): void {
  notes.setTag(name)
  const list = notes.visible
  if (!list.length) {
    notes.selectedId = null
    notes.setView('detail')
    return
  }
  if (list.some((n) => n.id === notes.selectedId)) {
    notes.setView('detail')
  } else {
    notes.select(list[0].id)
  }
}

function allNotes(): void {
  notes.setCategory(null)
  notes.setTag(null)
  notes.exitSearch()
}

function openStatus(): void {
  notes.setView('status')
}

function openTrash(): void {
  notes.setView('trash')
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
    <button type="button" class="new-note-btn" aria-label="新建笔记（Ctrl+N）" @click="ui.openCompose()">
      <Icon name="square-pen" />
      <span>新建笔记</span>
      <kbd>Ctrl+N</kbd>
    </button>

    <div class="left-scroll">
      <div class="nav-section">
        <button
          type="button"
          class="sys-nav-item"
          :class="{ active: !notes.category && !notes.tag && notes.view !== 'status' && notes.view !== 'trash' }"
          @click="allNotes"
        >
          <Icon name="files" />
          <span class="nm">全部笔记</span>
          <span class="n">{{ total }}</span>
        </button>
        <button type="button" class="sys-nav-item" :class="{ active: notes.view === 'status' }" @click="openStatus">
          <Icon name="clock" />
          <span class="nm">待归类 / 异常</span>
          <span class="n">{{ notes.abnormalCount }}</span>
        </button>
        <button v-if="trashEnabled" type="button" class="sys-nav-item" :class="{ active: notes.view === 'trash' }" @click="openTrash">
          <Icon name="trash" />
          <span class="nm">回收站</span>
          <span class="n">{{ notes.trashCount }}</span>
        </button>
      </div>

      <div class="nav-section">
        <div class="nav-group-head">
          <span>分类目录</span>
          <button type="button" class="nav-manage" title="重命名 / 删除分类" @click="ui.openTaxonomy('category')">管理</button>
        </div>
        <CategoryTree
          v-if="notes.tree.length"
          :nodes="notes.tree"
          :active="notes.category"
          :collapsed="notes.collapsed"
          @pick="pickCategory"
          @toggle="notes.toggleCollapse"
        />
        <div v-else class="hint" style="padding: 4px 10px">
          {{ notes.loadError ? '读取笔记失败，看中栏提示' : '还没有分类，先记一条试试' }}
        </div>
      </div>

      <div class="nav-section">
        <div class="nav-group-head">
          <span>标签</span>
          <button type="button" class="nav-manage" title="重命名 / 合并 / 删除标签" @click="ui.openTaxonomy('tag')">管理</button>
        </div>
        <div v-if="notes.tags.length" class="tag-cloud">
          <button
            v-for="t in notes.tags"
            :key="t.name"
            type="button"
            class="tag-pill"
            :class="{ active: notes.tag === t.name }"
            :title="`#${t.name} · ${t.count} 条`"
            @click="pickTag(t.name)"
          >
            <span>#{{ t.name }}</span>
            <span class="n">{{ t.count }}</span>
          </button>
        </div>
        <div v-else class="hint" style="padding: 4px 10px">还没有标签</div>
      </div>
    </div>

    <div class="left-foot">
      <button
        type="button"
        class="ai-status-dot"
        title="打开设置（Ctrl+5）"
        :aria-label="settings.aiReady ? '打开设置，AI 已就绪' : '打开设置，AI 未配置'"
        @click="openSettings"
      >
        <span class="dot" :class="settings.aiReady ? 'ok' : 'off'" />
        <span class="ai-label" :title="settings.data?.baseUrl || ''">{{ aiLabel }}</span>
        <Icon name="settings" />
      </button>
      <div class="foot-btn-row">
        <button type="button" class="foot-btn" title="导入本应用导出的 Markdown 文件夹" aria-label="导入笔记" @click="ui.openImport()">
          <Icon name="upload" />
          <span>导入</span>
        </button>
        <button type="button" class="foot-btn" title="按分类导出全部笔记为 Markdown" aria-label="导出全部笔记" @click="exportAll">
          <Icon name="download" />
          <span>导出全部</span>
        </button>
      </div>
    </div>
  </aside>
</template>
