import type { ThemeName, ThemeTextMode } from '@shared/types'

/** 新建自定义主题时的兜底主色 */
export const DEFAULT_CUSTOM_COLOR = '#7c3aed'
export const MAX_CUSTOM_THEMES = 24
export const MAX_CUSTOM_THEME_NAME = 16

/** 自定义主题 id：custom: + 8 位小写十六进制 */
export function makeCustomThemeId(): `custom:${string}` {
  const rand = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0')
  return `custom:${rand}`
}

export function isCustomTheme(theme: string | undefined | null): boolean {
  return typeof theme === 'string' && (theme === 'custom' || theme.startsWith('custom:'))
}

/** 自定义主题时由 JS 写入的内联变量，切回内置主题时要清掉 */
const ACCENT_VARS = ['--accent', '--accent-hover', '--accent-soft', '--accent-ring', '--accent-fg'] as const

/** 把 #abc / abc / #aabbcc 统一成小写 #aabbcc；非法输入返回 null */
export function normalizeHex(input: unknown): string | null {
  if (typeof input !== 'string') return null
  let s = input.trim().toLowerCase()
  if (!s) return null
  if (!s.startsWith('#')) s = '#' + s
  if (/^#[0-9a-f]{3}$/.test(s)) {
    s = '#' + s.slice(1).split('').map((c) => c + c).join('')
  }
  return /^#[0-9a-f]{6}$/.test(s) ? s : null
}

function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex) || DEFAULT_CUSTOM_COLOR
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
}

/** 线性混色：ratio 为 b 的占比 */
export function mixHex(a: string, b: string, ratio: number): string {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  const t = Math.max(0, Math.min(1, ratio))
  return '#' + toHex(r1 + (r2 - r1) * t) + toHex(g1 + (g2 - g1) * t) + toHex(b1 + (b2 - b1) * t)
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 配在色块上的文字色：暗底用白字，亮底用深字 */
export function readableOn(hex: string): string {
  return relativeLuminance(hex) > 0.19 ? '#0e1014' : '#ffffff'
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 深色模式把主色逐步提亮，保证在深底上有足够对比度 */
function liftForDark(hex: string): string {
  let t = 0
  let out = hex
  while (relativeLuminance(out) < 0.34 && t < 0.85) {
    t += 0.06
    out = mixHex(hex, '#ffffff', t)
  }
  return out
}

/** 主色上的文字色：自动按对比度选，也可以由用户强制白字 / 黑字 */
export function accentTextColor(accentHex: string, mode: ThemeTextMode = 'auto'): string {
  if (mode === 'white') return '#ffffff'
  if (mode === 'black') return '#0e1014'
  return readableOn(accentHex)
}

function buildVars(color: string, dark: boolean, textMode: ThemeTextMode = 'auto'): Record<string, string> {
  const base = normalizeHex(color) || DEFAULT_CUSTOM_COLOR
  if (!dark) {
    return {
      '--accent': base,
      '--accent-hover': mixHex(base, '#000000', 0.14),
      '--accent-soft': mixHex(base, '#ffffff', 0.9),
      '--accent-ring': rgba(base, 0.22),
      '--accent-fg': accentTextColor(base, textMode),
    }
  }
  const accent = liftForDark(base)
  return {
    '--accent': accent,
    '--accent-hover': mixHex(accent, '#ffffff', 0.18),
    '--accent-soft': mixHex(base, '#14171c', 0.82),
    '--accent-ring': rgba(accent, 0.3),
    '--accent-fg': accentTextColor(accent, textMode),
  }
}

/** 应用主题：内置主题走 CSS 类，自定义主题在这里实时算出全部主色变量 */
export function applyThemeToDocument(
  el: HTMLElement,
  theme: ThemeName | string,
  customColor: string | undefined,
  dark: boolean,
  textMode: ThemeTextMode = 'auto',
): void {
  const custom = isCustomTheme(theme)
  el.dataset.theme = custom ? 'custom' : theme || 'blue'
  el.classList.toggle('dark', dark)
  if (!custom) {
    for (const name of ACCENT_VARS) el.style.removeProperty(name)
    return
  }
  const vars = buildVars(customColor || DEFAULT_CUSTOM_COLOR, dark, textMode)
  for (const name of ACCENT_VARS) el.style.setProperty(name, vars[name])
}
