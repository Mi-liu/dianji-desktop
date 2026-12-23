<script setup lang="ts">
import { computed } from 'vue'
import { api } from '../api'
import { useSettingsStore } from '../stores/settings'
import Icon from './Icon.vue'

const settings = useSettingsStore()

const version = computed(() => settings.info?.version || '')
const update = computed(() => settings.update)

const busy = computed(() => {
  const s = update.value?.state
  return s === 'checking' || s === 'downloading'
})
const available = computed(() => update.value?.state === 'available')
const downloaded = computed(() => update.value?.state === 'downloaded')
const progress = computed(() => Math.max(0, Math.min(100, Math.round(update.value?.percent || 0))))
/** 下载阶段失败时版本号还在，重试按钮直接重新下载 */
const failedDownload = computed(() => update.value?.state === 'error' && !!update.value?.version)

const text = computed(() => {
  const u = update.value
  if (!u) return ''
  switch (u.state) {
    case 'checking':
      return '正在检查更新…'
    case 'available':
      return `发现新版本 v${u.version}`
    case 'downloading':
      return `正在下载 v${u.version} ${progress.value}%`
    case 'downloaded':
      return `新版本 v${u.version} 已就绪`
    case 'not-available':
      return u.message || '已是最新版本'
    case 'error':
      return failedDownload.value ? '下载失败' : '检查更新失败'
    case 'not-configured':
      return settings.info?.packaged ? '未配置更新源' : '开发模式不检查更新'
    default:
      return ''
  }
})

async function check(): Promise<void> {
  if (busy.value) return
  await settings.checkUpdate()
}

async function download(): Promise<void> {
  if (busy.value || !update.value?.version) return
  await settings.downloadUpdate()
}

async function ignore(): Promise<void> {
  if (!available.value || !update.value?.version) return
  await settings.ignoreUpdate()
}

function retry(): void {
  if (failedDownload.value) void download()
  else void check()
}

function install(): void {
  api.update.install()
}
</script>

<template>
  <footer class="main-footer">
    <div class="mf-update" :class="`is-${update?.state || 'idle'}`">
      <template v-if="downloaded">
        <span class="mf-dot ok" />
        <span class="mf-text">{{ text }}</span>
        <button type="button" class="mf-btn primary" @click="install">重启更新</button>
      </template>

      <template v-else-if="available">
        <span class="mf-dot live" />
        <span class="mf-text" :title="`新版本 v${update?.version}`">{{ text }}</span>
        <button type="button" class="mf-btn primary" @click="download">下载更新</button>
        <button type="button" class="mf-btn ghost" title="忽略此版本，不再自动提示" @click="ignore">忽略</button>
      </template>

      <template v-else-if="busy">
        <span class="mf-dot live" />
        <span class="mf-text">{{ text }}</span>
        <span v-if="update?.state === 'downloading'" class="mf-bar" aria-hidden="true">
          <i :style="{ width: `${progress}%` }" />
        </span>
      </template>

      <template v-else-if="update?.state === 'error'">
        <span class="mf-dot err" />
        <span class="mf-text" :title="update.message">{{ text }}</span>
        <button type="button" class="mf-btn" @click="retry">{{ failedDownload ? '重试下载' : '重试' }}</button>
      </template>

      <template v-else-if="update?.state === 'not-available'">
        <span class="mf-dot ok" />
        <span class="mf-text" :title="update.message">{{ text }}</span>
        <button type="button" class="mf-btn" @click="check">重新检查</button>
      </template>

      <template v-else-if="update?.state === 'not-configured'">
        <span class="mf-text">{{ text }}</span>
      </template>

      <template v-else>
        <button type="button" class="mf-btn ghost" :disabled="busy" title="检查更新" @click="check">
          <Icon name="refresh-cw" :size="12" />
          <span>检查更新</span>
        </button>
      </template>
    </div>

    <span class="mf-version" :title="`典记桌面版${version ? ` v${version}` : ''}`">典记 v{{ version }}</span>
  </footer>
</template>
