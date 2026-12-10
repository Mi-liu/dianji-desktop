<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useVoice } from '../composables/useVoice'

const notes = useNotesStore()
const settings = useSettingsStore()
const voice = useVoice()

const text = ref('')
const localOnly = ref(false)
const saving = ref(false)
const inputEl = ref<HTMLTextAreaElement | null>(null)

const micHint = computed(() => {
  if (!voice.ready) return '语音未启用：设置 → 语音转写 里选一个通道后按钮会点亮'
  if (settings.data?.asrProvider === 'system') return '本机听写：点 🎙 后说完停顿，最多等 15 秒'
  return '云端听写：点 🎙 开始录音，再点一下结束并转成文字'
})

onMounted(() => inputEl.value?.focus())

async function save(forceLocal = false): Promise<void> {
  const value = text.value.trim()
  if (!value) {
    ElMessage.info('先写点什么')
    inputEl.value?.focus()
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
  if (useAi) {
    ElMessage.success('已保存，AI 正在后台归类')
  } else {
    ElMessage.success(`已按本地规则保存到「${note.category}」`)
  }
  inputEl.value?.focus()
}

function onKey(e: KeyboardEvent): void {
  // 回车保存、Ctrl+Enter 换行（和 uTools 版一致）
  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault()
    void save()
  }
}

async function insertVoice(): Promise<void> {
  const t = await voice.toggle()
  if (!t) return
  text.value = text.value ? `${text.value}${t}` : t
  inputEl.value?.focus()
}
</script>

<template>
  <section class="right-pane">
    <div class="pane-scroll">
      <div class="composer-wrap">
        <div class="pane-head">
          <h2>写点什么，AI 帮你自动归类</h2>
          <span class="hint">回车直接保存 · Ctrl+Enter 换行</span>
        </div>

        <div class="composer-card">
          <textarea
            ref="inputEl"
            v-model="text"
            :disabled="saving"
            placeholder="粘贴或输入要记的内容（如：VPN 与测试账号密码、接口联调结论、报销抬头）…
回车直接保存 · Ctrl+Enter 换行"
            @keydown="onKey"
          />
          <div class="row">
            <el-button type="primary" :loading="saving" @click="save">✨ AI 分析并保存</el-button>
            <el-button :disabled="saving" @click="save(true)">直接存</el-button>
            <el-button :disabled="!voice.ready" @click="insertVoice">
              🎙 {{ voice.recording ? `${voice.seconds}s` : '语音' }}
            </el-button>
            <el-checkbox v-model="localOnly" size="small">只用本地规则（不调 AI）</el-checkbox>
          </div>
          <div class="row"><span class="hint">{{ micHint }}</span></div>
          <div class="row">
            <span class="hint">先秒存，AI 在后台生成标题 / 分类 / 标签 / 关键词，完成后实时刷新，不用等。</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
