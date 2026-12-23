import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const handlers: Record<string, (...args: any[]) => void> = {}
  const appHandlers: Record<string, (...args: any[]) => void> = {}
  const autoUpdater = {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    logger: undefined as unknown,
    on: vi.fn((ev: string, cb: (...args: any[]) => void) => {
      handlers[ev] = cb
    }),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
  }
  const app = {
    isPackaged: true,
    on: vi.fn((ev: string, cb: (...args: any[]) => void) => {
      appHandlers[ev] = cb
    }),
  }
  const settings = { autoUpdate: true, ignoredUpdateVersion: '' }
  const saveSettings = vi.fn((patch: Record<string, unknown>) => {
    Object.assign(settings, patch)
    return { ...settings }
  })
  const broadcast = vi.fn()
  const winState = { visible: true, minimized: false }
  const win = {
    id: 1,
    isVisible: () => winState.visible,
    isMinimized: () => winState.minimized,
  }
  const notifications: any[] = []
  class Notification {
    static isSupported = () => true
    title: string
    body: string
    shown = false
    handlers: Record<string, () => void> = {}
    constructor(opts: { title?: string; body?: string }) {
      this.title = opts.title || ''
      this.body = opts.body || ''
      notifications.push(this)
    }
    on(ev: string, cb: () => void) {
      this.handlers[ev] = cb
      return this
    }
    show() {
      this.shown = true
    }
  }
  return { handlers, appHandlers, autoUpdater, app, settings, saveSettings, broadcast, win, winState, notifications, Notification }
})

vi.mock('electron', () => ({ app: h.app, Notification: h.Notification }))
vi.mock('electron-updater', () => ({ autoUpdater: h.autoUpdater }))
vi.mock('../src/main/settings', () => ({ loadSettings: () => h.settings, saveSettings: h.saveSettings }))
vi.mock('../src/main/events', () => ({
  EV: { updateStatus: 'event:update-status', settingsChanged: 'event:settings-changed' },
  broadcast: h.broadcast,
}))
vi.mock('../src/main/windows', () => ({ getMainWindow: () => h.win }))

type UpdaterModule = typeof import('../src/main/updater')
let mod: UpdaterModule

function emit(ev: string, ...args: unknown[]): void {
  h.handlers[ev]?.(...args)
}

function broadcastStates(): string[] {
  return h.broadcast.mock.calls.map((c) => (c[1] as { state: string }).state)
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  vi.resetModules()
  for (const k of Object.keys(h.handlers)) delete h.handlers[k]
  for (const k of Object.keys(h.appHandlers)) delete h.appHandlers[k]
  h.autoUpdater.autoDownload = true
  h.autoUpdater.autoInstallOnAppQuit = false
  h.autoUpdater.logger = undefined
  h.autoUpdater.on.mockClear()
  h.autoUpdater.checkForUpdates.mockReset()
  h.autoUpdater.downloadUpdate.mockReset()
  h.autoUpdater.quitAndInstall.mockReset()
  h.app.isPackaged = true
  h.app.on.mockClear()
  h.settings.autoUpdate = true
  h.settings.ignoredUpdateVersion = ''
  h.saveSettings.mockClear()
  h.broadcast.mockClear()
  h.winState.visible = true
  h.winState.minimized = false
  h.notifications.length = 0
  mod = await import('../src/main/updater')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('手动检查更新', () => {
  it('发现新版本时只提示，不自动下载', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('checking-for-update')
      emit('update-available', { version: '1.2.3' })
      return null
    })

    const s = await mod.checkForUpdates(true)

    expect(h.autoUpdater.autoDownload).toBe(false)
    expect(h.autoUpdater.downloadUpdate).not.toHaveBeenCalled()
    expect(s).toMatchObject({ state: 'available', version: '1.2.3' })
    expect(broadcastStates()).toContain('checking')
    expect(h.broadcast).toHaveBeenLastCalledWith('event:update-status', expect.objectContaining({ state: 'available', version: '1.2.3' }))
  })

  it('用户点击下载后才真正下载，并展示进度与完成状态', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', { version: '1.2.3' })
    })
    await mod.checkForUpdates(true)

    h.autoUpdater.downloadUpdate.mockImplementation(async () => {
      emit('download-progress', { percent: 42.4 })
      expect(mod.updateStatus()).toMatchObject({ state: 'downloading', percent: 42 })
      emit('update-downloaded', { version: '1.2.3' })
      return []
    })

    const s = await mod.downloadUpdate()
    expect(h.autoUpdater.downloadUpdate).toHaveBeenCalledTimes(1)
    expect(broadcastStates()).toContain('downloading')
    expect(s).toMatchObject({ state: 'downloaded', version: '1.2.3', percent: 100 })
  })

  it('没有检查到新版本时点击下载会被忽略', async () => {
    const s = await mod.downloadUpdate()
    expect(h.autoUpdater.downloadUpdate).not.toHaveBeenCalled()
    expect(s.state).toBe('idle')
  })

  it('检查失败时展示错误信息', async () => {
    h.autoUpdater.checkForUpdates.mockRejectedValue(new Error('HttpError: 500'))

    const s = await mod.checkForUpdates(true)
    expect(s.state).toBe('error')
    expect(s.message).toContain('HttpError')
  })

  it('下载失败保留版本号并进入 error，方便界面重试下载', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', { version: '1.2.3' })
    })
    await mod.checkForUpdates(true)

    h.autoUpdater.downloadUpdate.mockImplementation(async () => {
      emit('error', new Error('disk full'))
      throw new Error('disk full')
    })

    const s = await mod.downloadUpdate()
    expect(s).toMatchObject({ state: 'error', version: '1.2.3' })
  })
})

describe('自动静默检查', () => {
  it('不广播 checking 状态，且 30 分钟内只真正检查一次', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('checking-for-update')
      emit('update-not-available')
    })

    await mod.autoCheckForUpdates()
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)
    expect(broadcastStates()).not.toContain('checking')
    expect(mod.updateStatus().state).toBe('not-available')

    vi.setSystemTime(new Date('2026-01-01T00:10:00Z'))
    expect(mod.autoCheckForUpdates()).toBeNull()
    vi.setSystemTime(new Date('2026-01-01T00:29:59Z'))
    expect(mod.autoCheckForUpdates()).toBeNull()
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date('2026-01-01T00:30:00Z'))
    await mod.autoCheckForUpdates()
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('发现新版本时只广播 available，不会自动下载', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', { version: '2.0.0' })
    })

    await mod.autoCheckForUpdates()
    expect(h.autoUpdater.downloadUpdate).not.toHaveBeenCalled()
    expect(mod.updateStatus()).toMatchObject({ state: 'available', version: '2.0.0' })
    expect(broadcastStates()).toContain('available')
  })

  it('手动检查过之后 30 分钟内不再自动检查', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-not-available')
    })
    await mod.checkForUpdates(true)
    expect(mod.autoCheckForUpdates()).toBeNull()
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('关闭自动检查后不触发静默检查', async () => {
    h.settings.autoUpdate = false
    expect(mod.autoCheckForUpdates()).toBeNull()
    expect(h.autoUpdater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('静默检查失败只写日志，不改界面状态也不广播错误', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'))
      throw new Error('net::ERR_INTERNET_DISCONNECTED')
    })

    const s = await mod.autoCheckForUpdates()
    expect(s.state).toBe('idle')
    expect(broadcastStates()).not.toContain('error')
    expect(h.broadcast).toHaveBeenCalledWith('event:update-status', expect.objectContaining({ state: 'idle', lastCheckedAt: Date.now() }))
    expect(warn).toHaveBeenCalled()
  })

  it('新版本已下载后不再自动检查，也不允许重复下载', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', { version: '2.0.0' })
    })
    await mod.autoCheckForUpdates()
    h.autoUpdater.downloadUpdate.mockImplementation(async () => {
      emit('update-downloaded', { version: '2.0.0' })
      return []
    })
    await mod.downloadUpdate()

    vi.setSystemTime(new Date('2026-01-01T01:00:00Z'))
    expect(mod.autoCheckForUpdates()).toBeNull()
    expect(await mod.checkForUpdates(true)).toMatchObject({ state: 'downloaded' })
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('静默检查进行中手动点检查，会展示检查中状态并共用同一次请求', async () => {
    let resolveCheck!: () => void
    h.autoUpdater.checkForUpdates.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveCheck = resolve
        }),
    )

    const silentPromise = mod.autoCheckForUpdates()
    expect(broadcastStates()).not.toContain('checking')

    const manualPromise = mod.checkForUpdates(true)
    expect(broadcastStates()).toContain('checking')

    emit('update-not-available')
    resolveCheck()
    await Promise.all([silentPromise, manualPromise])
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)
  })
})

describe('initUpdater 触发时机', () => {
  it('主窗口获得焦点时触发静默检查，其它窗口获得焦点不触发', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-not-available')
    })
    mod.initUpdater()
    const focus = h.appHandlers['browser-window-focus']
    expect(focus).toBeTypeOf('function')

    focus({}, { id: 2 })
    expect(h.autoUpdater.checkForUpdates).not.toHaveBeenCalled()

    focus({}, h.win)
    await Promise.resolve()
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('启动 12 秒后兜底检查一次（窗口未获得焦点时）', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-not-available')
    })
    mod.initUpdater()
    expect(h.autoUpdater.checkForUpdates).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(11999)
    expect(h.autoUpdater.checkForUpdates).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)
  })
})

describe('更新说明与发布页链接', () => {
  it('把 Release 的 HTML 更新说明转成纯文本', () => {
    const text = mod.notesToText('<h2>典记 v1.0.5</h2><h3>更新内容</h3><ul><li>修复 &amp; 优化 &lt;更新&gt;</li><li>第二项</li></ul>')
    expect(text).toContain('典记 v1.0.5')
    expect(text).toContain('• 修复 & 优化 <更新>')
    expect(text).toContain('• 第二项')
    expect(text).not.toContain('<h2>')
    expect(text).not.toContain('<li>')
  })

  it('发现新版本时带上更新说明和 GitHub Release 链接', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', {
        version: '1.2.3',
        releaseNotes: '<h3>更新内容</h3><ul><li>新增功能</li></ul>',
      })
    })

    const s = await mod.checkForUpdates(true)
    expect(s.notes).toContain('• 新增功能')
    expect(s.releaseUrl).toBe('https://github.com/Mi-liu/dianji-desktop/releases/tag/v1.2.3')
  })
})

describe('忽略此版本', () => {
  it('忽略后自动检查不再提示该版本，手动检查提示已忽略', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', { version: '1.2.3' })
    })
    await mod.checkForUpdates(true)

    const s = mod.ignoreUpdate()
    expect(h.saveSettings).toHaveBeenCalledWith({ ignoredUpdateVersion: '1.2.3' })
    expect(h.settings.ignoredUpdateVersion).toBe('1.2.3')
    expect(s.state).toBe('idle')
    expect(h.broadcast).toHaveBeenCalledWith('event:settings-changed', expect.objectContaining({ ignoredUpdateVersion: '1.2.3' }))

    h.broadcast.mockClear()
    vi.setSystemTime(new Date('2026-01-01T00:31:00Z'))
    await mod.autoCheckForUpdates()
    expect(h.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2)
    expect(broadcastStates()).not.toContain('available')
    expect(mod.updateStatus().state).toBe('idle')

    const manual = await mod.checkForUpdates(true)
    expect(manual.state).toBe('not-available')
    expect(manual.message).toContain('已忽略版本 1.2.3')
  })

  it('取消忽略后清空记录并可重新发现该版本', async () => {
    h.settings.ignoredUpdateVersion = '1.2.3'
    const next = mod.clearIgnoredUpdate()
    expect(h.saveSettings).toHaveBeenCalledWith({ ignoredUpdateVersion: '' })
    expect(next.ignoredUpdateVersion).toBe('')

    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', { version: '1.2.3' })
    })
    const s = await mod.checkForUpdates(true)
    expect(s).toMatchObject({ state: 'available', version: '1.2.3' })
  })

  it('没有发现新版本时忽略操作不写设置', () => {
    const s = mod.ignoreUpdate()
    expect(h.saveSettings).not.toHaveBeenCalled()
    expect(s.state).toBe('idle')
  })
})

describe('上次检查时间', () => {
  it('静默检查完成后记录并广播 lastCheckedAt', async () => {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-not-available')
    })
    await mod.autoCheckForUpdates()
    expect(mod.updateStatus().lastCheckedAt).toBe(Date.now())
    const last = h.broadcast.mock.calls.at(-1)?.[1] as { lastCheckedAt: number }
    expect(last.lastCheckedAt).toBe(Date.now())
  })
})

describe('下载完成通知', () => {
  async function prepareDownload(): Promise<void> {
    h.autoUpdater.checkForUpdates.mockImplementation(async () => {
      emit('update-available', { version: '2.0.0' })
    })
    await mod.checkForUpdates(true)
    h.autoUpdater.downloadUpdate.mockImplementation(async () => {
      emit('update-downloaded', { version: '2.0.0' })
      return []
    })
    await mod.downloadUpdate()
  }

  it('窗口收在托盘时下载完成发通知，点击通知直接重启安装', async () => {
    h.winState.visible = false
    await prepareDownload()
    expect(h.notifications).toHaveLength(1)
    expect(h.notifications[0].title).toBe('典记')
    expect(h.notifications[0].body).toContain('新版本 v2.0.0 已就绪')
    expect(h.notifications[0].shown).toBe(true)

    h.notifications[0].handlers.click?.()
    expect(h.autoUpdater.quitAndInstall).toHaveBeenCalledWith(false, true)
  })

  it('窗口可见时不发通知', async () => {
    h.winState.visible = true
    await prepareDownload()
    expect(h.notifications).toHaveLength(0)
  })
})
