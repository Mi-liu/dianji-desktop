import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import 'md-editor-v3/lib/style.css'
import 'md-editor-v3/lib/preview.css'
import './utils/md-config'
import './styles/theme.css'
import './styles/app.css'
import App from './App.vue'

createApp(App).use(createPinia()).use(ElementPlus, { locale: zhCn }).mount('#app')

// dev 下样式由 Vite 以 <style data-vite-dev-id> 注入。外部进程并发写文件时偶尔会读到空 CSS，
// 页面就会「有结构没样式」。检测到空的样式标签后带时间戳重新请求对应模块，原地补回样式；
// 若此刻文件仍在写入中，稍后再重试几次。
if (import.meta.env.DEV) {
  const healEmptyStyles = (): boolean => {
    let pending = false
    const styles = Array.from(document.querySelectorAll<HTMLStyleElement>('style[data-vite-dev-id]'))
    for (const el of styles) {
      if (el.textContent.trim().length > 0) continue
      const id = (el.dataset.viteDevId || '').replace(/\\/g, '/')
      const idx = id.lastIndexOf('/src/')
      if (idx < 0) continue
      pending = true
      const url = `${id.slice(idx)}?import&t=${Date.now()}`
      void import(/* @vite-ignore */ url).catch(() => {})
    }
    return pending
  }
  let tries = 0
  const tick = (): void => {
    if (healEmptyStyles() && ++tries < 5) window.setTimeout(tick, 800)
  }
  window.setTimeout(tick, 400)
}
