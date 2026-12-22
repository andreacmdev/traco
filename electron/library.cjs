/** Biblioteca: uma pasta do usuário com diagramas. Só enxerga arquivos .traco dentro dela. */
const fs = require('node:fs/promises'), path = require('node:path')
const SKIP = new Set(['node_modules', '$RECYCLE.BIN']), MAX = 2000, DEEP = 6, BIG = 5e6
const clean = s => String(s ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 100)
const cache = new Map()
/** Converte um caminho relativo em absoluto, recusando qualquer coisa fora da biblioteca. */
exports.inside = (root, rel) => {
  const p = path.resolve(root, String(rel ?? ''))
  if (p !== path.resolve(root) && !p.startsWith(path.resolve(root) + path.sep)) throw new Error('Caminho fora da biblioteca.')
  return p
}
const file = (root, rel) => { const p = exports.inside(root, rel); if (!/\.traco$/i.test(p)) throw new Error('Não é um diagrama Traço.'); return p }
const relOf = (root, p) => path.relative(root, p).split(path.sep).join('/')
exports.scan = async root => {
  const files = [], folders = []; let more = false
  await fs.access(root)
  const walk = async (dir, depth) => {
    const list = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const e of list) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) { if (depth < DEEP && !SKIP.has(e.name) && !e.name.startsWith('.')) { folders.push(relOf(root, p)); await walk(p, depth + 1) } }
      else if (e.isFile() && /\.traco$/i.test(e.name)) {
        if (files.length >= MAX) { more = true; continue }
        try {
          const st = await fs.stat(p); if (st.size > BIG) continue
          let c = cache.get(p); if (!c || c.at !== st.mtimeMs) { c = { at: st.mtimeMs, text: await fs.readFile(p, 'utf8') }; cache.set(p, c) }
          files.push({ rel: relOf(root, p), at: c.at, text: c.text })
        } catch { /* sumiu ou está bloqueado: fica fora desta leitura */ }
      }
    }
  }
  await walk(root, 1)
  return { root, files, folders: folders.sort((a, b) => a.localeCompare(b, 'pt-BR')), more }
}
const free = async (dir, name) => { for (let i = 1; ; i++) { const p = path.join(dir, `${name}${i > 1 ? ` (${i})` : ''}.traco`); try { await fs.access(p) } catch { return p } } }
/** Grava um diagrama novo, sem nunca substituir um existente. */
exports.put = async (root, folder, name, text) => {
  const dir = exports.inside(root, folder ? clean(folder) : ''); await fs.mkdir(dir, { recursive: true })
  for (let k = 0; k < 5; k++) { const p = await free(dir, clean(name) || 'Diagrama'); try { await fs.writeFile(p, text, { flag: 'wx' }); return p } catch (e) { if (e.code !== 'EEXIST') throw e } }
  throw new Error('Não foi possível criar o arquivo.')
}
exports.folder = async (root, name) => { const n = clean(name); if (!n) throw new Error('Dê um nome para a pasta.'); await fs.mkdir(path.join(root, n), { recursive: true }); return n }
exports.move = async (root, rel, folder, name) => {
  const from = file(root, rel), dir = exports.inside(root, folder); await fs.access(dir)
  const base = name === undefined ? path.basename(from).replace(/\.traco$/i, '') : clean(name); if (!base) throw new Error('Dê um nome para o diagrama.')
  const same = path.join(dir, base + '.traco'); if (same === from) return { from, to: from }
  const to = same.toLowerCase() === from.toLowerCase() ? same : await free(dir, base)
  await fs.rename(from, to); return { from, to }
}
exports.file = file; exports.relOf = relOf
