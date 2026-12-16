<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { ImportItem } from '@shared/types'
import { api } from '../api'
import { useUiStore } from '../stores/ui'
import { fmtDateTime } from '../utils/format'
import Icon from './Icon.vue'

const ui = useUiStore()

const open = computed({
  get: () => ui.importing,
  set: (v: boolean) => {
    if (!v) ui.closeImport()
  },
})

const loading = ref(false)
const root = ref('')
const items = ref<ImportItem[]>([])
const checked = ref<string[]>([])
const invalid = ref(0)
const scanError = ref('')
const importing = ref(false)

const allChecked = computed(() => items.value.length > 0 && checked.value.length === items.value.length)
const indeterminate = computed(() => checked.value.length > 0 && checked.value.length < items.value.length)
const duplicateChecked = computed(() => {
  const set = new Set(checked.value)
  return items.value.filter((it) => it.duplicate && set.has(it.rel)).length
})

watch(
  () => ui.importing,
  (v) => {
    if (v) void scan()
  }
)

function reset(): void {
  root.value = ''
  items.value = []
  checked.value = []
  invalid.value = 0
  scanError.value = ''
}

async function scan(): Promise<void> {
  reset()
  loading.value = true
  importing.value = false
  try {
    const r = await api.importer.pick()
    if (r.canceled) {
      ui.closeImport()
      return
    }
    root.value = r.root || ''
    invalid.value = r.invalid || 0
    if (!r.ok) {
      scanError.value = r.error || '扫描失败'
      return
    }
    items.value = r.items
    checked.value = r.items.map((it) => it.rel)
  } catch (e) {
    scanError.value = String((e as Error)?.message || e)
  } finally {
    loading.value = false
  }
}

function toggle(rel: string, on: boolean): void {
  if (on) {
    if (!checked.value.includes(rel)) checked.value = [...checked.value, rel]
  } else {
    checked.value = checked.value.filter((x) => x !== rel)
  }
}

function toggleAll(on: boolean): void {
  checked.value = on ? items.value.map((it) => it.rel) : []
}

function onAllChange(v: unknown): void {
  toggleAll(Boolean(v))
}

function onRowChange(rel: string, v: unknown): void {
  toggle(rel, Boolean(v))
}

async function confirmImport(): Promise<void> {
  if (!checked.value.length || importing.value) return
  importing.value = true
  try {
    const r = await api.importer.confirm(root.value, checked.value)
    const failNote = r.failed.length ? `，${r.failed.length} 条失败` : ''
    if (r.added > 0) {
      ElMessage.success(`已导入 ${r.added} 条，跳过 ${r.skipped} 条${failNote}`)
      ui.closeImport()
    } else if (r.skipped > 0 && !r.failed.length) {
      ElMessage.warning(`没有新增笔记：所选的 ${r.skipped} 条库里都已存在`)
      ui.closeImport()
    } else {
      ElMessage.error(r.error || `导入失败${failNote}`)
    }
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="open"
    class="note-dialog import-dialog"
    modal-class="note-dialog-mask"
    width="min(860px, 90vw)"
    top="5vh"
    :close-on-click-modal="false"
    :close-on-press-escape="!importing"
    :show-close="!importing"
    append-to-body
  >
    <template #header="{ titleId, titleClass }">
      <div class="note-dialog-head">
        <h2 :id="titleId" :class="[titleClass, 'note-dialog-title']">
          <Icon name="upload" />
          <span>导入 Markdown</span>
        </h2>
        <el-button size="small" :disabled="loading || importing" @click="scan">重新选择文件夹</el-button>
      </div>
    </template>

    <div class="import-body">
      <div v-if="loading" class="import-state">
        <Icon name="loader" :size="22" />
        <p>正在选择并读取导出的文件夹…</p>
      </div>

      <div v-else-if="scanError" class="import-state">
        <Icon name="alert-triangle" :size="22" />
        <p>{{ scanError }}</p>
        <el-button type="primary" @click="scan">重新选择文件夹</el-button>
      </div>

      <template v-else>
        <div class="import-summary">
          <div class="import-root" :title="root">{{ root }}</div>
          <div class="import-counts">
            共扫描到 <b>{{ items.length }}</b> 条
            <span v-if="duplicateChecked >= 0 && items.some((it) => it.duplicate)" class="import-dup-note">
              · 其中 {{ items.filter((it) => it.duplicate).length }} 条库里已有
            </span>
            <span v-if="invalid > 0"> · {{ invalid }} 个文件解析失败已忽略</span>
          </div>
        </div>

        <div class="import-toolbar">
          <el-checkbox :model-value="allChecked" :indeterminate="indeterminate" @change="onAllChange">
            全选
          </el-checkbox>
          <span class="import-selected">
            已选 {{ checked.length }} / {{ items.length }} 条
            <template v-if="duplicateChecked > 0">（其中 {{ duplicateChecked }} 条库里已有，导入时会跳过）</template>
          </span>
        </div>

        <div class="import-list" role="list">
          <div
            v-for="it in items"
            :key="it.rel"
            class="import-row"
            :class="{ 'is-checked': checked.includes(it.rel), 'is-dup': it.duplicate }"
            role="listitem"
          >
            <el-checkbox
              :model-value="checked.includes(it.rel)"
              :aria-label="`选择 ${it.title}`"
              @change="onRowChange(it.rel, $event)"
            />
            <div class="import-main">
              <div class="import-title-line">
                <span class="import-title">{{ it.title }}</span>
                <span v-if="it.duplicate" class="import-badge">库里已有 · 将跳过</span>
              </div>
              <div class="import-meta">
                <span>{{ it.category }}</span>
                <span>{{ fmtDateTime(it.createdAt) }}</span>
                <span>{{ it.chars }} 字</span>
                <span v-if="it.tags.length" class="import-tags">#{{ it.tags.join(' #') }}</span>
              </div>
              <div class="import-preview">{{ it.preview || '（正文为空）' }}</div>
              <div class="import-rel" :title="it.rel">{{ it.rel }}</div>
            </div>
          </div>
          <div v-if="!items.length" class="import-state">
            <p>这个文件夹里没有可导入的笔记</p>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="import-foot">
        <span class="import-foot-hint">导入会按原分类、标签和时间新建笔记；库里已有的同一条会自动跳过。</span>
        <div class="import-foot-actions">
          <el-button :disabled="importing" @click="ui.closeImport()">取消</el-button>
          <el-button
            type="primary"
            :loading="importing"
            :disabled="loading || !!scanError || !checked.length"
            @click="confirmImport"
          >
            导入所选 {{ checked.length }} 条
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>
