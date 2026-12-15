<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from './api'
import Icon from './components/Icon.vue'
import { applyThemeToDocument } from './utils/theme'
import type { ThemeTextMode } from '@shared/types'

const text = ref('')
const useAi = ref(true)
const saving = ref(false)
const error = ref('')
const shake = ref(false)
const ta = ref<HTMLTextAreaElement | null>(null)

onMounted(async () => {
  // 跟随主窗口配色与深浅色
  let themeName = 'blue'
  let themeColor = ''
  let themeText: ThemeTextMode = 'auto'
  try {
    const [s, t] = await Promise.all([api.settings.get(), api.app.theme()])
    themeName = s.theme
    const ct = s.customThemes?.find((x) => x.id === s.theme)
    themeColor = ct?.color || ''
    themeText = ct?.text || 'auto'
    applyThemeToDocument(document.documentElement, themeName, themeColor, t.dark, themeText)
    useAi.value = s.aiClassify
  } catch {
    /* 用默认配色 */
  }
  focusInput()
  api.on.quickFocus(() => focusInput())
  api.on.themeChanged(({ dark }) =>
    applyThemeToDocument(document.documentElement, themeName, themeColor, dark, themeText),
  )
})

function focusInput(): void {
  text.value = ''
  requestAnimationFrame(() => ta.value?.focus())
}

async function save(): Promise<void> {
  const value = text.value.trim()
  if (!value) {
    error.value = '先写点什么再保存'
    shake.value = true
    setTimeout(() => (shake.value = false), 260)
    return
  }
  saving.value = true
  error.value = ''
  try {
    await api.app.submitQuick({ text: value, ai: useAi.value })
    text.value = ''
  } catch (e) {
    error.value = String((e as Error)?.message || e)
  } finally {
    saving.value = false
  }
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    void save()
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    void api.app.hideQuick()
  }
}
</script>

<template>
  <div class="quick-wrap" :class="{ 'q-shake': shake }">
    <div class="quick-head">
      <span class="q-title"><Icon name="square-pen" />快速记一笔</span>
      <span class="q-hint">Enter 保存 · Shift+Enter 换行 · Esc 关闭</span>
    </div>
    <textarea
      ref="ta"
      v-model="text"
      :disabled="saving"
      placeholder="想到什么先写下来，AI 会在后台归类…"
      @keydown="onKey"
    />
    <div class="quick-foot">
      <label class="q-check"><input v-model="useAi" type="checkbox" /> AI 归类</label>
      <span v-if="error" class="q-err">{{ error }}</span>
      <span class="grow" />
      <button class="q-btn primary" :disabled="saving" @click="save">保存</button>
    </div>
  </div>
</template>
