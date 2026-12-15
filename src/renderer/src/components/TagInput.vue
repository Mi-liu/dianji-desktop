<script setup lang="ts">
import { ref } from 'vue'
import Icon from './Icon.vue'

const props = defineProps<{
  modelValue: string[]
  suggestions?: string[]
  max?: number
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const input = ref('')

function add(value?: string): void {
  const tags = [...props.modelValue]
  const raw = String(value ?? input.value).trim().replace(/^#/, '')
  if (!raw) return
  const max = props.max ?? 5
  // 逗号分隔一次加多个
  const parts = raw.split(/[,，、\s]+/).filter(Boolean)
  for (const p of parts) {
    if (tags.length >= max) break
    if (!tags.some((t) => t.toLowerCase() === p.toLowerCase())) tags.push(p.slice(0, 12))
  }
  emit('update:modelValue', tags)
  input.value = ''
}

function remove(tag: string): void {
  emit(
    'update:modelValue',
    props.modelValue.filter((t) => t !== tag)
  )
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === ',' || e.key === '，') {
    e.preventDefault()
    add()
  }
}
</script>

<template>
  <div>
    <div class="pills-box">
      <span v-for="t in modelValue" :key="t" class="tag-chip">
        #{{ t }}<button type="button" class="chip-x" :aria-label="`移除标签 ${t}`" title="移除" @click="remove(t)">
          <Icon name="x" :size="12" />
        </button>
      </span>
      <input
        v-model="input"
        class="pills-entry"
        :placeholder="modelValue.length ? '继续添加…' : '输入标签后回车添加'"
        @keydown.enter.prevent="add()"
        @keydown="onKeydown"
        @blur="add()"
      />
    </div>
    <div v-if="suggestions && suggestions.length" class="tags-bar" style="padding: 6px 0 0">
      <button
        v-for="s in suggestions.filter((s) => !modelValue.includes(s)).slice(0, 12)"
        :key="s"
        type="button"
        class="tag-chip"
        @click="add(s)"
      >
        #{{ s }}
      </button>
    </div>
  </div>
</template>
