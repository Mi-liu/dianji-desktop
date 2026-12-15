<script setup lang="ts">
import { computed } from 'vue'
import { MdPreview } from 'md-editor-v3'
import { useSettingsStore } from '../stores/settings'
import Icon from './Icon.vue'

const props = defineProps<{ text: string }>()
const emit = defineEmits<{ copy: [value: string]; open: [url: string] }>()

const settings = useSettingsStore()
const theme = computed(() => (settings.dark ? 'dark' : 'light'))

interface Block {
  kind: 'md' | 'divider'
  time?: string
  text?: string
}

/** 正文按 `--- 追加于 xxx ---` 切成时间轴段落，每段各自渲染 */
const blocks = computed<Block[]>(() => {
  const chunks = String(props.text || '').split(/\n*---\s*追加于\s*(.+?)\s*---\s*\n*/g)
  const out: Block[] = [{ kind: 'md', text: chunks[0] || '' }]
  for (let i = 1; i + 1 < chunks.length; i += 2) {
    out.push({ kind: 'divider', time: chunks[i] })
    out.push({ kind: 'md', text: chunks[i + 1] || '' })
  }
  return out
})

const isEmpty = computed(() => !String(props.text || '').trim())

/** 预览里的链接走系统浏览器，站内锚点则复制文字 */
function onClick(e: MouseEvent): void {
  const el = e.target as HTMLElement | null
  const a = el?.closest('a')
  if (!a) return
  e.preventDefault()
  const href = a.getAttribute('href') || ''
  if (/^https?:\/\//i.test(href)) emit('open', href)
  else emit('copy', a.textContent || href)
}
</script>

<template>
  <div class="note-body" @click="onClick">
    <template v-for="(b, i) in blocks" :key="i">
      <div v-if="b.kind === 'divider'" class="timeline-divider">
        <span class="tl-badge"><Icon name="clock" :size="12" />追加于 {{ b.time }}</span>
      </div>
      <MdPreview
        v-else
        class="note-md-preview"
        :model-value="b.text || ''"
        :theme="theme"
        :editor-id="`note-preview-${i}`"
        :no-echarts="true"
        :no-mermaid="true"
      />
    </template>

    <p v-if="isEmpty" class="hint">（这条笔记没有正文）</p>
  </div>
</template>
