<script setup lang="ts">
import { computed } from 'vue'
import type { Note } from '@shared/types'
import { oneLine, relTime } from '../utils/format'
import Icon from './Icon.vue'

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
  pin: []
}>()

const excerpt = computed(() => props.note.summary || oneLine(props.note.text, 120))
const tags = computed(() => (props.note.tags || []).slice(0, 2))
</script>

<template>
  <div
    :id="'nc-' + note.id"
    class="note-card"
    :class="{ active }"
    role="option"
    :aria-selected="active"
    tabindex="-1"
    @click="emit('open')"
  >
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
        <span v-if="note.pinned" class="badge pin">置顶</span>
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
    <button
      type="button"
      class="card-pin"
      :class="{ on: note.pinned }"
      :title="note.pinned ? '取消置顶' : '置顶'"
      :aria-label="note.pinned ? '取消置顶' : '置顶'"
      :aria-pressed="Boolean(note.pinned)"
      @click.stop="emit('pin')"
    >
      <Icon name="pin" :size="14" />
    </button>
  </div>
</template>
