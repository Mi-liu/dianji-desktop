<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { NoteSummary } from '@shared/types'
import { useNotesStore } from '../stores/notes'
import { useSettingsStore } from '../stores/settings'
import { relTime } from '../utils/format'
import Icon from './Icon.vue'

const notes = useNotesStore()
const settings = useSettingsStore()
const retentionDays = computed(() => {
  const n = Number(settings.data?.trashRetentionDays)
  return Number.isFinite(n) ? n : 30
})
/** 保留天数 > 0 时删除进回收站；0 表示「永不保留」，直接彻底删除 */
const trashEnabled = computed(() => retentionDays.value > 0)
const retrying = ref(false)
const includeOrganized = ref(false)

/** 已被 AI 整理过正文的笔记数 */
const organizedCount = computed(() => notes.all.filter((n) => n.aiOrganized).length)
const organizeProgress = computed(() => notes.organizeProgress)
const organizePct = computed(() => {
  const p = organizeProgress.value
  if (!p || !p.total) return 0
  return Math.min(100, Math.round((p.done / p.total) * 100))
})
const organizeFailedItems = computed(() => organizeProgress.value?.failedItems || [])

function organizeTargets(): number {
  return notes.all.filter((n) => !n.aiPending && (includeOrganized.value || !n.aiOrganized)).length
}

async function organizeAll(): Promise<void> {
  const count = organizeTargets()
  if (!count) {
    ElMessage.info(includeOrganized.value ? '没有可整理的笔记' : '所有笔记都已整理过，可勾选「包含已整理过的」重新整理')
    return
  }
  try {
    await ElMessageBox.confirm(
      `将逐条调用 AI 把 ${count} 条笔记的正文整理成 Markdown。整理结果会直接覆盖当前正文，不保留原始笔记。\n` +
        '每条都要请求一次模型，数量多时请耐心等待。',
      'AI 整理全部笔记',
      { type: 'info', confirmButtonText: '开始整理', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  await notes.organizeAll(includeOrganized.value)
}

async function cancelOrganize(): Promise<void> {
  await notes.cancelOrganize()
  ElMessage.info('已请求停止，当前这条完成后结束')
}

async function retryFailedOrganize(): Promise<void> {
  await notes.retryFailedOrganize()
}

async function retryAll(): Promise<void> {
  retrying.value = true
  await notes.retryAll()
  retrying.value = false
}

async function retry(note: NoteSummary): Promise<void> {
  await notes.retryAi(note.id)
}

async function remove(note: NoteSummary): Promise<void> {
  try {
    if (trashEnabled.value) {
      await ElMessageBox.confirm(`将《${note.title}》移入回收站？${retentionDays.value} 天内可随时还原。`, '移入回收站', {
        type: 'warning',
        confirmButtonText: '移入回收站',
        cancelButtonText: '取消',
      })
    } else {
      await ElMessageBox.confirm(`确定删除《${note.title}》？当前设置为「永不保留」，删除后不可恢复。`, '确认删除', {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
        confirmButtonClass: 'el-button--danger',
      })
    }
  } catch {
    return
  }
  await notes.remove(note.id)
  ElMessage.success(trashEnabled.value ? '已移入回收站' : '已删除')
}
</script>

<template>
  <section class="right-pane">
    <div class="pane-scroll">
      <div class="pane-wrap">
        <div class="pane-head">
          <h2><Icon name="clock" /><span>AI 归类状态</span></h2>
          <el-button :loading="retrying" @click="retryAll">
            <Icon name="refresh-cw" />
            <span>一键重试全部</span>
          </el-button>
        </div>
        <p class="hint" style="max-width: 60ch; margin: 0 0 20px">
          「AI 分析并保存」是先入库、再后台归类：这里汇总等待中和归类失败的笔记，可以随时手动重试。
        </p>

        <div class="status-head">
          AI 整理正文
          <span class="count-pill">已整理 {{ organizedCount }} / {{ notes.all.length }} 条</span>
        </div>
        <div class="organize-all-box">
          <p class="hint" style="margin: 0">
            逐条把现有笔记的正文整理成易读的 Markdown（表格 / 小标题 / 连接串），整理结果会直接覆盖当前正文，不保留原始笔记。 超过 6000
            字或内容本身已清晰的会跳过；等待归类的笔记先不动。
          </p>
          <div class="organize-all-row">
            <el-checkbox v-model="includeOrganized" :disabled="notes.organizing" size="small">
              包含已整理过的（在当前正文上重新整理）
            </el-checkbox>
            <div class="organize-all-actions">
              <el-button v-if="notes.organizing" @click="cancelOrganize">停止</el-button>
              <el-button type="primary" :loading="notes.organizing" :disabled="!notes.all.length" @click="organizeAll">
                <Icon name="sparkles" />
                <span>{{ notes.organizing ? '正在整理…' : '用 AI 整理全部笔记' }}</span>
              </el-button>
            </div>
          </div>
          <div v-if="organizeProgress" class="organize-all-progress">
            <el-progress :percentage="organizePct" :stroke-width="6" :show-text="false" />
            <div class="organize-all-line">
              <span v-if="organizeProgress.running">
                {{ organizeProgress.retryingFailed ? '正在重试失败项' : '正在整理' }} {{ organizeProgress.done + 1 }} /
                {{ organizeProgress.total }} · {{ organizeProgress.currentTitle || '…' }}
              </span>
              <span v-else>
                {{ organizeProgress.retryingFailed ? '重试结束' : '本轮结束' }}（{{ organizeProgress.done }} /
                {{ organizeProgress.total }}）：整理 {{ organizeProgress.organized }} 条，跳过 {{ organizeProgress.skipped }} 条，失败
                {{ organizeProgress.failed }} 条
              </span>
              <span class="organize-all-counts">
                成功 {{ organizeProgress.organized }} · 跳过 {{ organizeProgress.skipped }} · 失败 {{ organizeProgress.failed }}
              </span>
            </div>
            <div v-if="organizeFailedItems.length" class="organize-all-failed">
              <div class="organize-all-failed-head">
                <span>以下 {{ organizeFailedItems.length }} 条整理失败，可以只重试失败项（不会动已成功或跳过的笔记）：</span>
                <el-button
                  size="small"
                  plain
                  :loading="organizeProgress.running"
                  :disabled="organizeProgress.running"
                  @click="retryFailedOrganize"
                >
                  <Icon name="refresh-cw" />
                  <span>重试失败项</span>
                </el-button>
              </div>
              <ul class="organize-all-failed-list">
                <li v-for="item in organizeFailedItems" :key="item.id">
                  <button type="button" class="organize-all-failed-title" :title="`打开《${item.title}》`" @click="notes.select(item.id)">
                    {{ item.title }}
                  </button>
                  <span class="organize-all-failed-err">{{ item.error }}</span>
                </li>
              </ul>
            </div>
            <div v-else-if="organizeProgress.lastError" class="organize-all-err">最近错误：{{ organizeProgress.lastError }}</div>
          </div>
        </div>

        <div class="status-head">
          等待归类 <span class="count-pill">{{ notes.pending.length }} 条</span>
        </div>
        <div v-for="n in notes.pending" :key="n.id" class="note-card sm" @click="notes.select(n.id)">
          <div class="body">
            <div class="title">
              <span class="txt">{{ n.title }}</span
              ><span class="badge warn">归类中</span>
            </div>
            <div class="excerpt">{{ n.excerpt || n.summary }}</div>
            <div class="meta">
              <span class="cat">{{ n.category }}</span>
              <span>{{ relTime(n.createdAt) }}</span>
              <button type="button" class="mini-toggle" @click.stop="retry(n)">立即归类</button>
            </div>
          </div>
        </div>
        <div v-if="!notes.pending.length" class="empty compact">
          <span class="empty-icon"><Icon name="check-circle" :size="20" /></span>
          <div class="empty-title">没有等待归类的笔记</div>
        </div>

        <div class="status-head">
          归类失败 <span class="count-pill">{{ notes.failed.length }} 条</span>
        </div>
        <div v-for="n in notes.failed" :key="n.id" class="note-card sm" @click="notes.select(n.id)">
          <div class="body">
            <div class="title">
              <span class="txt">{{ n.title }}</span
              ><span class="badge err">失败</span>
            </div>
            <div class="excerpt" style="color: var(--danger)">{{ n.aiError }}</div>
            <div class="meta">
              <span class="cat">{{ n.category }}</span>
              <span>{{ relTime(n.createdAt) }}</span>
              <button type="button" class="mini-toggle" @click.stop="retry(n)">重试归类</button>
              <button type="button" class="mini-toggle danger" @click.stop="remove(n)">删除</button>
            </div>
          </div>
        </div>
        <div v-if="!notes.failed.length" class="empty compact">
          <span class="empty-icon"><Icon name="inbox" :size="20" /></span>
          <div class="empty-title">没有归类失败的笔记</div>
        </div>
      </div>
    </div>
  </section>
</template>
