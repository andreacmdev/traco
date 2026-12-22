import type { Edge, End, Node, Page, Pt, Rect, Side } from './model'
import { HEAD_H, ROW_H } from './model'

export interface Route { pts: Pt[]; flat: Pt[]; cum: number[]; len: number; a: Side; b: Side; label: Pt }
export const DIR: Record<Side, Pt> = { t: { x: 0, y: -1 }, r: { x: 1, y: 0 }, b: { x: 0, y: 1 }, l: { x: -1, y: 0 } }

export function anchor(n: Node, e: End, side: Side): Pt {
  if (n.kind === 'table' && (side === 'l' || side === 'r')) {
    const i = e.col ? n.columns!.findIndex(c => c.id === e.col) : -1
    return { x: side === 'l' ? n.x : n.x + n.w, y: i < 0 ? n.y + HEAD_H / 2 : n.y + HEAD_H + ROW_H * (i + 0.5) }
  }
  const skew = n.kind === 'io' ? 8 : 0
  switch (side) {
    case 't': return { x: n.x + n.w / 2, y: n.y }
    case 'b': return { x: n.x + n.w / 2, y: n.y + n.h - (n.kind === 'doc' ? 5 : 0) }
    case 'l': return { x: n.x + skew, y: n.y + n.h / 2 }
    case 'r': return { x: n.x + n.w - skew, y: n.y + n.h / 2 }
  }
}
const sidesOf = (n: Node, e: End, rel: boolean): Side[] => (e.side ? [e.side] : n.kind === 'table' && (rel || e.col) ? ['l', 'r'] : ['b', 'r', 'l', 't'])
const hits = (a: Pt, b: Pt, r: Rect) => Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.w && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.h
interface Seg { v: boolean; c: number; lo: number; hi: number; s: string; t: string }

function clean(p: Pt[]): Pt[] {
  const o: Pt[] = []
  for (const q of p) {
    const l = o[o.length - 1]
    if (l && Math.abs(l.x - q.x) < 0.5 && Math.abs(l.y - q.y) < 0.5) continue
    const k = o[o.length - 2]
    if (k && ((Math.abs(k.x - l.x) < 0.5 && Math.abs(l.x - q.x) < 0.5) || (Math.abs(k.y - l.y) < 0.5 && Math.abs(l.y - q.y) < 0.5))) o.pop()
    o.push(q)
  }
  return o
}

function flatten(pts: Pt[], R = 9): Pt[] {
  const o: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1]
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y)
    const r = Math.min(R, l1 / 2, l2 / 2)
    const p = { x: b.x + ((a.x - b.x) / l1) * r, y: b.y + ((a.y - b.y) / l1) * r }, q = { x: b.x + ((c.x - b.x) / l2) * r, y: b.y + ((c.y - b.y) / l2) * r }
    for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; o.push({ x: u * u * p.x + 2 * u * t * b.x + t * t * q.x, y: u * u * p.y + 2 * u * t * b.y + t * t * q.y }) }
  }
  o.push(pts[pts.length - 1])
  return o
}
export function finish(pts: Pt[], a: Side, b: Side): Route {
  const flat = flatten(pts), cum = [0]
  for (let i = 1; i < flat.length; i++) cum.push(cum[i - 1] + Math.hypot(flat[i].x - flat[i - 1].x, flat[i].y - flat[i - 1].y))
  const r: Route = { pts, flat, cum, len: cum[cum.length - 1], a, b, label: { x: 0, y: 0 } }
  // rótulo no trecho mais longo, perto da origem
  let best = -1
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], l = Math.hypot(q.x - p.x, q.y - p.y) - (i - 1) * 24
    if (l > best) { best = l; r.label = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }
  }
  return r
}
export function at(r: Route, d: number): Pt {
  const c = Math.max(0, Math.min(r.len, d))
  let i = 1
  while (i < r.cum.length - 1 && r.cum[i] < c) i++
  const s = r.cum[i] - r.cum[i - 1] || 1, t = (c - r.cum[i - 1]) / s, p = r.flat[i - 1], q = r.flat[i]
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
}
export function slice(r: Route, from: number, to: number): Pt[] {
  const o = [at(r, from)]
  for (let i = 0; i < r.flat.length; i++) if (r.cum[i] > from && r.cum[i] < to) o.push(r.flat[i])
  o.push(at(r, to))
  return o
}

interface Cand { pts: Pt[]; base: number; a: Side; b: Side }
function route(e: Edge, A: Node, B: Node, obs: Rect[], segs: Seg[], used: Map<string, number>): Route {
  const stub = e.kind === 'rel' ? 26 : 18
  const cands: Cand[] = []
  const self = A === B
  const push = (mid: Pt[], p0: Pt, p1: Pt, sa: Side, sb: Side, extra: number) => {
    const pts = clean([p0, ...mid, p1])
    let base = extra
    for (let i = 1; i < pts.length; i++) base += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y)
    base += (pts.length - 2) * 22
    // degraus curtos no meio do caminho ficam feios
    for (let i = 2; i < pts.length - 1; i++) if (Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y) < 24) base += 130
    const f = pts[1], g = pts[pts.length - 2], da = DIR[sa], db = DIR[sb]
    const o1 = (f.x - p0.x) * da.x + (f.y - p0.y) * da.y, o2 = (g.x - p1.x) * db.x + (g.y - p1.y) * db.y
    if (o1 <= 0) base += 3000; else if (o1 < stub - 1) base += (stub - o1) * 8
    if (o2 <= 0) base += 3000; else if (o2 < stub - 1) base += (stub - o2) * 8
    cands.push({ pts, base, a: sa, b: sb })
  }
  const near = obs.filter(r => r.x < Math.max(A.x + A.w, B.x + B.w) + 200 && r.x + r.w > Math.min(A.x, B.x) - 200 && r.y < Math.max(A.y + A.h, B.y + B.h) + 200 && r.y + r.h > Math.min(A.y, B.y) - 200)
  const pre: { a: Pt; b: Pt; p0: Pt; p1: Pt; sa: Side; sb: Side; x: number }[] = []
  for (const sa of sidesOf(A, e.from, e.kind === 'rel')) for (const sb of sidesOf(B, e.to, e.kind === 'rel')) {
    if (self && sa === sb && A.kind !== 'table') continue
    const p0 = anchor(A, e.from, sa), p1 = anchor(B, e.to, sb)
    const a = { x: p0.x + DIR[sa].x * stub, y: p0.y + DIR[sa].y * stub }, b = { x: p1.x + DIR[sb].x * stub, y: p1.y + DIR[sb].y * stub }
    let x = 0
    if (e.kind === 'flow') {
      x += (used.get(A.id + sa + 'out') ?? 0) * (A.kind === 'decision' ? 160 : 12) + (used.get(A.id + sa + 'in') ?? 0) * 120
      x += (used.get(B.id + sb + 'out') ?? 0) * 120
      if (sb === 'b') x += 30
      if (sa === 't') x += 30
    }
    pre.push({ a, b, p0, p1, sa, sb, x })
    const xs = [(a.x + b.x) / 2], ys = [(a.y + b.y) / 2]
    for (let k = 1; k < 4; k++) { xs.push(xs[0] + k * 12, xs[0] - k * 12); ys.push(ys[0] + k * 12, ys[0] - k * 12) }
    for (const m of [0, 12, 24]) {
      xs.push(Math.min(A.x, B.x) - stub - m, Math.max(A.x + A.w, B.x + B.w) + stub + m, a.x + m * DIR[sa].x, b.x + m * DIR[sb].x)
      ys.push(Math.min(A.y, B.y) - stub - m, Math.max(A.y + A.h, B.y + B.h) + stub + m, a.y + m * DIR[sa].y, b.y + m * DIR[sb].y)
    }
    push([a, b], p0, p1, sa, sb, x + (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5 ? 1e6 : 0))
    const par = (DIR[sa].x !== 0) === (DIR[sb].x !== 0) ? 4 : 0 // lados paralelos: prefere dobrar no meio do vão
    push([a, { x: b.x, y: a.y }, b], p0, p1, sa, sb, x + par)
    push([a, { x: a.x, y: b.y }, b], p0, p1, sa, sb, x + par)
    for (const m of xs) push([a, { x: m, y: a.y }, { x: m, y: b.y }, b], p0, p1, sa, sb, x + Math.abs(m - xs[0]) * 0.02)
    for (const m of ys) push([a, { x: a.x, y: m }, { x: b.x, y: m }, b], p0, p1, sa, sb, x + Math.abs(m - ys[0]) * 0.02)
  }
  const cost = (c: Cand, lim: number) => {
    let t = c.base
    for (let i = 1; i < c.pts.length && t < lim; i++) {
      const p = c.pts[i - 1], q = c.pts[i]
      for (const r of obs) if (hits(p, q, r)) t += 4000
      const v = Math.abs(p.x - q.x) < 0.5, k = v ? p.x : p.y, lo = v ? Math.min(p.y, q.y) : Math.min(p.x, q.x), hi = v ? Math.max(p.y, q.y) : Math.max(p.x, q.x)
      for (const s of segs) {
        if (s.v === v) { if (Math.abs(s.c - k) < 9 && s.s !== portKey(e.from) && s.t !== portKey(e.to)) { const o = Math.min(hi, s.hi) - Math.max(lo, s.lo); if (o > 4) t += 60 + o } }
        else if (s.c > lo && s.c < hi && k > s.lo && k < s.hi) t += 14
      }
    }
    return t
  }
  let best: Cand | null = null, bc = Infinity
  const search = (list: Cand[]) => { list.sort((p, q) => p.base - q.base); for (const c of list) { if (c.base >= bc) break; const t = cost(c, bc); if (t < bc) { bc = t; best = c } } }
  search(cands)
  if (bc >= 4000) {
    // caminho simples bloqueado: contorna pelos corredores entre os blocos
    cands.length = 0
    const mx = (A.x + A.w / 2 + B.x + B.w / 2) / 2, my = (A.y + A.h / 2 + B.y + B.h / 2) / 2
    const xs = near.flatMap(r => [r.x - 22, r.x + r.w + 22]).sort((p, q) => Math.abs(p - mx) - Math.abs(q - mx)).slice(0, 14)
    const ys = near.flatMap(r => [r.y - 22, r.y + r.h + 22]).sort((p, q) => Math.abs(p - my) - Math.abs(q - my)).slice(0, 14)
    for (const { a, b, p0, p1, sa, sb, x } of pre) {
      for (const m of xs) push([a, { x: m, y: a.y }, { x: m, y: b.y }, b], p0, p1, sa, sb, x)
      for (const m of ys) push([a, { x: a.x, y: m }, { x: b.x, y: m }, b], p0, p1, sa, sb, x)
      for (const m of xs) for (const n of ys) {
        push([a, { x: m, y: a.y }, { x: m, y: n }, { x: b.x, y: n }, b], p0, p1, sa, sb, x)
        push([a, { x: a.x, y: n }, { x: m, y: n }, { x: m, y: b.y }, b], p0, p1, sa, sb, x)
      }
    }
    search(cands)
  }
  const w = best! as Cand
  for (let i = 1; i < w.pts.length; i++) {
    const p = w.pts[i - 1], q = w.pts[i], v = Math.abs(p.x - q.x) < 0.5
    segs.push({ v, c: v ? p.x : p.y, lo: v ? Math.min(p.y, q.y) : Math.min(p.x, q.x), hi: v ? Math.max(p.y, q.y) : Math.max(p.x, q.x), s: portKey(e.from), t: portKey(e.to) })
  }
  const inc = (k: string) => used.set(k, (used.get(k) ?? 0) + 1)
  inc(A.id + w.a + 'out'); inc(B.id + w.b + 'in')
  return finish(w.pts, w.a, w.b)
}
const portKey = (e: End) => e.node + (e.col ?? '')

const cache = new WeakMap<Node[], { edges: Edge[]; r: Map<string, Route> }>()
export function routes(p: Page): Map<string, Route> {
  const c = cache.get(p.nodes)
  if (c && c.edges === p.edges) return c.r
  const by = new Map(p.nodes.map(n => [n.id, n]))
  const obs: Rect[] = p.nodes.filter(n => n.kind !== 'frame' && n.kind !== 'text').map(n => { const i = n.kind === 'io' ? 9 : 2; return { x: n.x + i, y: n.y + 2, w: n.w - i * 2, h: n.h - (n.kind === 'doc' ? 8 : 4) } })
  const segs: Seg[] = [], used = new Map<string, number>(), r = new Map<string, Route>()
  for (const e of p.edges) { const a = by.get(e.from.node), b = by.get(e.to.node); if (a && b) r.set(e.id, route(e, a, b, obs, segs, used)) }
  cache.set(p.nodes, { edges: p.edges, r })
  return r
}
export function distTo(r: Route, p: Pt): number {
  let m = Infinity
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], l = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l))
    m = Math.min(m, Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y)))
  }
  return m
}
