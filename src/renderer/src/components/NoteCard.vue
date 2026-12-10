<script setup lang="ts">
import { computed } from 'vue'
import type { Note } from '@shared/types'
import { oneLine, relTime } from '../utils/format'

const props = defineProps<{
  note: Note
  active: boolean
  checkable: boolean
  checked: boolean
  /** 当前列表已按这个分类过滤时，卡片上不再重复显示分类 */
  hideCategory?: boolean
}>()

const emit = defineEmits<{
  open: []
  check: []
}>()

const excerpt = computed(() => props.note.summary || oneLine(props.note.text, 120))
const tags = computed(() => (props.note.tags || []).slice(0, 3))
</script>

<template>
  <div class="note-card" :class="{ active }" @click="emit('open')">
    <input
      v-if="checkable"
      class="check"
      type="checkbox"
      :checked="checked"
      @click.stop
      @change="emit('check')"
    />
    <div class="body">
      <div class="title">
        <span class="txt">{{ note.title || '无标题' }}</span>
        <span v-if="note.aiPending" class="badge warn">归类中</span>
        <span v-else-if="note.aiError" class="badge err">待归类</span>
        <span v-if="note.score != null" class="badge score">{{ note.score }}</span>
      </div>
      <div class="excerpt">{{ excerpt }}</div>
      <div class="meta">
        <span v-if="!props.hideCategory" class="cat" :title="note.category">{{ note.category }}</span>
        <span v-for="t in tags" :key="t" class="mini-tag">#{{ t }}</span>
        <span>{{ relTime(note.createdAt) }}</span>
      </div>
    </div>
  </div>
</template>
