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
  let stream: MediaStream | null = null
  let chunks: Blob[] = []
  let timer: number | null = null
  let starting = false
  let disposed = false

  void api.asr.ready().then((v) => (ready.value = v))
  const off = api.on.settingsChanged(() => {
    void api.asr.ready().then((v) => (ready.value = v))
  })
  onBeforeUnmount(() => {
    disposed = true
    stopTimer()
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        /* ignore */
      }
    }
    recorder = null
    stopStream()
    recording.value = false
    off()
  })

  function stopTimer(): void {
    if (timer != null) {
      window.clearInterval(timer)
      timer = null
    }
  }

  /** 释放麦克风轨道，避免录音结束/组件卸载后麦克风指示灯一直亮着 */
  function stopStream(): void {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      stream = null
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
    // 权限弹窗期间快速双击会并发进入两次 getUserMedia，用锁保证只开一路录音
    if (starting || recording.value) return
    starting = true
    void (async () => {
      try {
        const media = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (disposed) {
          media.getTracks().forEach((t) => t.stop())
          return
        }
        stream = media
        // opus 在 webm 容器里兼容性最好，whisper 系后端都认
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
        recorder = new MediaRecorder(media, { mimeType: mime })
        chunks = []
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data)
        }
        recorder.start()
        recording.value = true
        seconds.value = 0
        timer = window.setInterval(() => (seconds.value += 1), 1000)
      } catch (e) {
        stopStream()
        ElMessage.error('拿不到麦克风权限：' + String((e as Error)?.message || e))
      } finally {
        starting = false
      }
    })()
  }

  async function stopRecording(): Promise<string | null> {
    const rec = recorder
    if (!rec) return null
    stopTimer()
    const blob = await new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
      try {
        rec.stop()
      } catch {
        resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
      }
    })
    recording.value = false
    recorder = null
    stopStream()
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
