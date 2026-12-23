import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import {
  KEYBOARD_STEP,
  KEYBOARD_STEP_LARGE,
  LIST_MAX,
  LIST_MIN,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  loadPaneWidths,
  maxListWidth,
  resolvePaneWidths,
  savePaneWidths,
  type PaneKind,
  type PaneWidthPrefs,
} from '../utils/paneLayout'

interface PaneDrag {
  kind: PaneKind
  pointerId: number
  startX: number
  startSidebar: number
  startList: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

/**
 * 侧边栏 / 笔记列表的可拖拽宽度。
 * 拖动时实时写 localStorage，重新打开应用后按保存的偏好恢复；
 * 窗口临时变窄只收缩实际显示宽度，不覆盖用户原来的偏好。
 */
export function usePaneLayout() {
  const prefs = reactive<PaneWidthPrefs>(loadPaneWidths())
  const viewportWidth = ref(typeof window === 'undefined' ? 1304 : window.innerWidth)
  const dragging = ref<PaneKind | null>(null)

  const resolved = computed(() => resolvePaneWidths(viewportWidth.value, prefs))
  const sidebarWidth = computed(() => resolved.value.sidebar)
  const listWidth = computed(() => resolved.value.list)
  const sidebarVisible = computed(() => resolved.value.sidebarVisible)
  const maxList = computed(() => resolved.value.maxList)

  let drag: PaneDrag | null = null
  let captureEl: Element | null = null

  function persist(): void {
    savePaneWidths({ sidebar: prefs.sidebar, list: prefs.list })
  }

  function onResize(): void {
    viewportWidth.value = window.innerWidth
  }

  function onPointerMove(e: PointerEvent): void {
    if (!drag) return
    const dx = e.clientX - drag.startX
    if (drag.kind === 'sidebar') {
      if (!resolved.value.sidebarVisible) return
      const next = clamp(drag.startSidebar + dx, SIDEBAR_MIN, SIDEBAR_MAX)
      if (prefs.sidebar !== next) {
        prefs.sidebar = next
        persist()
      }
      return
    }
    const limit = maxListWidth(viewportWidth.value, resolved.value.sidebar, resolved.value.sidebarVisible)
    const next = clamp(drag.startList + dx, LIST_MIN, limit)
    if (prefs.list !== next) {
      prefs.list = next
      persist()
    }
  }

  function detachDragListeners(): void {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', endDrag)
    window.removeEventListener('pointercancel', endDrag)
    window.removeEventListener('blur', endDrag)
  }

  function endDrag(): void {
    if (!drag) return
    if (captureEl) {
      try {
        captureEl.releasePointerCapture?.(drag.pointerId)
      } catch {
        /* 指针已结束或合成事件没有活动指针 */
      }
      captureEl = null
    }
    drag = null
    dragging.value = null
    document.body.classList.remove('pane-resizing')
    detachDragListeners()
  }

  function startDrag(kind: PaneKind, e: PointerEvent): void {
    if (e.button !== 0 || drag) return
    if (kind === 'sidebar' && !resolved.value.sidebarVisible) return
    e.preventDefault()
    const r = resolved.value
    drag = { kind, pointerId: e.pointerId, startX: e.clientX, startSidebar: r.sidebar, startList: r.list }
    captureEl = e.currentTarget instanceof Element ? e.currentTarget : null
    try {
      captureEl?.setPointerCapture?.(e.pointerId)
    } catch {
      /* 合成事件没有活动指针，不影响 window 上的监听 */
    }
    dragging.value = kind
    document.body.classList.add('pane-resizing')
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
    window.addEventListener('blur', endDrag)
  }

  function nudge(kind: PaneKind, delta: number): void {
    if (kind === 'sidebar') {
      if (!resolved.value.sidebarVisible) return
      const next = clamp(resolved.value.sidebar + delta, SIDEBAR_MIN, SIDEBAR_MAX)
      if (prefs.sidebar !== next) {
        prefs.sidebar = next
        persist()
      }
      return
    }
    const next = clamp(resolved.value.list + delta, LIST_MIN, resolved.value.maxList)
    if (prefs.list !== next) {
      prefs.list = next
      persist()
    }
  }

  function onResizerKeydown(kind: PaneKind, e: KeyboardEvent): void {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    const step = e.shiftKey ? KEYBOARD_STEP_LARGE : KEYBOARD_STEP
    nudge(kind, e.key === 'ArrowLeft' ? -step : step)
  }

  /** 双击边界恢复该栏默认宽度 */
  function resetPane(kind: PaneKind): void {
    if (kind === 'sidebar') prefs.sidebar = null
    else prefs.list = null
    persist()
  }

  if (typeof window !== 'undefined') window.addEventListener('resize', onResize)

  onBeforeUnmount(() => {
    if (typeof window !== 'undefined') window.removeEventListener('resize', onResize)
    if (drag) endDrag()
  })

  return {
    sidebarWidth,
    listWidth,
    sidebarVisible,
    maxList,
    dragging,
    startDrag,
    onResizerKeydown,
    resetPane,
  }
}
