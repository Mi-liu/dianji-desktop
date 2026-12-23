<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { AutoBackupStatus, Settings } from '@shared/types'
import { useSettingsStore } from '../stores/settings'
import { useNotesStore } from '../stores/notes'
import { useUiStore } from '../stores/ui'
import { api } from '../api'
import Icon from './Icon.vue'
import ThemeSettings from './ThemeSettings.vue'

const settings = useSettingsStore()
const notes = useNotesStore()
const ui = useUiStore()

const form = reactive<Settings>({
  providerId: 'custom',
  baseUrl: '',
  apiKey: '',
  model: '',
  categories: [],
  theme: 'blue',
  customThemes: [],
  darkMode: 'system',
  aiClassify: true,
  timeoutMs: 25000,
  extraHeaders: '',
  sessionId: '',
  asrProvider: 'off',
  asrBaseUrl: '',
  asrApiKey: '',
  asrModel: 'whisper-1',
  asrLanguage: 'zh',
  hotkey: 'Alt+Space',
  launchAtLogin: false,
  closeToTray: true,
  mcpEnabled: true,
  mcpPort: 3777,
  mcpKey: '',
  autoUpdate: true,
  ignoredUpdateVersion: '',
  autoBackup: true,
  autoBackupKeep: 7,
  windowBounds: null,
  trashRetentionDays: 30,
})

const saving = ref(false)
const headStuck = ref(false)

function onPaneScroll(e: Event): void {
  headStuck.value = (e.target as HTMLElement).scrollTop > 2
}
const testing = ref(false)
const loadingModels = ref(false)
const extraModels = ref<string[]>([])
const catInput = ref('')
const asrReady = computed(() => form.asrProvider !== 'off')

/** 回收站保留天数单选：0 = 永不保留（删除不进回收站，直接彻底删除） */
const trashOptions = [
  { value: 0, label: '永不保留' },
  { value: 5, label: '5 天' },
  { value: 15, label: '15 天' },
  { value: 30, label: '30 天' },
]

/** 只描述「字段是否齐全」，不代表接口连通（真实结果由 toast 报告） */
const aiState = computed(() => {
  if (testing.value) return { cls: 'info', text: '正在测试连接…' }
  if (settings.aiReady) return { cls: '', text: '配置完整' }
  return { cls: 'warn', text: '未配置完整：填好 Base URL / Key / 模型后保存' }
})

const providerGroups = computed(() => {
  const groups = new Map<string, typeof settings.presets>()
  for (const p of settings.presets) {
    if (!groups.has(p.group)) groups.set(p.group, [])
    ;(groups.get(p.group) as typeof settings.presets).push(p)
  }
  return [...groups.entries()].map(([group, list]) => ({ group, list }))
})

const providerNote = computed(() => settings.presets.find((p) => p.id === form.providerId)?.note || '')

const darkModes: Array<{ value: Settings['darkMode']; label: string }> = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

const modelOptions = computed(() => {
  const preset = settings.presets.find((p) => p.id === form.providerId)
  const list = [...(preset?.models || []), ...extraModels.value]
  return [...new Set(list)]
})

const updateLabel = computed(() => {
  const u = settings.update
  if (!u) return ''
  return u.message || u.state
})

/** 正在检查或下载时禁用「检查更新」按钮，避免重复触发 */
const updateBusy = computed(() => {
  const s = settings.update?.state
  return s === 'checking' || s === 'downloading'
})
/** 已发现新版本或下载失败（版本号仍在）时展示下载按钮 */
const canDownload = computed(() => {
  const u = settings.update
  return !!u && !!u.version && (u.state === 'available' || u.state === 'error')
})
/** 发现新版本但尚未下载时允许忽略 */
const canIgnore = computed(() => settings.update?.state === 'available' && !!settings.update?.version)
const updateNotes = computed(() => settings.update?.notes || '')
const updateReleaseUrl = computed(() => settings.update?.releaseUrl || '')

/** 每 30 秒刷新一次「上次检查」相对时间 */
const nowTick = ref(Date.now())
let tickTimer: ReturnType<typeof setInterval> | null = null
const lastCheckedText = computed(() => {
  const ts = settings.update?.lastCheckedAt || 0
  if (!ts) return ''
  const diff = Math.max(0, nowTick.value - ts)
  if (diff < 60000) return '刚刚'
  const minutes = Math.floor(diff / 60000)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return new Date(ts).toLocaleString()
})

function syncForm(): void {
  if (!settings.data) return
  Object.assign(form, settings.data)
}

watch(() => settings.data, syncForm, { immediate: true, deep: true })

async function pickProvider(id: string): Promise<void> {
  form.providerId = id
  await settings.applyProvider(id)
  syncForm()
  const preset = settings.presets.find((p) => p.id === id)
  if (preset && !preset.models.includes(form.model)) form.model = preset.models[0] || form.model
}

async function fetchModels(): Promise<void> {
  loadingModels.value = true
  try {
    const r = await api.ai.models({ baseUrl: form.baseUrl, apiKey: form.apiKey, extraHeaders: form.extraHeaders })
    extraModels.value = r.models
    ElMessage.success(`拉到 ${r.count} 个模型`)
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    loadingModels.value = false
  }
}

async function test(): Promise<void> {
  testing.value = true
  try {
    await save()
    const r = await api.ai.test()
    ui.markConnectionTested()
    ElMessage.success(`连接正常，耗时 ${r.ms}ms，模型回复：${r.text}`)
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    testing.value = false
  }
}

async function save(): Promise<void> {
  saving.value = true
  try {
    // form 是 reactive，{ ...form } 浅拷贝后 categories / windowBounds 仍是 Proxy，
    // Electron IPC 结构化克隆无法处理 Proxy。转成纯对象再传。
    await settings.save(JSON.parse(JSON.stringify(form)) as Settings)
    ElMessage.success('设置已保存')
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    saving.value = false
  }
}

function addCategory(): void {
  const v = catInput.value.trim()
  if (!v) return
  if (!form.categories.includes(v)) form.categories.push(v)
  catInput.value = ''
}

function removeCategory(path: string): void {
  form.categories = form.categories.filter((c) => c !== path)
}

async function exportAll(): Promise<void> {
  const r = await api.exporter.markdown()
  if (r.canceled) return
  if (r.ok) ElMessageBox.alert(`已导出 ${r.count} 条到：\n${r.dir}`, '导出完成')
  else ElMessage.error(r.error || '导出失败')
}

async function openDataDir(): Promise<void> {
  const r = await api.app.openPath()
  if (!r.ok && r.error) ElMessage.error(r.error)
}

const backingUp = ref(false)
const restoring = ref(false)
const exportingDiagnostics = ref(false)
const jsonBusy = ref(false)
const runningAuto = ref(false)
const autoStatus = ref<AutoBackupStatus | null>(null)

const autoKeepOptions = [3, 7, 14, 30]

const autoStatusText = computed(() => {
  const s = autoStatus.value
  if (!s) return ''
  if (!s.latestAt) return '还没有自动备份'
  const t = new Date(s.latestAt).toLocaleString('zh-CN', { hour12: false })
  return `最近自动备份：${t}（共 ${s.count} 份，保留最近 ${s.keep} 份）`
})

async function refreshAutoStatus(): Promise<void> {
  try {
    autoStatus.value = await api.backup.status()
  } catch {
    /* 状态读取失败不影响其它操作 */
  }
}

onMounted(() => {
  void refreshAutoStatus()
  tickTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 30000)
})

onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer)
  tickTimer = null
})

async function exportJson(): Promise<void> {
  if (jsonBusy.value) return
  jsonBusy.value = true
  try {
    const r = await api.backup.exportJson()
    if (r.canceled) return
    if (!r.ok) {
      ElMessage.error(r.error || '导出失败')
      return
    }
    const size = r.size ? `，约 ${(r.size / 1024 / 1024).toFixed(2)} MB` : ''
    await ElMessageBox.alert(`已导出 ${r.noteCount ?? 0} 条笔记（回收站 ${r.trashCount ?? 0} 条）${size}到：\n${r.path}`, '导出完成', {
      confirmButtonText: '好',
    })
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    jsonBusy.value = false
  }
}

async function importJson(): Promise<void> {
  if (jsonBusy.value) return
  try {
    await ElMessageBox.confirm(
      '从 JSON 文件合并导入：只追加库里还没有的笔记（按笔记 id 判断），已存在的自动跳过，不会覆盖或删除现有笔记。继续？',
      '导入 JSON',
      { type: 'info', confirmButtonText: '选择文件', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  jsonBusy.value = true
  try {
    const r = await api.backup.importJson()
    if (r.canceled) return
    if (!r.ok) {
      ElMessage.error(r.error || '导入失败')
      return
    }
    await notes.load()
    await ElMessageBox.alert(`已导入 ${r.added ?? 0} 条笔记${r.skipped ? `，跳过已存在或无效 ${r.skipped} 条` : ''}。`, '导入完成', {
      confirmButtonText: '好',
    })
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    jsonBusy.value = false
  }
}

async function backupAutoNow(): Promise<void> {
  if (runningAuto.value) return
  runningAuto.value = true
  try {
    const r = await api.backup.runNow()
    if (!r.ok) {
      ElMessage.error(r.error || '备份失败')
      return
    }
    ElMessage.success('已备份到自动备份目录')
    await refreshAutoStatus()
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    runningAuto.value = false
  }
}

async function exportDiagnostics(): Promise<void> {
  if (exportingDiagnostics.value) return
  exportingDiagnostics.value = true
  try {
    const r = await api.diagnostics.export()
    if (r.canceled) return
    if (r.ok) {
      await ElMessageBox.alert(`已导出诊断信息到：\n${r.path}`, '导出完成', { confirmButtonText: '好' })
    } else {
      ElMessage.error(r.error || '导出诊断信息失败')
    }
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    exportingDiagnostics.value = false
  }
}

async function backupAll(): Promise<void> {
  if (backingUp.value) return
  backingUp.value = true
  try {
    const r = await api.backup.create()
    if (r.canceled) return
    if (r.ok) {
      const size = r.size ? `，约 ${(r.size / 1024 / 1024).toFixed(2)} MB` : ''
      await ElMessageBox.alert(`已备份 ${r.noteCount ?? 0} 条笔记（回收站 ${r.trashCount ?? 0} 条）${size}到：\n${r.path}`, '备份完成', {
        confirmButtonText: '好',
      })
    } else {
      ElMessage.error(r.error || '备份失败')
    }
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    backingUp.value = false
  }
}

async function restoreBackup(): Promise<void> {
  if (restoring.value) return
  try {
    await ElMessageBox.confirm(
      '恢复会用备份里的笔记整体替换当前笔记库，并恢复备份里的外观、分类等设置（API Key、MCP key 和窗口位置保留当前值）。\n\n恢复前会自动把当前数据另存一份安全备份，误操作也能找回。继续？',
      '从备份恢复',
      { type: 'warning', confirmButtonText: '选择备份文件', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  restoring.value = true
  try {
    const r = await api.backup.restore()
    if (r.canceled) return
    if (!r.ok) {
      ElMessage.error(r.error || '恢复失败')
      return
    }
    notes.category = null
    notes.tag = null
    notes.exitSearch()
    await notes.load()
    await settings.refresh()
    await ElMessageBox.alert(
      `已恢复 ${r.noteCount ?? 0} 条笔记（回收站 ${r.trashCount ?? 0} 条）${r.settingsRestored ? '，并恢复了设置' : ''}。\n\n恢复前的数据已自动备份到：\n${r.safetyBackup || ''}`,
      '恢复完成',
      { confirmButtonText: '好' },
    )
  } catch (e) {
    ElMessage.error(String((e as Error)?.message || e))
  } finally {
    restoring.value = false
  }
}

async function copyMcp(): Promise<void> {
  const info = await api.mcp.info()
  await api.app.copy(JSON.stringify(info, null, 2))
  ElMessage.success('已复制 MCP 配置 JSON')
}

async function copyKey(): Promise<void> {
  await api.app.copy(form.mcpKey)
  ElMessage.success('已复制 key')
}

async function restartMcp(): Promise<void> {
  await settings.restartMcp()
  ElMessage.success(settings.mcp?.running ? `MCP 已启动：${settings.mcp.url}` : settings.mcp?.error || 'MCP 启动失败')
}

async function checkUpdate(): Promise<void> {
  await settings.checkUpdate()
  ElMessage.info(updateLabel.value || '已发起检查')
}

async function startDownload(): Promise<void> {
  await settings.downloadUpdate()
}

async function ignoreUpdate(): Promise<void> {
  await settings.ignoreUpdate()
  ElMessage.info('已忽略该版本，不再自动提示')
}

async function clearIgnored(): Promise<void> {
  await settings.clearIgnoredUpdate()
  ElMessage.success('已取消忽略，可重新检查更新')
}

async function openReleaseNotes(): Promise<void> {
  if (!updateReleaseUrl.value) return
  await api.app.openExternal(updateReleaseUrl.value)
}
</script>

<template>
  <section class="right-pane settings-pane">
    <div class="pane-scroll" @scroll.passive="onPaneScroll">
      <div class="settings-head" :class="{ 'is-stuck': headStuck }">
        <div class="pane-head">
          <h2><Icon name="settings" /><span>设置</span></h2>
          <el-button type="primary" size="small" :loading="saving" @click="save">保存设置</el-button>
        </div>
      </div>
      <div class="pane-wrap">
        <!-- 外观 -->
        <div class="settings-section">
          <div class="section-head">
            <h3>外观</h3>
            <p class="section-desc">界面配色与深浅色，点一下立即生效，无需保存。</p>
          </div>
          <div class="settings-card">
            <ThemeSettings />
            <div class="setting-row">
              <div class="setting-main">
                <span class="setting-title">深浅色</span>
                <span class="setting-desc">选「跟随系统」时随系统外观自动切换</span>
              </div>
              <div class="setting-ctl">
                <div class="seg seg-lg" role="radiogroup" aria-label="深浅色">
                  <button
                    v-for="m in darkModes"
                    :key="m.value"
                    type="button"
                    role="radio"
                    :aria-checked="form.darkMode === m.value"
                    class="seg-btn"
                    :class="{ on: form.darkMode === m.value }"
                    @click="settings.setDarkMode(m.value)"
                  >
                    {{ m.label }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- AI 服务 -->
        <div class="settings-section">
          <div class="section-head">
            <h3>AI 服务</h3>
            <p class="section-desc">
              OpenAI 兼容接口即可。API Key 只存在本机
              <span class="kv-inline-note">{{ settings.info?.settingsFile }}</span>
            </p>
          </div>
          <div class="settings-card">
            <div class="setting">
              <span class="setting-title">用哪个模型服务</span>
              <el-select v-model="form.providerId" size="default" popper-class="settings-popper" style="width: 100%" @change="pickProvider">
                <el-option-group v-for="g in providerGroups" :key="g.group" :label="g.group">
                  <el-option v-for="p in g.list" :key="p.id" :label="p.name" :value="p.id" />
                </el-option-group>
              </el-select>
              <div v-if="providerNote" class="note">{{ providerNote }}</div>
            </div>

            <div class="setting">
              <span class="setting-title">Base URL</span>
              <el-input v-model="form.baseUrl" placeholder="https://api.deepseek.com/v1" />
            </div>

            <div class="setting">
              <span class="setting-title">API Key</span>
              <el-input v-model="form.apiKey" type="password" show-password placeholder="sk-…" />
            </div>

            <div class="setting">
              <span class="setting-title">模型名</span>
              <div class="row" style="flex-wrap: nowrap">
                <el-select
                  v-model="form.model"
                  filterable
                  allow-create
                  default-first-option
                  placeholder="选一个，或直接手填"
                  popper-class="settings-popper"
                  style="flex: 1"
                >
                  <el-option v-for="m in modelOptions" :key="m" :label="m" :value="m" />
                </el-select>
                <el-button :loading="loadingModels" @click="fetchModels">从接口获取</el-button>
              </div>
              <div class="note">「从接口获取」会请求 {Base URL}/models 拉真实列表；个别厂商没实现时手填照样能用。</div>
            </div>

            <div class="setting">
              <span class="setting-title">额外请求头</span>
              <span class="setting-desc">每行「名字: 值」，也可以贴一段 JSON</span>
              <el-input v-model="form.extraHeaders" type="textarea" :rows="3" placeholder="x-opencode-session: ses_xxx" />
              <div class="note">留空即可。连 OpenCode Go 时会自动补 x-opencode-session 会话头。</div>
            </div>

            <div class="setting-actions">
              <el-button :loading="testing" @click="test">测试连接</el-button>
              <el-button @click="save">保存设置</el-button>
              <div class="ai-state" :class="aiState.cls" role="status" aria-live="polite">
                <span class="dot" />
                <span>{{ aiState.text }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 分类体系 -->
        <div class="settings-section">
          <div class="section-head">
            <h3>分类体系</h3>
            <p class="section-desc">用 / 分层，父级本身也能直接挂资料；改动只影响之后的笔记（历史笔记不会自动迁移）。</p>
          </div>
          <div class="settings-card">
            <div class="setting">
              <div class="pills-box">
                <span v-for="c in form.categories" :key="c" class="tag-chip">
                  {{ c
                  }}<button type="button" class="chip-x" :aria-label="`移除分类 ${c}`" title="移除" @click="removeCategory(c)">
                    <Icon name="x" :size="12" />
                  </button>
                </span>
                <input
                  v-model="catInput"
                  class="pills-entry"
                  placeholder="输入新分类（如 客户A/项目A）回车添加…"
                  @keydown.enter.prevent="addCategory"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- 语音 -->
        <div class="settings-section">
          <div class="section-head">
            <h3>语音转写</h3>
            <p class="section-desc">
              可选。「本机」走 Windows 自带的 System.Speech，离线、不耗 Key；「OpenAI 兼容」支持 whisper-1、硅基流动
              FunAudioLLM/SenseVoiceSmall 等，留空地址/Key 则复用上面的 AI 服务。
            </p>
          </div>
          <div class="settings-card">
            <div class="setting">
              <span class="setting-title">转写通道</span>
              <el-radio-group v-model="form.asrProvider" size="small">
                <el-radio value="off">不启用</el-radio>
                <el-radio value="system">本机（Windows 语音识别，离线）</el-radio>
                <el-radio value="openai">OpenAI 兼容接口</el-radio>
              </el-radio-group>
            </div>

            <template v-if="asrReady && form.asrProvider === 'openai'">
              <div class="setting">
                <span class="setting-title">转写 Base URL</span>
                <span class="setting-desc">留空则复用上面 AI 服务的 Base URL</span>
                <el-input v-model="form.asrBaseUrl" placeholder="https://api.siliconflow.cn/v1" />
              </div>
              <div class="setting">
                <span class="setting-title">转写 API Key</span>
                <span class="setting-desc">留空则复用上面 AI 服务的 API Key</span>
                <el-input v-model="form.asrApiKey" type="password" show-password placeholder="sk-…" />
              </div>
              <div class="setting">
                <span class="setting-title">转写模型名</span>
                <el-input v-model="form.asrModel" placeholder="whisper-1 / FunAudioLLM/SenseVoiceSmall" />
              </div>
            </template>
          </div>
        </div>

        <!-- 桌面集成 -->
        <div class="settings-section">
          <div class="section-head">
            <h3>桌面集成</h3>
            <p class="section-desc">快捷键、托盘、MCP 服务与版本更新。</p>
          </div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-main">
                <span class="setting-title">全局快捷键</span>
                <span class="setting-desc">
                  唤起速记浮窗；Electron 的 accelerator 写法，如 Alt+Space、Ctrl+Alt+N，留空则不注册，保存后立即生效。
                </span>
              </div>
              <div class="setting-ctl">
                <el-input v-model="form.hotkey" placeholder="Alt+Space" style="width: 164px" />
                <el-button @click="save">应用</el-button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-main">
                <span class="setting-title">开机自启</span>
                <span class="setting-desc">登录系统后自动启动典记</span>
              </div>
              <div class="setting-ctl">
                <el-switch v-model="form.launchAtLogin" aria-label="开机自启" />
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-main">
                <span class="setting-title">关闭窗口时收进托盘</span>
                <span class="setting-desc">点窗口关闭按钮时收进托盘后台运行，不退出程序</span>
              </div>
              <div class="setting-ctl">
                <el-switch v-model="form.closeToTray" aria-label="关闭窗口时收进托盘" />
              </div>
            </div>

            <div class="setting">
              <div class="setting-head">
                <div class="setting-main">
                  <span class="setting-title">MCP 服务</span>
                  <span class="setting-desc">让 Claude Code / Cursor 等客户端直接读写这些笔记</span>
                </div>
                <div class="setting-ctl">
                  <el-switch v-model="form.mcpEnabled" active-text="启用" aria-label="启用 MCP 服务" />
                </div>
              </div>
              <div class="row">
                <span class="setting-inline-label">端口</span>
                <el-input-number
                  v-model="form.mcpPort"
                  :min="1025"
                  :max="65535"
                  :step="1"
                  size="small"
                  controls-position="right"
                  style="width: 130px"
                />
                <el-button size="small" @click="restartMcp">重启服务</el-button>
                <el-button size="small" @click="copyMcp">复制配置 JSON</el-button>
              </div>
              <div class="note">监听 127.0.0.1:{{ form.mcpPort }}，只本机可访问；请求头需带 <code>x-mcp-key</code>。</div>
              <div class="row">
                <span class="kv-inline-note">key：{{ form.mcpKey }}</span>
                <el-button size="small" text @click="copyKey">复制</el-button>
                <span class="badge" :class="settings.mcp?.running ? 'ok' : 'err'">
                  {{ settings.mcp?.running ? '运行中' : settings.mcp?.error || '未运行' }}
                </span>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-main">
                <span class="setting-title">自动检查更新</span>
                <span class="setting-desc">切到前台时静默检查，30 分钟内最多一次；发现新版本不会自动下载</span>
              </div>
              <div class="setting-ctl">
                <el-switch v-model="form.autoUpdate" aria-label="切到前台时自动检查更新" />
              </div>
            </div>

            <div class="setting">
              <div class="setting-head">
                <div class="setting-main">
                  <span class="setting-title">更新状态</span>
                  <span class="setting-desc">
                    {{ updateLabel || '当前未发起检查' }}
                    <template v-if="lastCheckedText"> · 上次检查：{{ lastCheckedText }}</template>
                  </span>
                </div>
                <div class="setting-ctl">
                  <el-button size="small" :disabled="updateBusy" @click="checkUpdate">检查更新</el-button>
                  <el-button v-if="canDownload" size="small" type="primary" @click="startDownload">
                    {{ settings.update?.state === 'error' ? '重新下载' : '下载更新' }}
                  </el-button>
                  <el-button v-if="canIgnore" size="small" text @click="ignoreUpdate">忽略此版本</el-button>
                  <el-button v-if="settings.update?.state === 'downloaded'" size="small" type="primary" @click="api.update.install()">
                    重启并安装
                  </el-button>
                </div>
              </div>
              <div v-if="updateNotes || updateReleaseUrl" class="update-notes">
                <div class="update-notes-head">
                  <span class="update-notes-title">v{{ settings.update?.version }} 更新内容</span>
                  <el-button v-if="updateReleaseUrl" size="small" text @click="openReleaseNotes">查看发布说明</el-button>
                </div>
                <pre v-if="updateNotes" class="update-notes-body">{{ updateNotes }}</pre>
                <span v-else class="setting-desc">暂无更新说明，可点击「查看发布说明」到 GitHub Release 查看。</span>
              </div>
            </div>

            <div v-if="settings.data?.ignoredUpdateVersion" class="setting-row">
              <div class="setting-main">
                <span class="setting-title">已忽略的版本</span>
                <span class="setting-desc">v{{ settings.data.ignoredUpdateVersion }} 不再提示自动更新</span>
              </div>
              <div class="setting-ctl">
                <el-button size="small" @click="clearIgnored">取消忽略</el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- 数据 -->
        <div class="settings-section">
          <div class="section-head">
            <h3>数据</h3>
            <p class="section-desc">回收站保留策略、笔记目录备份、导入导出与版本信息。</p>
          </div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-main">
                <span class="setting-title">回收站保留天数</span>
                <span class="setting-desc">
                  删除的笔记先放进回收站，超过所选天数后自动彻底删除；选「永不保留」则删除时不进回收站、直接彻底删除。
                  点「保存设置」后生效，调小后立即清理已超期笔记
                </span>
              </div>
              <div class="setting-ctl">
                <div class="seg seg-lg" role="radiogroup" aria-label="回收站保留天数">
                  <button
                    v-for="o in trashOptions"
                    :key="o.value"
                    type="button"
                    role="radio"
                    :aria-checked="form.trashRetentionDays === o.value"
                    class="seg-btn"
                    :class="{ on: form.trashRetentionDays === o.value }"
                    @click="form.trashRetentionDays = o.value"
                  >
                    {{ o.label }}
                  </button>
                </div>
              </div>
            </div>
            <div class="setting-row">
              <div class="setting-main">
                <span class="setting-title">每日自动备份</span>
                <span class="setting-desc">
                  每天自动把全部笔记和脱敏设置打包一份到数据目录的 backups 文件夹，并只保留最近若干份；点「保存设置」后生效
                </span>
              </div>
              <div class="setting-ctl auto-backup-ctl">
                <el-switch v-model="form.autoBackup" aria-label="每日自动备份" />
                <el-select
                  v-model="form.autoBackupKeep"
                  size="small"
                  class="auto-backup-keep"
                  :disabled="!form.autoBackup"
                  aria-label="自动备份保留份数"
                >
                  <el-option v-for="k in autoKeepOptions" :key="k" :label="`保留 ${k} 份`" :value="k" />
                </el-select>
              </div>
            </div>
            <div class="setting">
              <div class="row">
                <el-button @click="openDataDir">打开数据目录</el-button>
                <el-button @click="exportAll">导出全部为 Markdown</el-button>
                <el-button @click="ui.openImport()">导入 Markdown</el-button>
              </div>
              <div class="note">
                导入时选择之前导出的 <code>典记-…</code>（或旧版 <code>AI记事本-…</code>）文件夹，可先预览再勾选要导入的笔记。
                笔记按「一条一个 JSON」存在 <span class="kv-inline-note">{{ settings.info?.dataDir }}/notes</span>，
                备份或同步整个目录即可。
              </div>
            </div>
            <div class="setting">
              <div class="row">
                <el-button :loading="backingUp" @click="backupAll">备份到 ZIP</el-button>
                <el-button :loading="restoring" @click="restoreBackup">从备份恢复</el-button>
                <el-button :loading="jsonBusy" @click="exportJson">导出 JSON</el-button>
                <el-button :loading="jsonBusy" @click="importJson">导入 JSON</el-button>
                <el-button :loading="runningAuto" @click="backupAutoNow">立即自动备份</el-button>
              </div>
              <div class="note">
                备份包含全部笔记（含回收站）和外观、分类等设置，不会写入 API Key、MCP key 等本机密钥。
                恢复时会整体替换当前笔记并保留本机密钥；恢复前会自动把当前数据另存到
                <span class="kv-inline-note">{{ settings.info?.dataDir }}/backups</span>。 「导出
                JSON」生成单个可阅读、可编辑的完整数据文件；「导入 JSON」只合并追加库里没有的笔记，不会覆盖现有内容。
                <template v-if="autoStatusText">
                  <br />
                  {{ autoStatusText }}
                </template>
              </div>
            </div>
            <div class="setting">
              <div class="row">
                <el-button :loading="exportingDiagnostics" @click="exportDiagnostics">导出诊断信息</el-button>
              </div>
              <div class="note">
                生成一份文本文件：版本与系统信息、主进程最近日志、脱敏后的配置摘要（不含 API Key、MCP key 等任何密钥），反馈问题时附上即可。
              </div>
            </div>
            <div class="setting-meta">
              <span>典记 {{ settings.info?.version }}</span>
              <span>Electron {{ settings.info?.electron }}</span>
              <span>Node {{ settings.info?.node }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
