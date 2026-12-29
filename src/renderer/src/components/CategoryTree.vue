<script setup lang="ts">
import type { CategoryNode } from '@shared/types'
import Icon from './Icon.vue'

const props = defineProps<{
  nodes: CategoryNode[]
  active: string | null
  collapsed: string[]
}>()

const emit = defineEmits<{
  pick: [path: string]
  toggle: [path: string]
}>()

function expanded(node: CategoryNode): boolean {
  return !props.collapsed.includes(node.path)
}

/** 左右键折叠/展开（↑↓ 仍交给全局列表导航） */
function onKeydown(e: KeyboardEvent, node: CategoryNode): void {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
  if (!node.children.length) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'ArrowRight' && !expanded(node)) emit('toggle', node.path)
  if (e.key === 'ArrowLeft' && expanded(node)) emit('toggle', node.path)
}
</script>

<template>
  <div class="cat-list" role="tree">
    <div v-for="node in nodes" :key="node.path">
      <button
        type="button"
        class="cat-item"
        role="treeitem"
        :aria-expanded="node.children.length ? expanded(node) : undefined"
        :class="{ active: active === node.path }"
        :style="{ paddingLeft: `${10 + node.depth * 12}px` }"
        :title="node.path"
        @click="emit('pick', node.path)"
        @keydown="onKeydown($event, node)"
      >
        <span v-if="node.children.length" class="caret-hit" aria-hidden="true" @click.stop="emit('toggle', node.path)">
          <Icon name="chevron-right" :class="['caret', { open: expanded(node) }]" />
        </span>
        <span v-else class="caret" />
        <span class="nm">{{ node.name }}</span>
        <span class="n">{{ node.total }}</span>
      </button>
      <CategoryTree
        v-if="node.children.length && expanded(node)"
        :nodes="node.children"
        :active="active"
        :collapsed="collapsed"
        @pick="emit('pick', $event)"
        @toggle="emit('toggle', $event)"
      />
    </div>
  </div>
</template>
