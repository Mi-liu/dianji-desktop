<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { Note } from '@shared/types'
import { useNotesStore } from '../stores/notes'
import { relTime } from '../utils/format'

const notes = useNotesStore()
const retrying = ref(false)

async function retryAll(): Promise<void> {
  retrying.value = true
  await notes.retryAll()
  retrying.value = false
}

async function retry(note: Note): Promise<void> {
  await notes.retryAi(note.id)
}

async function remove(note: Note): Promise<void> {
  try {
    await ElMessageBox.confirm(`删除《${note.title}》？删除后不可恢复。`, '确认删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  await notes.remove(note.id)
  ElMessage.success('已删除')
}
</script>

<template>
  <section class="right-pane">
    <div class="pane-scroll">
      <div class="pane-head">
        <h2>AI 归类状态</h2>
        <el-button type="primary" size="small" :loading="retrying" @click="retryAll">🔄 一键重试全部</el-button>
      </div>
      <p class="hint" style="margin: 0 0 6px">
        「AI 分析并保存」是先入库、再后台归类：这里汇总等待中和归类失败的笔记，可以随时手动重试。
      </p>

      <div class="status-head">等待归类 <span class="hint">{{ notes.pending.length }} 条</span></div>
      <div v-for="n in notes.pending" :key="n.id" class="note-card" @click="notes.select(n.id)">
        <div class="body">
          <div class="title"><span class="txt">{{ n.title }}</span><span class="badge warn">归类中</span></div>
          <div class="excerpt">{{ n.text.slice(0, 90) }}</div>
          <div class="meta">
            <span class="cat">{{ n.category }}</span>
            <span>{{ relTime(n.createdAt) }}</span>
            <button type="button" class="mini-toggle" @click.stop="retry(n)">立即归类</button>
          </div>
        </div>
      </div>
      <div v-if="!notes.pending.length" class="empty"><span class="big">✅</span>没有等待归类的笔记</div>

      <div class="status-head">归类失败 <span class="hint">{{ notes.failed.length }} 条</span></div>
      <div v-for="n in notes.failed" :key="n.id" class="note-card" @click="notes.select(n.id)">
        <div class="body">
          <div class="title"><span class="txt">{{ n.title }}</span><span class="badge err">失败</span></div>
          <div class="excerpt" style="color: var(--danger)">{{ n.aiError }}</div>
          <div class="meta">
            <span class="cat">{{ n.category }}</span>
            <span>{{ relTime(n.createdAt) }}</span>
            <button type="button" class="mini-toggle" @click.stop="retry(n)">重试归类</button>
            <button type="button" class="mini-toggle" @click.stop="remove(n)">删除</button>
          </div>
        </div>
      </div>
      <div v-if="!notes.failed.length" class="empty"><span class="big">🎉</span>没有归类失败的笔记</div>
    </div>
  </section>
</template>
