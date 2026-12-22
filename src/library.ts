import { parseDoc, type Doc } from './core/model'
import { searchDoc, type Hit } from './core/search'
import { fail, get, goPage, guard, reveal, set, take, toast } from './store'

export interface LibFile { rel: string; name: string; folder: string; at: number; doc: Doc }
export interface Lib { root: string | null; suggest?: string; lost?: boolean; files: LibFile[]; folders: string[]; more: boolean; bad: number }
export interface Found { file: LibFile; hits: Hit[] }
const parsed = new Map<string, { at: number; doc: Doc | null }>()
export async function library(): Promise<Lib> {
  const s = await window.desk.lib.scan(); let bad = 0
  const files = s.files.flatMap(f => {
    const k = `${s.root}|${f.rel}`; let c = parsed.get(k)
    if (!c || c.at !== f.at) { let doc: Doc | null = null; try { doc = parseDoc(f.text) } catch { /* conta como ilegível */ } c = { at: f.at, doc }; parsed.set(k, c) }
    if (!c.doc) { bad++; return [] }
    const i = f.rel.lastIndexOf('/')
    return [{ rel: f.rel, name: f.rel.slice(i + 1).replace(/\.traco$/i, ''), folder: i < 0 ? '' : f.rel.slice(0, i), at: f.at, doc: c.doc }]
  })
  return { ...s, files: files.sort((a, b) => b.at - a.at), bad }
}
export const hitsFor = (files: LibFile[], q: string): Found[] =>
  files.flatMap(file => { const hits = searchDoc(file.doc, `${file.name} ${file.folder}`, q); return hits ? [{ file, hits }] : [] }).sort((a, b) => (b.hits[0]?.score ?? 5) - (a.hits[0]?.score ?? 5) || b.file.at - a.file.at)

export const openFromLib = (f: LibFile, h?: Hit) => guard(async () => {
  try { take(await window.desk.lib.open(f.rel)); if (h && get().doc.pages.some(p => p.id === h.page)) { goPage(h.page); if (h.node) reveal(h.node) } } catch (e) { fail(e, 'Não foi possível abrir.') }
})
const samePath = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase()
export async function moveFile(f: LibFile, folder: string, name?: string) {
  const r = await window.desk.lib.move(f.rel, folder, name)
  // o diagrama aberto continua salvando no lugar certo
  if (samePath(get().path, r.from)) { const s = get(), doc = { ...s.doc, name: r.to.split(/[\\/]/).pop()!.replace(/\.traco$/i, '') }; set({ path: r.to, doc, saved: s.doc === s.saved ? doc : s.saved }) }
}
export async function trashFile(f: LibFile) {
  const p = await window.desk.lib.trash(f.rel)
  if (samePath(get().path, p)) set({ path: null, saved: { ...get().doc } })
  toast(`${f.name} foi para a Lixeira`)
}
