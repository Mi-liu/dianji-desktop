import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import type {
  AppInfo,
  CustomTheme,
  McpStatus,
  ProviderPreset,
  Settings,
  ThemeTextMode,
  UpdateStatus,
} from '@shared/types'
import { api } from '../api'
import {
  applyThemeToDocument,
  MAX_CUSTOM_THEMES,
  MAX_CUSTOM_THEME_NAME,
  makeCustomThemeId,
  normalizeHex,
} from '../utils/theme'

export const useSettingsStore = defineStore('settings', () => {
  const data = ref<Settings | null>(null)
  const presets = ref<ProviderPreset[]>([])
  const info = ref<AppInfo | null>(null)
  const mcp = ref<McpStatus | null>(null)
  const update = ref<UpdateStatus | null>(null)
  const dark = ref(false)
  const aiReady = ref(false)
  const ready = ref(false)
  /** 调色盘拖动中的临时预览：只改 DOM，不污染已保存的主题 */
  const preview = ref<{ color: string; text: ThemeTextMode } | null>(null)

  const theme = computed(() => data.value?.theme || 'blue')
  const customThemes = computed(() => data.value?.customThemes || [])
  const categories = computed(() => data.value?.categories || [])

  function normalizeTextMode(input: unknown): ThemeTextMode {
    return input === 'white' || input === 'black' ? input : 'auto'
  }

  function resolveTheme(name: string): { color?: string; text: ThemeTextMode } {
    const found = customThemes.value.find((t) => t.id === name)
    return found ? { color: found.color, text: normalizeTextMode(found.text) } : { text: 'auto' }
  }

  function applyTheme(): void {
    const el = document.documentElement
    if (preview.value) {
      applyThemeToDocument(el, 'custom:preview', preview.value.color, dark.value, preview.value.text)
      return
    }
    const current = resolveTheme(theme.value)
    applyThemeToDocument(el, theme.value, current.color, dark.value, current.text)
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

  async function refresh(): Promise<void> {
    const [s, i, t] = await Promise.all([api.settings.get(), api.app.info(), api.app.theme()])
    data.value = s
    info.value = i
    dark.value = t.dark
    applyTheme()
    await refreshAi()
    mcp.value = await api.mcp.status()
  }

  async function save(patch: Partial<Settings>): Promise<void> {
    // Vue reactive 对象（设置表单里的 categories / windowBounds 等嵌套值）无法被
    // Electron 的结构化克隆算法处理，直接跨 IPC 会抛 "An object could not be cloned."。
    // Settings 全是纯数据，JSON 往返一次转成普通对象即可安全传入。
    const plain = JSON.parse(JSON.stringify(patch)) as Partial<Settings>
    const r = await api.settings.save(plain)
    data.value = r.settings
    applyTheme()
    await refreshAi()
    if (r.hotkeyError) ElMessage.warning(r.hotkeyError)
  }

  async function applyProvider(id: string): Promise<void> {
    data.value = await api.settings.applyProvider(id)
    applyTheme()
  }

  /** 切换到指定主题（内置色或某条自定义主题） */
  async function setTheme(name: Settings['theme']): Promise<void> {
    // 先本地生效（点一下立刻变），再落盘
    preview.value = null
    if (data.value) data.value.theme = name
    applyTheme()
    await save({ theme: name })
  }

  /** 取色盘拖动中的实时预览：只改 DOM，不保存；点「添加/保存」才落盘 */
  function previewCustomColor(input: string, textMode: ThemeTextMode = 'auto'): void {
    const hex = normalizeHex(input)
    if (!hex) return
    const mode = normalizeTextMode(textMode)
    if (preview.value && preview.value.color === hex && preview.value.text === mode) return
    preview.value = { color: hex, text: mode }
    applyTheme()
  }

  function cancelPreview(): void {
    if (!preview.value) return
    preview.value = null
    applyTheme()
  }

  /** 新建一条自定义主题并立即启用，可重复多次添加多个 */
  async function addCustomTheme(input: { name?: string; color: string; text?: ThemeTextMode }): Promise<void> {
    const hex = normalizeHex(input.color)
    if (!hex || !data.value) return
    if (customThemes.value.length >= MAX_CUSTOM_THEMES) {
      ElMessage.warning(`自定义主题最多 ${MAX_CUSTOM_THEMES} 个`)
      return
    }
    let name = String(input.name || '').trim().slice(0, MAX_CUSTOM_THEME_NAME)
    if (!name) {
      const used = new Set(customThemes.value.map((t) => t.name))
      let n = customThemes.value.length + 1
      while (used.has(`自定义 ${n}`)) n++
      name = `自定义 ${n}`
    }
    const item: CustomTheme = {
      id: makeCustomThemeId(),
      name,
      color: hex,
      text: normalizeTextMode(input.text),
    }
    const next = [...customThemes.value.map((t) => ({ ...t })), item]
    data.value.customThemes = next
    data.value.theme = item.id
    preview.value = null
    applyTheme()
    try {
      await save({ customThemes: next, theme: item.id })
      ElMessage.success(`已添加主题「${name}」`)
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
    }
  }

  /** 修改某条自定义主题的名称 / 颜色 / 主色文字颜色 */
  async function updateCustomTheme(
    id: string,
    patch: { name?: string; color?: string; text?: ThemeTextMode },
  ): Promise<void> {
    if (!data.value) return
    const idx = data.value.customThemes.findIndex((t) => t.id === id)
    if (idx < 0) return
    const prev = data.value.customThemes[idx]
    let color = prev.color
    if (patch.color !== undefined) {
      const hex = normalizeHex(patch.color)
      if (!hex) return
      color = hex
    }
    const rawName = patch.name !== undefined ? String(patch.name).trim().slice(0, MAX_CUSTOM_THEME_NAME) : ''
    const name = rawName || prev.name
    const text = patch.text !== undefined ? normalizeTextMode(patch.text) : normalizeTextMode(prev.text)
    const next = data.value.customThemes.map((t, i) =>
      i === idx ? { ...t, name, color, text } : { ...t },
    )
    data.value.customThemes = next
    preview.value = null
    applyTheme()
    try {
      await save({ customThemes: next })
      ElMessage.success(`已更新主题「${name}」`)
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
    }
  }

  /** 删除一条自定义主题；若正被使用则回退到静蓝 */
  async function removeCustomTheme(id: string): Promise<void> {
    if (!data.value) return
    const next = customThemes.value.filter((t) => t.id !== id)
    if (next.length === customThemes.value.length) return
    const nextTheme = data.value.theme === id ? 'blue' : data.value.theme
    data.value.customThemes = next
    data.value.theme = nextTheme
    applyTheme()
    try {
      await save({ customThemes: next, theme: nextTheme })
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
    }
  }

  async function setDarkMode(mode: Settings['darkMode']): Promise<void> {
    const r = await api.app.setTheme(mode)
    dark.value = r.dark
    applyTheme()
    await save({ darkMode: mode })
  }

  async function reset(): Promise<void> {
    data.value = await api.settings.reset()
    preview.value = null
    applyTheme()
  }

  async function restartMcp(): Promise<void> {
    mcp.value = await api.mcp.restart()
  }

  async function checkUpdate(): Promise<void> {
    update.value = await api.update.check()
  }

  async function downloadUpdate(): Promise<void> {
    update.value = await api.update.download()
  }

  async function ignoreUpdate(): Promise<void> {
    update.value = await api.update.ignore()
  }

  async function clearIgnoredUpdate(): Promise<void> {
    data.value = await api.update.clearIgnored()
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
    customThemes,
    categories,
    init,
    refresh,
    save,
    applyProvider,
    setTheme,
    previewCustomColor,
    cancelPreview,
    addCustomTheme,
    updateCustomTheme,
    removeCustomTheme,
    setDarkMode,
    refreshAi,
    reset,
    restartMcp,
    checkUpdate,
    downloadUpdate,
    ignoreUpdate,
    clearIgnoredUpdate,
  }
})
