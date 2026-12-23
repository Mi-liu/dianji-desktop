import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'

/**
 * dev 专属保护：外部进程（另一个窗口 / AI 会话）用「先截断再写入」的方式保存 CSS 时，
 * 文件监视器可能只在截断瞬间触发一次 change，Vite 会把空样式缓存下来；
 * 之后刷新页面就会一直加载到空 CSS（界面能渲染但完全没样式）。
 * 这里在 change 后延迟再让 Vite 重新转换并推一次 HMR，保证缓存里是落盘后的完整内容。
 */
function cssWriteRaceGuard(): Plugin {
  return {
    name: 'dev-css-write-race-guard',
    apply: 'serve',
    configureServer(server) {
      const env = server.environments.client
      const timers = new Map<string, ReturnType<typeof setTimeout>>()
      const schedule = (file: string): void => {
        if (!file.endsWith('.css')) return
        const prev = timers.get(file)
        if (prev) clearTimeout(prev)
        timers.set(
          file,
          setTimeout(() => {
            timers.delete(file)
            const mods = env.moduleGraph.getModulesByFile(file)
            if (!mods) return
            for (const mod of mods) void env.reloadModule(mod).catch(() => {})
          }, 180),
        )
      }
      server.watcher.on('change', schedule)
      server.watcher.on('add', schedule)
    },
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared'),
      },
    },
    plugins: [vue(), cssWriteRaceGuard()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          quick: resolve(__dirname, 'src/renderer/quick.html'),
        },
        output: {
          // 把体积最大的第三方库拆成独立 chunk：首屏并行加载、升级依赖时缓存不失效
          manualChunks(id: string): string | undefined {
            if (!id.includes('node_modules')) return undefined
            if (/node_modules[\\/](element-plus|@element-plus|@floating-ui|@popperjs|@vueuse)[\\/]/.test(id)) return 'vendor-element'
            if (/node_modules[\\/](md-editor-v3|katex|highlight\.js|@vavt|@codemirror|@lezer|codemirror)[\\/]/.test(id))
              return 'vendor-markdown'
            if (/node_modules[\\/](vue|@vue|pinia|vue-router|@vue[\\/]reactivity|@vue[\\/]runtime-core|@vue[\\/]shared)[\\/]/.test(id))
              return 'vendor-vue'
            return undefined
          },
        },
      },
    },
  },
})
