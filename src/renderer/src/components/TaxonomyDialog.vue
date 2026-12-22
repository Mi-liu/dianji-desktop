<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import { flattenTree, normalizeCategoryPath } from '../utils/tree'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const ui = useUiStore()

const open = computed({
  get: () => ui.taxonomyOpen,
  set: (v: boolean) => {
    if (!v) ui.closeTaxonomy()
  },
})

/** 正在处理的条目键，防止重复点击 */
const busy = ref('')

interface CategoryRow {
  path: string
  name: string
  depth: number
  total: number
}

/** 分类行：树里实际存在的分类 + 设置里声明但还没有笔记的分类 */
const categoryRows = computed<CategoryRow[]>(() => {
  const rows: CategoryRow[] = flattenTree(notes.tree).map((n) => ({
    path: n.path,
    name: n.name,
    depth: n.depth,
    total: n.total,
  }))
  const seen = new Set(rows.map((r) => r.path))
  const extras: CategoryRow[] = []
  for (const raw of settings.categories) {
    const p = normalizeCategoryPath(raw)
    const segs = p.split('/')
    for (let i = 1; i <= segs.length; i++) {
      const sub = segs.slice(0, i).join('/')
      if (seen.has(sub)) continue
      seen.add(sub)
      extras.push({ path: sub, name: segs[i - 1], depth: i - 1, total: 0 })
    }
  }
  extras.sort((a, b) => a.path.localeCompare(b.path, 'zh'))
  return [...rows, ...extras]
})

const tagRows = computed(() => notes.allTags)

function promptInput(title: string, message: string, initial: string, validate: (value: string) => string): Promise<string | null> {
  return ElMessageBox.prompt(message, title, {
    inputValue: initial,
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    inputValidator: (value: string) => validate(String(value ?? '')) || true,
  })
    .then(({ value }) => String(value).trim())
    .catch(() => null)
}

function rawTag(input: string): string {
  return input.trim().replace(/^#+/, '').trim()
}

async function renameTag(tag: string, count: number): Promise<void> {
  const next = await promptInput(
    `重命名标签 #${tag}`,
    `当前有 ${count} 条笔记使用这个标签。输入新标签名；如果新标签已存在，会自动合并。`,
    tag,
    (v) => {
      const t = rawTag(v)
      if (!t) return '标签不能为空'
      if (t.length > 12) return '标签最长 12 个字符'
      if (t === tag) return '和原标签相同'
      return ''
    }
  )
  if (next === null) return
  const clean = rawTag(next)
  busy.value = `tag:${tag}`
  try {
    const r = await api.taxonomy.renameTag(tag, clean)
    if (!r.ok) {
      ElMessage.error(r.error || '重命名失败')
      return
    }
    if (notes.tag === tag) notes.tag = clean
    ElMessage.success(r.updated ? `已更新 ${r.updated} 条笔记的标签` : '没有笔记使用这个标签')
    await notes.load()
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    busy.value = ''
  }
}

async function removeTag(tag: string, count: number): Promise<void> {
  try {
    await ElMessageBox.confirm(`从 ${count} 条笔记中移除标签 #${tag}？笔记本身不会被删除。`, '删除标签', {
      type: 'warning',
      confirmButtonText: '删除标签',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  busy.value = `tag:${tag}`
  try {
    const r = await api.taxonomy.deleteTag(tag)
    if (!r.ok) {
      ElMessage.error(r.error || '删除失败')
      return
    }
    if (notes.tag === tag) notes.tag = null
    ElMessage.success(r.updated ? `已从 ${r.updated} 条笔记中移除标签` : '没有笔记使用这个标签')
    await notes.load()
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    busy.value = ''
  }
}

async function renameCategory(row: CategoryRow): Promise<void> {
  const next = await promptInput(
    `重命名分类「${row.path}」`,
    '输入新的分类路径（用 / 分层，如 客户A/项目A）；子分类会一起改名，目标分类已存在时自动合并。',
    row.path,
    (v) => {
      const t = v.trim()
      if (!t) return '分类不能为空'
      const normalized = normalizeCategoryPath(t)
      if (normalized === '未分类') return '不能重命名为「未分类」'
      if (normalized === row.path) return '和原分类相同'
      if (normalized.startsWith(row.path + '/')) return '不能移动到它自己的子分类下'
      return ''
    }
  )
  if (next === null) return
  const nextPath = normalizeCategoryPath(next)
  busy.value = `cat:${row.path}`
  try {
    const r = await api.taxonomy.renameCategory(row.path, nextPath)
    if (!r.ok) {
      ElMessage.error(r.error || '重命名失败')
      return
    }
    if (notes.category && (notes.category === row.path || notes.category.startsWith(row.path + '/'))) {
      notes.category = nextPath + notes.category.slice(row.path.length)
    }
    ElMessage.success(r.updated ? `已更新 ${r.updated} 条笔记的分类` : '分类已重命名')
    await notes.load()
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    busy.value = ''
  }
}

async function removeCategory(row: CategoryRow): Promise<void> {
  const segs = row.path.split('/')
  const target = segs.length > 1 ? segs.slice(0, -1).join('/') : '未分类'
  const tip = row.total
    ? `分类「${row.path}」及其子分类下的 ${row.total} 条笔记会移动到「${target}」，并从分类清单中移除该分类。笔记本身不会被删除。`
    : `将从分类清单中移除「${row.path}」（该分类下当前没有笔记）。`
  try {
    await ElMessageBox.confirm(tip, '删除分类', {
      type: 'warning',
      confirmButtonText: '删除分类',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  busy.value = `cat:${row.path}`
  try {
    const r = await api.taxonomy.deleteCategory(row.path)
    if (!r.ok) {
      ElMessage.error(r.error || '删除失败')
      return
    }
    if (notes.category && (notes.category === row.path || notes.category.startsWith(row.path + '/'))) {
      notes.category = null
    }
    ElMessage.success(r.updated ? `已删除分类，${r.updated} 条笔记移动到「${r.movedTo}」` : '已删除分类')
    await notes.load()
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <el-dialog
    v-model="open"
    class="note-dialog taxonomy-dialog"
    modal-class="note-dialog-mask"
    width="min(680px, 92vw)"
    top="10vh"
    append-to-body
  >
    <template #header="{ titleId, titleClass }">
      <div class="note-dialog-head">
        <h2 :id="titleId" :class="[titleClass, 'note-dialog-title']">
          <Icon name="tag" />
          <span>标签与分类管理</span>
        </h2>
      </div>
    </template>

    <div class="tax-body">
      <div class="tax-tabs seg" role="tablist" aria-label="管理范围">
        <button
          type="button"
          role="tab"
          class="seg-btn"
          :class="{ on: ui.taxonomyTab === 'category' }"
          :aria-selected="ui.taxonomyTab === 'category'"
          @click="ui.taxonomyTab = 'category'"
        >
          分类目录（{{ categoryRows.length }}）
        </button>
        <button
          type="button"
          role="tab"
          class="seg-btn"
          :class="{ on: ui.taxonomyTab === 'tag' }"
          :aria-selected="ui.taxonomyTab === 'tag'"
          @click="ui.taxonomyTab = 'tag'"
        >
          标签（{{ tagRows.length }}）
        </button>
      </div>

      <p v-if="ui.taxonomyTab === 'category'" class="tax-desc">
        重命名会把该分类及子分类下的笔记一起改到新路径；删除会把笔记移到上一级分类（顶级分类移到「未分类」）。改动包含回收站里的笔记。
      </p>
      <p v-else class="tax-desc">
        重命名会同步替换所有笔记里的旧标签，新标签已存在时自动合并；删除只移除标签，不会删除笔记。改动包含回收站里的笔记。
      </p>

      <div class="tax-list" role="list">
        <template v-if="ui.taxonomyTab === 'category'">
          <div v-for="row in categoryRows" :key="row.path" class="tax-row" role="listitem">
            <span class="tax-name" :title="row.path" :style="{ paddingLeft: `${row.depth * 14}px` }">
              <span class="tax-label">{{ row.name }}</span>
              <span class="tax-count">{{ row.total }} 条</span>
            </span>
            <template v-if="row.path !== '未分类'">
              <button
                type="button"
                class="tax-act"
                :disabled="busy === `cat:${row.path}`"
                @click="renameCategory(row)"
              >
                重命名
              </button>
              <button
                type="button"
                class="tax-act danger"
                :disabled="busy === `cat:${row.path}`"
                @click="removeCategory(row)"
              >
                删除
              </button>
            </template>
            <span v-else class="tax-lock">默认分类</span>
          </div>
          <div v-if="!categoryRows.length" class="tax-empty">还没有分类</div>
        </template>

        <template v-else>
          <div v-for="row in tagRows" :key="row.name" class="tax-row" role="listitem">
            <span class="tax-name" :title="`#${row.name}`">
              <span class="tax-label">#{{ row.name }}</span>
              <span class="tax-count">{{ row.count }} 条</span>
            </span>
            <button
              type="button"
              class="tax-act"
              :disabled="busy === `tag:${row.name}`"
              @click="renameTag(row.name, row.count)"
            >
              重命名 / 合并
            </button>
            <button
              type="button"
              class="tax-act danger"
              :disabled="busy === `tag:${row.name}`"
              @click="removeTag(row.name, row.count)"
            >
              删除
            </button>
          </div>
          <div v-if="!tagRows.length" class="tax-empty">还没有标签</div>
        </template>
      </div>
    </div>

    <template #footer>
      <el-button @click="ui.closeTaxonomy()">关闭</el-button>
    </template>
  </el-dialog>
</template>
