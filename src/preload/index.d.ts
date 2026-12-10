import type { NotebookApi } from '../shared/api'

declare global {
  interface Window {
    api: NotebookApi
  }
}

export {}
