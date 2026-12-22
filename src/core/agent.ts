import { emptyPage, makeNode, slug, syncRelations, uid, type Column, type Doc, type Edge, type Kind, type Node, type Page } from './model'
import { autoLayout } from './layout'
import { review } from './review'
import { coverage, findStart, flowNodes, simulate } from './sim'
import { fromSql, toSql } from './sql'
import { fit } from './text'

/** Formato que os agentes usam para desenhar um fluxo. */
export interface BlockSpec { id: string; tipo: string; texto: string; condicao?: string; acoes?: string; le?: string; mostra?: string; resultado?: string; motivo?: string }
export interface FlowSpec { blocos: BlockSpec[]; ligacoes: { de: string; para: string; rotulo?: string }[]; cenarios?: { nome: string; valores: Record<string, unknown> }[] }
export type Status = 'desenhando' | 'aguardando' | 'aprovada' | 'ajustes' | 'recusada'
export interface Proposal {
  id: string; agent: string; title: string; summary: string; status: Status; version: number; at: number
  /** sent é o que o agente desenhou; doc inclui as mudanças feitas à mão */
  sent: Doc; doc: Doc
  /** desenho que o usuário avaliou por último, para destacar o que mudou */
  base?: Doc
  /** as chaves são página/bloco */
  /** projeto a que pertence, mapa do que já existe e arquivo criado na biblioteca */
  project?: string; map?: boolean; file?: string
  why: Record<string, string>; comments: Record<string, string>; general: string; changed: string[]; removed: string[]
}

const TYPES: Record<string, Kind> = { inicio: 'start', fim: 'end', processo: 'process', decisao: 'decision', entrada: 'io', saida: 'io', banco: 'db', subprocesso: 'sub', espera: 'wait', documento: 'doc', nota: 'note' }
const NAMES: Partial<Record<Kind, string>> = { start: 'inicio', end: 'fim', process: 'processo', decision: 'decisao', db: 'banco', sub: 'subprocesso', wait: 'espera', doc: 'documento', note: 'nota' }
const str = (v: unknown, max = 600) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '').slice(0, max)
export const pageIdOf = (name: string) => 'pg-' + (slug(name) || 'pagina')

export function flowPage(name: string, s: FlowSpec): { page: Page; why: Record<string, string> } {
  if (!Array.isArray(s?.blocos) || !s.blocos.length) throw new Error('Envie pelo menos um item em "blocos".')
  if (!Array.isArray(s.ligacoes)) throw new Error('Envie "ligacoes" como lista.')
  if (s.blocos.length > 150 || s.ligacoes.length > 400) throw new Error('Fluxo grande demais. Divida em páginas menores (até 150 blocos).')
  const why: Record<string, string> = {}, ids = new Set<string>(), id = pageIdOf(name)
  const nodes: Node[] = s.blocos.map((b, i) => {
    const bid = str(b?.id, 80), kind = TYPES[slug(str(b?.tipo))]
    if (!bid) throw new Error(`O bloco ${i + 1} está sem "id".`)
    if (ids.has(bid)) throw new Error(`O id "${bid}" aparece em mais de um bloco.`)
    if (!kind) throw new Error(`O bloco "${bid}" tem tipo desconhecido. Use: ${Object.keys(TYPES).join(', ')}.`)
    ids.add(bid)
    if (b.motivo) why[`${id}/${bid}`] = str(b.motivo, 400)
    const res = slug(str(b.resultado))
    return fit({ ...makeNode(kind, 0, 0, {
      text: str(b.texto, 200) || bid,
      ...(kind === 'decision' && b.condicao ? { expr: str(b.condicao) } : {}), ...(kind !== 'decision' && b.acoes ? { actions: str(b.acoes, 2000) } : {}),
      ...(kind === 'io' && b.le ? { ask: str(b.le, 80) } : {}), ...(kind === 'io' && b.mostra ? { say: str(b.mostra) } : {}),
      ...(res === 'sucesso' ? { color: 'verde' as const } : res === 'erro' ? { color: 'vermelho' as const } : {}),
    }), id: bid })
  })
  const by = new Map(nodes.map(n => [n.id, n]))
  const edges: Edge[] = s.ligacoes.map((l, i) => {
    const de = str(l?.de, 80), para = str(l?.para, 80)
    for (const x of [de, para]) if (!by.has(x)) throw new Error(`A ligação ${i + 1} usa "${x}", que não é id de nenhum bloco.`)
    return { id: `lg-${i}-${de}-${para}`, kind: 'flow', from: { node: de }, to: { node: para }, label: str(l.rotulo, 80) || undefined, dashed: by.get(de)!.kind === 'note' || by.get(para)!.kind === 'note' || undefined }
  })
  const scenarios = (Array.isArray(s.cenarios) ? s.cenarios : []).slice(0, 40).map((c, i) => ({ id: `cn-${i}`, name: str(c?.nome, 80) || `Cenário ${i + 1}`, vars: Object.fromEntries(Object.entries(c?.valores ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.map(x => str(x)).join('; ') : str(v)])) }))
  return { page: autoLayout({ ...emptyPage(name), id, nodes, edges, scenarios }), why }
}
/** Partes do SQL que o ERD não mostra; o agente precisa contar ao usuário. */
export const unseen = (sql: string) => ([[/\bcreate\s+(unique\s+)?index\b/i, 'índices'], [/\bcreate\s+policy\b|row\s+level\s+security/i, 'políticas de acesso (RLS)'], [/\bcreate\s+(or\s+replace\s+)?(function|trigger|procedure)\b/i, 'funções e gatilhos'], [/\bcreate\s+(or\s+replace\s+)?(materialized\s+)?view\b/i, 'views']] as const).filter(([r]) => r.test(sql)).map(([, n]) => n)
/** ERD a partir de SQL, com ids estáveis para comparar versões. */
export function dbPage(name: string, sql: string): { page: Page; skipped: string[] } {
  const r = fromSql(str(sql, 200000), name)
  if (!r.tables) throw new Error('Nenhum "create table" foi reconhecido no SQL.')
  const m = new Map<string, string>()
  for (const n of r.page.nodes) { m.set(n.id, n.text); for (const c of n.columns ?? []) m.set(c.id, `${n.text}.${c.name}`) }
  const g = (x: string) => m.get(x) ?? x
  const nodes = r.page.nodes.map(n => ({ ...n, id: g(n.id), columns: n.columns?.map(c => ({ ...c, id: g(c.id) })) }))
  const edges = r.page.edges.map((e, i) => ({ ...e, id: `rl-${i}`, from: { ...e.from, node: g(e.from.node), col: e.from.col && g(e.from.col) }, to: { ...e.to, node: g(e.to.node), col: e.to.col && g(e.to.col) }, more: e.more?.map(x => ({ from: g(x.from), to: g(x.to) })) }))
  return { page: syncRelations(autoLayout({ ...r.page, id: pageIdOf(name), name, nodes, edges })), skipped: r.skipped }
}

const flat = (s: string) => s.replace(/\s*\n\s*/g, ' ')
export interface Outcome { id: string; name: string; text: string; bad: boolean }
export function outcomes(p: Page): Outcome[] {
  if (!findStart(p)) return []
  return p.scenarios.map(s => {
    const r = simulate(p, s.vars, []), last = r.steps[r.steps.length - 1], at = flat(p.nodes.find(n => n.id === (r.pending?.node ?? last?.node))?.text ?? '')
    if (r.status === 'done') return { id: s.id, name: s.name, text: `termina em "${at}"`, bad: false }
    if (r.status === 'waiting') return { id: s.id, name: s.name, text: r.pending?.kind === 'input' ? `para em "${at}" e pede ${r.pending.name}` : `para em "${at}" e pergunta o caminho`, bad: false }
    return { id: s.id, name: s.name, text: flat(r.error ?? 'não conseguiu rodar'), bad: true }
  })
}
/** Conferência automática devolvida ao agente depois de cada desenho. */
export function report(p: Page): string {
  const iss = review(p), out = outcomes(p), o: string[] = []
  o.push(iss.length ? 'Problemas encontrados:\n' + iss.map(i => `- [${i.level}] ${flat(i.text)}`).join('\n') : 'Nenhum problema encontrado no desenho.')
  if (flowNodes(p).length) {
    o.push(out.length ? 'Cenários simulados:\n' + out.map(x => `- ${x.name}: ${x.text}`).join('\n') : 'Nenhum cenário enviado. Inclua cenários para o usuário ver a lógica rodando.')
    const mis = out.length ? coverage(p).missing : []
    if (mis.length) o.push('Caminhos que nenhum cenário percorre:\n' + mis.map(e => `- ${line(p, e)}`).join('\n'))
  }
  return o.join('\n\n')
}
const nameOf = (p: Page, id: string) => flat(p.nodes.find(n => n.id === id)?.text ?? id)
const line = (p: Page, e: Edge) => `${nameOf(p, e.from.node)}${e.label ? ` (${e.label})` : ''} -> ${nameOf(p, e.to.node)}`

const sig = (p: Page, n: Node) => JSON.stringify([n.kind, n.text, n.expr, n.actions, n.ask, n.say, n.comment, n.columns?.map((c: Column) => [c.name, c.type, !!c.pk, !!c.nn, !!c.uq, c.def]), p.edges.filter(e => e.from.node === n.id).map(e => [e.to.node, e.label, e.from.col, e.to.col, e.onDelete]).sort()])
/** Compara duas versões da página pelo conteúdo; mover blocos não conta. */
export function diff(a: Page | undefined, b: Page): { added: string[]; changed: string[]; removed: string[] } {
  if (!a) return { added: b.nodes.map(n => n.id), changed: [], removed: [] }
  const old = new Map(a.nodes.map(n => [n.id, sig(a, n)])), now = new Set(b.nodes.map(n => n.id))
  return { added: b.nodes.filter(n => !old.has(n.id)).map(n => n.id), changed: b.nodes.filter(n => old.has(n.id) && old.get(n.id) !== sig(b, n)).map(n => n.id), removed: a.nodes.filter(n => !now.has(n.id)).map(n => flat(n.text)) }
}
/** Descreve a página no mesmo formato em que o agente desenha. */
export function describe(p: Page): string {
  const o = [`## Página: ${p.name}`], fl = p.nodes.filter(n => NAMES[n.kind] || n.kind === 'io'), ids = new Set(fl.map(n => n.id))
  if (p.nodes.some(n => n.kind === 'table')) o.push('Banco (PostgreSQL):\n```sql\n' + toSql(p, 'postgres').trim() + '\n```')
  if (fl.length) {
    const blocos = fl.map(n => ({ id: n.id, tipo: n.kind === 'io' ? (n.ask || !n.say ? 'entrada' : 'saida') : NAMES[n.kind], texto: flat(n.text), condicao: n.expr || undefined, acoes: n.actions || undefined, le: n.ask || undefined, mostra: n.say || undefined }))
    const ligacoes = p.edges.filter(e => e.kind === 'flow' && ids.has(e.from.node) && ids.has(e.to.node)).map(e => ({ de: e.from.node, para: e.to.node, rotulo: e.label || undefined }))
    o.push('Fluxo:\n```json\n{"blocos":[\n' + blocos.map(b => JSON.stringify(b)).join(',\n') + '\n],"ligacoes":[\n' + ligacoes.map(b => JSON.stringify(b)).join(',\n') + '\n]}\n```')
    const out = outcomes(p)
    if (out.length) o.push('Cenários (use como casos de teste):\n' + out.map(x => `- ${x.name} ${JSON.stringify(p.scenarios.find(s => s.id === x.id)!.vars)}: ${x.text}`).join('\n'))
  }
  return o.join('\n\n')
}
/** Mudanças feitas à mão pelo usuário sobre a versão do agente. */
export function handEdits(r: Proposal): string[] {
  const o: string[] = []
  for (const p of r.doc.pages) {
    const a = r.sent.pages.find(q => q.id === p.id), d = diff(a, p)
    if (!a) { o.push(`criou a página "${p.name}"`); continue }
    d.added.forEach(i => o.push(`${p.name}: incluiu "${nameOf(p, i)}"`)); d.changed.forEach(i => o.push(`${p.name}: alterou "${nameOf(p, i)}"`)); d.removed.forEach(t => o.push(`${p.name}: removeu "${t}"`))
    if (JSON.stringify(a.scenarios) !== JSON.stringify(p.scenarios)) o.push(`${p.name}: mudou os cenários`)
  }
  for (const a of r.sent.pages) if (!r.doc.pages.some(p => p.id === a.id)) o.push(`removeu a página "${a.name}"`)
  return o
}
export function decision(r: Proposal): string {
  const o: string[] = [], notes = Object.entries(r.comments).filter(([, t]) => t.trim()).map(([k, t]) => { const i = k.indexOf('/'), p = r.doc.pages.find(p => p.id === k.slice(0, i)), id = k.slice(i + 1); return `- ${p?.name ?? ''}, bloco "${p ? nameOf(p, id) : id}" (id ${id}): ${t.trim()}` })
  if (r.status === 'desenhando') return `A proposta ${r.id} ainda não foi enviada para aprovação. Chame pedir_aprovacao.`
  if (r.status === 'aguardando') return `DECISÃO: AGUARDANDO. O usuário ainda está analisando a proposta ${r.id}. Não escreva código ainda. Chame ver_decisao de novo; se já esperou cerca de 5 minutos, avise o usuário e encerre o turno, porque a decisão fica guardada.`
  o.push({ aprovada: r.map ? 'DECISÃO: MAPA CONFIRMADO. O desenho mostra corretamente como o sistema funciona hoje. Isto não autoriza mudar código: pare aqui, ou use o mapa como base para uma proposta nova.' : 'DECISÃO: APROVADA. Implemente exatamente o desenho abaixo.', ajustes: 'DECISÃO: AJUSTES PEDIDOS. Não escreva código ainda. Corrija o desenho com a mesma proposta e o mesmo nome de página, mantendo os ids dos blocos que continuam, e chame pedir_aprovacao de novo.', recusada: 'DECISÃO: RECUSADA. Não implemente este desenho. Converse com o usuário antes de propor outro.' }[r.status])
  if (r.general.trim()) o.push('Comentário do usuário:\n' + r.general.trim())
  if (notes.length) o.push('Comentários por bloco:\n' + notes.join('\n'))
  const h = handEdits(r)
  if (h.length) o.push('O usuário mudou o desenho à mão (preserve estas mudanças):\n' + h.map(x => '- ' + x).join('\n'))
  if (r.status !== 'recusada') o.push('Desenho atual:\n\n' + r.doc.pages.map(describe).join('\n\n'))
  return o.join('\n\n')
}
export const newProposal = (agent: string, title: string): Proposal => {
  const doc: Doc = { app: 'traco', v: 1, name: title, pages: [] }
  return { id: 'p' + uid(), agent, title, summary: '', status: 'desenhando', version: 1, at: Date.now(), sent: doc, doc, why: {}, comments: {}, general: '', changed: [], removed: [] }
}
/** Coloca uma página nova ou revisada na proposta. */
export function putPage(r: Proposal, page: Page, why: Record<string, string>): Proposal {
  const fresh = r.status !== 'desenhando', base = fresh ? r.doc : r.base
  const own = (k: string) => k.startsWith(page.id + '/')
  const swap = (x: Doc): Doc => ({ ...x, pages: x.pages.some(p => p.id === page.id) ? x.pages.map(p => (p.id === page.id ? page : p)) : [...x.pages, page] })
  const doc = swap(r.doc), ds = doc.pages.flatMap(p => { const b = base?.pages.find(q => q.id === p.id); return b ? [{ p, d: diff(b, p) }] : [] })
  return {
    ...r, base, status: 'desenhando', version: r.version + (fresh ? 1 : 0), at: Date.now(), sent: swap(r.sent), doc,
    why: { ...Object.fromEntries(Object.entries(r.why).filter(([k]) => !own(k))), ...why },
    comments: fresh ? {} : r.comments, general: fresh ? '' : r.general,
    changed: ds.flatMap(({ p, d }) => [...d.added, ...d.changed].map(i => `${p.id}/${i}`)), removed: ds.flatMap(({ d }) => d.removed),
  }
}
