<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { BulkUpdate } from '@shared/types'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import { flattenTree, normalizeCategoryPath } from '../utils/tree'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()

const applying = ref(false)
const reclassifying = ref(false)
/** 空字符串表示不修改分类 */
const category = ref('')
const addTags = ref<string[]>([])
const removeTags = ref<string[]>([])

const open = computed({
  get: () => ui.bulkDialogOpen,
  set: (v: boolean) => {
    if (!v && (applying.value || reclassifying.value)) return
    if (!v) ui.closeBulkDialog()
  },
})

watch(
  () => ui.bulkDialogOpen,
  (isOpen) => {
    if (!isOpen) return
    category.value = ''
    addTags.value = []
    removeTags.value = []
    applying.value = false
    reclassifying.value = false
  }
)

const selectedIds = computed(() => [...notes.checked])

const categoryOptions = computed(() => {
  const set = new Set<string>()
  for (const n of flattenTree(notes.tree)) set.add(n.path)
  for (const c of settings.categories) set.add(normalizeCategoryPath(c))
  for (const n of notes.all) set.add(n.category || '未分类')
  return [...set].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh'))
})

const tagOptions = computed(() => notes.allTags.map((t) => t.name))

const busy = computed(() => applying.value || reclassifying.value)
const canApply = computed(
  () => !busy.value && (Boolean(category.value) || addTags.value.length > 0 || removeTags.value.length > 0)
)
const hasTags = computed(() => addTags.value.length > 0 || removeTags.value.length > 0)

async function apply(): Promise<void> {
  if (!canApply.value) return
  applying.value = true
  try {
    const payload: BulkUpdate = { ids: selectedIds.value }
    if (category.value) payload.category = category.value
    if (addTags.value.length) payload.addTags = [...addTags.value]
    if (removeTags.value.length) payload.removeTags = [...removeTags.value]
    const ok = await notes.bulkUpdate(payload)
    if (ok) ui.closeBulkDialog()
  } finally {
    applying.value = false
  }
}

async function reclassifySelected(): Promise<void> {
  if (busy.value) return
  const ids = selectedIds.value
  if (!ids.length) return
  if (!settings.aiReady) {
    ElMessage.warning('还没有配置 AI（设置 → AI 服务）')
    return
  }
  try {
    await ElMessageBox.confirm(
      `让 AI 重新归类选中的 ${ids.length} 条笔记？会逐条调用模型，可能耗时并消耗额度。`,
      'AI 重新归类',
      { type: 'info', confirmButtonText: '开始归类', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  reclassifying.value = true
  try {
    const r = await notes.bulkReclassify(ids)
    if (r.failed) {
      ElMessage.warning(`重新归类完成：成功 ${r.done} 条，失败 ${r.failed} 条；失败的已标记，可在「待归类 / 异常」重试`)
    } else {
      ElMessage.success(`已重新归类 ${r.done} 条`)
    }
    notes.checked = []
    notes.batchMode = false
    ui.closeBulkDialog()
  } finally {
    reclassifying.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="open"
    class="note-dialog bulk-dialog"
    modal-class="note-dialog-mask"
    width="min(520px, 92vw)"
    top="14vh"
    append-to-body
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
    :show-close="!busy"
  >
    <template #header="{ titleId, titleClass }">
      <div class="note-dialog-head">
        <h2 :id="titleId" :class="[titleClass, 'note-dialog-title']">
          <Icon name="square-check" />
          <span>批量编辑所选笔记</span>
        </h2>
      </div>
    </template>

    <div class="bulk-body">
      <p class="bulk-desc">将修改已勾选的 {{ selectedIds.length }} 条笔记；留空或不选的项目保持原样。</p>

      <div class="bulk-field">
        <span class="bulk-label">改为分类</span>
        <el-select
          v-model="category"
          filterable
          allow-create
          clearable
          default-first-option
          placeholder="不修改分类（可直接输入新分类）"
          popper-class="settings-popper"
          style="width: 100%"
          :disabled="busy"
        >
          <el-option v-for="c in categoryOptions" :key="c" :label="c" :value="c" />
        </el-select>
      </div>

      <div class="bulk-field">
        <span class="bulk-label">添加标签</span>
        <el-select
          v-model="addTags"
          multiple
          filterable
          allow-create
          default-first-option
          placeholder="选择或输入要添加的标签"
          popper-class="settings-popper"
          style="width: 100%"
          :disabled="busy"
        >
          <el-option v-for="t in tagOptions" :key="t" :label="`#${t}`" :value="t" />
        </el-select>
      </div>

      <div class="bulk-field">
        <span class="bulk-label">移除标签</span>
        <el-select
          v-model="removeTags"
          multiple
          filterable
          allow-create
          default-first-option
          placeholder="选择要移除的标签"
          popper-class="settings-popper"
          style="width: 100%"
          :disabled="busy"
        >
          <el-option v-for="t in tagOptions" :key="t" :label="`#${t}`" :value="t" />
        </el-select>
      </div>

      <p v-if="hasTags" class="bulk-note">同时填写同一个标签时，会先移除再加入（结果为保留该标签）。每条笔记最多保留 5 个标签。</p>

      <div class="bulk-ai">
        <el-button :loading="reclassifying" :disabled="!selectedIds.length || applying" @click="reclassifySelected">
          AI 重新归类所选
        </el-button>
        <span class="bulk-ai-tip">用当前 AI 配置重新生成标题、分类与标签（逐条调用模型）</span>
      </div>
    </div>

    <template #footer>
      <el-button :disabled="busy" @click="ui.closeBulkDialog()">取消</el-button>
      <el-button type="primary" :loading="applying" :disabled="!canApply" @click="apply">应用修改</el-button>
    </template>
  </el-dialog>
</template>
