<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()

const testing = ref(false)

const hasModel = computed(() => {
  const s = settings.data
  if (!s) return false
  return Boolean(String(s.apiKey || '').trim() && String(s.baseUrl || '').trim() && String(s.model || '').trim())
})
const hasNotes = computed(() => notes.all.length > 0)
const hasHotkey = computed(() => Boolean(String(settings.data?.hotkey || '').trim()))
/** 测试连接成功后记住；之后如果清空了模型配置，仍显示为未完成 */
const tested = computed(() => hasModel.value && ui.onboarding.tested)

const steps = computed(() => [
  { key: 'model', done: hasModel.value },
  { key: 'test', done: tested.value },
  { key: 'note', done: hasNotes.value },
  { key: 'hotkey', done: hasHotkey.value },
])
const doneCount = computed(() => steps.value.filter((s) => s.done).length)
const visible = computed(
  () => settings.ready && !ui.onboarding.dismissed && doneCount.value < steps.value.length && !notes.searchActive
)

function goSettings(): void {
  notes.setView('settings')
}

function writeNote(): void {
  ui.openCompose()
}

async function testConnection(): Promise<void> {
  if (testing.value) return
  if (!hasModel.value) {
    goSettings()
    return
  }
  testing.value = true
  try {
    const r = await api.ai.test()
    ui.markConnectionTested()
    ElMessage.success(`连接正常，耗时 ${r.ms}ms`)
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    testing.value = false
  }
}
</script>

<template>
  <section v-if="visible" class="onboard" aria-label="首次使用引导">
    <div class="onboard-head">
      <div class="onboard-title">
        <strong>开始使用典记</strong>
        <span class="onboard-count">{{ doneCount }}/{{ steps.length }}</span>
      </div>
      <button type="button" class="onboard-skip" @click="ui.dismissOnboarding()">跳过引导</button>
    </div>

    <ol class="onboard-steps">
      <li class="onboard-step" :class="{ done: hasModel }">
        <span class="onboard-dot">
          <Icon v-if="hasModel" name="check" :size="11" />
          <template v-else>1</template>
        </span>
        <span class="onboard-label">填写模型</span>
        <button v-if="!hasModel" type="button" class="onboard-act" @click="goSettings">去配置</button>
      </li>
      <li class="onboard-step" :class="{ done: tested }">
        <span class="onboard-dot">
          <Icon v-if="tested" name="check" :size="11" />
          <template v-else>2</template>
        </span>
        <span class="onboard-label">测试连接</span>
        <button v-if="!tested" type="button" class="onboard-act" :disabled="testing" @click="testConnection">
          {{ testing ? '测试中…' : hasModel ? '测试' : '先填模型' }}
        </button>
      </li>
      <li class="onboard-step" :class="{ done: hasNotes }">
        <span class="onboard-dot">
          <Icon v-if="hasNotes" name="check" :size="11" />
          <template v-else>3</template>
        </span>
        <span class="onboard-label">试记一条</span>
        <button v-if="!hasNotes" type="button" class="onboard-act" @click="writeNote">写一条</button>
      </li>
      <li class="onboard-step" :class="{ done: hasHotkey }">
        <span class="onboard-dot">
          <Icon v-if="hasHotkey" name="check" :size="11" />
          <template v-else>4</template>
        </span>
        <span class="onboard-label" :title="hasHotkey ? `当前快捷键：${settings.data?.hotkey}` : '设置唤起速记的快捷键'">
          设置快捷键
        </span>
        <button v-if="!hasHotkey" type="button" class="onboard-act" @click="goSettings">去设置</button>
      </li>
    </ol>

    <p class="onboard-tip">配好模型后速记和搜索才能用上 AI 归类；不配也能用本地检索。</p>
  </section>
</template>
