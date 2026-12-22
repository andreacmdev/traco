export type FlowKind = 'start' | 'end' | 'process' | 'decision' | 'io' | 'db' | 'sub' | 'wait' | 'doc'
export type FreeKind = 'text' | 'note' | 'frame'
export type Kind = 'table' | FlowKind | FreeKind
export type ColorKey = 'tinta' | 'azul' | 'verde' | 'ambar' | 'vermelho' | 'violeta' | 'rosa' | 'cinza'
export type Side = 't' | 'r' | 'b' | 'l'
/** '1' exatamente um, '01' zero ou um, 'n1' um ou muitos, 'n0' zero ou muitos */
export type Card = '1' | '01' | 'n1' | 'n0'

export interface Column { id: string; name: string; type: string; pk?: boolean; fk?: boolean; nn?: boolean; uq?: boolean; def?: string }
export interface Node {
  id: string; kind: Kind; x: number; y: number; w: number; h: number; text: string
  color?: ColorKey
  columns?: Column[]
  comment?: string
  /** decisão: condição avaliada */
  expr?: string
  /** ações: atribuições executadas ao passar pelo bloco */
  actions?: string
  /** entrada: variável lida */
  ask?: string
  /** saída: mensagem com {variável} */
  say?: string
}
export interface End { node: string; col?: string; side?: Side }
export interface Edge {
  id: string; kind: 'flow' | 'rel'; from: End; to: End; label?: string; dashed?: boolean
  /** cardinalidade na origem (lado da PK) e no destino (lado da FK) */
  cf?: Card; ct?: Card; onDelete?: string
  /** pares adicionais em chaves compostas */
  more?: { from: string; to: string }[]
}
export interface Scenario { id: string; name: string; vars: Record<string, string> }
export interface Page { id: string; name: string; nodes: Node[]; edges: Edge[]; scenarios: Scenario[] }
export interface Doc { app: 'traco'; v: 1; name: string; pages: Page[] }
export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

export const FLOW: FlowKind[] = ['start', 'end', 'process', 'decision', 'io', 'db', 'sub', 'wait', 'doc']
export const isFlow = (k: Kind): k is FlowKind => (FLOW as string[]).includes(k)
export const KIND_LABEL: Record<Kind, string> = {
  table: 'Tabela', start: 'Início', end: 'Fim', process: 'Processo', decision: 'Decisão', io: 'Entrada e saída', db: 'Banco de dados',
  sub: 'Subprocesso', wait: 'Espera', doc: 'Documento', text: 'Texto', note: 'Nota', frame: 'Área',
}
export const CARD_LABEL: Record<Card, string> = { '1': 'Exatamente um', '01': 'Zero ou um', n1: 'Um ou muitos', n0: 'Zero ou muitos' }

let seq = 0
export const uid = () => Date.now().toString(36).slice(-5) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6)

export const HEAD_H = 36
export const ROW_H = 26
const SIZE: Record<Kind, [number, number]> = {
  table: [200, 62], start: [132, 48], end: [132, 48], process: [176, 64], decision: [190, 112], io: [184, 64], db: [150, 84],
  sub: [184, 64], wait: [160, 60], doc: [168, 76], text: [160, 30], note: [190, 110], frame: [440, 300],
}
const TEXT: Partial<Record<Kind, string>> = {
  table: 'nova_tabela', start: 'Início', end: 'Fim', process: 'Novo processo', decision: 'Condição?', io: 'Ler ou mostrar dado', db: 'Salvar no banco',
  sub: 'Outro processo', wait: 'Aguardar', doc: 'Documento', text: 'Texto', note: 'Anotação', frame: 'Área',
}
const COLOR: Partial<Record<Kind, ColorKey>> = { table: 'tinta', start: 'verde', end: 'tinta', process: 'azul', decision: 'ambar', io: 'violeta', db: 'tinta', sub: 'azul', wait: 'cinza', doc: 'cinza', note: 'ambar', frame: 'cinza', text: 'tinta' }

export function makeNode(kind: Kind, cx: number, cy: number, extra: Partial<Node> = {}): Node {
  const [w, h] = SIZE[kind]
  const n: Node = { id: uid(), kind, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h, text: TEXT[kind] ?? '', color: COLOR[kind], ...extra }
  if (kind === 'table' && !n.columns) n.columns = [{ id: uid(), name: 'id', type: 'uuid', pk: true, nn: true }]
  return n
}
export const emptyPage = (name = 'Página 1'): Page => ({ id: uid(), name, nodes: [], edges: [], scenarios: [] })
export const emptyDoc = (name = 'Sem título'): Doc => ({ app: 'traco', v: 1, name, pages: [emptyPage()] })

const KINDS = new Set(Object.keys(KIND_LABEL))
/** Lê um arquivo .traco, recusando conteúdo que quebraria o editor. */
export function parseDoc(text: string): Doc {
  let d: any
  try { d = JSON.parse(text) } catch { throw new Error('O arquivo não é um diagrama Traço válido (o conteúdo está corrompido).') }
  if (d?.app !== 'traco' || !Array.isArray(d.pages) || !d.pages.length) throw new Error('O arquivo não é um diagrama Traço.')
  if (d.v > 1) throw new Error('Este arquivo foi criado em uma versão mais nova do Traço. Atualize o app para abrir.')
  const s = (v: unknown, f = '') => (typeof v === 'string' ? v : f)
  const num = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f)
  const pages: Page[] = d.pages.map((p: any) => {
    const nodes: Node[] = (Array.isArray(p.nodes) ? p.nodes : []).filter((n: any) => n && KINDS.has(n.kind) && typeof n.id === 'string').map((n: any) => ({
      ...n, x: num(n.x, 0), y: num(n.y, 0), w: Math.max(20, num(n.w, 160)), h: Math.max(16, num(n.h, 60)), text: s(n.text),
      ...(n.kind === 'table' ? { columns: (Array.isArray(n.columns) ? n.columns : []).map((c: any) => ({ ...c, id: s(c.id, uid()), name: s(c.name), type: s(c.type) })) } : {}),
    }))
    const ids = new Map(nodes.map(n => [n.id, n]))
    const okEnd = (e: any) => { const n = ids.get(e?.node); return !!n && (!e.col || !!n.columns?.some(c => c.id === e.col)) }
    const edges: Edge[] = (Array.isArray(p.edges) ? p.edges : []).filter((e: any) => e && typeof e.id === 'string' && okEnd(e.from) && okEnd(e.to))
    const scenarios: Scenario[] = (Array.isArray(p.scenarios) ? p.scenarios : []).map((c: any) => ({ id: s(c.id, uid()), name: s(c.name, 'Cenário'), vars: Object.fromEntries(Object.entries(c.vars ?? {}).map(([k, v]) => [k, String(v)])) }))
    return { id: s(p.id, uid()), name: s(p.name, 'Página'), nodes, edges, scenarios }
  })
  return { app: 'traco', v: 1, name: s(d.name, 'Sem título'), pages }
}

export function bounds(rs: Rect[]): Rect | null {
  if (!rs.length) return null
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
  for (const r of rs) { a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h) }
  return { x: a, y: b, w: c - a, h: d - b }
}
export const contains = (o: Rect, i: Rect) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h
export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

/** "email varchar(160) nn uq =''" vira coluna; sem tipo, sugere pelo nome. */
export function parseColumn(line: string, base?: Column): Column {
  const c: Column = { id: base?.id ?? uid(), name: '', type: '', fk: base?.fk }
  let s = line.trim()
  const def = s.match(/\s=\s*(.+)$/)
  if (def) { c.def = def[1].trim(); s = s.slice(0, def.index).trim() }
  const parts = s.split(/\s+/)
  c.name = parts.shift() ?? ''
  const rest: string[] = []
  for (const p of parts) {
    const k = p.toLowerCase()
    if (k === 'pk') { c.pk = true; c.nn = true } else if (k === 'fk') c.fk = true
    else if (k === 'nn') c.nn = true
    else if (k === 'uq') c.uq = true
    else rest.push(p)
  }
  c.type = rest.join(' ') || (base && base.name === c.name && base.type) || guessType(c.name)
  return c
}
export const columnLine = (c: Column) => [c.name, c.type, c.pk && 'pk', !c.pk && c.nn && 'nn', c.uq && 'uq', c.def && `= ${c.def}`].filter(Boolean).join(' ')
export function guessType(name: string): string {
  const n = slug(name)
  if (/^(id|uuid)$/.test(n) || /_id$|^id_/.test(n)) return 'uuid'
  if (/_(em|at)$|^(criado|atualizado|created|updated)/.test(n)) return 'timestamptz'
  if (/^(data|dt|date|nascimento|vencimento)(_|$)|_(data|date)$/.test(n)) return 'date'
  if (/^(valor|preco|total|custo|saldo|desconto|price|amount|limite)(_|$)|_(valor|preco|total)$/.test(n)) return 'numeric(12,2)'
  if (/^(ativo|is|tem|possui|active|bloqueado|aprovado)(_|$)/.test(n)) return 'boolean'
  if (/^(qtd|quantidade|numero|ordem|idade|estoque|parcelas)(_|$)/.test(n)) return 'integer'
  if (/^(email|nome|titulo|name|title)$/.test(n)) return 'varchar(160)'
  return 'text'
}

/** Mantém FK, obrigatoriedade e cardinalidade coerentes entre colunas e relações. */
export function syncRelations(p: Page): Page {
  const byId = new Map(p.nodes.map(n => [n.id, n]))
  const fks = new Set<string>()
  for (const e of p.edges) if (e.kind === 'rel') { if (e.to.col) fks.add(e.to.col); e.more?.forEach(m => fks.add(m.to)) }
  let changed = false
  const edges = p.edges.map(e => {
    if (e.kind !== 'rel' || !e.to.col) return e
    const t = byId.get(e.to.node); const c = t?.columns?.find(c => c.id === e.to.col)
    if (!c) return e
    const cf: Card = c.nn ? '1' : '01'
    const solo = !e.more?.length && (c.uq || (c.pk && t!.columns!.filter(x => x.pk).length === 1))
    let ct: Card = e.ct ?? 'n0'
    if (solo && ct[0] === 'n') ct = ct === 'n1' ? '1' : '01'
    if (!solo && ct[0] !== 'n') ct = ct === '1' ? 'n1' : 'n0'
    if (cf === e.cf && ct === e.ct) return e
    changed = true
    return { ...e, cf, ct }
  })
  const nodes = p.nodes.map(n => {
    if (!n.columns || n.columns.every(c => !!c.fk === fks.has(c.id))) return n
    changed = true
    return { ...n, columns: n.columns.map(c => (!!c.fk === fks.has(c.id) ? c : { ...c, fk: fks.has(c.id) })) }
  })
  return changed ? { ...p, nodes, edges } : p
}
