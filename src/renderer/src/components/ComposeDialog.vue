<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useNotesStore } from '../stores/notes'
import { useUiStore } from '../stores/ui'
import { useVoice } from '../composables/useVoice'
import MarkdownEditor from './MarkdownEditor.vue'
import Icon from './Icon.vue'

const notes = useNotesStore()
const ui = useUiStore()
const voice = useVoice()

const text = ref('')
const localOnly = ref(false)
const saving = ref(false)
const composeMode = ref<'plain' | 'md'>('plain')
const inputEl = ref<HTMLTextAreaElement | null>(null)
const mdEditor = ref<InstanceType<typeof MarkdownEditor> | null>(null)

const open = computed({
  get: () => ui.composing,
  set: (v: boolean) => {
    if (!v) ui.closeCompose()
  },
})

/** 语音未启用时的原因，只在提示行尾部以 · 连接出现（disabled 也要可发现） */
const voiceHint = computed(() => (voice.ready ? '' : '语音未启用'))

const keyHint = computed(() =>
  composeMode.value === 'plain' ? 'Enter 保存 · Ctrl+Enter 换行' : '右侧实时预览 · Ctrl+Enter 保存 · Enter 换行'
)

watch(
  () => ui.composing,
  async (v) => {
    if (!v) return
    await nextTick()
    focusInput()
  }
)

watch(composeMode, async () => {
  if (!ui.composing) return
  await nextTick()
  focusInput()
})

function focusInput(): void {
  if (composeMode.value === 'md') mdEditor.value?.focus()
  else inputEl.value?.focus()
}

async function save(forceLocal = false): Promise<void> {
  const value = text.value.trim()
  if (!value) {
    ElMessage.info('先写点什么')
    focusInput()
    return
  }
  saving.value = true
  const useAi = forceLocal ? false : !localOnly.value
  const note = await notes.create({
    text: value,
    ai: useAi,
    background: useAi,
    source: 'manual',
  })
  saving.value = false
  if (!note) return
  text.value = ''
  ui.closeCompose()
  if (useAi) {
    ElMessage.success('已保存，AI 正在后台归类')
  } else {
    ElMessage.success(`已按本地规则保存到「${note.category}」`)
  }
}

function onKey(e: KeyboardEvent): void {
  // 回车保存、Ctrl+Enter 换行（和 uTools 版一致）；输入法组合选词时不触发保存
  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    if (e.isComposing) return
    e.preventDefault()
    void save()
  }
}

function onMdKey(e: KeyboardEvent): void {
  // Markdown 模式回车要用来换行，改用 Ctrl+Enter 保存
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    void save()
  }
}

async function insertVoice(): Promise<void> {
  const t = await voice.toggle()
  if (!t) return
  text.value = text.value ? `${text.value}${t}` : t
  focusInput()
}
</script>

<template>
  <el-dialog
    v-model="open"
    class="note-dialog compose-dialog"
    modal-class="note-dialog-mask"
    width="min(1120px, 92vw)"
    top="5vh"
    :close-on-click-modal="false"
    append-to-body
    @opened="focusInput"
  >
    <template #header="{ titleId, titleClass }">
      <div class="note-dialog-head">
        <h2 :id="titleId" :class="[titleClass, 'note-dialog-title']">
          <Icon name="square-pen" />
          <span>新建笔记</span>
        </h2>
        <div class="composer-modes" role="group" aria-label="记录方式">
          <button type="button" :class="{ on: composeMode === 'plain' }" @click="composeMode = 'plain'">快速记录</button>
          <button type="button" :class="{ on: composeMode === 'md' }" @click="composeMode = 'md'">Markdown</button>
        </div>
      </div>
    </template>

    <div class="compose-body">
      <textarea
        v-if="composeMode === 'plain'"
        ref="inputEl"
        v-model="text"
        class="compose-input"
        :disabled="saving"
        placeholder="粘贴或输入要记的内容（如：VPN 账号、接口联调结论、报销抬头等）"
        @keydown="onKey"
      />
      <MarkdownEditor
        v-else
        ref="mdEditor"
        v-model="text"
        placeholder="用 Markdown 记笔记：# 标题、**粗体**、- 列表、``` 代码块…（Ctrl+Enter 保存）"
        @keydown="onMdKey"
      />
    </div>

    <template #footer>
      <div class="compose-foot">
        <div class="compose-foot-info">
          <div class="compose-foot-tools">
            <el-button
              :disabled="saving || !voice.ready"
              :title="voice.ready ? '语音口述' : '语音转写未启用'"
              @click="insertVoice"
            >
              <Icon name="mic" />
              <span>{{ voice.recording ? `${voice.seconds}s` : '语音' }}</span>
            </el-button>
            <el-checkbox v-model="localOnly" size="small">只用本地规则（不调 AI）</el-checkbox>
          </div>
          <div class="hint">
            {{ keyHint }} · 先秒存，AI 在后台生成标题 / 分类 / 标签，完成后自动刷新{{ voiceHint ? ` · ${voiceHint}` : '' }}
          </div>
        </div>
        <div class="compose-foot-actions">
          <el-button :disabled="saving" @click="ui.closeCompose()">取消</el-button>
          <el-button :disabled="saving" @click="save(true)">直接存</el-button>
          <el-button type="primary" :loading="saving" @click="save()">
            <Icon name="sparkles" />
            <span>AI 分析并保存</span>
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>
