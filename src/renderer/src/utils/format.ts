/** 时间显示：列表用相对时间，详情用完整时间 */
export function fmtDateTime(ts?: number): string {
  const d = new Date(Number(ts) || Date.now())
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fmtDate(ts?: number): string {
  const d = new Date(Number(ts) || Date.now())
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function relTime(ts?: number): string {
  const t = Number(ts) || Date.now()
  const diff = Date.now() - t
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  const days = Math.floor(diff / 86_400_000)
  if (days === 1) return '昨天'
  if (days < 7) return `${days} 天前`
  const d = new Date(t)
  if (d.getFullYear() === new Date().getFullYear()) return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
  return fmtDate(t)
}

export function charCount(text?: string): string {
  const n = String(text || '').length
  if (n < 1000) return `${n} 字`
  return `${(n / 1000).toFixed(1)}k 字`
}

/** 一句话摘要：压掉换行，超长截断 */
export function oneLine(text: string, max = 90): string {
  const s = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > max ? s.slice(0, max) + '…' : s
}
