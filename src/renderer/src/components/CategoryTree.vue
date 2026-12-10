<script setup lang="ts">
import type { CategoryNode } from '@shared/types'

defineProps<{
  nodes: CategoryNode[]
  active: string | null
  collapsed: string[]
}>()

const emit = defineEmits<{
  pick: [path: string]
  toggle: [path: string]
}>()
</script>

<template>
  <div class="cat-list">
    <div v-for="node in nodes" :key="node.path">
      <button
        type="button"
        class="cat-item"
        :class="{ active: active === node.path }"
        :style="{ paddingLeft: `${8 + node.depth * 10}px` }"
        :title="node.path"
        @click="emit('pick', node.path)"
      >
        <span
          v-if="node.children.length"
          class="caret"
          :class="{ open: !collapsed.includes(node.path) }"
          @click.stop="emit('toggle', node.path)"
        >
          ▶
        </span>
        <span v-else class="caret" />
        <span class="nm">{{ node.name }}</span>
        <span class="n">{{ node.total }}</span>
      </button>
      <CategoryTree
        v-if="node.children.length && !collapsed.includes(node.path)"
        :nodes="node.children"
        :active="active"
        :collapsed="collapsed"
        @pick="emit('pick', $event)"
        @toggle="emit('toggle', $event)"
      />
    </div>
  </div>
</template>
