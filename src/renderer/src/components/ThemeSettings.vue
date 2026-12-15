<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { BuiltinThemeName, CustomTheme, Settings, ThemeTextMode } from '@shared/types'
import { useSettingsStore } from '../stores/settings'
import Icon from './Icon.vue'
import {
  DEFAULT_CUSTOM_COLOR,
  MAX_CUSTOM_THEMES,
  MAX_CUSTOM_THEME_NAME,
  normalizeHex,
} from '../utils/theme'

const settings = useSettingsStore()

const themes: Array<{ id: BuiltinThemeName; label: string; color: string; tip: string }> = [
  { id: 'blue', label: '静蓝', color: '#2563eb', tip: '稳定的商务蓝' },
  { id: 'teal', label: '青碧', color: '#0f766e', tip: '偏冷，长时间看不累' },
  { id: 'amber', label: '暖橙', color: '#b45309', tip: '暖色低调，适合文字工作' },
  { id: 'rose', label: '玫红', color: '#dc2447', tip: '辨识度高' },
]

const textModes: Array<{ value: ThemeTextMode; label: string }> = [
  { value: 'auto', label: '自动' },
  { value: 'white', label: '白色' },
  { value: 'black', label: '黑色' },
]

/* ---------- 自定义主题编辑 ---------- */
const draftColor = ref(DEFAULT_CUSTOM_COLOR)
const draftName = ref('')
const draftText = ref<ThemeTextMode>('auto')
/** 正在实时预览尚未保存的改动（拖动取色盘、切文字颜色） */
const previewing = ref(false)
/** 正在新建一条自定义主题的草稿 */
const creating = ref(false)
/**
 * 传给取色盘的 model-value：拖动过程中不随预览回写，否则 Element Plus 会
 * 在每次 modelValue 变化时 fromString 同步内部颜色并跳过下一次 active-change，手感发涩。
 */
const pickerColor = ref(DEFAULT_CUSTOM_COLOR)

const customThemes = computed(() => settings.customThemes)
const activeTheme = computed(() => settings.theme)
/** 当前选中的自定义主题（新建草稿时不指向任何已有主题） */
const editingTheme = computed<CustomTheme | null>(() => {
  if (creating.value) return null
  return customThemes.value.find((t) => t.id === activeTheme.value) || null
})
/** 调色盘 / 编辑区只在新建主题或选中自定义主题时出现 */
const panelVisible = computed(() => creating.value || editingTheme.value !== null)
const draftHex = computed(() => normalizeHex(draftColor.value) || DEFAULT_CUSTOM_COLOR)
const canAddTheme = computed(
  () => creating.value || customThemes.value.length < MAX_CUSTOM_THEMES,
)
const presetColors = computed(() => customThemes.value.map((t) => t.color))

/*
 * 取色盘拖动节流：原生 active-change 触发很密，每次同步重算全局主题会拖慢主线程，
 * 这里合并到每个动画帧最多应用一次，并把响应式更新限制在本组件内，避免整页设置重渲染。
 */
let rafId = 0
let pendingHex: string | null = null
let dragTimer = 0

/** 拖动时关掉全局颜色过渡，避免每帧重启大量 transition 导致掉帧 */
function markDragging(): void {
  document.documentElement.classList.add('theme-previewing')
  window.clearTimeout(dragTimer)
  dragTimer = window.setTimeout(clearDragging, 200)
}

function clearDragging(): void {
  if (dragTimer) {
    window.clearTimeout(dragTimer)
    dragTimer = 0
  }
  document.documentElement.classList.remove('theme-previewing')
}

function applyPreview(hex: string): void {
  draftColor.value = hex
  settings.previewCustomColor(hex, draftText.value)
}

function queuePreview(hex: string): void {
  pendingHex = hex
  markDragging()
  if (rafId) return
  rafId = requestAnimationFrame(() => {
    rafId = 0
    const next = pendingHex
    pendingHex = null
    if (next) applyPreview(next)
  })
}

function takePending(): string | null {
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
  const hex = pendingHex
  pendingHex = null
  return hex
}

/** 把还没进帧的最后一个拖动值立即应用，保证提交时拿到的是最新颜色 */
function flushPending(): void {
  const hex = takePending()
  if (hex) applyPreview(hex)
}

onBeforeUnmount(() => {
  takePending()
  clearDragging()
  if (previewing.value) settings.cancelPreview()
})

function onColorActive(val: string | null): void {
  const hex = normalizeHex(val)
  if (!hex) return
  if (!previewing.value) previewing.value = true
  queuePreview(hex)
}

function onColorChange(val: string | null): void {
  const hex = normalizeHex(val)
  if (!hex) return
  // 取色盘点「确定」后直接应用最终值，保留预览效果，点保存/添加才落盘
  takePending()
  clearDragging()
  previewing.value = true
  pickerColor.value = hex
  applyPreview(hex)
}

function onTextModeChange(mode: ThemeTextMode): void {
  draftText.value = mode
  const pending = takePending()
  const hex = pending || draftHex.value
  if (pending) draftColor.value = pending
  previewing.value = true
  settings.previewCustomColor(hex, draftText.value)
}

function syncDraftFromTheme(theme: CustomTheme): void {
  draftColor.value = theme.color
  pickerColor.value = theme.color
  draftName.value = theme.name
  draftText.value = theme.text || 'auto'
}

function syncPickerToDraft(): void {
  pickerColor.value = draftHex.value
}

/** 配色行末尾的主按钮：打开新建草稿 / 完成添加 */
function primaryAction(): void {
  if (creating.value) {
    submitDraft()
    return
  }
  if (customThemes.value.length >= MAX_CUSTOM_THEMES) {
    ElMessage.warning(`自定义主题最多 ${MAX_CUSTOM_THEMES} 个`)
    return
  }
  takePending()
  clearDragging()
  previewing.value = false
  creating.value = true
}

function submitDraft(): void {
  flushPending()
  clearDragging()
  const color = draftHex.value
  const text = draftText.value
  previewing.value = false

  const current = editingTheme.value
  if (current) {
    const name = draftName.value.trim() || current.name
    draftName.value = name
    void settings.updateCustomTheme(current.id, { name, color, text })
    return
  }

  if (!creating.value) return
  if (customThemes.value.length >= MAX_CUSTOM_THEMES) {
    ElMessage.warning(`自定义主题最多 ${MAX_CUSTOM_THEMES} 个`)
    return
  }
  const name = draftName.value
  creating.value = false
  void settings.addCustomTheme({ name, color, text })
}

function onCancel(): void {
  takePending()
  clearDragging()
  previewing.value = false
  settings.cancelPreview()
  if (creating.value) {
    creating.value = false
    return
  }
  if (editingTheme.value) {
    syncDraftFromTheme(editingTheme.value)
  } else {
    syncPickerToDraft()
  }
}

function onDelete(): void {
  const current = editingTheme.value
  if (!current) return
  takePending()
  clearDragging()
  previewing.value = false
  settings.cancelPreview()
  void settings.removeCustomTheme(current.id)
}

function pickTheme(id: Settings['theme']): void {
  const wasCreating = creating.value
  const wasPreviewing = previewing.value
  takePending()
  clearDragging()
  previewing.value = false
  if (wasCreating) creating.value = false
  if (wasPreviewing || wasCreating) settings.cancelPreview()

  if (!wasCreating && activeTheme.value === id) {
    // 点的是当前主题：放弃未保存的预览改动，恢复为已保存的配置
    if (editingTheme.value) syncDraftFromTheme(editingTheme.value)
    return
  }
  void settings.setTheme(id)
}

// 切回内置主题 → 编辑区收起；选中自定义主题 → 只加载它自身配置；新建 → 重置草稿
watch(
  [activeTheme, creating],
  () => {
    takePending()
    clearDragging()
    previewing.value = false
    if (editingTheme.value) {
      syncDraftFromTheme(editingTheme.value)
      return
    }
    if (creating.value) {
      draftColor.value = DEFAULT_CUSTOM_COLOR
      pickerColor.value = DEFAULT_CUSTOM_COLOR
      draftName.value = ''
      draftText.value = 'auto'
      settings.cancelPreview()
      return
    }
    settings.cancelPreview()
    syncPickerToDraft()
  },
  { immediate: true },
)
</script>

<template>
  <div class="setting">
    <div class="setting-main">
      <span class="setting-title">界面配色</span>
      <span class="setting-desc">点一下立即生效，可添加多个自定义主题</span>
    </div>
    <div class="theme-row">
      <button
        v-for="t in themes"
        :key="t.id"
        type="button"
        class="theme-swatch"
        :class="{ on: !creating && activeTheme === t.id }"
        :title="t.tip"
        @click="pickTheme(t.id)"
      >
        <span class="sw" :style="{ '--sw': t.color }" />{{ t.label }}
        <Icon name="check" :size="12" class="sw-check" />
      </button>
      <button
        v-for="ct in customThemes"
        :key="ct.id"
        type="button"
        class="theme-swatch"
        :class="{ on: !creating && activeTheme === ct.id }"
        :title="`自定义主题：${ct.name}（${ct.color}）`"
        @click="pickTheme(ct.id)"
      >
        <span class="sw" :style="{ '--sw': ct.color }" />{{ ct.name }}
        <Icon name="check" :size="12" class="sw-check" />
      </button>
      <el-button
        class="theme-add-btn"
        :type="creating ? 'primary' : 'default'"
        plain
        :disabled="!canAddTheme"
        :title="creating ? '把当前配色保存为新主题' : '打开调色盘，添加新的自定义主题'"
        @click="primaryAction"
      >
        <Icon :name="creating ? 'check' : 'plus'" :size="13" />
        <span>{{ creating ? '完成添加' : '添加主题' }}</span>
      </el-button>
    </div>

    <div v-if="panelVisible" class="palette-box">
      <div class="palette-head">
        <el-color-picker
          :model-value="pickerColor"
          :predefine="presetColors"
          @active-change="onColorActive"
          @change="onColorChange"
        />
        <el-input
          v-model="draftName"
          class="palette-name"
          :maxlength="MAX_CUSTOM_THEME_NAME"
          :placeholder="editingTheme ? '主题名' : '主题名（可选）'"
          @keydown.enter.prevent="editingTheme ? submitDraft() : primaryAction()"
        />
        <span class="palette-hex">{{ draftHex }}</span>
        <el-button v-if="editingTheme" type="primary" plain size="small" @click="submitDraft">
          保存修改
        </el-button>
        <el-button text @click="onCancel">{{ creating ? '取消' : '取消编辑' }}</el-button>
        <el-button v-if="editingTheme" text type="danger" @click="onDelete">删除主题</el-button>
      </div>

      <div class="palette-fg-row">
        <span class="palette-fg-label">主色上的文字</span>
        <div class="seg seg-lg" role="radiogroup" aria-label="主色上的文字颜色">
          <button
            v-for="m in textModes"
            :key="m.value"
            type="button"
            role="radio"
            :aria-checked="draftText === m.value"
            class="seg-btn"
            :class="{ on: draftText === m.value }"
            @click="onTextModeChange(m.value)"
          >
            {{ m.label }}
          </button>
        </div>
        <span class="palette-fg-tip">暗色主题用黑字看不清时，可改成白色；「自动」按主色亮度选择</span>
      </div>

      <div class="palette-tip" :class="{ 'palette-tip-live': previewing }">
        {{
          editingTheme
            ? previewing
              ? `正在实时预览修改后的 ${draftHex}；点「保存修改」生效，或「取消编辑」还原。`
              : '修改颜色或主色文字会实时预览；点「保存修改」保存，或「取消编辑」还原。'
            : previewing
              ? `正在实时预览 ${draftHex}：起个名字后点配色行旁的「完成添加」保存；点任意已有主题或「取消」退出。`
              : '调好颜色和主色上的文字后，点配色行旁的「完成添加」保存；点任意已有主题可退出。'
        }}
      </div>
    </div>
  </div>
</template>
