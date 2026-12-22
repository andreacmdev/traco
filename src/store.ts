import { useSyncExternalStore } from 'react'
import { emptyDoc, parseDoc, type Doc, type Kind, type Page } from './core/model'
import { buildPlan, findStart, simulate, timeline, type Answer, type Timeline } from './core/sim'
import { extent } from './core/render'
import type { Clip } from './core/ops'
import type { Proposal } from './core/agent'

export interface View { x: number; y: number; z: number }
export type Part = 'text' | 'label' | { col: string }
export interface State {
  doc: Doc; saved: Doc; path: string | null; pageId: string; sel: Set<string>; mode: 'draw' | 'sim'; tool: Kind | 'select' | 'hand'
  dark: boolean; past: Doc[]; future: Doc[]; edit: { id: string; part: Part } | null
  toast: { text: string; act?: { label: string; run: () => void }; bad?: boolean } | null
  modal: null | 'home' | 'export' | 'import' | 'keys' | 'props' | 'connect' | 'library'; ask: null | { title: string; text: string; go: (r: 'save' | 'drop') => void }
  view: View; views: Record<string, View>; quick: null | { x: number; y: number; wx: number; wy: number; from: import('./core/model').End }
  scenario: string | null; answers: Answer[]; tl: Timeline | null; step: number; playing: boolean; speed: number; follow: boolean; waiting: boolean
  /** propostas dos agentes; rev é a que está aberta e call a que pede atenção */
  props: Proposal[]; rev: string | null; call: string | null; build: { page: string; t0: number; rate: number; plan: ReturnType<typeof buildPlan> } | null
}
/** Ligações com o módulo dos agentes, que depende deste. */
export const hooks = { leave: () => {}, built: () => {} }
const first = emptyDoc()
let s: State = {
  doc: first, saved: first, path: null, pageId: first.pages[0].id, sel: new Set(), mode: 'draw', tool: 'select', dark: localStorage.getItem('dark') === '1', past: [], future: [], edit: null,
  toast: null, modal: 'home', ask: null, view: { x: -400, y: -300, z: 1 }, views: {}, quick: null, scenario: null, answers: [], tl: null, step: 0, playing: false, speed: 1, follow: false, waiting: false, props: [], rev: null, call: null, build: null,
}
const subs = new Set<() => void>()
export const get = () => s
export const set = (p: Partial<State>) => { s = { ...s, ...p }; subs.forEach(f => f()) }
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export function useS<T>(f: (s: State) => T): T { return useSyncExternalStore(subscribe, () => f(s)) }

export const page = (st = s): Page => st.doc.pages.find(p => p.id === st.pageId) ?? st.doc.pages[0]
export const usePage = () => useS(page)
const put = (d: Doc, p: Page): Doc => ({ ...d, pages: d.pages.map(q => (q.id === p.id ? p : q)) })

let mergeKey = '', mergeAt = 0, base: Doc | null = null
const push = (d: Doc) => [...s.past.slice(-149), d]
/** Altera a página atual com desfazer. Alterações seguidas com a mesma chave viram um único passo. */
export function edit(f: (p: Page) => Page, key = '', extra: Partial<State> = {}) {
  const p = page(), q = f(p)
  if (q === p) { if (Object.keys(extra).length) set(extra); return }
  const now = Date.now(), merge = key !== '' && key === mergeKey && now - mergeAt < 1200
  mergeKey = key; mergeAt = now
  set({ ...extra, doc: put(s.doc, q), past: merge ? s.past : push(s.doc), future: [] })
}
export function editDoc(f: (d: Doc) => Doc, extra: Partial<State> = {}) { mergeKey = ''; set({ ...extra, doc: f(s.doc), past: push(s.doc), future: [] }) }
/** Gestos contínuos: pré-visualiza sem histórico e registra uma vez no fim. */
export const live = (p: Page) => { base ??= s.doc; set({ doc: put(s.doc, p) }) }
export const liveEnd = () => { if (base && base !== s.doc) { mergeKey = ''; set({ past: push(base), future: [] }) } base = null }
export const liveCancel = () => { if (base) set({ doc: base }); base = null }
const jump = (doc: Doc, past: Doc[], future: Doc[]) => {
  mergeKey = ''
  const pageId = doc.pages.some(p => p.id === s.pageId) ? s.pageId : doc.pages[0].id, p = doc.pages.find(p => p.id === pageId)!
  const ids = new Set([...p.nodes, ...p.edges].map(x => x.id))
  set({ doc, past, future, pageId, edit: null, quick: null, sel: new Set([...s.sel].filter(i => ids.has(i))) })
  if (s.mode === 'sim') resim(true)
}
export const undo = () => { if (s.past.length && !base) jump(s.past[s.past.length - 1], s.past.slice(0, -1), [s.doc, ...s.future]) }
export const redo = () => { if (s.future.length && !base) jump(s.future[0], [...s.past, s.doc], s.future.slice(1)) }

let clip: Clip | null = null, pastes = 0
export const clipboard = { get: () => clip, set: (c: Clip) => { clip = c; pastes = 0 }, next: () => ++pastes }

let timer = 0
export function toast(text: string, act?: { label: string; run: () => void }, bad = false) {
  clearTimeout(timer); set({ toast: { text, act, bad } })
  timer = window.setTimeout(() => set({ toast: null }), act || bad ? 8000 : 3200)
}

// ---------- câmera ----------
export const board = { w: 1000, h: 700 }
export function fitView(p = page(), pad = 70, max = 1.25): View {
  const b = extent(p)
  if (!b) return { x: -board.w / 2, y: -board.h / 2, z: 1 }
  const z = Math.max(0.1, Math.min(max, (board.w - pad * 2) / b.w, (board.h - pad * 2) / b.h))
  return { z, x: b.x + b.w / 2 - board.w / 2 / z, y: b.y + b.h / 2 - board.h / 2 / z }
}
export function zoomTo(z: number, cx = board.w / 2, cy = board.h / 2) {
  const v = s.view, n = Math.max(0.1, Math.min(4, z))
  set({ view: { z: n, x: v.x + cx / v.z - cx / n, y: v.y + cy / v.z - cy / n } })
}
export function goPage(id: string) {
  if (s.build) set({ build: null })
  if (id === s.pageId) return
  const views = { ...s.views, [s.pageId]: s.view }, p = s.doc.pages.find(p => p.id === id)!
  set({ pageId: id, views, view: views[id] ?? fitView(p), sel: new Set(), edit: null, quick: null, scenario: null, answers: [] })
  if (s.mode === 'sim') { set({ view: fitView(p) }); resim(false) }
}
export function reveal(id: string) {
  const p = page(), n = p.nodes.find(n => n.id === id) ?? p.nodes.find(n => n.id === p.edges.find(e => e.id === id)?.from.node)
  if (!n) return
  const z = Math.max(0.7, s.view.z)
  set({ sel: new Set([id]), view: { z, x: n.x + n.w / 2 - board.w / 2 / z, y: n.y + n.h / 2 - board.h / 2 / z } })
}

// ---------- simulação ----------
export const clock = { t: 0, stopAt: Infinity }
export function vars(): Record<string, string> { const p = page(); return p.scenarios.find(c => c.id === s.scenario)?.vars ?? {} }
export function resim(keep: boolean, play = false) {
  const p = page(), scenario = p.scenarios.some(c => c.id === s.scenario) ? s.scenario : (p.scenarios[0]?.id ?? null)
  s = { ...s, scenario }
  const tl = findStart(p) ? timeline(p, simulate(p, vars(), s.answers)) : null
  if (!keep) clock.t = 0
  clock.t = Math.min(clock.t, tl?.total ?? 0); clock.stopAt = Infinity
  set({ tl, playing: play && !!tl, waiting: false })
}
export function enterSim() {
  set({ mode: 'sim', sel: new Set(), edit: null, quick: null, tool: 'select', answers: [] })
  resim(false)
  requestAnimationFrame(() => {
    // o painel da simulação muda o tamanho da área; mede de novo antes de enquadrar
    const r = document.querySelector('.board')!.getBoundingClientRect(); board.w = r.width; board.h = r.height
    const v = fitView(page(), 48); set({ view: v, follow: v.z < 0.6 })
  })
}
export const leaveSim = () => set({ mode: 'draw', playing: false, tl: null, waiting: false })
export function play(on = !s.playing) {
  if (!s.tl) return
  if (on && clock.t >= s.tl.total - 1) { if (s.tl.run.status === 'waiting') return; clock.t = 0 }
  clock.stopAt = Infinity; set({ playing: on, waiting: false })
}
export function stepBy(d: 1 | -1) {
  const tl = s.tl; if (!tl) return
  const nodes = tl.items.filter(i => i.kind === 'node')
  if (d > 0) { const n = nodes.find(i => i.t1 - 2 > clock.t); if (n) { clock.stopAt = n.t1 - 1; set({ playing: true, waiting: false }) } }
  else { const k = nodes.findLastIndex(i => i.t1 - 3 < clock.t - 1), n = nodes[Math.max(0, (k < 0 ? nodes.findIndex(i => clock.t <= i.t1) : k) - 1)]; clock.t = n ? n.t1 - 1 : 0; set({ playing: false, waiting: false }) }
}
export function seek(t: number) { clock.t = t; set({ playing: false, waiting: false }) }
export function answer(a: Answer) { set({ answers: [...s.answers, a] }); resim(true, true) }
export function restart(playNow = true) { set({ answers: [] }); resim(false, playNow) }

// ---------- arquivos ----------
export const dirty = (st = s) => st.doc !== st.saved
export function loadDoc(doc: Doc, path: string | null, clean = true) {
  base = null; mergeKey = ''
  set({ doc, saved: clean ? doc : first, path, pageId: doc.pages[0].id, past: [], future: [], sel: new Set(), edit: null, quick: null, modal: null, mode: 'draw', tool: 'select', views: {}, view: fitView(doc.pages[0]), tl: null, playing: false, answers: [], scenario: null, ask: null })
}
const fail = (e: unknown, what: string) => toast(`${what} ${e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : ''}`, undefined, true)
export function take(d: Opened | null) { if (!d) return; if (d.error) return toast(d.error, undefined, true); try { loadDoc(parseDoc(d.text), d.path) } catch (e) { fail(e, '') } }
/** Protege alterações não salvas antes de trocar de arquivo. */
export function guard(go: () => void) {
  hooks.leave()
  if (!dirty()) return go()
  set({ ask: { title: `Salvar as alterações em ${s.doc.name}?`, text: 'Se você não salvar, as alterações feitas desde o último salvamento serão perdidas.', go: async r => { set({ ask: null }); if (r === 'drop' || (await save())) go() } } })
}
export async function save(as = false): Promise<boolean> {
  const doc = s.doc
  try {
    const p = await window.desk.save(as ? null : s.path, JSON.stringify(doc, null, 1), doc.name)
    if (!p) return false
    const name = p.split(/[\\/]/).pop()!.replace(/\.traco$/i, '')
    const named = { ...doc, name }
    if (s.doc === doc) set({ doc: named, saved: named, path: p }); else set({ path: p })
    window.desk.draft.clear(); toast('Diagrama salvo'); return true
  } catch (e) { fail(e, 'Não foi possível salvar.'); return false }
}
export const open = () => guard(async () => { try { take(await window.desk.open()) } catch (e) { fail(e, 'Não foi possível abrir.') } })
export { fail }

let dt = 0
subscribe(() => { clearTimeout(dt); if (dirty() && !base && !s.rev) dt = window.setTimeout(() => window.desk.draft.write(JSON.stringify({ path: s.path, doc: s.doc })).catch(() => {}), 1500) })
