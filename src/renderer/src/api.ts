import type { NotebookApi } from '@shared/api'

/**
 * IPC 参数净化：渲染层的 Vue reactive 对象（Proxy）无法被 Electron 的结构化克隆
 * 处理，直接 invoke 会抛 "An object could not be cloned."。
 *
 * 这里在渲染层统一把对象/数组参数转成纯数据（JSON 往返），让所有 api.* 调用
 * 都自动免疫，调用方无需逐个记得处理。好处是 api.ts 属于渲染层模块，刷新窗口
 * 即可加载新代码（不像 preload 改动必须重启 Electron）。
 *
 * 放在这里的净化与 preload 里的 invoke() 净化是幂等的双重保险。
 */
function plain<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  try {
    return JSON.parse(JSON.stringify(value)) as T
  } catch {
    return value
  }
}

type AnyFn = (...args: unknown[]) => unknown

/**
 * 递归包装 api 分组对象：每个方法在调用前把参数净化成纯数据。
 * on.* 订阅回调的参数本身就是函数，plain() 对函数原样返回，因此不会被破坏。
 */
function wrapGroup<T extends object>(group: T): T {
  // window.api 未注入时（纯浏览器调试）原样返回，避免模块加载即抛错白屏
  if (group === null || typeof group !== 'object') return group
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(group)) {
    const value = (group as Record<string, unknown>)[key]
    if (typeof value === 'function') {
      out[key] = (...args: unknown[]) => (value as AnyFn).apply(group, args.map(plain))
    } else if (value && typeof value === 'object') {
      out[key] = wrapGroup(value)
    } else {
      out[key] = value
    }
  }
  return out as T
}

const raw = window.api

/** preload 注入的 window.api，经统一净化包装；浏览器无 Electron 时会报错的替身 */
export const api: NotebookApi = wrapGroup(raw)
