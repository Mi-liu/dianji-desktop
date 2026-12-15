import { config, XSSPlugin } from 'md-editor-v3'
import hljs from 'highlight.js'
import katex from 'katex'
import screenfull from 'screenfull'
import prettier from 'prettier/standalone'
import parserMarkdown from 'prettier/plugins/markdown'
import 'katex/dist/katex.min.css'

// md-editor-v3 默认从 unpkg 拉 highlight/katex/prettier/cropper/screenfull。
// 本项目 CSP 是 script-src 'self'，所有扩展必须换成本地 npm 包实例，
// 否则代码块无高亮、公式不渲染，控制台还会满是 CDN 被拦的报错。
config({
  editorExtensions: {
    highlight: { instance: hljs },
    katex: { instance: katex },
    screenfull: { instance: screenfull },
    prettier: { prettierInstance: prettier, parserMarkdownInstance: parserMarkdown },
  },
  editorConfig: {
    // 默认 500ms 防抖：连续输入时预览一直停在旧内容，看起来「换行没同步」。
    // 笔记文本量小，直接 0 延迟渲染，做到真·实时预览。
    renderDelay: 0,
  },
  // 工具栏「下划线」按钮插入的是原生 HTML <u></u>。插件默认 html:false 会把
  // 它转义成文本，导致下划线不生效。这里开启原生 HTML，并挂上插件自带的
  // XSSPlugin（基于 xss）做清洗：u/span 等白名单标签保留，script/onerror 等
  // 危险内容仍被过滤，兼顾功能与安全。
  markdownItConfig: (md) => {
    md.set({ html: true })
  },
  markdownItPlugins: (plugins) => [
    ...plugins,
    { type: 'xss', plugin: XSSPlugin, options: {} },
  ],
})
