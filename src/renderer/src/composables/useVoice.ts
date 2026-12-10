import { onBeforeUnmount, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api'
import { useSettingsStore } from '../stores/settings'

/**
 * 语音输入：两条通道
 * - system：Windows 自带语音识别，点一下直接等结果（离线、不耗 Key）
 * - openai：MediaRecorder 录音 → base64 → 主进程转发 /audio/transcriptions
 */
export function useVoice() {
  const settings = useSettingsStore()
  const ready = ref(false)
  const recording = ref(false)
  const busy = ref(false)
  const seconds = ref(0)

  let recorder: MediaRecorder | null = null
  let chunks: Blob[] = []
  let timer: number | null = null

  void api.asr.ready().then((v) => (ready.value = v))
  const off = api.on.settingsChanged(() => {
    void api.asr.ready().then((v) => (ready.value = v))
  })
  onBeforeUnmount(() => {
    stopTimer()
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    off()
  })

  function stopTimer(): void {
    if (timer != null) {
      window.clearInterval(timer)
      timer = null
    }
  }

  async function startSystem(): Promise<string | null> {
    busy.value = true
    ElMessage({ message: '正在听…说完停顿一下就会出字（最多 15 秒）', type: 'info', duration: 2500 })
    try {
      return await api.asr.transcribe({ base64: '' })
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return null
    } finally {
      busy.value = false
    }
  }

  function startRecording(): void {
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        // opus 在 webm 容器里兼容性最好，whisper 系后端都认
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
        recorder = new MediaRecorder(stream, { mimeType: mime })
        chunks = []
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data)
        }
        recorder.start()
        recording.value = true
        seconds.value = 0
        timer = window.setInterval(() => (seconds.value += 1), 1000)
      } catch (e) {
        ElMessage.error('拿不到麦克风权限：' + String((e as Error)?.message || e))
      }
    })()
  }

  async function stopRecording(): Promise<string | null> {
    const rec = recorder
    if (!rec) return null
    stopTimer()
    const blob = await new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
      rec.stop()
      rec.stream.getTracks().forEach((t) => t.stop())
    })
    recording.value = false
    recorder = null
    if (!blob.size) {
      ElMessage.warning('录音太短，没听清')
      return null
    }
    busy.value = true
    try {
      const base64 = await blobToBase64(blob)
      return await api.asr.transcribe({ base64, mime: blob.type, filename: 'audio.webm' })
    } catch (e) {
      ElMessage.error(String((e as Error)?.message || e))
      return null
    } finally {
      busy.value = false
    }
  }

  /** 点一下开始 / 再点一下结束并回填文字 */
  async function toggle(): Promise<string | null> {
    if (!ready.value) {
      ElMessage.warning('语音转写未启用：设置 → 语音转写 里选一个通道')
      return null
    }
    if (settings.data?.asrProvider === 'system') return startSystem()
    if (recording.value) return stopRecording()
    startRecording()
    return null
  }

  return reactive({ ready, recording, busy, seconds, toggle })
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取录音失败'))
    reader.readAsDataURL(blob)
  })
}
