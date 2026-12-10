<script setup lang="ts">
import { computed } from 'vue'
import DOMPurify from 'dompurify'
import { marked } from 'marked'

const props = defineProps<{ text: string }>()
const emit = defineEmits<{ copy: [value: string]; open: [url: string] }>()

/** 打开 GFM + 单换行即换行（笔记多为纯文本，要保持原有行感） */
marked.setOptions({ gfm: true, breaks: true })

const SANITIZE = {
  FORBID_TAGS: ['style', 'iframe', 'form', 'input', 'button', 'textarea'],
  FORBID_ATTR: ['style', 'srcset', 'onerror', 'onload'],
}

interface Block {
  kind: 'md' | 'divider'
  time?: string
  html?: string
}

function renderChunk(md: string): string {
  const html = marked.parse(md || '') as string
  return DOMPurify.sanitize(html, SANITIZE)
}

/** 正文按 `--- 追加于 xxx ---` 切成时间轴段落，每段各自按 Markdown 渲染 */
const blocks = computed<Block[]>(() => {
  const chunks = String(props.text || '').split(/\n*---\s*追加于\s*(.+?)\s*---\s*\n*/g)
  const out: Block[] = [{ kind: 'md', html: renderChunk(chunks[0] || '') }]
  for (let i = 1; i + 1 < chunks.length; i += 2) {
    out.push({ kind: 'divider', time: chunks[i] })
    out.push({ kind: 'md', html: renderChunk(chunks[i + 1] || '') })
  }
  return out
})

const isEmpty = computed(() => !String(props.text || '').trim())

/** v-html 里的链接走系统浏览器，站内锚点则复制文字 */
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
  <div class="note-body md-body" @click="onClick">
    <template v-for="(b, i) in blocks" :key="i">
      <div v-if="b.kind === 'divider'" class="timeline-divider">
        <span class="tl-badge">🕒 追加于 {{ b.time }}</span>
      </div>
      <div v-else class="md-chunk" v-html="b.html" />
    </template>

    <p v-if="isEmpty" class="hint">（这条笔记没有正文）</p>
  </div>
</template>
