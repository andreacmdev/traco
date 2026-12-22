import dagre from '@dagrejs/dagre'
import { bounds, contains, type Page } from './model'
/** Organiza os blocos em camadas. ERD na horizontal, fluxo na vertical. */
export function autoLayout(p: Page, only?: Set<string>): Page {
  const pick = p.nodes.filter(n => n.kind !== 'frame' && (!only || only.has(n.id)))
  const linked = new Set(p.edges.flatMap(e => [e.from.node, e.to.node]))
  const ns = pick.filter(n => (n.kind !== 'note' && n.kind !== 'text') || linked.has(n.id))
  if (ns.length < 2) return p
  const ids = new Set(ns.map(n => n.id))
  const erd = ns.filter(n => n.kind === 'table').length > ns.length / 2
  const g = new dagre.graphlib.Graph({ multigraph: true })
  g.setGraph({ rankdir: erd ? 'LR' : 'TB', nodesep: erd ? 44 : 64, ranksep: erd ? 120 : 64, edgesep: 24 })
  g.setDefaultEdgeLabel(() => ({}))
  const solo = ns.filter(n => !p.edges.some(e => e.from.node !== e.to.node && ((e.from.node === n.id && ids.has(e.to.node)) || (e.to.node === n.id && ids.has(e.from.node)))))
  const soloIds = new Set(solo.map(n => n.id))
  for (const n of ns) if (!soloIds.has(n.id)) g.setNode(n.id, { width: n.w, height: n.h })
  p.edges.forEach(e => { if (g.hasNode(e.from.node) && g.hasNode(e.to.node) && e.from.node !== e.to.node) g.setEdge(e.from.node, e.to.node, {}, e.id) })
  dagre.layout(g)
  const old = bounds(ns)!, pos = new Map<string, { x: number; y: number }>()
  let right = 0, bottom = 0
  for (const id of g.nodes()) { const q = g.node(id); pos.set(id, { x: q.x - q.width / 2, y: q.y - q.height / 2 }); right = Math.max(right, q.x + q.width / 2); bottom = Math.max(bottom, q.y + q.height / 2) }
  // blocos sem ligação vão em linhas abaixo
  let x = 0, y = bottom ? bottom + 70 : 0, row = 0
  const max = Math.max(right, 1000)
  for (const n of solo) { if (x && x + n.w > max) { x = 0; y += row + 44; row = 0 } pos.set(n.id, { x, y }); x += n.w + 56; row = Math.max(row, n.h) }
  const nodes = p.nodes.map(n => { const q = pos.get(n.id); return q ? { ...n, x: Math.round(q.x + old.x), y: Math.round(q.y + old.y) } : n })
  const by = new Map(nodes.map(n => [n.id, n]))
  for (const f of p.nodes) if (f.kind === 'frame') {
    const b = bounds(p.nodes.filter(n => n !== f && ids.has(n.id) && contains(f, n)).map(n => by.get(n.id)!))
    if (b) nodes.splice(nodes.findIndex(n => n.id === f.id), 1, { ...f, x: b.x - 28, y: b.y - 44, w: b.w + 56, h: b.h + 72 })
  }
  const free = (s: { node: string; col?: string }) => (ids.has(s.node) ? { node: s.node, col: s.col } : s)
  return { ...p, nodes, edges: p.edges.map(e => (ids.has(e.from.node) && ids.has(e.to.node) ? { ...e, from: free(e.from), to: free(e.to) } : e)) }
}
