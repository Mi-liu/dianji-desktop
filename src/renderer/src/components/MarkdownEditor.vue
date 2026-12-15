<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { MdEditor } from 'md-editor-v3'
import type { ExposeParam } from 'md-editor-v3'
import { useSettingsStore } from '../stores/settings'

withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    minHeight?: number
  }>(),
  {
    placeholder: '用 Markdown 输入：# 标题、**粗体**、- 列表、``` 代码块…',
    minHeight: 260,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  keydown: [event: KeyboardEvent]
}>()

const settings = useSettingsStore()
const editor = ref<InstanceType<typeof MdEditor> | null>(null)
const theme = computed(() => (settings.dark ? 'dark' : 'light'))

function bindKeys(): void {
  const api = editor.value as unknown as ExposeParam | null
  api?.domEventHandlers({
    keydown: (e) => {
      emit('keydown', e as KeyboardEvent)
      // 父组件 preventDefault（如 Ctrl+Enter 保存）时，告诉 CodeMirror 已处理，避免再插入换行
      return e.defaultPrevented
    },
  })
}

onMounted(() => nextTick(bindKeys))
watch(editor, () => nextTick(bindKeys))

function focus(): void {
  const api = editor.value as unknown as ExposeParam | null
  api?.focus()
}
defineExpose({ focus })
</script>

<template>
  <MdEditor
    ref="editor"
    :model-value="modelValue"
    :theme="theme"
    :placeholder="placeholder"
    :style="{ height: `${minHeight}px` }"
    :no-prettier="true"
    :no-upload-img="true"
    :no-echarts="true"
    :no-mermaid="true"
    :toolbars-exclude="['save', 'github']"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
