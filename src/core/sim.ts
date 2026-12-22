import type { Edge, Node, Page, Pt } from './model'
import { isFlow } from './model'
import { evaluate, explain, ExprError, identifiers, literal, parseActions, show, UndefinedVar, type Val, type Vars } from './expr'
import { at, routes } from './route'

export interface Step { node: string; via?: string; vars: Vars; changed: string[]; title: string; detail: string; result?: string; say?: string }
export type Answer = { edge: string } | { value: string }
export type Pending = { kind: 'choice'; node: string; options: Edge[] } | { kind: 'input'; node: string; name: string }
export interface Run { steps: Step[]; status: 'done' | 'waiting' | 'error' | 'limit' | 'nostart'; pending?: Pending; error?: string }

export const MAX_STEPS = 300
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
const YES = new Set(['sim', 's', 'yes', 'y', 'true', 'verdadeiro', 'v', 'ok', '1'])
const NO = new Set(['nao', 'n', 'no', 'false', 'falso', 'f', '0'])
const ELSE = new Set(['senao', 'outro', 'outros', 'else', 'default', 'padrao', 'demais'])

export const flowNodes = (p: Page) => p.nodes.filter(n => isFlow(n.kind))
export function outgoing(p: Page, id: string): Edge[] {
  const ok = new Set(flowNodes(p).map(n => n.id))
  return p.edges.filter(e => e.kind === 'flow' && !e.dashed && e.from.node === id && ok.has(e.to.node))
}
export function findStart(p: Page): Node | undefined {
  const f = flowNodes(p)
  const s = f.find(n => n.kind === 'start')
  if (s) return s
  const into = new Set(p.edges.filter(e => e.kind === 'flow').map(e => e.to.node))
  return f.filter(n => !into.has(n.id) && outgoing(p, n.id).length).sort((a, b) => a.y - b.y || a.x - b.x)[0]
}
export function matchBranch(v: Val, out: Edge[]): Edge | undefined {
  const lab = (e: Edge) => norm(e.label ?? '')
  if (typeof v === 'boolean') {
    const hit = out.find(e => (v ? YES : NO).has(lab(e)))
    if (hit) return hit
    const other = out.filter(e => !(v ? NO : YES).has(lab(e)))
    return other.find(e => ELSE.has(lab(e))) ?? (out.length === 2 && other.length === 1 ? other[0] : undefined)
  }
  const s = norm(show(v)), raw = norm(String(v))
  return out.find(e => { const l = lab(e).replace(/^["']|["']$/g, ''); return l !== '' && (l === s || l === raw) }) ?? out.find(e => ELSE.has(lab(e)))
}
const fill = (t: string, v: Vars) => t.replace(/\{([^{}]+)\}/g, (_, x: string) => show(evaluate(x, v)))
const parts = (s: string) => s.split(';').map(x => x.trim()).filter((x, i, a) => x !== '' || a.length === 1)

/** Executa o fluxo do começo, usando cenário e respostas já dadas. É puro: mesmas entradas, mesmos passos. */
export function simulate(p: Page, scenario: Record<string, string>, answers: Answer[]): Run {
  const steps: Step[] = []
  const start = findStart(p)
  if (!start) return { steps, status: 'nostart' }
  const asked = new Set(flowNodes(p).flatMap(n => (n.kind === 'io' && n.ask ? [n.ask.trim()] : [])))
  const vars: Vars = {}
  const queues: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(scenario)) {
    if (v.trim() === '') continue
    if (asked.has(k)) queues[k] = parts(v)
    else vars[k] = literal(v)
  }
  const left = [...answers]
  const by = new Map(p.nodes.map(n => [n.id, n]))
  let cur: Node = start, via: string | undefined
  for (;;) {
    if (steps.length >= MAX_STEPS) return { steps, status: 'limit', error: `O fluxo passou de ${MAX_STEPS} passos. Confira se há um laço sem saída.` }
    const st: Step = { node: cur.id, via, vars: {}, changed: [], title: cur.text || 'Sem nome', detail: '' }
    steps.push(st)
    const set = (k: string, v: Val) => { vars[k] = v; if (!st.changed.includes(k)) st.changed.push(k) }
    const notes: string[] = []
    let pend: Pending | undefined
    /** Tenta avaliar; se faltar variável, consome uma resposta ou pede ao usuário. */
    const need = <T>(f: () => T): { v: T } | null => {
      for (;;) {
        try { return { v: f() } } catch (e) {
          if (!(e instanceof UndefinedVar)) throw e
          const a = left[0]
          if (a && 'value' in a) { left.shift(); set(e.name, literal(a.value)); notes.push(`${e.name} = ${show(vars[e.name])}`); continue }
          pend = { kind: 'input', node: cur.id, name: e.name }
          return null
        }
      }
    }
    const close = () => { st.vars = { ...vars }; st.detail = notes.join('\n') }
    try {
      const out = outgoing(p, cur.id)
      let next: Edge | undefined
      if (cur.kind === 'io' && cur.ask?.trim()) {
        const k = cur.ask.trim(), q = queues[k]
        if (q?.length) { set(k, literal(q.length > 1 ? q.shift()! : q[0])) }
        else if (left[0] && 'value' in left[0]) set(k, literal((left.shift() as { value: string }).value))
        else { close(); return { steps, status: 'waiting', pending: { kind: 'input', node: cur.id, name: k } } }
        notes.push(`${k} = ${show(vars[k])}`)
      }
      if (cur.kind !== 'decision' && cur.actions?.trim()) {
        for (const a of parseActions(cur.actions)) {
          const r = need(() => evaluate(a.expr, vars))
          if (!r) { close(); return { steps, status: 'waiting', pending: pend } }
          const how = explain(a.expr, vars)
          set(a.name, r.v)
          notes.push(`${a.name} = ${how === show(r.v) || !identifiers(a.expr).length ? show(r.v) : `${how} = ${show(r.v)}`}`)
        }
      }
      if (cur.say?.trim()) {
        const r = need(() => fill(cur.say!, vars))
        if (!r) { close(); return { steps, status: 'waiting', pending: pend } }
        st.say = r.v; notes.push(r.v)
      }
      if (cur.kind === 'decision' && cur.expr?.trim()) {
        const r = need(() => evaluate(cur.expr!, vars))
        if (!r) { close(); return { steps, status: 'waiting', pending: pend } }
        next = matchBranch(r.v, out)
        const ex = explain(cur.expr, vars)
        st.result = next?.label || (r.v === true ? 'Sim' : r.v === false ? 'Não' : show(r.v))
        notes.push(ex === cur.expr ? `${cur.expr}: ${show(r.v)}` : `${cur.expr}\n${ex}: ${show(r.v)}`)
        if (!next) { close(); return { steps, status: 'error', error: out.length ? `Nenhuma saída de "${st.title}" corresponde a "${show(r.v)}". Dê esse nome a uma das setas, ou use "Senão".` : `A decisão "${st.title}" não tem saídas.` } }
      } else if (out.length > 1) {
        const a = left[0]
        if (a && 'edge' in a && out.some(e => e.id === a.edge)) { left.shift(); next = out.find(e => e.id === a.edge); st.result = next!.label || by.get(next!.to.node)?.text; notes.push(`Caminho escolhido: ${st.result}`) }
        else { close(); return { steps, status: 'waiting', pending: { kind: 'choice', node: cur.id, options: out } } }
      } else next = out[0]
      close()
      if (!next || cur.kind === 'end') return { steps, status: 'done' }
      cur = by.get(next.to.node)!; via = next.id
    } catch (e) {
      close()
      if (e instanceof ExprError || e instanceof UndefinedVar) return { steps, status: 'error', error: `${st.title}: ${e.message}` }
      throw e
    }
  }
}

/** Variáveis que o cenário precisa fornecer: lidas em entradas ou usadas antes de qualquer atribuição. */
export function neededVars(p: Page): { name: string; read: boolean }[] {
  const set = new Set<string>(), use = new Set<string>(), read = new Set<string>()
  const start = findStart(p)
  const seen = new Set<string>(), q = start ? [start.id] : []
  const by = new Map(p.nodes.map(n => [n.id, n]))
  const order: Node[] = []
  while (q.length) { const id = q.shift()!; if (seen.has(id)) continue; seen.add(id); order.push(by.get(id)!); outgoing(p, id).forEach(e => q.push(e.to.node)) }
  const u = (src: string) => { try { identifiers(src).forEach(i => { if (!set.has(i)) use.add(i) }) } catch { /* a revisão aponta o erro */ } }
  for (const n of order) {
    if (n.kind === 'io' && n.ask?.trim()) { read.add(n.ask.trim()); set.add(n.ask.trim()) }
    if (n.kind !== 'decision' && n.actions) try { parseActions(n.actions).forEach(a => { u(a.expr); set.add(a.name) }) } catch { /* idem */ }
    if (n.kind === 'decision' && n.expr) u(n.expr)
    if (n.say) for (const m of n.say.matchAll(/\{([^{}]+)\}/g)) u(m[1])
  }
  return [...new Set([...read, ...use])].map(name => ({ name, read: read.has(name) }))
}

export function coverage(p: Page): { total: number; missing: Edge[] } {
  const seen = new Set<string>()
  for (const s of p.scenarios) for (const st of simulate(p, s.vars, []).steps) if (st.via) seen.add(st.via)
  const all = flowNodes(p).flatMap(n => outgoing(p, n.id))
  return { total: all.length, missing: all.filter(e => !seen.has(e.id)) }
}

// ---------- linha do tempo ----------
export interface Item { step: number; kind: 'edge' | 'node'; t0: number; t1: number }
export interface Timeline { run: Run; items: Item[]; total: number }
export function timeline(p: Page, run: Run): Timeline {
  const rs = routes(p), items: Item[] = []
  let t = 0
  run.steps.forEach((s, i) => {
    const r = s.via && rs.get(s.via)
    if (r) { const d = Math.max(480, Math.min(1200, r.len * 2.6)); items.push({ step: i, kind: 'edge', t0: t, t1: t + d }); t += d }
    const d = s.say ? 1600 : s.result ? 1500 : s.detail ? 1300 : 800
    items.push({ step: i, kind: 'node', t0: t, t1: t + d }); t += d
  })
  return { run, items, total: t }
}
export interface SimFrame { step: number; kind: 'edge' | 'node'; phase: number; active?: string; visited: Set<string>; edges: Map<string, number>; token?: Pt; result?: string; options?: Set<string> }
export function frameAt(p: Page, tl: Timeline, t: number): SimFrame {
  const f: SimFrame = { step: 0, kind: 'node', phase: 0, visited: new Set(), edges: new Map() }
  for (const it of tl.items) {
    if (it.t0 > t && it !== tl.items[0]) break
    const s = tl.run.steps[it.step], ph = Math.max(0, Math.min(1, (t - it.t0) / (it.t1 - it.t0)))
    f.step = it.step; f.kind = it.kind; f.phase = ph; f.token = undefined; f.active = undefined; f.result = undefined
    if (it.kind === 'edge') {
      const k = ph * ph * (3 - 2 * ph), r = routes(p).get(s.via!)
      f.edges.set(s.via!, Math.max(f.edges.get(s.via!) ?? 0, k))
      if (r) f.token = at(r, k * r.len)
    } else { f.active = s.node; f.visited.add(s.node); if (s.result && ph > 0.3) f.result = s.result }
  }
  if (tl.run.pending?.kind === 'choice' && f.kind === 'node' && f.step === tl.run.steps.length - 1) f.options = new Set(tl.run.pending.options.map(e => e.id))
  return f
}
/** Ponto que a câmera acompanha, suavizado no tempo (determinístico, serve para exportar). */
export function focusAt(p: Page, tl: Timeline, t: number): Pt {
  const by = new Map(p.nodes.map(n => [n.id, n])), rs = routes(p)
  const raw = (x: number): Pt => {
    const it = tl.items.find(i => x < i.t1) ?? tl.items[tl.items.length - 1], s = tl.run.steps[it.step]
    if (it.kind === 'edge') { const r = rs.get(s.via!)!; const k = Math.max(0, Math.min(1, (x - it.t0) / (it.t1 - it.t0))); return at(r, k * r.len) }
    const n = by.get(s.node)!; return { x: n.x + n.w / 2, y: n.y + n.h / 2 }
  }
  let x = 0, y = 0, w = 0
  for (let k = -8; k <= 8; k++) { const g = Math.exp(-(k * k) / 24), q = raw(Math.max(0, Math.min(tl.total - 1, t + k * 90))); x += q.x * g; y += q.y * g; w += g }
  return { x: x / w, y: y / w }
}

// ---------- montagem do diagrama ----------
export interface BuildFrame { nodes: Map<string, number>; edges: Map<string, number> }
export function buildPlan(p: Page): { total: number; at: (t: number) => BuildFrame; order: string[] } {
  const deg = new Map(p.nodes.map(n => [n.id, 0]))
  for (const e of p.edges) if (e.from.node !== e.to.node) deg.set(e.to.node, (deg.get(e.to.node) ?? 0) + 1)
  const left = [...p.nodes].sort((a, b) => a.y - b.y || a.x - b.x), order: Node[] = left.filter(n => n.kind === 'frame')
  let rest = left.filter(n => n.kind !== 'frame')
  while (rest.length) {
    const n = rest.find(n => !deg.get(n.id)) ?? rest[0]
    order.push(n); rest = rest.filter(x => x !== n)
    for (const e of p.edges) if (e.from.node === n.id && e.from.node !== e.to.node) deg.set(e.to.node, deg.get(e.to.node)! - 1)
  }
  const t0 = new Map<string, number>(), e0: [string, number][] = []
  let t = 200
  const done = new Set<string>()
  for (const n of order) {
    t0.set(n.id, t); t += 340; done.add(n.id)
    const es = p.edges.filter(e => done.has(e.from.node) && done.has(e.to.node) && (e.from.node === n.id || e.to.node === n.id))
    for (const e of es) { e0.push([e.id, t]); t += 200 }
    if (es.length) t += 220
  }
  const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return 1 - (1 - c) ** 3 }
  return { total: t + 400, order: order.map(n => n.id), at: T => ({ nodes: new Map([...t0].map(([k, s]) => [k, ease((T - s) / 380)])), edges: new Map(e0.map(([k, s]) => [k, ease((T - s) / 460)])) }) }
}
