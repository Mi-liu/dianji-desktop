<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { Note } from '@shared/types'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { fmtDateTime, oneLine } from '../utils/format'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()

const DAY_MS = 24 * 60 * 60 * 1000

/** 每分钟刷新一次，让「剩余天数」在窗口长时间打开时也保持准确 */
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 60_000)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})

const retentionDays = computed(() => {
  const n = Number(settings.data?.trashRetentionDays)
  return Number.isFinite(n) ? n : 30
})
/** 保留天数 > 0 时删除进回收站；0 表示「永不保留」，回收站不再产生新条目 */
const trashEnabled = computed(() => retentionDays.value > 0)

function remainDays(n: Note): number {
  const at = Number(n.deletedAt) || 0
  return Math.max(0, Math.ceil((at + retentionDays.value * DAY_MS - now.value) / DAY_MS))
}

function remainLabel(n: Note): string {
  if (!trashEnabled.value) return '永不保留'
  const d = remainDays(n)
  return d <= 0 ? '即将清理' : `剩 ${d} 天`
}

async function restore(n: Note): Promise<void> {
  await notes.restore(n.id)
}

async function purge(n: Note): Promise<void> {
  try {
    await ElMessageBox.confirm(`彻底删除《${n.title || '无标题'}》后将无法恢复，继续？`, '彻底删除', {
      type: 'warning',
      confirmButtonText: '彻底删除',
      cancelButtonText: '取消',
      confirmButtonClass: 'el-button--danger',
    })
  } catch {
    return
  }
  await notes.purge(n.id)
}

async function restoreAll(): Promise<void> {
  if (!notes.trash.length) return
  await notes.restoreAll()
}

async function emptyAll(): Promise<void> {
  const n = notes.trash.length
  if (!n) return
  try {
    await ElMessageBox.confirm(`将彻底删除回收站里的 ${n} 条笔记，删除后无法恢复。继续？`, '清空回收站', {
      type: 'warning',
      confirmButtonText: '清空',
      cancelButtonText: '取消',
      confirmButtonClass: 'el-button--danger',
    })
  } catch {
    return
  }
  const purged = await notes.emptyTrash()
  ElMessage.success(`已清空回收站（${purged} 条）`)
}
</script>

<template>
  <section class="right-pane trash-pane">
    <div class="pane-scroll">
      <div class="pane-wrap">
        <div class="pane-head">
          <h2><Icon name="trash" /><span>回收站</span></h2>
          <div class="trash-actions">
            <el-button size="small" :disabled="!notes.trash.length" @click="restoreAll">全部还原</el-button>
            <el-button size="small" type="danger" plain :disabled="!notes.trash.length" @click="emptyAll">
              清空回收站
            </el-button>
          </div>
        </div>
        <p class="hint" style="max-width: 62ch; margin: 0 0 20px">
          <template v-if="trashEnabled">
            删除的笔记会先放在这里，保留 {{ retentionDays }} 天后自动彻底删除（可在「设置 → 数据」里修改）。
          </template>
          <template v-else>
            当前设置为「永不保留」，删除的笔记不会进入回收站，而是直接彻底删除（可在「设置 → 数据」里修改）。
          </template>
        </p>

        <div v-for="n in notes.trash" :key="n.id" class="note-card sm trash-card">
          <div class="body">
            <div class="title">
              <span class="txt">{{ n.title || '无标题' }}</span>
              <span class="badge" :class="{ err: remainDays(n) <= 1 }">{{ remainLabel(n) }}</span>
            </div>
            <div class="excerpt" :title="oneLine(n.text, 200)">{{ oneLine(n.text, 90) }}</div>
            <div class="meta">
              <span class="cat">{{ n.category }}</span>
              <span>删除于 {{ fmtDateTime(n.deletedAt) }}</span>
              <button type="button" class="mini-toggle" @click="restore(n)">还原</button>
              <button type="button" class="mini-toggle danger" @click="purge(n)">彻底删除</button>
            </div>
          </div>
        </div>

        <div v-if="!notes.trash.length" class="empty compact">
          <span class="empty-icon"><Icon name="trash" :size="20" /></span>
          <div class="empty-title">回收站是空的</div>
          <div class="empty-desc">
            {{ trashEnabled ? '删除的笔记会先放到这里，超过保留天数后自动清理' : '已设置为「永不保留」，删除的笔记会直接被彻底删除' }}
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
