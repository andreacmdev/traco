import { parseDoc, type Doc } from './core/model'
import { dbPage, decision, unseen, describe, flowPage, newProposal, putPage, report, type Proposal } from './core/agent'
import { buildPlan } from './core/sim'
import { hitsFor, library } from './library'
import { board, dirty, enterSim, fitView, get, hooks, leaveSim, page, resim, set, toast, type State } from './store'

const WAIT = 45000, RATE = 1.15
type Stash = Pick<State, 'doc' | 'saved' | 'path' | 'pageId' | 'past' | 'future' | 'view' | 'views' | 'modal'>
let stash: Stash | null = null
const waiting = new Map<string, Set<() => void>>()
export const current = (s = get()): Proposal | undefined => s.props.find(p => p.id === s.rev)
export const useful = (s: State) => s.props.filter(p => p.doc.pages.length)

let wt = 0
const store = (props: Proposal[]) => { set({ props }); clearTimeout(wt); wt = window.setTimeout(flush, 400) }
const flush = () => { clearTimeout(wt); return window.desk.props.write(JSON.stringify(get().props.filter(p => p.doc.pages.length).slice(0, 30))).catch(() => {}) }
const patch = (id: string, f: (p: Proposal) => Proposal) => store(get().props.map(p => (p.id === id ? f(p) : p)))
/** Leva para a proposta o que o usuário mudou à mão no desenho aberto. */
const commit = () => { const s = get(), r = current(s); if (r && r.doc !== s.doc && s.doc.pages.length) patch(r.id, p => ({ ...p, doc: s.doc })) }
export const setComment = (key: string, text: string) => { const r = current(); if (r) patch(r.id, p => { const comments = { ...p.comments, [key]: text }; if (!text) delete comments[key]; return { ...p, comments } }) }
export const setGeneral = (general: string) => { const r = current(); if (r) patch(r.id, p => ({ ...p, general })) }

// ---------- montagem ao vivo ----------
let queue: string[] = []
const refit = () => requestAnimationFrame(() => { const r = document.querySelector('.board')!.getBoundingClientRect(); board.w = r.width; board.h = r.height; set({ view: fitView() }) })
function show(doc: Doc, pageId: string, animate: boolean) {
  const p = doc.pages.find(p => p.id === pageId)!
  set({ doc, saved: doc, pageId, past: [], future: [], sel: new Set(), edit: null, quick: null, mode: 'draw', tl: null, playing: false, waiting: false, tool: 'select', scenario: null, answers: [], view: fitView(p), build: animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? { page: pageId, t0: performance.now(), plan: buildPlan(p), rate: RATE } : null })
  refit()
}
hooks.built = () => {
  const s = get(), r = current(s)
  while (queue.length) { const id = queue.shift()!; if (r?.doc.pages.some(p => p.id === id)) { show(r.doc, id, true); return } }
  set({ build: null })
}
export const skipBuild = () => { queue = []; set({ build: null }) }

// ---------- entrar e sair ----------
export function openProposal(id: string, animate = false) {
  const s = get()
  if (s.rev) commit()
  else {
    if (s.mode === 'sim') leaveSim()
    if (dirty()) window.desk.draft.write(JSON.stringify({ path: s.path, doc: s.doc })).catch(() => {})
    stash = { doc: s.doc, saved: s.saved, path: s.path, pageId: s.pageId, past: s.past, future: s.future, view: s.view, views: s.views, modal: s.path || s.doc.pages.some(p => p.nodes.length) ? null : 'home' }
  }
  const r = get().props.find(p => p.id === id)
  if (!r?.doc.pages.length) return
  queue = animate ? r.doc.pages.slice(1).map(p => p.id) : []
  set({ rev: id, path: null, views: {}, modal: null })
  show(r.doc, r.doc.pages[0].id, animate)
}
export function closeProposal() {
  if (!get().rev) return
  commit(); queue = []
  set({ ...stash!, rev: null, build: null, mode: 'draw', tl: null, playing: false, waiting: false, sel: new Set(), edit: null, quick: null, scenario: null, answers: [] })
  stash = null; refit()
}
hooks.leave = closeProposal
/** Transforma a proposta em um diagrama comum, separado do histórico. */
export function keepProposal(go: () => void) {
  const doc = get().doc
  closeProposal(); go()
  return doc
}
export const setMap = (map: boolean) => { const r = current(); if (r) patch(r.id, p => ({ ...p, map })) }
export function runScenario(id: string) { skipBuild(); set({ scenario: id }); enterSim(); set({ scenario: id }); resim(false, true) }

export function decide(status: 'aprovada' | 'ajustes' | 'recusada') {
  commit()
  const r = current(); if (!r || r.status !== 'aguardando') return
  if (get().mode === 'sim') leaveSim()
  patch(r.id, p => ({ ...p, status, at: Date.now() })); flush()
  waiting.get(r.id)?.forEach(f => f())
  if (status === 'aprovada') { fileApproved(r.id); return }
  toast(status === 'ajustes' ? `Ajustes enviados para ${r.agent}` : 'Proposta recusada')
}

/** Guarda na biblioteca o que foi aprovado, sempre em arquivo novo. */
async function fileApproved(id: string) {
  const r = find(id), done = r.map ? 'Mapa confirmado' : `Aprovada. ${r.agent} já pode implementar`
  try {
    if (!(await library()).root) return toast(done, { label: 'Guardar na biblioteca', run: () => set({ modal: 'library' }) })
    const file = await store1(r); toast(`${done}. Guardado em ${file.replace(/\.traco$/i, '')}`, { label: 'Ver', run: () => { closeProposal(); set({ modal: 'library' }) } })
  } catch (e) { toast(`${done}. Não foi possível guardar na biblioteca`, undefined, true) }
}
async function store1(r: Proposal) {
  const name = r.version > 1 ? `${r.title} v${r.version}` : r.title, file = await window.desk.lib.put(r.project ?? '', name, JSON.stringify({ ...r.doc, name }, null, 1))
  patch(r.id, p => ({ ...p, file })); return file
}
/** Ao criar a biblioteca, leva junto o que já tinha sido aprovado antes. */
export async function fileOld() { let n = 0; for (const r of get().props) if (r.status === 'aprovada' && !r.file && r.doc.pages.length) { await store1(r); n++ } return n }

// ---------- pedidos dos agentes ----------
const find = (id: unknown): Proposal => { const r = get().props.find(p => p.id === id); if (!r) throw new Error(`Não existe proposta com o id "${id}". Comece uma nova sem informar "proposta".`); return r }
const wait = (id: string): Promise<string> => new Promise(ok => {
  const l = waiting.get(id) ?? new Set(); waiting.set(id, l)
  const end = () => { clearTimeout(t); l.delete(end); ok(decision(find(id))) }, t = window.setTimeout(end, WAIT); l.add(end)
})
async function answer(name: string, a: any, agent: string): Promise<string> {
  a = a ?? {}
  if (name === 'desenhar_fluxo' || name === 'desenhar_banco') {
    const nm = String(a.pagina ?? '').trim().slice(0, 60)
    if (!nm) throw new Error('Informe "pagina".')
    const known = a.proposta ? find(a.proposta) : null
    if (!known && !String(a.titulo ?? '').trim()) throw new Error('Informe "titulo" para começar uma proposta nova.')
    const b = name === 'desenhar_fluxo' ? { ...flowPage(nm, a), skipped: [] as string[] } : { ...dbPage(nm, a.sql), why: {} }
    if (get().rev === known?.id) commit()
    const old = known ? find(known.id) : { ...newProposal(agent, String(a.titulo).trim().slice(0, 80)), project: String(a.projeto ?? '').trim().slice(0, 60) || undefined, map: a.objetivo === 'mapear' || undefined }, first = !old.doc.pages.some(p => p.id === b.page.id), next = putPage(old, b.page, b.why)
    store([next, ...get().props.filter(p => p.id !== next.id)])
    const s = get()
    if (s.rev === next.id) {
      if (first && s.build) queue.push(b.page.id)
      if (first && s.build) set({ doc: next.doc, saved: next.doc })
      else show(next.doc, b.page.id, first)
    } else if (!s.rev && !known && (s.modal === 'home' || (!s.modal && !s.doc.pages.some(p => p.nodes.length)))) openProposal(next.id, true)
    else if (!known) set({ call: next.id })
    if (!known) window.desk.agent.alert(`${agent} está desenhando`, next.title)
    return [`Proposta: ${next.id} (versão ${next.version}). Página "${nm}" desenhada no Traço.`, report(b.page), ...(name === 'desenhar_banco' && unseen(String(a.sql)).length ? [`Não aparecem no desenho: ${unseen(String(a.sql)).join(', ')}. Cite no resumo o que for importante para a decisão.`] : []), ...(b.skipped.length ? [`Comandos SQL não reconhecidos: ${b.skipped.length}.`] : []), 'Se estiver tudo certo e não faltar página, chame pedir_aprovacao.'].join('\n\n')
  }
  if (name === 'pedir_aprovacao') {
    const r = find(a.proposta)
    if (r.status === 'desenhando') {
      patch(r.id, p => ({ ...p, status: 'aguardando', summary: String(a.resumo ?? '').trim().slice(0, 1200), at: Date.now() })); flush()
      if (get().rev !== r.id) set({ call: r.id })
      window.desk.agent.alert(`${r.agent} espera sua aprovação`, r.title)
    }
    return find(r.id).status === 'aguardando' ? wait(r.id) : decision(find(r.id))
  }
  if (name === 'ver_decisao') { const r = find(a.proposta); return r.status === 'aguardando' ? wait(r.id) : decision(r) }
  if (name === 'ler_diagrama') {
    const d = get().doc
    if (!d.pages.some(p => p.nodes.length)) return 'Não há nada desenhado no diagrama aberto.'
    return [`# ${d.name}`, `Página visível: ${page().name}`, ...d.pages.filter(p => p.nodes.length).map(describe)].join('\n\n')
  }
  if (name === 'buscar_na_biblioteca') {
    const l = await library(), q = String(a.busca ?? '').trim()
    if (!l.root) return 'O usuário ainda não criou a biblioteca do Traço.'
    if (!q) return l.files.length ? `Diagramas guardados (${l.files.length}):\n` + l.files.slice(0, 200).map(f => `- ${f.rel}`).join('\n') : 'A biblioteca está vazia.'
    const h = hitsFor(l.files, q)
    return h.length ? `Encontrados ${h.length}:\n` + h.slice(0, 30).map(x => `- ${x.file.rel}${x.hits.length ? ': ' + x.hits.slice(0, 4).map(k => `${k.label} "${k.text.slice(0, 80)}"`).join('; ') : ''}`).join('\n') + '\nUse ler_da_biblioteca com o caminho para ver o desenho.' : `Nada encontrado para "${q}".`
  }
  if (name === 'ler_da_biblioteca') {
    const f = (await library()).files.find(f => f.rel === String(a.caminho ?? '').replace(/\\/g, '/'))
    if (!f) throw new Error('Esse caminho não está na biblioteca. Use buscar_na_biblioteca.')
    return [`# ${f.rel}`, ...f.doc.pages.filter(p => p.nodes.length).map(describe)].join('\n\n')
  }
  throw new Error('Pedido desconhecido.')
}

export async function startAgents() {
  try {
    const l = JSON.parse((await window.desk.props.read()) ?? '[]')
    const ok = (l as Proposal[]).flatMap(p => { try { return typeof p.id === 'string' && p.comments && p.why ? [{ ...p, doc: parseDoc(JSON.stringify(p.doc)), sent: parseDoc(JSON.stringify(p.sent)) }] : [] } catch { return [] } })
    set({ props: ok })
  } catch { /* histórico ilegível: começa vazio */ }
  window.desk.agent.onAsk(m => { answer(m.name, m.args, m.agent).then(r => window.desk.agent.answer(m.id, r), e => window.desk.agent.answer(m.id, null, e instanceof Error ? e.message : String(e))) })
  await window.desk.agent.ready()
}
export const saveAll = async () => { commit(); await flush() }
