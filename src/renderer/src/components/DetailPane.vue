<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { Note } from '@shared/types'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import { useVoice } from '../composables/useVoice'
import { charCount, fmtDateTime } from '../utils/format'
import NoteBody from './NoteBody.vue'
import Icon from './Icon.vue'

const props = defineProps<{ note: Note }>()

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()
const voice = useVoice()

const retentionDays = computed(() => {
  const n = Number(settings.data?.trashRetentionDays)
  return Number.isFinite(n) ? n : 30
})
/** 保留天数 > 0 时删除进回收站；0 表示「永不保留」，直接彻底删除 */
const trashEnabled = computed(() => retentionDays.value > 0)

const appendText = ref('')
const appending = ref(false)
const scrollEl = ref<HTMLElement | null>(null)
/** 正在单独整理的笔记 id；只对当前这条显示忙碌态 */
const organizingId = ref<string | null>(null)
const organizing = computed(() => organizingId.value === props.note.id)
const organizeDisabled = computed(
  () => Boolean(organizingId.value) || Boolean(notes.organizeProgress?.running) || Boolean(props.note.aiPending),
)
const organizeTitle = computed(() => {
  if (props.note.aiPending) return '归类完成后才能整理正文'
  if (organizing.value) return '正在用 AI 整理正文…'
  if (notes.organizeProgress?.running) return '批量整理正在进行中，稍后再单独整理'
  return 'AI 整理正文（直接覆盖当前内容，不保留原文）'
})

const crumbs = computed(() => String(props.note.category || '').split('/').filter(Boolean))
/** ≥6 级折叠成「全部 / … / 末两级」，避免撑破 28px 的顶部条 */
const folded = computed(() => crumbs.value.length >= 6)
const crumbHead = computed(() => crumbs.value.slice(0, Math.max(0, crumbs.value.length - 2)))
const crumbTail = computed(() => (folded.value ? crumbs.value.slice(-2) : crumbs.value))
const crumbTailOffset = computed(() => (folded.value ? crumbs.value.length - 2 : 0))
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

async function doOrganize(): Promise<void> {
  const id = props.note.id
  if (organizeDisabled.value) return
  try {
    await ElMessageBox.confirm(
      '将调用 AI 把这条笔记的正文整理成更易读的 Markdown。整理结果会直接覆盖当前正文，不保留原始笔记；标题、分类和标签不变。',
      'AI 整理正文',
      { type: 'info', confirmButtonText: '开始整理', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  organizingId.value = id
  try {
    await notes.organizeNote(id)
  } finally {
    if (organizingId.value === id) organizingId.value = null
  }
}

async function doTogglePin(): Promise<void> {
  await notes.togglePin(props.note.id)
}

async function doDelete(): Promise<void> {
  try {
    if (trashEnabled.value) {
      await ElMessageBox.confirm(
        `确定将《${props.note.title}》移入回收站？${retentionDays.value} 天内可随时还原。`,
        '移入回收站',
        { type: 'warning', confirmButtonText: '移入回收站', cancelButtonText: '取消' }
      )
    } else {
      await ElMessageBox.confirm(
        `确定删除《${props.note.title}》？当前设置为「永不保留」，删除后不可恢复。`,
        '确认删除',
        {
          type: 'warning',
          confirmButtonText: '删除',
          cancelButtonText: '取消',
          confirmButtonClass: 'el-button--danger',
        }
      )
    }
  } catch {
    return
  }
  await notes.remove(props.note.id)
  ElMessage.success(trashEnabled.value ? '已移入回收站' : '已删除')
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
        <div class="breadcrumb" :title="crumbs.join(' / ')">
          <button type="button" aria-label="切换到全部笔记" @click="notes.setCategory(null)">全部</button>
          <template v-if="folded">
            <span class="sep">/</span>
            <button
              type="button"
              :title="crumbHead.join(' / ')"
              aria-label="切换到上层分类"
              @click="notes.setCategory(crumbHead.join('/'))"
            >
              …
            </button>
          </template>
          <template v-for="(seg, i) in crumbTail" :key="seg + i">
            <span class="sep">/</span>
            <button
              type="button"
              :class="{ cur: crumbTailOffset + i === crumbs.length - 1 }"
              :aria-label="`切换到分类 ${seg}`"
              @click="notes.setCategory(crumbs.slice(0, crumbTailOffset + i + 1).join('/'))"
            >
              {{ seg }}
            </button>
          </template>
        </div>
        <div class="detail-actions">
          <button
            type="button"
            class="icon-btn"
            :class="{ on: note.pinned }"
            :title="note.pinned ? '取消置顶' : '置顶这条笔记'"
            :aria-label="note.pinned ? '取消置顶' : '置顶'"
            :aria-pressed="Boolean(note.pinned)"
            @click="doTogglePin"
          >
            <Icon name="pin" />
          </button>
          <button type="button" class="icon-btn" title="编辑笔记（快捷键 E）" aria-label="编辑笔记" @click="ui.edit(note.id)">
            <Icon name="square-pen" />
          </button>
          <button
            type="button"
            class="icon-btn"
            title="重新调用 AI 分析标题、分类与标签"
            aria-label="重新分类"
            @click="doReclassify"
          >
            <Icon name="refresh-cw" />
          </button>
          <button
            type="button"
            class="icon-btn"
            :class="{ on: organizing }"
            :disabled="organizeDisabled"
            :title="organizeTitle"
            :aria-label="organizing ? '正在用 AI 整理正文' : 'AI 整理正文'"
            :aria-busy="organizing"
            @click="doOrganize"
          >
            <Icon name="sparkles" />
          </button>
          <button
            type="button"
            class="icon-btn"
            title="复制完整正文（快捷键 C）"
            aria-label="复制全文"
            @click="copy(note.text, '已复制全文')"
          >
            <Icon name="copy" />
          </button>
          <button
            type="button"
            class="icon-btn danger"
            title="删除这条笔记"
            aria-label="删除笔记"
            @click="doDelete"
          >
            <Icon name="trash" />
          </button>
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
        <span v-for="t in note.tags" :key="t" class="tagText">#{{ t }}</span>
      </div>
    </div>

    <div ref="scrollEl" class="detail-scroll">
      <div v-if="note.aiError" class="summary-box err">
        <b>归类失败：</b>{{ note.aiError }}
      </div>

      <NoteBody :text="note.text" @copy="(v) => copy(v)" @open="open" />
    </div>

    <div class="append-dock">
      <textarea
        v-model="appendText"
        rows="1"
        placeholder="在此输入补充内容，回车带时间戳追加到末尾（Shift+Enter 换行）…"
        @keydown="onAppendKey"
      />
      <button
        type="button"
        class="icon-btn voice-btn"
        :disabled="!voice.ready"
        :title="voice.ready ? '语音口述追加' : '语音转写未启用'"
        aria-label="语音追加"
        @click="appendVoice"
      >
        <Icon name="mic" />
      </button>
      <el-button type="primary" :loading="appending" @click="doAppend">追加记录</el-button>
    </div>
  </section>
</template>
