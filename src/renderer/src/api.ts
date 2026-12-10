import type { NotebookApi } from '@shared/api'

/** preload 注入的 window.api；在浏览器里跑（没有 Electron）时给一个会报错的替身 */
export const api: NotebookApi = window.api
