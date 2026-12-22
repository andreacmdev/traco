import { bounds, contains, HEAD_H, makeNode, ROW_H, syncRelations, uid, type Column, type Edge, type End, type Node, type Page } from './model'
import { fit } from './text'

export const patchNode = (p: Page, id: string, f: Partial<Node> | ((n: Node) => Node)): Page =>
  syncRelations({ ...p, nodes: p.nodes.map(n => (n.id === id ? fit(typeof f === 'function' ? f(n) : { ...n, ...f }) : n)) })
export const patchEdge = (p: Page, id: string, f: Partial<Edge>): Page => ({ ...p, edges: p.edges.map(e => (e.id === id ? { ...e, ...f } : e)) })
export const patchColumn = (p: Page, node: string, col: string, f: Partial<Column>): Page =>
  patchNode(p, node, n => ({ ...n, columns: n.columns!.map(c => (c.id === col ? { ...c, ...f, ...(f.pk ? { nn: true } : {}) } : c)) }))

export function removeColumn(p: Page, node: string, col: string): Page {
  const q = { ...p, edges: p.edges.filter(e => !(e.kind === 'rel' && (e.from.col === col || e.to.col === col || e.more?.some(m => m.from === col || m.to === col)))) }
  return patchNode(q, node, n => ({ ...n, columns: n.columns!.filter(c => c.id !== col) }))
}
export function remove(p: Page, sel: Set<string>): Page {
  const nodes = p.nodes.filter(n => !sel.has(n.id)), ids = new Set(nodes.map(n => n.id))
  return syncRelations({ ...p, nodes, edges: p.edges.filter(e => !sel.has(e.id) && ids.has(e.from.node) && ids.has(e.to.node)) })
}
const ONE: [RegExp, string][] = [[/(ç|c)(õ|o)es$/i, 'cao'], [/(õ|o)es$/i, 'ao'], [/ais$/i, 'al'], [/eis$/i, 'el'], [/ns$/i, 'm'], [/([rz])es$/i, '$1'], [/ses$/i, 's'], [/([^s])s$/i, '$1']]
export const singular = (s: string) => s.split('.').pop()!.split('_').map(w => { for (const [r, t] of ONE) if (r.test(w)) return w.replace(r, t); return w }).join('_')

export interface RelPlan { parent: Node; pcol: Column; child: Node; ccol?: Column; name: string; hint: string }
/** Decide o que significa ligar duas tabelas: usar a coluna existente ou criar a chave estrangeira. */
export function planRel(p: Page, from: End, to: End): RelPlan | null {
  const A = p.nodes.find(n => n.id === from.node), B = p.nodes.find(n => n.id === to.node)
  if (A?.kind !== 'table' || B?.kind !== 'table') return null
  const a = A.columns!.find(c => c.id === from.col), b = B.columns!.find(c => c.id === to.col)
  const key = (n: Node) => n.columns!.find(c => c.pk && !c.fk) ?? n.columns!.find(c => c.pk)
  let parent = A, child = B, link = b
  if (a && !a.pk) { parent = B; child = A; link = a }
  const pcol = parent === A && a?.pk ? a : key(parent)
  if (!pcol) return null
  const ok = link && link.id !== pcol.id && (link === a || (!(link.pk && !link.fk) && (/(_id$|^id_)/i.test(link.name) || (link.type === pcol.type && link.name.toLowerCase() !== 'nome'))))
  if (ok) return { parent, pcol, child, ccol: link, name: link!.name, hint: `Ligar ${child.text}.${link!.name} a ${parent.text}` }
  const base = parent === child ? `${singular(parent.text)}_pai_${pcol.name}` : `${singular(parent.text)}_${pcol.name}`
  let name = base, i = 2
  while (child.columns!.some(c => c.name === name)) name = `${base}_${i++}`
  return { parent, pcol, child, name, hint: `Criar ${name} em ${child.text}` }
}
const refType = (t: string) => t.toLowerCase().replace(/^bigserial$/, 'bigint').replace(/^serial$/, 'integer')
export function addRel(p: Page, r: RelPlan, nn = true): { page: Page; id: string } {
  const id = uid(), col: Column = r.ccol ? { ...r.ccol, type: refType(r.pcol.type) } : { id: uid(), name: r.name, type: refType(r.pcol.type), nn: r.parent !== r.child && nn, fk: true }
  const at = r.child.columns!.findLastIndex(c => c.pk || c.fk) + 1
  const q = patchNode(p, r.child.id, n => ({ ...n, columns: r.ccol ? n.columns!.map(c => (c.id === col.id ? col : c)) : n.columns!.toSpliced(at, 0, col) }))
  const edges = q.edges.filter(e => !(e.kind === 'rel' && e.to.col === col.id))
  return { id, page: syncRelations({ ...q, edges: [...edges, { id, kind: 'rel', from: { node: r.parent.id, col: r.pcol.id }, to: { node: r.child.id, col: col.id }, ct: 'n0' }] }) }
}
export function addFlow(p: Page, from: End, to: End): { page: Page; id: string } {
  const id = uid(), a = p.nodes.find(n => n.id === from.node)!, b = p.nodes.find(n => n.id === to.node)!
  const loose = [a, b].some(n => n.kind === 'note' || n.kind === 'text' || n.kind === 'table')
  const labels = p.edges.filter(e => e.from.node === a.id && e.kind === 'flow').map(e => e.label)
  const label = a.kind === 'decision' && !loose ? ['Sim', 'Não'].find(l => !labels.includes(l)) : undefined
  return { id, page: { ...p, edges: [...p.edges, { id, kind: 'flow', from: { node: from.node, side: from.side, col: from.col }, to: { node: to.node, side: to.side }, label, dashed: loose || undefined }] } }
}
/** Relação muitos para muitos: cria a tabela de ligação com chave composta. */
export function addJunction(p: Page, a: Node, b: Node): { page: Page; id: string } | null {
  const mid = fit({ ...makeNode('table', 0, 0), text: `${a.text.split('.').pop()}_${b.text.split('.').pop()}`, columns: [] })
  mid.x = Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2 - mid.w / 2)
  mid.y = Math.round(Math.max(a.y + a.h, b.y + b.h) + 60)
  let q: Page = { ...p, nodes: [...p.nodes, mid] }
  for (const n of [a, b]) {
    const plan = planRel(q, { node: n.id }, { node: mid.id })
    if (!plan) return null
    q = addRel(q, plan).page
  }
  q = patchNode(q, mid.id, n => ({ ...n, columns: n.columns!.map(c => ({ ...c, pk: true, nn: true })) }))
  return { page: q, id: mid.id }
}

export interface Clip { nodes: Node[]; edges: Edge[] }
export function copy(p: Page, sel: Set<string>): Clip {
  const nodes = p.nodes.filter(n => sel.has(n.id)), ids = new Set(nodes.map(n => n.id))
  return { nodes, edges: p.edges.filter(e => ids.has(e.from.node) && ids.has(e.to.node)) }
}
export function paste(p: Page, c: Clip, dx: number, dy: number): { page: Page; ids: Set<string> } {
  const m = new Map<string, string>(), id = (o: string) => { if (!m.has(o)) m.set(o, uid()); return m.get(o)! }
  const names = new Set(p.nodes.filter(n => n.kind === 'table').map(n => n.text))
  const nodes = c.nodes.map(n => {
    let text = n.text
    if (n.kind === 'table') { let i = 2; while (names.has(text)) text = `${n.text}_${i++}`; names.add(text) }
    return fit({ ...n, id: id(n.id), text, x: n.x + dx, y: n.y + dy, columns: n.columns?.map(k => ({ ...k, id: id(k.id) })) })
  })
  const end = (e: End): End => ({ ...e, node: id(e.node), col: e.col && id(e.col) })
  const edges = c.edges.map(e => ({ ...e, id: uid(), from: end(e.from), to: end(e.to), more: e.more?.map(x => ({ from: id(x.from), to: id(x.to) })) }))
  return { page: syncRelations({ ...p, nodes: [...p.nodes, ...nodes], edges: [...p.edges, ...edges] }), ids: new Set(nodes.map(n => n.id)) }
}
export type Align = 'l' | 'c' | 'r' | 't' | 'm' | 'b' | 'dx' | 'dy'
export function align(p: Page, sel: Set<string>, a: Align): Page {
  const ns = p.nodes.filter(n => sel.has(n.id)), b = bounds(ns)
  if (!b || ns.length < 2) return p
  const pos = new Map<string, Partial<Node>>()
  if (a === 'dx' || a === 'dy') {
    const k = a === 'dx' ? 'x' : 'y', s = a === 'dx' ? 'w' : 'h', o = [...ns].sort((m, n) => m[k] - n[k])
    const gap = (b[s] - o.reduce((t, n) => t + n[s], 0)) / (o.length - 1)
    let at = b[k]
    for (const n of o) { pos.set(n.id, { [k]: Math.round(at) }); at += n[s] + gap }
  } else for (const n of ns) pos.set(n.id, a === 'l' ? { x: b.x } : a === 'r' ? { x: b.x + b.w - n.w } : a === 'c' ? { x: b.x + (b.w - n.w) / 2 } : a === 't' ? { y: b.y } : a === 'b' ? { y: b.y + b.h - n.h } : { y: b.y + (b.h - n.h) / 2 })
  return { ...p, nodes: p.nodes.map(n => (pos.has(n.id) ? { ...n, ...pos.get(n.id) } : n)) }
}
/** Mover uma área leva junto o que está dentro dela. */
export function withContents(p: Page, sel: Set<string>): Set<string> {
  const o = new Set(p.nodes.filter(n => sel.has(n.id)).map(n => n.id))
  for (const f of p.nodes) if (f.kind === 'frame' && sel.has(f.id)) for (const n of p.nodes) if (contains(f, n)) o.add(n.id)
  return o
}
export const rowAt = (n: Node, y: number): Column | undefined => (n.kind === 'table' ? n.columns![Math.floor((y - n.y - HEAD_H) / ROW_H)] : undefined)
