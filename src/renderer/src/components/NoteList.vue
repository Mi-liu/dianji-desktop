<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { CategoryNode } from '@shared/types'
import { useNotesStore, type SortBy } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import { useVoice } from '../composables/useVoice'
import NoteCard from './NoteCard.vue'
import OnboardingCard from './OnboardingCard.vue'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()
const voice = useVoice()
const retentionDays = computed(() => {
  const n = Number(settings.data?.trashRetentionDays)
  return Number.isFinite(n) ? n : 30
})
/** 保留天数 > 0 时删除进回收站；0 表示「永不保留」，直接彻底删除 */
const trashEnabled = computed(() => retentionDays.value > 0)

const inputEl = ref<HTMLInputElement | null>(null)
const scrollEl = ref<HTMLElement | null>(null)
const showTop = ref(false)

/** 首屏只渲染前 N 条，滚动到底部附近再追加，避免上千条笔记一次性生成大量 DOM */
const PAGE_SIZE = 80
const renderLimit = ref(PAGE_SIZE)
const shownVisible = computed(() => notes.visible.slice(0, renderLimit.value))
const hasMore = computed(() => renderLimit.value < notes.visible.length)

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
  const shownIds = new Set(shownVisible.value.map((n) => n.id))
  return order.map((o) => {
    const items = map.get(o.path) || []
    return { ...o, items, shown: items.filter((n) => shownIds.has(n.id)), count: items.length }
  })
})

/** 骨架屏文案：首次加载 vs 搜索中 */
const skeletonLabel = computed(() => (notes.searching ? '正在检索…' : '正在读取笔记…'))

/** 搜索进度条：done/total 映射到 --p；无进度时不显示，错误态拉满 */
const progressStyle = computed(() => {
  const p = notes.searchProgress
  if (notes.searchError) return { '--p': '100%' }
  if (p && p.total > 0) return { '--p': `${Math.min(100, Math.round((p.done / p.total) * 100))}%` }
  return { '--p': '0%' }
})

/**
 * 筛选范围条只表达「分类 / 标签」；搜索状态由 .search-hint-bar 单独承担，
 * 否则搜索完成后两条提示（AI 说明 + 搜索：xxx）会同时挤在列表上方。
 */
const hasScope = computed(() => !notes.searchActive && Boolean(notes.category || notes.tag))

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

/** 选中项可能被键盘移到尚未渲染的位置：把渲染窗口扩到能覆盖它，再滚进可视区 */
function ensureSelectedRendered(): void {
  const id = notes.selectedId
  if (!id) return
  const idx = notes.visible.findIndex((n) => n.id === id)
  if (idx >= renderLimit.value) renderLimit.value = Math.ceil((idx + 1) / PAGE_SIZE) * PAGE_SIZE
}

// 搜索词 / 筛选范围 / 搜索结果 / 排序方式变化时回到首屏数量
watch(
  () => [notes.searchActive, notes.category, notes.tag, notes.searchNotes, notes.treeMode, notes.sortBy] as const,
  () => {
    renderLimit.value = PAGE_SIZE
    ensureSelectedRendered()
  }
)

function onSortChange(e: Event): void {
  notes.setSortBy((e.target as HTMLSelectElement).value as SortBy)
}

/** 键盘 ↑↓ 选中后把当前行滚进可视区（无动画，避免连发时拖影） */
watch(
  () => notes.selectedId,
  (id) => {
    if (!id) return
    ensureSelectedRendered()
    void nextTick(() => document.getElementById(`nc-${id}`)?.scrollIntoView({ block: 'nearest' }))
  }
)

function onScroll(): void {
  const el = scrollEl.value
  if (!el) return
  showTop.value = el.scrollTop > 320
  // 距底部不到 400px 时追加一页
  if (hasMore.value && el.scrollHeight - el.scrollTop - el.clientHeight < 400) renderLimit.value += PAGE_SIZE
}

function clearQuery(): void {
  notes.query = ''
  notes.exitSearch()
}

function clearScope(): void {
  notes.query = ''
  notes.exitSearch()
  notes.setTag(null)
  if (notes.category) notes.setCategory(null)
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
    if (trashEnabled.value) {
      await ElMessageBox.confirm(`将把 ${n} 条笔记移入回收站，${retentionDays.value} 天内可随时还原。继续？`, '移入回收站', {
        type: 'warning',
        confirmButtonText: '移入回收站',
        cancelButtonText: '取消',
      })
    } else {
      await ElMessageBox.confirm(`将删除 ${n} 条笔记，当前设置为「永不保留」，删除后不可恢复。继续？`, '确认删除', {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
        confirmButtonClass: 'el-button--danger',
      })
    }
  } catch {
    return
  }
  const removed = await notes.removeChecked()
  ElMessage.success(trashEnabled.value ? `已移入回收站 ${removed} 条` : `已删除 ${removed} 条`)
}

async function mergeChecked(): Promise<void> {
  const n = notes.checked.length
  if (n < 2) return
  try {
    await ElMessageBox.confirm(
      trashEnabled.value
        ? `把选中的 ${n} 条合并成一条新笔记：正文按记录时间分段，原来的几条会移入回收站（可在回收站还原）。继续？`
        : `把选中的 ${n} 条合并成一条新笔记：正文按记录时间分段，原来的几条会被直接彻底删除（当前设置为「永不保留」，不可恢复）。继续？`,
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
  <section class="col-mid">
    <div class="mid-top">
      <div class="search-box">
        <Icon name="search" class="search-ico" />
        <input
          ref="inputEl"
          v-model="notes.query"
          type="text"
          placeholder="搜索关键词或问一句话（按 / 聚焦）"
          autocomplete="off"
          @keydown.enter.prevent="notes.runSearch()"
        />
        <button v-if="notes.query" type="button" class="q-clear" title="清空" aria-label="清空搜索" @click="clearQuery">
          <Icon name="x" :size="14" />
        </button>
        <button
          type="button"
          class="search-voice"
          :class="{ on: voice.recording }"
          :disabled="!voice.ready"
          :title="voice.ready ? (voice.recording ? '正在录音，点击结束并搜索' : '语音口述搜索') : '语音转写未启用（设置 → 语音转写）'"
          :aria-label="voice.recording ? '结束语音搜索' : '语音搜索'"
          :aria-pressed="voice.recording"
          @click="searchByVoice"
        >
          <Icon name="mic" :size="15" />
        </button>
      </div>

      <div class="mid-sub">
        <div class="seg" role="group" aria-label="搜索方式">
          <button
            type="button"
            class="seg-btn"
            :class="{ on: notes.searchMode === 'ai' }"
            title="让 AI 理解语义，挑出真正相关的笔记（回车触发）"
            aria-label="AI 语义搜索"
            @click="notes.runSearch('ai')"
          >
            <Icon name="sparkles" :size="14" />
            <span>AI</span>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ on: notes.searchMode === 'local' }"
            title="按字面匹配标题/标签/关键词/正文，不调 AI"
            aria-label="字面搜索"
            @click="notes.runSearch('local')"
          >
            <Icon name="type" :size="14" />
            <span>字面</span>
          </button>
        </div>

        <div class="mid-toolbar-right">
          <select
            class="sort-select"
            :value="notes.sortBy"
            title="列表排序方式（置顶笔记始终在前）"
            aria-label="列表排序方式"
            @change="onSortChange"
          >
            <option value="created">最新创建</option>
            <option value="updated">最近更新</option>
            <option value="title">按标题</option>
          </select>
          <button
            type="button"
            class="tool-btn"
            :class="{ on: ui.showKeys }"
            title="键盘操作说明"
            aria-label="键盘快捷键说明"
            @click="ui.showKeys = !ui.showKeys"
          >
            <Icon name="keyboard" />
          </button>
          <button
            type="button"
            class="tool-btn"
            :class="{ on: notes.treeMode }"
            title="在时间流与分类树分组之间切换"
            aria-label="按分类分组"
            @click="notes.toggleTree"
          >
            <Icon name="list-tree" />
          </button>
          <button
            type="button"
            class="tool-btn"
            :class="{ on: notes.batchMode }"
            title="开启批量勾选（合并 / 删除 / 批量编辑）"
            aria-label="批量选择"
            @click="notes.toggleBatch"
          >
            <Icon name="square-check" />
          </button>
        </div>
      </div>

      <!-- 搜索提示条：提示条文案带分批进度，进度条见 .search-hint-bar::after -->
      <div
        v-if="notes.searching || notes.searchError || notes.searchReason || notes.searchActive"
        class="search-hint-bar"
        :class="{ err: !!notes.searchError }"
        role="status"
        aria-live="polite"
        :style="progressStyle"
      >
        <span :title="notes.searchError || notes.searchReason || ''">
          <template v-if="notes.searching">
            正在检索{{ notes.searchProgress ? `（第 ${notes.searchProgress.done}/${notes.searchProgress.total} 批）` : '' }}…
          </template>
          <template v-else-if="notes.searchError">{{ notes.searchError }}</template>
          <template v-else-if="notes.searchReason">{{ notes.searchReason }}</template>
          <template v-else>搜索「{{ notes.query }}」· 共 {{ notes.visible.length }} 条</template>
        </span>
        <button type="button" class="q-clear" title="清除搜索结果" aria-label="清除搜索结果" @click="clearQuery">
          <Icon name="x" :size="14" />
        </button>
      </div>

      <div v-if="notes.batchMode" class="merge-bar">
        <label
          class="check-all"
          :class="{ disabled: !notes.visible.length || notes.loading || notes.searching }"
          :title="`全选当前列表（${notes.visible.length} 条）`"
        >
          <input
            type="checkbox"
            :checked="notes.allVisibleChecked"
            :indeterminate="notes.someVisibleChecked"
            :disabled="!notes.visible.length || notes.loading || notes.searching"
            @click.prevent="notes.toggleCheckAll()"
          />
          <span>全选</span>
        </label>
        <span class="grow">已选 {{ notes.checked.length }} 条</span>
        <button
          type="button"
          class="mini-toggle"
          :disabled="!notes.checked.length"
          title="批量改分类、加标签或移除标签"
          @click="ui.openBulkDialog()"
        >
          批量编辑
        </button>
        <button type="button" class="mini-toggle" :disabled="notes.checked.length < 2" @click="mergeChecked">合并所选</button>
        <button type="button" class="mini-toggle" :disabled="!notes.checked.length" @click="deleteChecked">删除所选</button>
        <button type="button" class="mini-toggle" @click="notes.toggleBatch">取消</button>
      </div>

      <div v-if="ui.showKeys" class="keys-pop">
        <div><kbd>↑</kbd><kbd>↓</kbd> 切换笔记，右栏实时预览</div>
        <div><kbd>Enter</kbd> 打开详情</div>
        <div><kbd>C</kbd> 复制当前笔记全文 · <kbd>E</kbd> 编辑</div>
        <div><kbd>/</kbd> 定位搜索框 · <kbd>Ctrl+N</kbd> 新建笔记</div>
        <div><kbd>Ctrl+Home</kbd> 列表回顶 · <kbd>Esc</kbd> 退出搜索/关闭弹窗</div>
      </div>
    </div>

    <div ref="scrollEl" class="mid-scroll" @scroll="onScroll">
      <OnboardingCard />

      <div v-if="hasScope" class="list-scope" :title="notes.scopeLabel">
        <span class="scope-text">{{ notes.scopeLabel }}</span>
        <button type="button" class="q-clear" title="清除筛选" aria-label="清除当前筛选" @click="clearScope">
          <Icon name="x" :size="14" />
        </button>
      </div>

      <div class="mid-list" role="listbox" :aria-activedescendant="notes.selectedId ? 'nc-' + notes.selectedId : undefined">
        <template v-if="notes.loading || notes.searching">
          <div class="sk-label" role="presentation">{{ skeletonLabel }}</div>
          <div v-for="i in 3" :key="i" class="sk-row" role="presentation" />
        </template>

        <template v-else-if="notes.visible.length">
          <template v-if="notes.treeMode">
            <template v-for="g in groups" :key="g.path">
              <template v-if="g.shown.length">
                <div class="list-group-head" role="presentation" :style="{ paddingLeft: `${12 + g.depth * 12}px` }">
                  <span>{{ g.label }}</span>
                  <span>{{ g.count }}</span>
                </div>
                <NoteCard
                  v-for="n in g.shown"
                  :key="n.id"
                  :note="n"
                  :active="n.id === notes.selectedId"
                  :checkable="notes.batchMode"
                  :checked="notes.checked.includes(n.id)"
                  :hide-category="hideCat(n)"
                  @open="notes.select(n.id)"
                  @check="notes.toggleChecked(n.id)"
                  @pin="notes.togglePin(n.id)"
                />
              </template>
            </template>
          </template>
          <template v-else>
            <NoteCard
              v-for="n in shownVisible"
              :key="n.id"
              :note="n"
              :active="n.id === notes.selectedId"
              :checkable="notes.batchMode"
              :checked="notes.checked.includes(n.id)"
              :hide-category="hideCat(n)"
              @open="notes.select(n.id)"
              @check="notes.toggleChecked(n.id)"
              @pin="notes.togglePin(n.id)"
            />
          </template>
          <div v-if="hasMore" class="list-more" role="presentation">
            已显示 {{ shownVisible.length }} / {{ notes.visible.length }} 条，继续滚动加载
          </div>
        </template>

        <div v-else-if="notes.loadError" class="empty">
          <span class="empty-icon"><Icon name="alert-triangle" :size="20" /></span>
          <div class="empty-title">读取笔记失败</div>
          <div class="err-text">{{ notes.loadError }}</div>
          <button type="button" class="mini-toggle" @click="notes.load()">重试</button>
        </div>

        <div v-else class="empty">
          <span class="empty-icon">
            <Icon :name="notes.searchError ? 'alert-triangle' : 'file-text'" :size="20" />
          </span>
          <div class="empty-title">
            <template v-if="notes.searchError">检索没有结果</template>
            <template v-else-if="notes.searchActive">没有匹配的笔记</template>
            <template v-else-if="notes.tag">#{{ notes.tag }} 下还没有笔记</template>
            <template v-else-if="notes.category">{{ notes.category }} 下还没有笔记</template>
            <template v-else>还没有笔记</template>
          </div>
          <div class="empty-desc" :class="{ 'err-text': !!notes.searchError }">
            <template v-if="notes.searchError">看上方提示，或换个说法再试</template>
            <template v-else-if="notes.searchActive">换个说法试试</template>
            <template v-else>点左上角「新建笔记」或按 Ctrl+N 写一条</template>
          </div>
        </div>
      </div>

      <button v-if="showTop" type="button" class="to-top" title="回到顶部（Ctrl+Home）" aria-label="回到列表顶部" @click="ui.scrollTop()">
        <Icon name="arrow-up" />
      </button>
    </div>
  </section>
</template>
