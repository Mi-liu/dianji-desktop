<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { api } from './api'
import Icon from './components/Icon.vue'
import { applyThemeToDocument } from './utils/theme'
import type { ThemeTextMode } from '@shared/types'

const DRAFT_KEY = 'dianji.quick.draft'

const text = ref('')
const useAi = ref(true)
const saving = ref(false)
const error = ref('')
const shake = ref(false)
/** 当前输入是否来自上次未保存的草稿 */
const draftRestored = ref(false)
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
  // 恢复上次没保存的草稿（Esc / 失焦隐藏 / 重启应用后都还在）
  try {
    const saved = localStorage.getItem(DRAFT_KEY) || ''
    if (saved) {
      text.value = saved
      draftRestored.value = true
    }
  } catch {
    /* localStorage 不可用时忽略 */
  }
  focusInput()
  api.on.quickFocus(() => focusInput())
  api.on.themeChanged(({ dark }) =>
    applyThemeToDocument(document.documentElement, themeName, themeColor, dark, themeText),
  )
})

// 输入内容实时写入本地草稿；保存成功或手动清空后移除
watch(text, (v) => {
  try {
    if (v) localStorage.setItem(DRAFT_KEY, v)
    else localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* 存储不可用时不影响输入 */
  }
})

function focusInput(): void {
  requestAnimationFrame(() => {
    const el = ta.value
    if (!el) return
    el.focus()
    const len = el.value.length
    try {
      el.setSelectionRange(len, len)
    } catch {
      /* ignore */
    }
  })
}

function clearDraft(): void {
  text.value = ''
  error.value = ''
  draftRestored.value = false
  focusInput()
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
    draftRestored.value = false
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
      <span v-if="text.trim() && draftRestored" class="q-draft">已恢复上次草稿</span>
      <span v-if="error" class="q-err">{{ error }}</span>
      <span class="grow" />
      <button v-if="text" type="button" class="q-btn" title="清空当前输入和草稿" @click="clearDraft">清空</button>
      <button type="button" class="q-btn primary" :disabled="saving" @click="save">保存</button>
    </div>
  </div>
</template>
