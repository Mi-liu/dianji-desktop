#!/usr/bin/env node
/**
 * 把 uTools 插件版存在 utools.db 里的笔记，迁移到桌面版的 JSON 存储。
 *
 * utools.db 底层是 PouchDB（LevelDB）：文档正文在 `by-sequence` 子库，
 * `document-store` 只存 id / rev / 是否删除。所以这里两步拼接：
 *   1) document-store 找出所有 `<插件命名空间>/note/*` 且未删除的文档，拿 winning rev
 *   2) by-sequence 里按 `_id|_rev` 找回正文
 *
 * 用法：
 *   node scripts/import-utools.mjs --dry-run        # 只看能导多少条
 *   node scripts/import-utools.mjs                  # 真正写入桌面版数据目录
 *   node scripts/import-utools.mjs --out D:\backup  # 写到别处（比如先备份成 JSON）
 *   node scripts/import-utools.mjs --db <目录>       # 手动指定 utools database 子目录
 *   node scripts/import-utools.mjs --namespace dev_xxx  # 只导某个插件命名空间
 *   node scripts/import-utools.mjs --overwrite      # 已存在同 id 的笔记也覆盖
 *
 * 注意：一个 utools.db 里会有很多插件的文档，别的插件也可能用 `<ns>/note/xxx` 这种 id，
 * 所以这里靠「文档里有 text / createdAt 字段」来判断是不是本插件的笔记，别的插件一律跳过。
 *
 * 前置：npm i -D classic-level（只在迁移时需要，不进打包产物）
 * 安全性：uTools 正在运行时会占着 LOCK，所以永远读「复制出来的副本」，不动原库。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ClassicLevel } from 'classic-level'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const value = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : ''
}

const DRY = flag('--dry-run')
const OVERWRITE = flag('--overwrite')
const DB_ARG = value('--db')
const OUT_DIR = value('--out')
const NS_ARG = value('--namespace')

const SEARCH_ROOT = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'uTools', 'database')
const NOTE_PREFIX_SEGMENT = '/note/'

function log(...a) {
  console.log(...a)
}

/** 把一个 leveldb 目录复制到临时目录（跳过 LOCK），返回副本路径 */
function copyDb(src) {
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'utools-db-'))
  for (const name of fs.readdirSync(src)) {
    if (name === 'LOCK' || name.endsWith('.lock')) continue
    const from = path.join(src, name)
    const to = path.join(dst, name)
    try {
      if (fs.statSync(from).isFile()) fs.copyFileSync(from, to)
    } catch {
      /* 个别文件被占用就跳过，CURRENT/MANIFEST/ldb/log 才是数据 */
    }
  }
  return dst
}

/** 从库里把 note 文档全部读出来；没有笔记返回空数组 */
async function readNotesFrom(dbDir) {
  const copy = copyDb(dbDir)
  const db = new ClassicLevel(copy, { createIfMissing: false })
  try {
    await db.open()
  } catch (e) {
    log(`  ! 打不开 ${dbDir}：${e.message}`)
    return []
  }

  const want = new Map() // id -> winning rev
  const bodies = new Map() // `${id}|${rev}` -> 文档

  try {
    for await (const [rawKey, rawValue] of db.iterator()) {
      const key = String(rawKey)
      const str = String(rawValue)
      if (!str.includes(NOTE_PREFIX_SEGMENT)) continue
      if (key.startsWith('\u00ffdocument-store\u00ff')) {
        let meta = null
        try {
          meta = JSON.parse(str)
        } catch {
          continue
        }
        if (meta && meta.id && meta.id.includes(NOTE_PREFIX_SEGMENT) && !meta.deleted) {
          want.set(meta.id, meta.rev)
        }
      } else if (key.startsWith('\u00ffby-sequence\u00ff')) {
        let doc = null
        try {
          doc = JSON.parse(str)
        } catch {
          continue
        }
        if (doc && doc._id && doc._rev) bodies.set(`${doc._id}|${doc._rev}`, doc)
      }
    }
  } finally {
    await db.close()
    fs.rmSync(copy, { recursive: true, force: true })
  }

  const out = []
  for (const [id, rev] of want) {
    const doc = bodies.get(`${id}|${rev}`)
    if (doc) out.push(doc)
  }
  return out
}

/** 找所有含笔记的 utools database 子目录 */
function candidates() {
  if (DB_ARG) return [DB_ARG]
  if (!fs.existsSync(SEARCH_ROOT)) return []
  return fs
    .readdirSync(SEARCH_ROOT)
    .map((n) => path.join(SEARCH_ROOT, n))
    .filter((p) => {
      try {
        return fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, 'CURRENT'))
      } catch {
        return false
      }
    })
}

/** uTools 文档 → 桌面版 Note；返回 null 表示这条数据不可用 */
function toNote(doc) {
  const text = String(doc.text ?? '').trim()
  if (!text) return null
  // id 形如 `<插件命名空间>/note/1796...-ab12c`，桌面版只保留 `note/...` 部分
  const suffix = String(doc._id || '').slice(String(doc._id).indexOf(NOTE_PREFIX_SEGMENT) + NOTE_PREFIX_SEGMENT.length)
  if (!suffix) return null
  return {
    id: `note/${suffix}`,
    title: String(doc.title || '').trim() || '无标题',
    category: String(doc.category || '').trim() || '未分类',
    tags: Array.isArray(doc.tags) ? doc.tags.filter((t) => typeof t === 'string' && t.trim()) : [],
    keywords: Array.isArray(doc.keywords) ? doc.keywords.filter((t) => typeof t === 'string' && t.trim()) : [],
    summary: String(doc.summary || ''),
    text,
    createdAt: Number(doc.createdAt) || Date.now(),
    updatedAt: Number(doc.updatedAt) || Number(doc.createdAt) || Date.now(),
    source: String(doc.source || 'manual'),
    ai: Boolean(doc.ai),
    aiPending: Boolean(doc.aiPending),
    aiError: String(doc.aiError || ''),
  }
}

function targetNotesDir() {
  if (OUT_DIR) return OUT_DIR
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  const current = path.join(base, 'dianji-desktop', 'notes')
  const legacy = path.join(base, 'ai-notebook-desktop', 'notes')
  // 新版本首次启动后会自动把旧目录迁移到 dianji-desktop；旧目录还在时兜底，别导错地方
  if (!fs.existsSync(path.dirname(current)) && fs.existsSync(legacy)) return legacy
  return current
}

async function main() {
  const dirs = candidates()
  if (!dirs.length) {
    log(`没找到 uTools 数据库目录：${SEARCH_ROOT}`)
    log('用 --db <目录> 手动指定（里面应有 CURRENT / MANIFEST-* / *.ldb）')
    process.exit(1)
  }

  log(`扫描 ${dirs.length} 个候选库 ...`)
  let raw = []
  for (const dir of dirs) {
    const found = await readNotesFrom(dir)
    if (found.length) log(`  ✓ ${path.basename(dir)} → ${found.length} 条`)
    raw = raw.concat(found)
  }
  if (!raw.length) {
    log('这些库里没有找到笔记（键里没有 /note/ 的文档）。')
    process.exit(0)
  }

  // 同一个库里有多个插件的文档，先按命名空间统计，只保留「字段像本插件」的那些
  const stats = new Map()
  const bySuffix = new Map()
  for (const doc of raw) {
    const id = String(doc._id || '')
    const ns = id.slice(0, id.indexOf(NOTE_PREFIX_SEGMENT)) || '?'
    const s = stats.get(ns) || { total: 0, usable: 0 }
    s.total++
    const note = toNote(doc)
    if (note) s.usable++
    stats.set(ns, s)
    if (!note) continue
    if (NS_ARG && ns !== NS_ARG) continue
    const old = bySuffix.get(note.id)
    if (!old || note.updatedAt > old.updatedAt) bySuffix.set(note.id, note)
  }

  log('\n插件命名空间：')
  for (const [ns, s] of stats) {
    const ok = s.usable > 0
    log(`  ${ok ? '✓' : '×'} ${ns}：可用 ${s.usable} / 共 ${s.total}${ok ? '' : '（字段不是本插件格式，已忽略）'}`)
  }

  const notes = [...bySuffix.values()].sort((a, b) => a.createdAt - b.createdAt)
  const target = targetNotesDir()
  log(`\n去重后 ${notes.length} 条`)
  log(`目标目录：${target}`)

  if (DRY) {
    for (const n of notes.slice(0, 10)) {
      log(`  · ${new Date(n.createdAt).toLocaleDateString('zh-CN')} [${n.category}] ${n.title}`)
    }
    if (notes.length > 10) log(`  ... 其余 ${notes.length - 10} 条省略`)
    log('\n（--dry-run，没有写任何文件）')
    return
  }

  fs.mkdirSync(target, { recursive: true })
  let written = 0
  let skipped = 0
  for (const note of notes) {
    const file = path.join(target, note.id.replace(/^note\//, '').replace(/[^\w.-]/g, '') + '.json')
    if (fs.existsSync(file) && !OVERWRITE) {
      skipped++
      continue
    }
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(note, null, 2), 'utf8')
    fs.renameSync(tmp, file)
    written++
  }

  log(`\n完成：写入 ${written} 条，跳过已存在 ${skipped} 条`)
  log('重启「典记」就能看到导入的笔记。原 utools.db 没有被改动。')
}

main().catch((e) => {
  console.error('导入失败：', e)
  process.exit(1)
})
