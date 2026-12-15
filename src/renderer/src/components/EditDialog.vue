<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useNotesStore } from '../stores/notes'
import { useUiStore } from '../stores/ui'
import { flattenTree } from '../utils/tree'
import TagInput from './TagInput.vue'
import MarkdownEditor from './MarkdownEditor.vue'
import Icon from './Icon.vue'

const notes = useNotesStore()
const ui = useUiStore()

const saving = ref(false)
const form = reactive({ title: '', category: '', tags: [] as string[], text: '' })

const open = computed({
  get: () => Boolean(ui.editingId),
  set: (v: boolean) => {
    if (!v) ui.closeEdit()
  },
})

watch(
  () => ui.editing,
  (note) => {
    if (!note) return
    form.title = note.title
    form.category = note.category
    form.tags = [...(note.tags || [])]
    form.text = note.text
  },
  { immediate: true }
)

const categoryOptions = computed(() => {
  const set = new Set<string>(notes.all.map((n) => n.category))
  for (const node of flattenTree(notes.tree)) set.add(node.path)
  return [...set].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh'))
})

const suggestions = computed(() => notes.tags.map((t) => t.name))

async function save(): Promise<void> {
  const note = ui.editing
  if (!note) return
  if (!form.text.trim()) {
    ElMessage.warning('正文不能为空')
    return
  }
  saving.value = true
  // form 是 reactive，form.tags 是响应式数组（Proxy），Electron IPC 结构化克隆
  // 无法处理 Proxy，会报 "An object could not be cloned."。转成纯数据再传。
  const patch = JSON.parse(
    JSON.stringify({
      title: form.title.trim(),
      category: form.category,
      tags: form.tags,
      text: form.text,
    })
  ) as { title: string; category: string; tags: string[]; text: string }
  const r = await notes.update(note.id, patch)
  saving.value = false
  if (r) {
    ElMessage.success('已保存')
    ui.closeEdit()
  }
}
</script>

<template>
  <el-dialog
    v-model="open"
    class="note-dialog edit-dialog"
    modal-class="note-dialog-mask"
    width="min(1120px, 92vw)"
    top="5vh"
    :close-on-click-modal="false"
    append-to-body
  >
    <template #header="{ titleId, titleClass }">
      <div class="note-dialog-head">
        <h2 :id="titleId" :class="[titleClass, 'note-dialog-title']">
          <Icon name="square-pen" />
          <span>编辑笔记</span>
        </h2>
      </div>
    </template>

    <div class="note-form">
      <div class="note-form-row">
        <div class="field">
          <label>标题</label>
          <el-input v-model="form.title" placeholder="一句话说清这条记的是什么" maxlength="60" show-word-limit />
        </div>

        <div class="field">
          <label>分类（可用 / 分层，如 客户A/项目A）</label>
          <el-select
            v-model="form.category"
            filterable
            allow-create
            default-first-option
            placeholder="选已有分类，或直接手填新路径"
            style="width: 100%"
          >
            <el-option v-for="c in categoryOptions" :key="c" :label="c" :value="c" />
          </el-select>
        </div>
      </div>

      <div class="field">
        <label>标签（回车或逗号生成，最多 5 个）</label>
        <TagInput v-model="form.tags" :suggestions="suggestions" />
      </div>

      <div class="field field-body">
        <label>正文（支持 Markdown，可切换分屏或预览）</label>
        <MarkdownEditor v-model="form.text" />
      </div>
    </div>

    <template #footer>
      <el-button @click="ui.closeEdit()">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>
