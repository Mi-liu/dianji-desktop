import { describe, expect, it } from 'vitest'
import {
  LIST_DEFAULT,
  LIST_DEFAULT_COMPACT,
  LIST_DEFAULT_NARROW,
  LIST_MAX,
  LIST_MIN,
  MAIN_MIN_WIDTH,
  MAIN_RIGHT_GUTTER,
  PANE_LAYOUT_KEY,
  SIDEBAR_DEFAULT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  loadPaneWidths,
  maxListWidth,
  resolvePaneWidths,
  savePaneWidths,
  type LayoutStorage,
} from '../src/renderer/src/utils/paneLayout'

function fakeStorage(initial?: string): LayoutStorage & { value: string | null; writes: number } {
  const box = {
    value: initial ?? null,
    writes: 0,
    getItem(key: string): string | null {
      return key === PANE_LAYOUT_KEY ? box.value : null
    },
    setItem(key: string, value: string): void {
      if (key === PANE_LAYOUT_KEY) {
        box.value = value
        box.writes++
      }
    },
    removeItem(key: string): void {
      if (key === PANE_LAYOUT_KEY) box.value = null
    },
  }
  return box
}

describe('三栏宽度换算', () => {
  it('宽屏默认保持原布局：侧栏 236、列表 336、主视图吃剩余空间', () => {
    const r = resolvePaneWidths(1304, {})
    expect(r.sidebar).toBe(SIDEBAR_DEFAULT)
    expect(r.list).toBe(LIST_DEFAULT)
    expect(r.sidebarVisible).toBe(true)
    expect(r.maxList).toBe(1304 - MAIN_RIGHT_GUTTER - SIDEBAR_DEFAULT - MAIN_MIN_WIDTH)
    expect(1304 - MAIN_RIGHT_GUTTER - r.sidebar - r.list).toBeGreaterThanOrEqual(MAIN_MIN_WIDTH)
  })

  it('保留旧的响应式默认：1180~1211 列表 300；≤1179 隐藏侧栏且列表 320', () => {
    const compact = resolvePaneWidths(1200, {})
    expect(compact.sidebarVisible).toBe(true)
    expect(compact.list).toBe(LIST_DEFAULT_COMPACT)

    const narrow = resolvePaneWidths(1100, {})
    expect(narrow.sidebarVisible).toBe(false)
    expect(narrow.list).toBe(LIST_DEFAULT_NARROW)
    expect(narrow.maxList).toBe(LIST_MAX)
  })

  it('用户保存的宽度在默认布局上生效', () => {
    const r = resolvePaneWidths(1304, { sidebar: 300, list: 480 })
    expect(r.sidebar).toBe(300)
    expect(r.list).toBe(480)
    expect(1304 - MAIN_RIGHT_GUTTER - r.sidebar - r.list).toBe(512)
  })

  it('超过上下限时夹到合法范围', () => {
    expect(resolvePaneWidths(1600, { sidebar: 9999, list: 1 })).toMatchObject({
      sidebar: SIDEBAR_MAX,
      list: LIST_MIN,
    })
    expect(resolvePaneWidths(1600, { sidebar: -20, list: 9999 })).toMatchObject({
      sidebar: SIDEBAR_MIN,
      list: LIST_MAX,
    })
  })

  it('主视图始终至少保留 MAIN_MIN_WIDTH：两条栏宽之和不会挤扁它', () => {
    const r = resolvePaneWidths(1304, { sidebar: 360, list: 640 })
    expect(r.maxList).toBe(1304 - MAIN_RIGHT_GUTTER - 360 - MAIN_MIN_WIDTH)
    expect(r.list).toBe(r.maxList)
    expect(1304 - MAIN_RIGHT_GUTTER - r.sidebar - r.list).toBe(MAIN_MIN_WIDTH)

    const compact = resolvePaneWidths(1180, { sidebar: SIDEBAR_MAX, list: LIST_MAX })
    expect(compact.list).toBe(1180 - MAIN_RIGHT_GUTTER - SIDEBAR_MAX - MAIN_MIN_WIDTH)
    expect(1180 - MAIN_RIGHT_GUTTER - compact.sidebar - compact.list).toBe(MAIN_MIN_WIDTH)
  })

  it('窗口临时变窄只收缩实际宽度；隐藏侧栏后不再为它预留空间', () => {
    const prefs = { sidebar: 360, list: 640 }
    const normal = resolvePaneWidths(1304, prefs)
    expect(normal.sidebar).toBe(360)
    expect(normal.list).toBe(1304 - MAIN_RIGHT_GUTTER - 360 - MAIN_MIN_WIDTH)

    const narrow = resolvePaneWidths(1100, prefs)
    expect(narrow.sidebarVisible).toBe(false)
    expect(narrow.sidebar).toBe(360)
    expect(narrow.list).toBe(640)
    expect(1100 - MAIN_RIGHT_GUTTER - narrow.list).toBeGreaterThanOrEqual(MAIN_MIN_WIDTH)

    expect(resolvePaneWidths(1304, prefs)).toEqual(normal)
  })

  it('极窄窗口下 maxListWidth 仍返回可用的最小列表宽度', () => {
    expect(maxListWidth(800, 236, true)).toBe(LIST_MIN)
  })
})

describe('栏宽偏好的本地持久化', () => {
  it('保存后读取得到相同宽度，并写入约定的 key', () => {
    const storage = fakeStorage()
    savePaneWidths({ sidebar: 288, list: 420 }, storage)
    expect(storage.value).toContain('288')
    expect(loadPaneWidths(storage)).toEqual({ sidebar: 288, list: 420 })
  })

  it('只拖过一条边界时只记住那一条，另一条继续跟随响应式默认', () => {
    const storage = fakeStorage()
    savePaneWidths({ sidebar: undefined, list: 410 }, storage)
    expect(loadPaneWidths(storage)).toEqual({ list: 410 })
    const atWide = resolvePaneWidths(1304, loadPaneWidths(storage))
    const atCompact = resolvePaneWidths(1200, loadPaneWidths(storage))
    expect(atWide.sidebar).toBe(SIDEBAR_DEFAULT)
    expect(atWide.list).toBe(410)
    expect(atCompact.sidebar).toBe(SIDEBAR_DEFAULT)
    expect(atCompact.list).toBe(410)
  })

  it('写入前夹到合法范围，读取时也防御异常数据', () => {
    const storage = fakeStorage()
    savePaneWidths({ sidebar: 999, list: 10 }, storage)
    expect(loadPaneWidths(storage)).toEqual({ sidebar: SIDEBAR_MAX, list: LIST_MIN })

    expect(loadPaneWidths(fakeStorage('{"sidebar":"280","list":null}'))).toEqual({ sidebar: 280 })
    expect(loadPaneWidths(fakeStorage('not-json'))).toEqual({})
    expect(loadPaneWidths(fakeStorage('[1,2,3]'))).toEqual({})
    expect(loadPaneWidths(fakeStorage('{"sidebar":"abc","list":{}}'))).toEqual({})
    expect(loadPaneWidths(null)).toEqual({})
  })

  it('双击恢复默认（两项都为 null）会清掉已保存偏好', () => {
    const storage = fakeStorage()
    savePaneWidths({ sidebar: 288, list: 420 }, storage)
    savePaneWidths({ sidebar: null, list: null }, storage)
    expect(storage.value).toBeNull()
    expect(loadPaneWidths(storage)).toEqual({})
  })

  it('localStorage 读写抛错时静默降级', () => {
    const broken: LayoutStorage = {
      getItem() {
        throw new Error('denied')
      },
      setItem() {
        throw new Error('quota')
      },
    }
    expect(() => savePaneWidths({ sidebar: 260 }, broken)).not.toThrow()
    expect(loadPaneWidths(broken)).toEqual({})
  })
})
