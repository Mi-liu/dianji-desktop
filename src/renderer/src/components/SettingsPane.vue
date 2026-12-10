<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { Settings } from '@shared/types'
import { useSettingsStore } from '../stores/settings'
import { api } from '../api'

const settings = useSettingsStore()

const form = reactive<Settings>({
  providerId: 'custom',
  baseUrl: '',
  apiKey: '',
  model: '',
  categories: [],
  theme: 'blue',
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
  windowBounds: null,
})

const saving = ref(false)
const testing = ref(false)
const loadingModels = ref(false)
const extraModels = ref<string[]>([])
const catInput = ref('')
const asrReady = computed(() => form.asrProvider !== 'off')

const themes: Array<{ id: Settings['theme']; label: string; color: string; tip: string }> = [
  { id: 'blue', label: '静蓝', color: '#2563eb', tip: '稳定的商务蓝' },
  { id: 'teal', label: '青碧', color: '#0d9488', tip: '偏冷，长时间看不累' },
  { id: 'amber', label: '暖橙', color: '#b45309', tip: '暖色低调，适合文字工作' },
  { id: 'rose', label: '玫红', color: '#e11d48', tip: '辨识度高' },
]

const providerGroups = computed(() => {
  const groups = new Map<string, typeof settings.presets>()
  for (const p of settings.presets) {
    if (!groups.has(p.group)) groups.set(p.group, [])
    ;(groups.get(p.group) as typeof settings.presets).push(p)
  }
  return [...groups.entries()].map(([group, list]) => ({ group, list }))
})

const providerNote = computed(() => settings.presets.find((p) => p.id === form.providerId)?.note || '')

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
    await settings.save({ ...form })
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
</script>

<template>
  <section class="right-pane">
    <div class="pane-scroll">
      <div class="pane-head">
        <h2>设置</h2>
        <el-button type="primary" size="small" :loading="saving" @click="save">保存设置</el-button>
      </div>

      <!-- 外观 -->
      <div class="field">
        <label>界面配色（点一下立即生效）</label>
        <div class="theme-row">
          <button
            v-for="t in themes"
            :key="t.id"
            type="button"
            class="theme-swatch"
            :class="{ on: form.theme === t.id }"
            :title="t.tip"
            @click="settings.setTheme(t.id)"
          >
            <span class="sw" :style="{ '--sw': t.color }" />{{ t.label }}
          </button>
        </div>
      </div>

      <div class="field">
        <label>深浅色</label>
        <el-radio-group :model-value="form.darkMode" size="small" @update:model-value="settings.setDarkMode($event as Settings['darkMode'])">
          <el-radio-button value="system">跟随系统</el-radio-button>
          <el-radio-button value="light">浅色</el-radio-button>
          <el-radio-button value="dark">深色</el-radio-button>
        </el-radio-group>
      </div>

      <div class="settings-section">
        <h3>AI 服务</h3>
        <p class="hint" style="margin: 0 0 12px">
          OpenAI 兼容接口即可。API Key 只存在本机 <span class="kv-inline-note">{{ settings.info?.settingsFile }}</span>
        </p>

        <div class="field">
          <label>用哪个模型服务</label>
          <el-select v-model="form.providerId" size="default" style="width: 100%" @change="pickProvider">
            <el-option-group v-for="g in providerGroups" :key="g.group" :label="g.group">
              <el-option v-for="p in g.list" :key="p.id" :label="p.name" :value="p.id" />
            </el-option-group>
          </el-select>
          <div class="note">{{ providerNote }}</div>
        </div>

        <div class="field">
          <label>Base URL</label>
          <el-input v-model="form.baseUrl" placeholder="https://api.deepseek.com/v1" />
        </div>

        <div class="field">
          <label>API Key</label>
          <el-input v-model="form.apiKey" type="password" show-password placeholder="sk-…" />
        </div>

        <div class="field">
          <label>模型名</label>
          <div class="row" style="flex-wrap: nowrap">
            <el-select
              v-model="form.model"
              filterable
              allow-create
              default-first-option
              placeholder="选一个，或直接手填"
              style="flex: 1"
            >
              <el-option v-for="m in modelOptions" :key="m" :label="m" :value="m" />
            </el-select>
            <el-button :loading="loadingModels" @click="fetchModels">从接口获取</el-button>
          </div>
          <div class="note">「从接口获取」会请求 {Base URL}/models 拉真实列表；个别厂商没实现时手填照样能用。</div>
        </div>

        <div class="field">
          <label>额外请求头（每行「名字: 值」，也可以贴一段 JSON）</label>
          <el-input v-model="form.extraHeaders" type="textarea" :rows="3" placeholder="x-opencode-session: ses_xxx" />
          <div class="note">留空即可。连 OpenCode Go 时会自动补 x-opencode-session 会话头。</div>
        </div>

        <div class="row">
          <el-button :loading="testing" @click="test">测试连接</el-button>
          <el-button @click="save">保存设置</el-button>
        </div>
      </div>

      <!-- 分类体系 -->
      <div class="settings-section">
        <h3>分类体系</h3>
        <div class="field">
          <div class="pills-box">
            <span v-for="c in form.categories" :key="c" class="tag-chip">
              {{ c }}<button type="button" class="chip-x" @click="removeCategory(c)">✕</button>
            </span>
            <input
              v-model="catInput"
              class="pills-entry"
              placeholder="输入新分类（如 客户A/项目A）回车添加…"
              @keydown.enter.prevent="addCategory"
            />
          </div>
          <div class="note">用 / 分层，父级本身也能直接挂资料；改动只影响之后的笔记（历史笔记不会自动迁移）。</div>
        </div>
      </div>

      <!-- 语音 -->
      <div class="settings-section">
        <h3>语音转写（可选）</h3>
        <div class="field">
          <label>转写通道</label>
          <el-radio-group v-model="form.asrProvider" size="small">
            <el-radio value="off">不启用</el-radio>
            <el-radio value="system">本机（Windows 语音识别，离线）</el-radio>
            <el-radio value="openai">OpenAI 兼容接口</el-radio>
          </el-radio-group>
          <div class="note">
            「本机」走 Windows 自带的 System.Speech，离线、不耗 Key；「OpenAI 兼容」支持 whisper-1、硅基流动
            FunAudioLLM/SenseVoiceSmall 等，留空地址/Key 则复用上面的 AI 服务。
          </div>
        </div>

        <template v-if="asrReady && form.asrProvider === 'openai'">
          <div class="field">
            <label>转写 Base URL（留空 = 用上面的 Base URL）</label>
            <el-input v-model="form.asrBaseUrl" placeholder="https://api.siliconflow.cn/v1" />
          </div>
          <div class="field">
            <label>转写 API Key（留空 = 用上面的 API Key）</label>
            <el-input v-model="form.asrApiKey" type="password" show-password placeholder="sk-…" />
          </div>
          <div class="field">
            <label>转写模型名</label>
            <el-input v-model="form.asrModel" placeholder="whisper-1 / FunAudioLLM/SenseVoiceSmall" />
          </div>
        </template>
      </div>

      <!-- 桌面集成 -->
      <div class="settings-section">
        <h3>桌面集成</h3>

        <div class="field">
          <label>全局快捷键（唤起速记浮窗）</label>
          <div class="row" style="flex-wrap: nowrap">
            <el-input v-model="form.hotkey" placeholder="Alt+Space" style="flex: 1" />
            <el-button @click="save">应用</el-button>
          </div>
          <div class="note">Electron 的 accelerator 写法，例如 Alt+Space、Ctrl+Alt+N；留空则不注册。保存后立即生效。</div>
        </div>

        <div class="field">
          <el-switch v-model="form.launchAtLogin" active-text="开机自启" />
        </div>
        <div class="field">
          <el-switch v-model="form.closeToTray" active-text="关闭窗口时收进托盘（不退出）" />
        </div>

        <div class="field">
          <label>MCP 服务（让 Claude Code / Cursor 直接读写这些笔记）</label>
          <div class="row">
            <el-switch v-model="form.mcpEnabled" active-text="启用" />
            <el-input-number v-model="form.mcpPort" :min="1025" :max="65535" :step="1" size="small" controls-position="right" style="width: 130px" />
            <el-button size="small" @click="restartMcp">重启服务</el-button>
            <el-button size="small" @click="copyMcp">复制配置 JSON</el-button>
          </div>
          <div class="note">
            监听 127.0.0.1:{{ form.mcpPort }}，只本机可访问；请求头需带
            <code>x-mcp-key</code>。
          </div>
          <div class="row">
            <span class="kv-inline-note">key：{{ form.mcpKey }}</span>
            <el-button size="small" text @click="copyKey">复制</el-button>
            <span class="badge" :class="settings.mcp?.running ? 'ok' : 'err'">
              {{ settings.mcp?.running ? '运行中' : settings.mcp?.error || '未运行' }}
            </span>
          </div>
        </div>

        <div class="field">
          <label>更新</label>
          <div class="row">
            <el-switch v-model="form.autoUpdate" active-text="启动时检查更新" />
            <el-button size="small" @click="checkUpdate">检查更新</el-button>
            <el-button v-if="settings.update?.state === 'downloaded'" size="small" type="primary" @click="api.update.install()">
              重启并安装
            </el-button>
          </div>
          <div class="note">{{ updateLabel || '当前未发起检查' }}</div>
        </div>
      </div>

      <!-- 数据 -->
      <div class="settings-section">
        <h3>数据</h3>
        <div class="row">
          <el-button @click="openDataDir">打开数据目录</el-button>
          <el-button @click="exportAll">导出全部为 Markdown</el-button>
        </div>
        <div class="note" style="margin-top: 8px">
          笔记按「一条一个 JSON」存在 <span class="kv-inline-note">{{ settings.info?.dataDir }}/notes</span>，
          备份或同步整个目录即可。
        </div>
        <div class="kv-inline-note" style="margin-top: 6px">
          AI 记事本 {{ settings.info?.version }} · Electron {{ settings.info?.electron }} · Node {{ settings.info?.node }}
        </div>
      </div>
    </div>
  </section>
</template>
