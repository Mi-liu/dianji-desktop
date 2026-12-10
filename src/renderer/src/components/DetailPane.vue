<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { Note } from '@shared/types'
import { useNotesStore } from '../stores/notes'
import { useUiStore } from '../stores/ui'
import { useVoice } from '../composables/useVoice'
import { charCount, fmtDateTime } from '../utils/format'
import NoteBody from './NoteBody.vue'

const props = defineProps<{ note: Note }>()

const notes = useNotesStore()
const ui = useUiStore()
const voice = useVoice()

const appendText = ref('')
const appending = ref(false)
const scrollEl = ref<HTMLElement | null>(null)

const crumbs = computed(() => String(props.note.category || '').split('/').filter(Boolean))
const meta = computed(() => ({
  created: fmtDateTime(props.note.createdAt),
  updated: fmtDateTime(props.note.updatedAt),
  chars: charCount(props.note.text),
  source: props.note.source,
}))

watch(
  () => props.note.id,
  () => {
    appendText.value = ''
    scrollEl.value?.scrollTo({ top: 0 })
  }
)

async function copy(value: string, tip = '已复制'): Promise<void> {
  await window.api.app.copy(value)
  ElMessage.success(tip)
}

async function open(url: string): Promise<void> {
  try {
    await window.api.app.openExternal(url)
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  }
}

async function doReclassify(): Promise<void> {
  await notes.reclassify(props.note.id)
}

async function doDelete(): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定删除《${props.note.title}》？删除后不可恢复。`, '确认删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      confirmButtonClass: 'el-button--danger',
    })
  } catch {
    return
  }
  await notes.remove(props.note.id)
  ElMessage.success('已删除')
}

async function doAppend(): Promise<void> {
  const text = appendText.value.trim()
  if (!text) return
  appending.value = true
  const ok = await notes.append(props.note.id, text)
  appending.value = false
  if (ok) {
    appendText.value = ''
    ElMessage.success('已追加')
  }
}

async function appendVoice(): Promise<void> {
  const text = await voice.toggle()
  if (!text) return
  appendText.value = appendText.value ? `${appendText.value} ${text}` : text
}

function onAppendKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    void doAppend()
  }
}
</script>

<template>
  <section class="right-pane">
    <div class="detail-head">
      <div class="detail-top-bar">
        <div class="breadcrumb">
          <button type="button" @click="notes.setCategory(null)">全部</button>
          <template v-for="(seg, i) in crumbs" :key="seg + i">
            <span class="sep">/</span>
            <button type="button" @click="notes.setCategory(crumbs.slice(0, i + 1).join('/'))">{{ seg }}</button>
          </template>
        </div>
        <div class="detail-actions">
          <el-button size="small" title="编辑笔记（快捷键 E）" @click="ui.edit(note.id)">✏️ 编辑</el-button>
          <el-button size="small" title="重新调用 AI 分析标题、分类与标签" @click="doReclassify">🔄 重新分类</el-button>
          <el-button size="small" title="复制完整原文（快捷键 C）" @click="copy(note.text, '已复制全文')">📋 复制全文</el-button>
          <el-button size="small" type="danger" plain title="删除这条笔记" @click="doDelete">🗑</el-button>
        </div>
      </div>

      <h2 class="detail-title">{{ note.title || '无标题' }}</h2>

      <div class="detail-meta">
        <span>建于 {{ meta.created }}</span>
        <span v-if="meta.updated !== meta.created">· 更新于 {{ meta.updated }}</span>
        <span>· {{ meta.chars }}</span>
        <span v-if="note.source === 'mcp'" class="badge ok">来自 MCP</span>
        <span v-if="note.source === 'quick'" class="badge ok">快速记</span>
        <span v-if="note.aiPending" class="badge warn">归类中</span>
        <span v-if="note.aiError" class="badge err" :title="note.aiError">归类失败</span>
        <el-tag v-for="t in note.tags" :key="t" size="small" effect="plain" round>{{ t }}</el-tag>
      </div>
    </div>

    <div ref="scrollEl" class="detail-scroll">
      <div v-if="note.aiError" class="summary-box" style="background: var(--danger-soft); border-color: rgba(239, 68, 68, 0.24)">
        <b style="color: var(--danger)">归类失败：</b>{{ note.aiError }}
      </div>

      <NoteBody :text="note.text" @copy="(v) => copy(v)" @open="open" />
    </div>

    <div class="append-dock">
      <textarea
        v-model="appendText"
        rows="1"
        placeholder="➕ 在此输入补充内容，回车带时间戳追加到末尾（Shift+Enter 换行）…"
        @keydown="onAppendKey"
      />
      <el-button size="small" :disabled="!voice.ready" :title="voice.ready ? '语音口述追加' : '语音转写未启用'" @click="appendVoice">🎙</el-button>
      <el-button size="small" type="primary" :loading="appending" @click="doAppend">追加记录</el-button>
    </div>
  </section>
</template>
