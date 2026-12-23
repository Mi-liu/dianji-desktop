/**
 * 三栏布局的纯计算与本地持久化：
 * 侧边栏、笔记列表的宽度由用户拖拽决定，主内容区始终保留最小可读宽度。
 */

export type PaneKind = 'sidebar' | 'list'

export interface PaneWidthPrefs {
  sidebar?: number | null
  list?: number | null
}

export interface ResolvedPaneWidths {
  sidebar: number
  list: number
  sidebarVisible: boolean
  maxList: number
}

export interface LayoutStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export const PANE_LAYOUT_KEY = 'dianji.layout.v1'

export const SIDEBAR_DEFAULT = 236
export const SIDEBAR_MIN = 180
export const SIDEBAR_MAX = 380

export const LIST_DEFAULT = 336
/** 1211px 断点以下沿用旧的紧凑默认值 */
export const LIST_DEFAULT_COMPACT = 300
/** 1179px 断点以下侧边栏收起，列表沿用旧的 320px 默认值 */
export const LIST_DEFAULT_NARROW = 320
export const LIST_MIN = 300
export const LIST_MAX = 640

/** 主视图至少保留的宽度；低于此宽度时不再让侧栏/列表继续挤压 */
export const MAIN_MIN_WIDTH = 440
/** .main-surface 右侧留白，与 base.css 的 margin-right 保持一致 */
export const MAIN_RIGHT_GUTTER = 12

/** 与 responsive.css 的断点一致（max-width: 1211px / 1179px） */
export const COMPACT_LIST_BELOW = 1211
export const HIDE_SIDEBAR_BELOW = 1179

export const KEYBOARD_STEP = 16
export const KEYBOARD_STEP_LARGE = 48

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function finiteWidth(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(n) ? Math.round(n) : null
}

function defaultStorage(): LayoutStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** 当前窗口下笔记列表允许的最大宽度（给主视图留足空间） */
export function maxListWidth(viewportWidth: number, sidebarWidth: number, sidebarVisible: boolean): number {
  const usedBySidebar = sidebarVisible ? sidebarWidth : 0
  const room = Math.floor(viewportWidth - MAIN_RIGHT_GUTTER - usedBySidebar - MAIN_MIN_WIDTH)
  return clamp(room, LIST_MIN, LIST_MAX)
}

/** 把保存的偏好换算成当前窗口可用的实际像素宽度；窗口变窄只临时收缩，不改写偏好 */
export function resolvePaneWidths(viewportWidth: number, prefs: PaneWidthPrefs): ResolvedPaneWidths {
  const width = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1304
  const sidebarVisible = width > HIDE_SIDEBAR_BELOW
  const sidebar = clamp(finiteWidth(prefs.sidebar) ?? SIDEBAR_DEFAULT, SIDEBAR_MIN, SIDEBAR_MAX)
  const defaultList =
    width <= HIDE_SIDEBAR_BELOW ? LIST_DEFAULT_NARROW : width <= COMPACT_LIST_BELOW ? LIST_DEFAULT_COMPACT : LIST_DEFAULT
  const desiredList = finiteWidth(prefs.list) ?? defaultList
  const maxList = maxListWidth(width, sidebar, sidebarVisible)
  const list = clamp(desiredList, LIST_MIN, maxList)
  return { sidebar, list, sidebarVisible, maxList }
}

export function loadPaneWidths(storage: LayoutStorage | null = defaultStorage()): PaneWidthPrefs {
  if (!storage) return {}
  try {
    const raw = storage.getItem(PANE_LAYOUT_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const obj = parsed as Record<string, unknown>
    const out: PaneWidthPrefs = {}
    const sidebar = finiteWidth(obj.sidebar)
    const list = finiteWidth(obj.list)
    if (sidebar !== null) out.sidebar = clamp(sidebar, SIDEBAR_MIN, SIDEBAR_MAX)
    if (list !== null) out.list = clamp(list, LIST_MIN, LIST_MAX)
    return out
  } catch {
    /* localStorage 不可用或内容损坏时回到默认布局 */
    return {}
  }
}

export function savePaneWidths(prefs: PaneWidthPrefs, storage: LayoutStorage | null = defaultStorage()): void {
  if (!storage) return
  try {
    const payload: Record<string, number> = {}
    const sidebar = finiteWidth(prefs.sidebar)
    const list = finiteWidth(prefs.list)
    if (sidebar !== null) payload.sidebar = clamp(sidebar, SIDEBAR_MIN, SIDEBAR_MAX)
    if (list !== null) payload.list = clamp(list, LIST_MIN, LIST_MAX)
    if (!Object.keys(payload).length) {
      if (storage.removeItem) storage.removeItem(PANE_LAYOUT_KEY)
      else storage.setItem(PANE_LAYOUT_KEY, '{}')
      return
    }
    storage.setItem(PANE_LAYOUT_KEY, JSON.stringify(payload))
  } catch {
    /* 本地存储写入失败不影响本次拖拽 */
  }
}
