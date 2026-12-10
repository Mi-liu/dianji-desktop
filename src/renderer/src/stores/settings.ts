import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import type { AppInfo, McpStatus, ProviderPreset, Settings, UpdateStatus } from '@shared/types'
import { api } from '../api'

export const useSettingsStore = defineStore('settings', () => {
  const data = ref<Settings | null>(null)
  const presets = ref<ProviderPreset[]>([])
  const info = ref<AppInfo | null>(null)
  const mcp = ref<McpStatus | null>(null)
  const update = ref<UpdateStatus | null>(null)
  const dark = ref(false)
  const aiReady = ref(false)
  const ready = ref(false)

  const theme = computed(() => data.value?.theme || 'blue')
  const categories = computed(() => data.value?.categories || [])

  function applyTheme(): void {
    const el = document.documentElement
    el.dataset.theme = theme.value
    el.classList.toggle('dark', dark.value)
  }

  async function refreshAi(): Promise<void> {
    try {
      const s = await api.ai.status()
      aiReady.value = s.ready
    } catch {
      aiReady.value = false
    }
  }

  async function init(): Promise<void> {
    const [s, p, i, t] = await Promise.all([api.settings.get(), api.settings.presets(), api.app.info(), api.app.theme()])
    data.value = s
    presets.value = p
    info.value = i
    dark.value = t.dark
    applyTheme()
    await refreshAi()
    mcp.value = await api.mcp.status()
    update.value = await api.update.status()

    window.api.on.themeChanged((payload) => {
      dark.value = payload.dark
      applyTheme()
    })
    window.api.on.settingsChanged((next) => {
      data.value = next
      applyTheme()
      void refreshAi()
    })
    window.api.on.mcpStatus((next) => {
      mcp.value = next
    })
    window.api.on.updateStatus((next) => {
      update.value = next
    })
    ready.value = true
  }

  async function save(patch: Partial<Settings>): Promise<void> {
    const r = await api.settings.save(patch)
    data.value = r.settings
    applyTheme()
    await refreshAi()
    if (r.hotkeyError) ElMessage.warning(r.hotkeyError)
  }

  async function applyProvider(id: string): Promise<void> {
    data.value = await api.settings.applyProvider(id)
    applyTheme()
  }

  async function setTheme(name: Settings['theme']): Promise<void> {
    // 先本地生效（点一下立刻变），再落盘
    if (data.value) data.value.theme = name
    applyTheme()
    await save({ theme: name })
  }

  async function setDarkMode(mode: Settings['darkMode']): Promise<void> {
    const r = await api.app.setTheme(mode)
    dark.value = r.dark
    applyTheme()
    await save({ darkMode: mode })
  }

  async function reset(): Promise<void> {
    data.value = await api.settings.reset()
    applyTheme()
  }

  async function restartMcp(): Promise<void> {
    mcp.value = await api.mcp.restart()
  }

  async function checkUpdate(): Promise<void> {
    update.value = await api.update.check()
  }

  return {
    data,
    presets,
    info,
    mcp,
    update,
    dark,
    aiReady,
    ready,
    theme,
    categories,
    init,
    save,
    applyProvider,
    setTheme,
    setDarkMode,
    refreshAi,
    reset,
    restartMcp,
    checkUpdate,
  }
})
