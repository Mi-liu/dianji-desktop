<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { CategoryNode } from '@shared/types'
import { useNotesStore } from '../stores/notes'
import { useUiStore } from '../stores/ui'
import { useVoice } from '../composables/useVoice'
import NoteCard from './NoteCard.vue'

const notes = useNotesStore()
const ui = useUiStore()
const voice = useVoice()

const inputEl = ref<HTMLInputElement | null>(null)
const scrollEl = ref<HTMLElement | null>(null)
const showTop = ref(false)

/** 「分类树」分组视图：只保留当前可见笔记所属的分类，父分类在前、子分类缩进 */
const groups = computed(() => {
  const map = new Map<string, typeof notes.visible>()
  for (const n of notes.visible) {
    const p = n.category || '未分类'
    if (!map.has(p)) map.set(p, [])
    ;(map.get(p) as typeof notes.visible).push(n)
  }
  const order: Array<{ path: string; label: string; depth: number }> = []
  const walk = (list: CategoryNode[]): void => {
    for (const node of list) {
      if (map.has(node.path)) order.push({ path: node.path, label: node.name, depth: node.depth })
      walk(node.children)
    }
  }
  walk(notes.tree)
  for (const p of map.keys()) {
    if (!order.some((o) => o.path === p)) order.push({ path: p, label: p, depth: 0 })
  }
  return order.map((o) => ({ ...o, items: map.get(o.path) || [] }))
})

watch(
  () => ui.focusSearchAt,
  async () => {
    await nextTick()
    inputEl.value?.focus()
    inputEl.value?.select()
  }
)

watch(
  () => ui.scrollTopAt,
  () => {
    scrollEl.value?.scrollTo({ top: 0, behavior: 'smooth' })
  }
)

function onScroll(): void {
  showTop.value = (scrollEl.value?.scrollTop || 0) > 320
}

function clearQuery(): void {
  notes.query = ''
  notes.exitSearch()
}

/** 已经按某个分类过滤时，卡片上重复出现的同一个分类标签就不再显示 */
function hideCat(note: { category?: string }): boolean {
  if (!notes.category || notes.searchActive) return false
  return String(note.category || '').startsWith(notes.category)
}

async function searchByVoice(): Promise<void> {
  const text = await voice.toggle()
  if (!text) return
  notes.query = text
  await notes.runSearch('ai')
}

async function deleteChecked(): Promise<void> {
  const n = notes.checked.length
  if (!n) return
  try {
    await ElMessageBox.confirm(`将删除 ${n} 条笔记，删除后不可恢复。继续？`, '确认删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      confirmButtonClass: 'el-button--danger',
    })
  } catch {
    return
  }
  const removed = await notes.removeChecked()
  ElMessage.success(`已删除 ${removed} 条`)
}

async function mergeChecked(): Promise<void> {
  const n = notes.checked.length
  if (n < 2) return
  try {
    await ElMessageBox.confirm(
      `把选中的 ${n} 条合并成一条新笔记：正文按记录时间分段，原来的几条会删除（不可撤销）。继续？`,
      '确认合并',
      { type: 'warning', confirmButtonText: '合并', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  await notes.merge([...notes.checked])
}
</script>

<template>
  <section class="col-mid" style="position: relative">
    <div class="mid-top">
      <div class="search-box">
        <span class="search-icon">🔍</span>
        <input
          ref="inputEl"
          v-model="notes.query"
          type="text"
          placeholder="搜索关键词或问一句话 ( / )"
          autocomplete="off"
          @keydown.enter.prevent="notes.runSearch()"
        />
        <button v-if="notes.query" type="button" class="q-clear" title="清空" @click="clearQuery">✕</button>
        <div class="search-modes">
          <button
            type="button"
            class="mode-btn"
            :class="{ primary: notes.searchMode === 'ai' }"
            title="让 AI 理解语义，挑出真正相关的笔记（回车触发）"
            @click="notes.runSearch('ai')"
          >
            ✨ AI
          </button>
          <button
            type="button"
            class="mode-btn"
            :class="{ primary: notes.searchMode === 'local' }"
            title="按字面匹配标题/标签/关键词/正文，不调 AI"
            @click="notes.runSearch('local')"
          >
            字面
          </button>
          <button
            type="button"
            class="mode-btn"
            :disabled="!voice.ready"
            :title="voice.ready ? '语音口述搜索' : '语音转写未启用（设置 → 语音转写）'"
            @click="searchByVoice"
          >
            🎙
          </button>
        </div>
      </div>

      <div v-if="notes.searching || notes.searchError || notes.searchReason" class="search-hint-bar" :class="{ err: !!notes.searchError }">
        <span>
          <template v-if="notes.searching">
            正在检索{{ notes.searchProgress ? `（第 ${notes.searchProgress.done}/${notes.searchProgress.total} 批）` : '' }}…
          </template>
          <template v-else-if="notes.searchError">{{ notes.searchError }}</template>
          <template v-else>{{ notes.searchReason || 'AI 已完成筛选' }}</template>
        </span>
        <button type="button" class="q-clear" title="清除搜索结果" @click="clearQuery">✕</button>
      </div>

      <div class="mid-toolbar">
        <!-- 默认「全部笔记」时不再重复一次左栏的名字，只在有筛选/搜索时显示范围 -->
        <span v-if="notes.category || notes.tag || notes.searchActive" class="scope" :title="notes.scopeLabel">{{ notes.scopeLabel }}</span>
        <span v-else />
        <div class="mid-toolbar-right">
          <button type="button" class="mini-toggle" :class="{ on: ui.showKeys }" title="键盘操作说明" @click="ui.showKeys = !ui.showKeys">
            ⌨ 键盘
          </button>
          <button type="button" class="mini-toggle" :class="{ on: notes.treeMode }" title="在时间流与分类树分组之间切换" @click="notes.toggleTree">
            🌲 分类树
          </button>
          <button type="button" class="mini-toggle" :class="{ on: notes.batchMode }" title="开启批量勾选（合并 / 删除）" @click="notes.toggleBatch">
            ☑ 批量
          </button>
        </div>
      </div>

      <div v-if="notes.batchMode" class="merge-bar">
        <span class="grow">已选 {{ notes.checked.length }} 条</span>
        <button type="button" class="mini-toggle" :disabled="notes.checked.length < 2" @click="mergeChecked">合并所选</button>
        <button type="button" class="mini-toggle" :disabled="!notes.checked.length" @click="deleteChecked">删除所选</button>
        <button type="button" class="mini-toggle" @click="notes.toggleBatch">取消</button>
      </div>

      <div v-if="ui.showKeys" class="keys-pop">
        <div><kbd>↑</kbd><kbd>↓</kbd> 切换笔记，右栏实时预览</div>
        <div><kbd>Enter</kbd> 打开 / 收起详情</div>
        <div><kbd>C</kbd> 复制当前笔记全文 · <kbd>E</kbd> 编辑</div>
        <div><kbd>/</kbd> 定位搜索框 · <kbd>Ctrl+N</kbd> 新建速记</div>
        <div><kbd>Ctrl+Home</kbd> 列表回顶 · <kbd>Esc</kbd> 退出搜索/关闭弹窗</div>
      </div>
    </div>

    <div ref="scrollEl" class="mid-scroll" @scroll="onScroll">
      <div v-if="notes.loading" class="empty"><span class="big">⏳</span>正在读取笔记…</div>

      <template v-else-if="notes.visible.length">
        <template v-if="notes.treeMode">
          <div v-for="g in groups" :key="g.path">
            <div class="list-group-head" :style="{ paddingLeft: `${8 + g.depth * 10}px` }">
              <span>{{ g.label }}</span>
              <span>{{ g.items.length }}</span>
              <span class="bar" />
            </div>
            <NoteCard
              v-for="n in g.items"
              :key="n.id"
              :note="n"
              :active="n.id === notes.selectedId"
              :checkable="notes.batchMode"
              :checked="notes.checked.includes(n.id)"
              :hide-category="hideCat(n)"
              @open="notes.select(n.id)"
              @check="notes.toggleChecked(n.id)"
            />
          </div>
        </template>
        <template v-else>
          <NoteCard
            v-for="n in notes.visible"
            :key="n.id"
            :note="n"
            :active="n.id === notes.selectedId"
            :checkable="notes.batchMode"
            :checked="notes.checked.includes(n.id)"
            :hide-category="hideCat(n)"
            @open="notes.select(n.id)"
            @check="notes.toggleChecked(n.id)"
          />
        </template>
      </template>

      <div v-else-if="notes.loadError" class="empty">
        <span class="big">⚠️</span>
        <div class="err-text">读取笔记失败：{{ notes.loadError }}</div>
        <el-button size="small" @click="notes.load()">重试</el-button>
      </div>

      <div v-else class="empty">
        <span class="big">🗒</span>
        <template v-if="notes.searchActive">没有匹配的笔记，换个说法试试</template>
        <template v-else-if="notes.tag">#{{ notes.tag }} 下还没有笔记</template>
        <template v-else-if="notes.category">{{ notes.category }} 下还没有笔记</template>
        <template v-else>还没有笔记，先在右边写一条</template>
      </div>

      <button v-if="showTop" type="button" class="to-top" title="回到顶部（Ctrl+Home）" @click="ui.scrollTop()">↑</button>
    </div>
  </section>
</template>
