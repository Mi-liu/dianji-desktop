import { app, BrowserWindow } from 'electron'
import fs from 'node:fs'

/**
 * 开发自检：仅当环境变量 DIANJI_SHOT 指向一个 png 路径时生效。
 * 启动后等界面渲染完，可选执行 DIANJI_SHOT_JS 注入的脚本（用来切视图），
 * 再截图到该路径并退出。正常使用（未设置环境变量）时完全不参与运行。
 *
 *   DIANJI_SHOT=shot.png npx electron .
 *   DIANJI_SHOT=shot.png DIANJI_SHOT_TARGET=quick npx electron .
 */
export function maybeRunDevShot(win: BrowserWindow, openQuick?: () => void): void {
  // 正式包不响应调试环境变量，避免被外部注入任意 JS
  if (app.isPackaged) return
  const file = process.env['DIANJI_SHOT']
  if (!file) return

  setTimeout(() => {
    void (async (): Promise<void> => {
      const js = process.env['DIANJI_SHOT_JS']
      if (js) {
        try {
          const res = await win.webContents.executeJavaScript(js)
          console.log('[devshot]', JSON.stringify(res))
          await delay(900)
        } catch (e) {
          console.error('[devshot] 注入脚本执行失败', e)
        }
      }

      let target = win
      if (process.env['DIANJI_SHOT_TARGET'] === 'quick') {
        openQuick?.()
        await delay(1400)
        target = BrowserWindow.getAllWindows().find((w) => w !== win) || win
      }
      if (target) {
        try {
          const img = await target.webContents.capturePage()
          fs.writeFileSync(file, img.toPNG())
        } catch (e) {
          console.error('[devshot] 截图失败', e)
        }
      }
      app.quit()
    })()
  }, 3000)
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
