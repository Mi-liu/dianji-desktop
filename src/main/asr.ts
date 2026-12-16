import { net } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadSettings } from './settings'

export interface AsrConfig {
  provider: 'off' | 'system' | 'openai'
  base: string
  key: string
  model: string
  language: string
  timeoutMs: number
}

export function asrConfig(): AsrConfig {
  const cfg = loadSettings()
  return {
    provider: cfg.asrProvider || 'off',
    base: String(cfg.asrBaseUrl || cfg.baseUrl || '').replace(/\/+$/, ''),
    key: cfg.asrApiKey || cfg.apiKey || '',
    model: cfg.asrModel || 'whisper-1',
    language: cfg.asrLanguage || 'zh',
    timeoutMs: 60000,
  }
}

/** 语音按钮是否可用：本机引擎不做可用性探测（点下去失败会报具体原因）；云端要 Base URL/Key 齐 */
export function asrReady(): boolean {
  const c = asrConfig()
  if (c.provider === 'system') return true
  return c.provider === 'openai' && Boolean(c.base && c.key)
}

/* ---------- 本机听写：Windows 自带语音识别（System.Speech / SAPI，离线） ---------- */

const SAPI_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  'try {',
  '  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '  Add-Type -AssemblyName System.Speech',
  '  $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine',
  '  $rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
  '  $rec.SetInputToDefaultAudioDevice()',
  '  $res = $rec.Recognize([TimeSpan]::FromSeconds(15))',
  "  if ($res -and $res.Text) { @{ ok = $true; text = $res.Text } | ConvertTo-Json -Compress }",
  "  else { @{ ok = $false; error = '15 秒内没有听到有效语音' } | ConvertTo-Json -Compress }",
  '} catch {',
  '  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress',
  '}',
].join('\n')

function systemTranscribe(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('本机听写只支持 Windows'))
      return
    }
    const scriptPath = path.join(os.tmpdir(), `dianji-sapi-${process.pid}.ps1`)
    try {
      fs.writeFileSync(scriptPath, '\uFEFF' + SAPI_SCRIPT, 'utf8')
    } catch (e) {
      reject(new Error('写不了临时脚本：' + ((e as Error)?.message || e)))
      return
    }
    let child: ReturnType<typeof spawn>
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
        windowsHide: true,
      })
    } catch (e) {
      reject(new Error('起不来 Windows 语音识别：' + ((e as Error)?.message || e)))
      return
    }
    let out = ''
    let err = ''
    let settled = false
    let timer: NodeJS.Timeout | 0 = 0
    const finish = (ok: boolean, payload: string | Error): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      try {
        child.kill()
      } catch {
        /* 进程可能已退出 */
      }
      if (ok) resolve(String(payload))
      else reject(payload instanceof Error ? payload : new Error(String(payload)))
    }
    timer = setTimeout(() => finish(false, new Error('本机听写超时（30 秒）')), 30000)
    child.stdout?.on('data', (d: Buffer) => (out += d.toString('utf8')))
    child.stderr?.on('data', (d: Buffer) => (err += d.toString('utf8')))
    child.on('error', (e) => finish(false, new Error('起不来 Windows 语音识别：' + e.message)))
    child.on('close', () => {
      const line = out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .reverse()
        .find((s) => s.startsWith('{'))
      if (!line) {
        finish(false, new Error('本机听写没有返回结果' + (err ? '：' + err.slice(0, 200) : '')))
        return
      }
      let data: { ok?: boolean; text?: string; error?: string } | null = null
      try {
        data = JSON.parse(line)
      } catch {
        /* 下面统一报错 */
      }
      if (data && data.ok && data.text) {
        finish(true, String(data.text).trim())
        return
      }
      finish(false, new Error((data && data.error) || '本机听写没识别出文字'))
    })
  })
}

/* ---------- 云端听写：OpenAI 兼容 /audio/transcriptions ---------- */

export async function transcribe(input: { base64?: string; mime?: string; filename?: string }): Promise<string> {
  const { base64, mime = 'audio/webm', filename = 'audio.webm' } = input || {}
  const c = asrConfig()
  if (c.provider === 'system') return systemTranscribe()
  if (c.provider !== 'openai') {
    throw new Error('语音转写通道未开启：设置 → 语音转写 里选「OpenAI 兼容接口」，按钮才会亮')
  }
  if (!c.base || !c.key) throw new Error('语音转写缺少 Base URL 或 API Key（设置 → 语音转写）')
  if (!base64) throw new Error('没有收到录音数据')

  const raw = String(base64).replace(/^data:[^,]*,/, '')
  const buf = Buffer.from(raw, 'base64')
  if (!buf.length) throw new Error('录音数据为空（录音时间太短？）')

  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(buf)], { type: mime }), filename)
  form.append('model', c.model)
  form.append('response_format', 'json')
  if (c.language) form.append('language', c.language)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), c.timeoutMs)
  let resp: Response
  try {
    resp = await net.fetch(c.base + '/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.key },
      body: form,
      signal: controller.signal,
    })
  } catch (e) {
    if (controller.signal.aborted) throw new Error(`语音转写超时（${c.timeoutMs}ms）`)
    throw new Error(`连不上语音转写接口 ${c.base}（检查 Base URL、网络或代理）：${(e as Error)?.message || e}`)
  } finally {
    clearTimeout(timer)
  }
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`语音转写 ${resp.status}：${String(detail).slice(0, 300)}`)
  }
  const data = (await resp.json().catch(() => null)) as { text?: string } | null
  const text = String(data?.text || '').trim()
  if (!text) throw new Error('转写结果为空（可能没听清，或该模型不支持 /audio/transcriptions）')
  return text
}
