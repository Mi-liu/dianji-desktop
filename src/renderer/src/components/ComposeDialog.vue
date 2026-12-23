<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { MdPreview } from 'md-editor-v3'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import { useVoice } from '../composables/useVoice'
import { api } from '../api'
import MarkdownEditor from './MarkdownEditor.vue'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()
const voice = useVoice()

const text = ref('')
const localOnly = ref(false)
/** 保存时是否让 AI 顺带把正文整理成 Markdown（可先在预览里确认再应用） */
const organizeBody = ref(true)
const saving = ref(false)
const composeMode = ref<'plain' | 'md'>('plain')
const inputEl = ref<HTMLTextAreaElement | null>(null)
const mdEditor = ref<InstanceType<typeof MarkdownEditor> | null>(null)

/* ---------- AI 整理预览（流式输出） ---------- */
const organizing = ref(false)
const previewOpen = ref(false)
/** 正在流式生成中：预览实时追加文本，可点「停止生成」取消 */
const previewStreaming = ref(false)
const previewFrom = ref('')
const previewTo = ref('')
/** 用户点了「应用整理结果」时的原文与结果；保存时据此原文留底并避免重复整理 */
const appliedFrom = ref('')
const appliedTo = ref('')
/** 每次发起 AI 整理自增；关闭弹窗时作废，避免旧请求返回后弹出预览 */
let organizeToken = 0
/** 当前流式请求 id（用于匹配 aiStream 事件与取消） */
let organizeId = ''
let streamUnsub: (() => void) | null = null

const open = computed({
  get: () => ui.composing,
  set: (v: boolean) => {
    if (!v) ui.closeCompose()
  },
})

const mdTheme = computed(() => (settings.dark ? 'dark' : 'light'))

/** 语音未启用时的原因，只在提示行尾部以 · 连接出现（disabled 也要可发现） */
const voiceHint = computed(() => (voice.ready ? '' : '语音未启用'))

const keyHint = computed(() =>
  composeMode.value === 'plain' ? 'Enter 保存 · Ctrl+Enter 换行' : '右侧实时预览 · Ctrl+Enter 保存 · Enter 换行',
)

const aiHint = computed(() => {
  if (localOnly.value) return '只用本地规则生成标题 / 分类 / 标签'
  if (organizeBody.value) return '先秒存，AI 在后台生成标题 / 分类 / 标签并整理正文（原文留底）'
  return '先秒存，AI 在后台生成标题 / 分类 / 标签，完成后自动刷新'
})

watch(
  () => ui.composing,
  async (v) => {
    // 无论打开还是关闭都从干净状态开始：关闭（取消 / × / Esc）即丢弃未保存的草稿，
    // 重新打开时是空白输入框，不残留上一次录入的内容或 AI 整理预览。
    appliedFrom.value = ''
    appliedTo.value = ''
    previewOpen.value = false
    cancelStream()
    organizeToken++
    organizing.value = false
    previewStreaming.value = false
    if (!v) {
      text.value = ''
      return
    }
    await nextTick()
    focusInput()
  },
)

/** 取消当前正在跑的流式整理（主进程会中断请求） */
function cancelStream(): void {
  if (organizeId) {
    void api.ai.cancelOrganizeStream(organizeId).catch(() => {})
    organizeId = ''
  }
  previewStreaming.value = false
}

onMounted(() => {
  streamUnsub = api.on.aiStream((p) => {
    if (!organizeId || p.id !== organizeId) return
    if (p.kind === 'delta' && p.delta) previewTo.value += p.delta
  })
})

onBeforeUnmount(() => {
  streamUnsub?.()
  if (organizeId) void api.ai.cancelOrganizeStream(organizeId).catch(() => {})
})

// 预览弹窗被关闭（× / Esc / 放弃）时，取消还没生成完的流
watch(previewOpen, (open) => {
  if (!open && previewStreaming.value) {
    cancelStream()
    organizing.value = false
  }
})

watch(composeMode, async () => {
  if (!ui.composing) return
  await nextTick()
  focusInput()
})

function focusInput(): void {
  if (composeMode.value === 'md') mdEditor.value?.focus()
  else inputEl.value?.focus()
}

async function runOrganize(): Promise<void> {
  const value = text.value.trim()
  if (!value) {
    ElMessage.info('先写点什么')
    focusInput()
    return
  }
  // 上一次还没生成完：先取消掉，再开新的一路
  cancelStream()
  const token = ++organizeToken
  const id = `org-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  organizeId = id
  organizing.value = true
  previewStreaming.value = true
  previewFrom.value = value
  previewTo.value = ''
  previewOpen.value = true
  try {
    const res = await api.ai.organizeStream({ id, text: value })
    // 整理期间弹窗被关闭 / 被新请求取代：结果直接丢弃
    if (token !== organizeToken || !ui.composing) return
    previewTo.value = res.text
    previewStreaming.value = false
    if (!res.changed) {
      previewOpen.value = false
      ElMessage.success('内容已经很清晰，无需整理')
    }
  } catch (e) {
    if (token !== organizeToken) return
    const msg = String((e as Error)?.message || e)
    previewStreaming.value = false
    previewOpen.value = false
    if (msg !== '已取消') ElMessage.error(msg)
  } finally {
    if (token === organizeToken) {
      organizing.value = false
      previewStreaming.value = false
      if (organizeId === id) organizeId = ''
    }
  }
}

/** 停止生成：取消请求并关闭预览（已生成一半的内容不采用） */
function stopOrganize(): void {
  cancelStream()
  organizeToken++
  organizing.value = false
  previewOpen.value = false
  ElMessage.info('已停止生成')
}

function applyPreview(): void {
  text.value = previewTo.value
  appliedFrom.value = previewFrom.value
  appliedTo.value = previewTo.value
  previewOpen.value = false
  ElMessage.success('已应用整理结果，可继续修改或保存')
  void nextTick(focusInput)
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
  // 已在预览里手动应用过整理结果：正文不再让后台重复整理，原文直接留底
  const applied = Boolean(appliedTo.value && value === appliedTo.value)
  const useOrganize = useAi && organizeBody.value && !applied
  const note = await notes.create({
    text: value,
    ai: useAi,
    aiOrganize: useOrganize,
    rawText: applied ? appliedFrom.value : undefined,
    background: useAi,
    source: 'manual',
  })
  saving.value = false
  if (!note) return
  text.value = ''
  appliedFrom.value = ''
  appliedTo.value = ''
  ui.closeCompose()
  if (useOrganize) {
    ElMessage.success('已保存，AI 正在后台归类并整理正文')
  } else if (useAi) {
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
            <el-button :disabled="saving || !voice.ready" :title="voice.ready ? '语音口述' : '语音转写未启用'" @click="insertVoice">
              <Icon name="mic" />
              <span>{{ voice.recording ? `${voice.seconds}s` : '语音' }}</span>
            </el-button>
            <el-button
              :disabled="saving || organizing || localOnly || !text.trim()"
              :loading="organizing"
              :title="localOnly ? '取消「只用本地规则」后可预览 AI 整理效果' : '先看看 AI 会怎样整理这段内容，满意再应用'"
              @click="runOrganize"
            >
              <Icon name="sparkles" />
              <span>AI 整理</span>
            </el-button>
            <el-checkbox v-model="organizeBody" size="small" :disabled="localOnly">整理正文</el-checkbox>
            <el-checkbox v-model="localOnly" size="small">只用本地规则（不调 AI）</el-checkbox>
          </div>
          <div class="hint">{{ keyHint }} · {{ aiHint }}{{ voiceHint ? ` · ${voiceHint}` : '' }}</div>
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

  <el-dialog
    v-model="previewOpen"
    class="note-dialog organize-dialog"
    modal-class="note-dialog-mask"
    width="min(860px, 88vw)"
    top="6vh"
    :close-on-click-modal="false"
    append-to-body
  >
    <template #header="{ titleId, titleClass }">
      <div class="note-dialog-head">
        <h2 :id="titleId" :class="[titleClass, 'note-dialog-title']">
          <Icon name="sparkles" />
          <span>AI 整理预览</span>
        </h2>
      </div>
    </template>

    <p class="organize-note">
      <template v-if="previewStreaming">
        <span class="organize-streaming">AI 正在整理正文，结果会实时显示在下方…</span>
      </template>
      <template v-else>下面是整理后的正文渲染效果，原始录入会留存，保存后可在笔记详情里回看。</template>
    </p>
    <div class="organize-preview" :class="{ streaming: previewStreaming }">
      <MdPreview
        v-if="previewTo"
        :model-value="previewTo"
        :theme="mdTheme"
        editor-id="compose-organize-preview"
        :no-echarts="true"
        :no-mermaid="true"
      />
      <div v-else class="organize-wait">正在等待模型返回…</div>
    </div>

    <template #footer>
      <div class="organize-foot">
        <el-button v-if="previewStreaming" @click="stopOrganize">停止生成</el-button>
        <el-button v-else @click="previewOpen = false">放弃</el-button>
        <el-button type="primary" :disabled="previewStreaming" @click="applyPreview">应用整理结果</el-button>
      </div>
    </template>
  </el-dialog>
</template>
