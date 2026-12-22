import { app, dialog, type BrowserWindow } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { ExportResult, Note } from '../shared/types'
import { allNotes } from './store'
import { normalizeCategoryPath } from './settings'
import { inCategory } from './catalog'
import { iso, safeName, stamp } from './text'

/** 单条笔记 → 带 front matter 的 Markdown */
function noteMarkdown(n: Note): string {
  const tags = (n.tags || []).map((t) => JSON.stringify(t)).join(', ')
  const keywords = (n.keywords || []).map((t) => JSON.stringify(t)).join(', ')
  const parts = [
    '---',
    `title: ${JSON.stringify(n.title || '无标题')}`,
    `category: ${JSON.stringify(n.category || '未分类')}`,
    `summary: ${JSON.stringify(n.summary || '')}`,
    `tags: [${tags}]`,
    `keywords: [${keywords}]`,
    `createdAt: ${iso(n.createdAt)}`,
    `updatedAt: ${iso(n.updatedAt || n.createdAt)}`,
    ...(n.pinned ? ['pinned: true'] : []),
    '---',
    '',
    `# ${n.title || '无标题'}`,
    '',
  ]
  if (n.summary) parts.push(`> ${n.summary}`, '')
  parts.push(n.text || '', '')
  return parts.join('\n')
}

/**
 * 把一批笔记写成 Markdown 目录树：建 `典记-<时间戳>/` → 按分类分文件夹写 .md + index.md
 * 分类是路径：客户A/项目A → 两层文件夹
 */
export function writeExportTree(parent: string, notes: Note[]): { root: string; indexFile: string; count: number } {
  const root = path.join(parent, `典记-${stamp()}`)
  fs.mkdirSync(root, { recursive: true })

  const used = new Set<string>()
  const index: Array<{ title: string; category: string; createdAt: number; rel: string }> = []

  for (const n of notes) {
    const segs = normalizeCategoryPath(n.category)
      .split('/')
      .map((s) => safeName(s, 30))
    const relDir = segs.join('/')
    const base = `${stamp(n.createdAt)}-${safeName(n.title, 50)}`
    let name = base
    for (let i = 2; used.has(relDir + '/' + name); i++) name = `${base}-${i}`
    used.add(relDir + '/' + name)

    const dir = path.join(root, ...segs)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, name + '.md'), noteMarkdown(n), 'utf8')
    index.push({
      title: n.title || '无标题',
      category: normalizeCategoryPath(n.category),
      createdAt: n.createdAt,
      rel: `${relDir}/${name}.md`,
    })
  }

  const indexFile = path.join(root, 'index.md')
  const lines = [
    `# 典记导出（${notes.length} 条）`,
    '',
    `导出时间：${new Date().toLocaleString('zh-CN')}`,
    '',
    '| 标题 | 分类 | 创建时间 | 文件 |',
    '| --- | --- | --- | --- |',
    ...index.map(
      (it) =>
        `| ${String(it.title).replace(/\|/g, '\\|')} | ${it.category} | ${iso(it.createdAt).slice(0, 16).replace('T', ' ')} | ${it.rel} |`
    ),
    '',
  ]
  fs.writeFileSync(indexFile, lines.join('\n'), 'utf8')

  return { root, indexFile, count: notes.length }
}

/** 导出全部笔记：让用户选目录 → 建 `典记-<时间戳>/` */
export async function exportMarkdownInteractive(win?: BrowserWindow | null): Promise<ExportResult> {
  const picked = win
    ? await dialog.showOpenDialog(win, {
        title: '选择导出到哪个目录',
        properties: ['openDirectory', 'createDirectory'],
      })
    : await dialog.showOpenDialog({
        title: '选择导出到哪个目录',
        properties: ['openDirectory', 'createDirectory'],
      })
  if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true }

  const notes = allNotes().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
  if (!notes.length) return { ok: false, error: '还没有笔记可以导出' }
  const r = writeExportTree(picked.filePaths[0], notes)
  return { ok: true, dir: r.root, indexFile: r.indexFile, count: r.count }
}

/** 给 MCP 用：不弹窗，直接写到指定目录（默认系统下载目录） */
export function exportNotesTo(targetDir?: string, category?: string): ExportResult {
  const picked = String(targetDir || '').trim()
  const parent = picked || app.getPath('downloads')
  if (!path.isAbsolute(parent)) throw new Error('target_dir 必须是绝对路径')
  const notes = allNotes()
    .filter((n) => inCategory(n, category))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
  if (!notes.length) return { ok: false, error: '这个范围里没有笔记' }
  const r = writeExportTree(parent, notes)
  return { ok: true, dir: r.root, indexFile: r.indexFile, count: r.count }
}
