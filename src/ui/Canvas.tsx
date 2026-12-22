import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { bounds, columnLine, HEAD_H, isFlow, KIND_LABEL, makeNode, parseColumn, ROW_H, uid, type End, type Kind, type Node, type Page, type Pt, type Rect, type Side } from '../core/model'
import { anchor, DIR, distTo, routes } from '../core/route'
import { circle, drawPage, rr, shapePath, THEMES, trace } from '../core/render'
import { fit, F, measure, MONO, UI } from '../core/text'
import { addFlow, addRel, patchEdge, patchNode, planRel, rowAt, withContents } from '../core/ops'
import { focusAt, frameAt } from '../core/sim'
import { answer, board, clock, edit, get, hooks, live, liveCancel, liveEnd, page, set, subscribe, useS, usePage, zoomTo } from '../store'
import { Icon } from './icons'

type Drag =
  | { k: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { k: 'box'; a: Pt; b: Pt; add: Set<string> }
  | { k: 'move'; a: Pt; ids: Set<string>; base: Page; moved: boolean; b0: Rect; click?: string }
  | { k: 'size'; id: string; h: number; base: Page; n: Node }
  | { k: 'link'; from: End; p0: Pt; side: Side; cur: Pt; moved: boolean; edge?: { id: string; end: 'from' | 'to' } }
interface Snap { d: number; at: number; n: Node }
interface Port { node: string; col?: string; side: Side; x: number; y: number }

const portsOf = (n: Node, colAt?: string): Port[] => {
  if (n.kind === 'frame') return []
  if (n.kind === 'table') { if (!colAt) return []; return (['l', 'r'] as Side[]).map(s => { const a = anchor(n, { node: n.id, col: colAt }, s); return { node: n.id, col: colAt, side: s, x: a.x + DIR[s].x * 13, y: a.y } }) }
  return (['t', 'r', 'b', 'l'] as Side[]).map(s => { const a = anchor(n, { node: n.id }, s); return { node: n.id, side: s, x: a.x + DIR[s].x * 15, y: a.y + DIR[s].y * 15 } })
}
const inside = (r: Rect, p: Pt, m = 0) => p.x >= r.x - m && p.x <= r.x + r.w + m && p.y >= r.y - m && p.y <= r.y + r.h + m
const HANDLES: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
const canSize = (n: Node) => n.kind !== 'table' && n.kind !== 'text'

export function Canvas() {
  const cv = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null)
  const mode = useS(s => s.mode), tool = useS(s => s.tool)
  const R = useRef({ drag: null as Drag | null, hover: null as string | null, col: undefined as string | undefined, port: null as Port | null, edge: null as string | null, cur: null as Pt | null, guides: [] as [Pt, Pt][], space: false, dirty: true, last: 0, hint: null as { t: string; x: number; y: number } | null }).current

  useEffect(() => {
    const c = cv.current!, ctx = c.getContext('2d')!
    let raf = 0
    const size = () => { const r = wrap.current!.getBoundingClientRect(), d = devicePixelRatio; c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; board.w = r.width; board.h = r.height; R.dirty = true }
    const ro = new ResizeObserver(size); ro.observe(wrap.current!); size()
    const un = subscribe(() => { R.dirty = true })
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const s = get(), dt = Math.min(64, now - R.last); R.last = now
      if (s.playing && s.tl) {
        const end = s.tl.total - 1, wait = s.tl.run.status === 'waiting'
        clock.t = Math.min(end, clock.stopAt, clock.t + dt * s.speed); R.dirty = true
        if (clock.t >= end) set({ playing: false, waiting: wait })
        else if (clock.t >= clock.stopAt) set({ playing: false })
      }
      if (s.build) { R.dirty = true; if ((now - s.build.t0) * s.build.rate > s.build.plan.total + 500) hooks.built() }
      if (!R.dirty) return
      R.dirty = false
      paint(ctx)
    }
    const paint = (g: CanvasRenderingContext2D) => {
      let s = get()
      const p = page(s), th = THEMES[s.dark ? 'escuro' : 'claro'], d = devicePixelRatio
      const f = s.mode === 'sim' && s.tl ? frameAt(p, s.tl, clock.t) : undefined
      if (f && f.step !== s.step) { set({ step: f.step }); s = get() }
      if (f && s.follow && s.playing) {
        const q = focusAt(p, s.tl!, clock.t), z = s.view.z + (Math.max(0.95, s.view.z) - s.view.z) * 0.08
        set({ view: { z, x: q.x - board.w / 2 / z, y: q.y - board.h / 2 / z } }); s = get()
      }
      const v = s.view, { drag } = R
      g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = th.board; g.fillRect(0, 0, board.w, board.h)
      const step = v.z < 0.45 ? 96 : 24
      g.fillStyle = th.dot
      for (let x = Math.ceil(v.x / step) * step; x < v.x + board.w / v.z; x += step) for (let y = Math.ceil(v.y / step) * step; y < v.y + board.h / v.z; y += step) g.fillRect((x - v.x) * v.z - 0.8, (y - v.y) * v.z - 0.8, 1.6, 1.6)
      g.save(); g.scale(v.z, v.z); g.translate(-v.x, -v.y)
      const hot = new Set([...s.sel, ...(R.edge && !drag ? [R.edge] : [])])
      const rv = s.mode === 'draw' && s.rev ? s.props.find(q => q.id === s.rev) : undefined
      drawPage(g, p, { theme: th, sim: f, hot, build: s.mode === 'draw' && s.build?.page === p.id ? s.build.plan.at(Math.max(0, (performance.now() - s.build.t0) * s.build.rate)) : undefined, mark: rv && new Set(rv.changed.filter(k => k.startsWith(p.id + '/')).map(k => k.slice(p.id.length + 1))), noted: rv && new Set(Object.keys(rv.comments).filter(k => k.startsWith(p.id + '/') && rv.comments[k].trim()).map(k => k.slice(p.id.length + 1))), hideText: s.edit && typeof s.edit.part === 'string' ? s.edit.id : undefined })
      if (s.mode === 'draw') {
        const px = 1 / v.z
        g.strokeStyle = th.sel; g.fillStyle = th.surface; g.lineWidth = 1.8 * px
        for (const n of p.nodes) if (s.sel.has(n.id)) { shapePath(g, n, 4 * px); g.stroke() }
        const one = s.sel.size === 1 ? p.nodes.find(n => s.sel.has(n.id)) : undefined
        if (one && canSize(one)) for (const [hx, hy] of HANDLES) { rr(g, one.x + one.w * hx - 4 * px + (hx ? 4 : -4) * px, one.y + one.h * hy - 4 * px + (hy ? 4 : -4) * px, 8 * px, 8 * px, 2 * px); g.fill(); g.stroke() }
        const h = p.nodes.find(n => n.id === R.hover)
        if (h && (!drag || drag.k === 'link') && !s.edit) {
          if (h.kind === 'table') {
            const i = h.columns!.findIndex(c => c.id === R.col)
            if (i >= 0) { g.save(); g.globalAlpha = 0.12; g.fillStyle = th.sel; g.fillRect(h.x + 1, h.y + HEAD_H + i * ROW_H, h.w - 2, ROW_H); g.restore() }
            if (!drag) { g.fillStyle = th.sel; rr(g, h.x + h.w / 2 - 46, h.y + h.h + 5, 92, 22, 11); g.fill(); g.fillStyle = th.name === 'escuro' ? '#0D2027' : '#fff'; g.font = F.label; g.textAlign = 'center'; g.fillText('+ coluna', h.x + h.w / 2, h.y + h.h + 20) }
          }
          if (!drag) for (const q of portsOf(h, R.col)) { const on = R.port && R.port.side === q.side && R.port.node === q.node; g.fillStyle = on ? th.sel : th.surface; g.strokeStyle = th.sel; g.lineWidth = 1.6; circle(g, q.x, q.y, on ? 6.5 : 5); g.fill(); g.stroke() }
        }
        const e1 = s.sel.size === 1 ? p.edges.find(e => s.sel.has(e.id)) : undefined, r1 = e1 && routes(p).get(e1.id)
        if (r1 && !drag) for (const q of [r1.flat[0], r1.flat[r1.flat.length - 1]]) { g.fillStyle = th.surface; g.strokeStyle = th.sel; g.lineWidth = 1.8; circle(g, q.x, q.y, 5.5); g.fill(); g.stroke() }
        g.strokeStyle = th.tones.rosa.stroke; g.lineWidth = px
        for (const [a, b] of R.guides) { trace(g, [a, b]); g.stroke() }
        if (drag?.k === 'box') { const b = bounds([{ ...drag.a, w: 0, h: 0 }, { ...drag.b, w: 0, h: 0 }])!; g.save(); g.globalAlpha = 0.1; g.fillStyle = th.sel; g.fillRect(b.x, b.y, b.w, b.h); g.restore(); g.strokeStyle = th.sel; g.lineWidth = px; g.strokeRect(b.x, b.y, b.w, b.h) }
        if (drag?.k === 'link' && drag.moved) {
          const dd = DIR[drag.side], k = Math.min(80, Math.hypot(drag.cur.x - drag.p0.x, drag.cur.y - drag.p0.y) / 2)
          g.strokeStyle = th.sel; g.lineWidth = 2; g.beginPath(); g.moveTo(drag.p0.x, drag.p0.y); g.bezierCurveTo(drag.p0.x + dd.x * k, drag.p0.y + dd.y * k, drag.cur.x, drag.cur.y, drag.cur.x, drag.cur.y); g.stroke()
          g.fillStyle = th.sel; circle(g, drag.cur.x, drag.cur.y, 4); g.fill()
          const t = p.nodes.find(n => n.id === R.hover)
          if (t && t.kind !== 'frame') { g.lineWidth = 2.4 * px; shapePath(g, t, 5 * px); g.stroke() }
        }
        if (s.tool !== 'select' && s.tool !== 'hand' && R.cur && !drag) { const n = makeNode(s.tool, R.cur.x, R.cur.y); g.save(); g.globalAlpha = 0.55; drawPage(g, { id: '', name: '', nodes: [n], edges: [], scenarios: [] }, { theme: th }); g.restore() }
      }
      g.restore()
      if (R.hint) { g.font = `600 12.5px ${UI}`; const w = measure(R.hint.t, g.font) + 20; g.fillStyle = th.ink; rr(g, R.hint.x + 14, R.hint.y + 16, w, 28, 6); g.fill(); g.fillStyle = th.board; g.textAlign = 'left'; g.fillText(R.hint.t, R.hint.x + 24, R.hint.y + 34.5) }
    }
    raf = requestAnimationFrame(loop)
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e)) { R.space = e.type === 'keydown'; cursor(); e.preventDefault() }
      if (e.key === 'Escape' && e.type === 'keydown' && R.drag) { liveCancel(); R.drag = null; R.guides = []; R.hint = null; R.dirty = true }
    }
    addEventListener('keydown', key); addEventListener('keyup', key)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = c.getBoundingClientRect(), v = get().view, k = e.deltaMode === 1 ? 32 : 1
      if (e.ctrlKey || e.metaKey) zoomTo(v.z * Math.exp(-Math.max(-120, Math.min(120, e.deltaY * k)) * 0.0024), e.clientX - r.left, e.clientY - r.top)
      else { const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY]; set({ view: { ...v, x: v.x + (dx * k) / v.z, y: v.y + (dy * k) / v.z }, follow: false }) }
    }
    const el = wrap.current!
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { cancelAnimationFrame(raf); ro.disconnect(); un(); removeEventListener('keydown', key); removeEventListener('keyup', key); el.removeEventListener('wheel', wheel) }
  }, [])

  const world = (e: { clientX: number; clientY: number }): Pt => { const r = cv.current!.getBoundingClientRect(), v = get().view; return { x: (e.clientX - r.left) / v.z + v.x, y: (e.clientY - r.top) / v.z + v.y } }
  const cursor = () => {
    const c = cv.current; if (!c) return
    const s = get()
    c.style.cursor = R.drag?.k === 'pan' ? 'grabbing' : R.space || s.tool === 'hand' || s.mode === 'sim' ? 'grab' : s.tool !== 'select' ? 'crosshair' : R.port ? 'crosshair' : R.edge ? 'pointer' : R.hover ? 'move' : 'default'
  }
  const nodeAt = (p: Page, q: Pt, m = 0): Node | undefined => {
    const z = get().view.z
    return p.nodes.findLast(n => n.kind !== 'frame' && inside(n, q, m)) ?? (m ? undefined : p.nodes.findLast(n => n.kind === 'frame' && inside(n, q, 5 / z) && (!inside(n, q, -7 / z) || q.y < n.y + 34)))
  }
  const edgeAt = (p: Page, q: Pt) => {
    let best: string | null = null, m = 7 / Math.min(1, get().view.z)
    for (const [id, r] of routes(p)) { const e = p.edges.find(e => e.id === id)!; const lw = e.label ? measure(e.label, F.label) / 2 + 8 : 0; const d = lw && Math.abs(q.x - r.label.x) < lw && Math.abs(q.y - r.label.y) < 11 ? 0 : distTo(r, q); if (d < m) { m = d; best = id } }
    return best
  }
  const plusAt = (n: Node | undefined, q: Pt) => n?.kind === 'table' && inside({ x: n.x + n.w / 2 - 46, y: n.y + n.h + 5, w: 92, h: 22 }, q)
  const track = (q: Pt) => {
    const p = page(), old = p.nodes.find(n => n.id === R.hover)
    R.port = null
    let n = nodeAt(p, q)
    if (old && old.kind !== 'frame') {
      const pt = portsOf(old, R.col).find(k => Math.hypot(k.x - q.x, k.y - q.y) < 11)
      if (pt) { R.port = pt; n = old } else if ((!n || n.kind === 'frame') && inside({ ...old, h: old.h + (old.kind === 'table' ? 14 : 0) }, q, 22)) n = old
    }
    if (n?.kind === 'table' && !R.port) R.col = rowAt(n, q.y)?.id ?? (n.id === R.hover && !inside(n, q) ? R.col : undefined)
    if (n?.id !== R.hover && n?.kind !== 'table') R.col = undefined
    R.hover = n?.id ?? null
    R.edge = R.port || (n && n.kind !== 'frame' && inside(n, q)) ? null : edgeAt(p, q)
  }

  const down = (e: React.PointerEvent) => {
    if (e.button === 2) return
    const s = get(), q = world(e), p = page()
    if (s.edit) (document.activeElement as HTMLElement)?.blur?.()
    if (s.quick) set({ quick: null })
    cv.current!.setPointerCapture(e.pointerId); cv.current!.focus({ preventScroll: true })
    const pan = () => { R.drag = { k: 'pan', sx: e.clientX, sy: e.clientY, vx: s.view.x, vy: s.view.y }; set({ follow: false }); cursor() }
    if (e.button === 1 || R.space || s.tool === 'hand') return pan()
    if (s.mode === 'sim') { const id = edgeAt(p, q), pd = s.tl?.run.pending; if (id && s.waiting && pd?.kind === 'choice' && pd.options.some(o => o.id === id)) return answer({ edge: id }); return pan() }
    if (s.tool !== 'select') { place(s.tool as Kind, q); return }
    track(q)
    if (R.port) { const pt = R.port, n = p.nodes.find(n => n.id === pt.node)!; R.drag = { k: 'link', from: { node: pt.node, col: pt.col, side: n.kind === 'table' ? undefined : pt.side }, p0: anchor(n, { node: n.id, col: pt.col }, pt.side), side: pt.side, cur: q, moved: false }; return }
    const one = s.sel.size === 1 ? p.nodes.find(n => s.sel.has(n.id)) : undefined
    if (one && canSize(one)) { const h = HANDLES.findIndex(([x, y]) => Math.hypot(one.x + one.w * x + (x ? 4 : -4) / s.view.z - q.x, one.y + one.h * y + (y ? 4 : -4) / s.view.z - q.y) < 9 / s.view.z); if (h >= 0) { R.drag = { k: 'size', id: one.id, h, base: p, n: one }; return } }
    const e1 = s.sel.size === 1 ? p.edges.find(x => s.sel.has(x.id)) : undefined, r1 = e1 && routes(p).get(e1.id)
    if (e1 && r1 && e1.kind === 'flow') for (const end of ['from', 'to'] as const) {
      const a = r1.flat[end === 'from' ? 0 : r1.flat.length - 1]
      if (Math.hypot(a.x - q.x, a.y - q.y) < 9 / s.view.z) { const o = r1.flat[end === 'from' ? r1.flat.length - 1 : 0]; R.drag = { k: 'link', from: end === 'from' ? e1.to : e1.from, p0: o, side: end === 'from' ? r1.b : r1.a, cur: q, moved: false, edge: { id: e1.id, end } }; return }
    }
    const h = p.nodes.find(n => n.id === R.hover)
    if (plusAt(h, q)) { addColumn(h!.id); R.drag = null; return }
    const n = nodeAt(p, q)
    if (n && !(n.kind === 'frame' && R.edge)) {
      let sel = s.sel
      if (e.shiftKey || e.ctrlKey) { sel = new Set(sel); if (sel.has(n.id)) sel.delete(n.id); else sel.add(n.id); set({ sel }) } else if (!sel.has(n.id)) { sel = new Set([n.id]); set({ sel }) }
      const ids = withContents(p, sel), ns = p.nodes.filter(m => ids.has(m.id))
      if (ns.length) R.drag = { k: 'move', a: q, ids, base: p, moved: false, b0: bounds(ns)!, click: n.id }
      return
    }
    if (R.edge) { const add = e.shiftKey || e.ctrlKey; set({ sel: new Set(add ? [...s.sel, R.edge] : [R.edge]) }); return }
    const add = e.shiftKey || e.ctrlKey ? s.sel : new Set<string>()
    set({ sel: add }); R.drag = { k: 'box', a: q, b: q, add }
  }
  const move = (e: React.PointerEvent) => {
    const s = get(), q = world(e), d = R.drag, p = page()
    R.cur = q; R.dirty = true
    if (!d) { if (s.mode === 'draw' && s.tool === 'select') track(q); else { R.hover = null; R.edge = null; R.port = null }; cursor(); return }
    if (d.k === 'pan') return set({ view: { ...s.view, x: d.vx - (e.clientX - d.sx) / s.view.z, y: d.vy - (e.clientY - d.sy) / s.view.z } })
    if (d.k === 'box') {
      d.b = q
      const b = bounds([{ ...d.a, w: 0, h: 0 }, { ...q, w: 0, h: 0 }])!, sel = new Set(d.add)
      for (const n of p.nodes) if (n.kind === 'frame' ? n.x >= b.x && n.y >= b.y && n.x + n.w <= b.x + b.w && n.y + n.h <= b.y + b.h : n.x < b.x + b.w && n.x + n.w > b.x && n.y < b.y + b.h && n.y + n.h > b.y) sel.add(n.id)
      for (const [id, r] of routes(p)) if (r.pts.every(k => inside(b, k))) sel.add(id)
      return set({ sel })
    }
    if (d.k === 'move') {
      let dx = q.x - d.a.x, dy = q.y - d.a.y
      if (!d.moved && Math.hypot(dx, dy) * s.view.z < 4) return
      d.moved = true
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
      R.guides = []
      if (!e.altKey) {
        const b = { ...d.b0, x: d.b0.x + dx, y: d.b0.y + dy }, tol = 6 / s.view.z
        const other = d.base.nodes.filter(n => !d.ids.has(n.id) && n.kind !== 'frame' && n.x < s.view.x + board.w / s.view.z && n.x + n.w > s.view.x && n.y < s.view.y + board.h / s.view.z && n.y + n.h > s.view.y)
        let bx = null as Snap | null, by = null as Snap | null
        for (const n of other) for (const k of [0, 0.5, 1]) for (const m of k === 0.5 ? [0.5] : [0, 1]) {
          const x = n.x + n.w * k - (b.x + b.w * m), y = n.y + n.h * k - (b.y + b.h * m)
          if (Math.abs(x) < tol && (!bx || Math.abs(x) < Math.abs(bx.d))) bx = { d: x, at: n.x + n.w * k, n }
          if (Math.abs(y) < tol && (!by || Math.abs(y) < Math.abs(by.d))) by = { d: y, at: n.y + n.h * k, n }
        }
        if (bx) dx += bx.d; if (by) dy += by.d
        const f = { ...d.b0, x: d.b0.x + dx, y: d.b0.y + dy }
        if (bx) R.guides.push([{ x: bx.at, y: Math.min(f.y, bx.n.y) - 10 }, { x: bx.at, y: Math.max(f.y + f.h, bx.n.y + bx.n.h) + 10 }])
        if (by) R.guides.push([{ x: Math.min(f.x, by.n.x) - 10, y: by.at }, { x: Math.max(f.x + f.w, by.n.x + by.n.w) + 10, y: by.at }])
      }
      return live({ ...d.base, nodes: d.base.nodes.map(n => (d.ids.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n)) })
    }
    if (d.k === 'size') {
      const [hx, hy] = HANDLES[d.h], n = d.n, x2 = n.x + n.w, y2 = n.y + n.h, mw = n.kind === 'frame' ? 120 : 90, mh = n.kind === 'frame' ? 80 : 40
      const x = hx ? n.x : Math.min(q.x, x2 - mw), y = hy ? n.y : Math.min(q.y, y2 - mh), w = hx ? Math.max(mw, q.x - n.x) : x2 - x, h = hy ? Math.max(mh, q.y - n.y) : y2 - y
      return live({ ...d.base, nodes: d.base.nodes.map(m => (m.id === n.id ? { ...m, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } : m)) })
    }
    if (d.k === 'link') {
      if (!d.moved && Math.hypot(q.x - d.p0.x, q.y - d.p0.y) * s.view.z < 22 && !d.edge) return
      d.moved = true; d.cur = q
      const t = nodeAt(p, q, 10); R.hover = t && t.kind !== 'frame' ? t.id : null; R.col = t?.kind === 'table' ? rowAt(t, q.y)?.id : undefined
      const r = cv.current!.getBoundingClientRect(), a = p.nodes.find(n => n.id === d.from.node)!
      const plan = t && !d.edge ? planRel(p, d.from, { node: t.id, col: R.col }) : null
      R.hint = plan ? { t: plan.hint, x: e.clientX - r.left, y: e.clientY - r.top } : t && t.id !== a.id && t.kind !== 'frame' ? { t: `Ligar a ${t.text.split('\n')[0] || KIND_LABEL[t.kind]}`, x: e.clientX - r.left, y: e.clientY - r.top } : null
    }
  }
  const up = (e: React.PointerEvent) => {
    const d = R.drag, q = world(e), p = page()
    R.drag = null; R.guides = []; R.hint = null; R.dirty = true
    if (!d) return
    if (d.k === 'move' && !d.moved && d.click && !e.shiftKey && !e.ctrlKey && get().sel.size > 1) set({ sel: new Set([d.click]) })
    if (d.k === 'move' || d.k === 'size') { if (d.k === 'size') live({ ...page(), nodes: page().nodes.map(n => (n.id === d.id ? fit(n) : n)) }); liveEnd() }
    if (d.k === 'link') {
      const t = nodeAt(p, q, 10), to = t && t.kind !== 'frame' ? t : undefined
      if (d.edge) { if (to && to.id !== d.from.node) edit(p => patchEdge(p, d.edge!.id, { [d.edge!.end]: { node: to.id, side: nearSide(to, q) } })) }
      else if (!d.moved) openQuick(d.from, d.side, { x: d.p0.x + DIR[d.side].x * 40, y: d.p0.y + DIR[d.side].y * 40 })
      else if (!to) openQuick(d.from, d.side, q)
      else connect(d.from, to, q)
    }
    cursor()
  }
  const connect = (from: End, t: Node, q: Pt) => edit(p => {
    const plan = planRel(p, from, { node: t.id, col: rowAt(t, q.y)?.id })
    if (plan) { const r = addRel(p, plan); set({ sel: new Set([r.id]) }); return r.page }
    if (t.id === from.node) return p
    const r = addFlow(p, from, { node: t.id, side: nearSide(t, q) }); set({ sel: new Set([r.id]) }); return r.page
  })
  const openQuick = (from: End, side: Side, q: Pt) => {
    const v = get().view, p = page(), n = p.nodes.find(n => n.id === from.node)!
    if (n.kind === 'table') { const m = makeNode('table', q.x, q.y); m.x = Math.round(side === 'l' ? q.x - m.w - 90 : q.x + (q.x > n.x + n.w + 60 ? 0 : 90)); m.y = Math.round(q.y - 18); return edit(p => { const r = planRel({ ...p, nodes: [...p.nodes, m] }, from, { node: m.id }); return r ? addRel({ ...p, nodes: [...p.nodes, m] }, r).page : p }, '', { sel: new Set([m.id]), edit: { id: m.id, part: 'text' } }) }
    set({ quick: { x: (q.x - v.x) * v.z, y: (q.y - v.y) * v.z, wx: q.x, wy: q.y, from: { ...from, side } } })
  }
  const dbl = (e: React.MouseEvent) => {
    if (get().mode === 'sim' || get().tool !== 'select') return
    const q = world(e), p = page(), n = nodeAt(p, q)
    if (n) { const c = rowAt(n, q.y); return set({ sel: new Set([n.id]), edit: { id: n.id, part: n.kind === 'table' && c && q.y > n.y + HEAD_H ? { col: c.id } : 'text' } }) }
    const id = edgeAt(p, q)
    if (id) return set({ sel: new Set([id]), edit: { id, part: 'label' } })
    place(p.nodes.some(n => isFlow(n.kind)) ? 'process' : 'table', q)
  }
  return (
    <div className="board" ref={wrap} data-mode={mode} data-tool={tool} onContextMenu={e => e.preventDefault()}
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const k = e.dataTransfer.getData('text/traco-kind') as Kind; if (k) place(k, world(e)) }}>
      <canvas ref={cv} tabIndex={0} aria-label="Área de desenho" onMouseDown={e => e.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { liveCancel(); R.drag = null; R.dirty = true }} onPointerLeave={() => { if (!R.drag) { R.hover = null; R.edge = null; R.port = null; R.cur = null; R.dirty = true } }} onDoubleClick={dbl} />
      <InlineEdit /><Quick /><Ask />
    </div>
  )
}
const typing = (e: Event) => e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
const nearSide = (n: Node, q: Pt): Side | undefined => {
  if (n.kind === 'table') return undefined
  const o = (['t', 'r', 'b', 'l'] as Side[]).map(s => { const a = anchor(n, { node: n.id }, s); return { s, d: Math.hypot(a.x - q.x, a.y - q.y) } }).sort((a, b) => a.d - b.d)[0]
  return o.d < 20 ? o.s : undefined
}
export function place(kind: Kind, q: Pt) {
  const n = fit(makeNode(kind, q.x, q.y))
  edit(p => ({ ...p, nodes: kind === 'frame' ? [n, ...p.nodes] : [...p.nodes, n] }), '', { sel: new Set([n.id]), tool: 'select', edit: { id: n.id, part: 'text' } })
}
export function addColumn(node: string) {
  const id = uid()
  edit(p => patchNode(p, node, n => ({ ...n, columns: [...n.columns!, { id, name: '', type: '' }] })), '', { sel: new Set([node]), edit: { id: node, part: { col: id } } })
}

/** Edição direta no desenho. Em colunas, "nome tipo nn uq" cria tudo de uma vez e Enter abre a próxima. */
function InlineEdit() {
  const ed = useS(s => s.edit), v = useS(s => s.view), p = usePage()
  const ref = useRef<HTMLTextAreaElement>(null), done = useRef(false)
  const n = ed && p.nodes.find(n => n.id === ed.id), e = ed && p.edges.find(e => e.id === ed.id)
  const col = ed && typeof ed.part === 'object' ? n?.columns?.find(c => c.id === (ed.part as { col: string }).col) : undefined
  const init = col ? columnLine(col) : n ? n.text : (e?.label ?? '')
  const key = ed ? ed.id + JSON.stringify(ed.part) : ''
  const [val, setVal] = useState('')
  useLayoutEffect(() => { if (!ed) return; done.current = false; setVal(init); const t = ref.current; if (t) { t.value = init; t.focus(); t.select() } }, [key])
  if (!ed || (!n && !e)) return null
  let r: Rect, font: string, fs: number, align: 'left' | 'center' = 'left', lh = 18
  if (col) { const i = n!.columns!.indexOf(col); r = { x: n!.x + 34, y: n!.y + HEAD_H + i * ROW_H, w: Math.max(n!.w - 34, 260), h: ROW_H }; font = MONO; fs = 12.5; lh = ROW_H }
  else if (n?.kind === 'table') { r = { x: n.x + 6, y: n.y + 4, w: n.w - 12, h: HEAD_H - 8 }; font = UI; fs = 14; lh = HEAD_H - 8 }
  else if (n?.kind === 'frame') { r = { x: n.x + 8, y: n.y + 7, w: Math.min(320, n.w - 16), h: 26 }; font = UI; fs = 14; lh = 26 }
  else if (n?.kind === 'note') { r = { x: n.x + 8, y: n.y + 8, w: n.w - 16, h: n.h - 16 }; font = UI; fs = 13.5; lh = 19 }
  else if (n?.kind === 'text') { r = { x: n.x, y: n.y, w: Math.max(n.w, 160), h: Math.max(n.h, val.split('\n').length * 24 + 6) }; font = UI; fs = 18; lh = 24 }
  else if (n) { const h = Math.max(1, val.split('\n').length, Math.ceil(measure(val, F.node) / (n.w * 0.72))) * 18 + 8; r = { x: n.x + n.w * 0.12, y: n.y + n.h / 2 - h / 2, w: n.w * 0.76, h }; font = UI; fs = 14; align = 'center' }
  else { const q = routes(p).get(e!.id)!.label; r = { x: q.x - 60, y: q.y - 13, w: 120, h: 26 }; font = UI; fs = 12; align = 'center'; lh = 26 }
  const multi = !col && n && n.kind !== 'table' && n.kind !== 'frame'
  const commit = (next?: 'row') => {
    if (done.current) return
    done.current = true
    const text = ref.current!.value.trim(), node = ed.id
    if (col) {
      const at = n!.columns!.indexOf(col), nid = uid()
      if (!text) return edit(p => patchNode(p, node, n => ({ ...n, columns: n.columns!.filter(c => c.id !== col.id || c.name !== '') })), '', { edit: null })
      const parsed = parseColumn(text, col), more = next === 'row'
      const same = columnLine(parsed) === init
      if (same && !more) return set({ edit: null })
      edit(p => patchNode(p, node, n => { const cs = n.columns!.map(c => (c.id === col.id ? parsed : c)); if (more) cs.splice(at + 1, 0, { id: nid, name: '', type: '' }); return { ...n, columns: cs } }), '', { edit: more ? { id: node, part: { col: nid } } : null })
    } else if (n) edit(p => (text === n.text || (!text && n.kind === 'table') ? p : patchNode(p, node, { text })), '', { edit: null })
    else edit(p => (text === (e!.label ?? '') ? p : patchEdge(p, node, { label: text || undefined })), '', { edit: null })
  }
  const cancel = () => { done.current = true; if (col && !col.name) edit(p => patchNode(p, ed.id, n => ({ ...n, columns: n.columns!.filter(c => c.id !== col.id) })), '', { edit: null }); else set({ edit: null }) }
  return <>
    <textarea ref={ref} className={'inline' + (n?.kind === 'table' && !col ? ' onhead' : '')} spellCheck={false} aria-label={col ? 'Coluna' : 'Texto'} placeholder={col ? 'nome tipo nn uq' : ''}
      style={{ left: (r.x - v.x) * v.z, top: (r.y - v.y) * v.z, width: r.w * v.z, height: r.h * v.z, fontFamily: font, fontSize: fs * v.z, lineHeight: lh * v.z + 'px', textAlign: align, fontWeight: col ? 450 : 600 }}
      onChange={e => setVal(e.target.value)} onBlur={() => commit()}
      onKeyDown={k => { k.stopPropagation(); if (k.key === 'Escape') cancel(); else if (k.key === 'Enter' && !(multi && k.shiftKey)) { k.preventDefault(); if (n?.kind === 'table' && !col) { commit(); const c = page().nodes.find(x => x.id === n.id)!; if (c.columns!.length === 1) addColumn(n.id) } else commit(col ? 'row' : undefined) } else if (k.key === 'Tab') { k.preventDefault(); commit() } }} />
    {col && <div className="inline-tip" style={{ left: (n!.x - v.x) * v.z, top: (r.y + ROW_H - v.y) * v.z + 6 }}>{val.trim() ? <><b>{parseColumn(val, col).name}</b> {parseColumn(val, col).type}</> : 'Ex.: email varchar(160) nn uq'}<span>Enter cria a próxima</span></div>}
  </>
}
const QUICK: Kind[] = ['process', 'decision', 'io', 'db', 'sub', 'end']
function Quick() {
  const q = useS(s => s.quick)
  if (!q) return null
  const pick = (k: Kind) => {
    const n = fit(makeNode(k, 0, 0)), sd = q.from.side ?? 'b', d = DIR[sd], src = page().nodes.find(n => n.id === q.from.node)!
    const a = anchor(src, q.from, sd), far = Math.abs((q.wx - a.x) * d.x + (q.wy - a.y) * d.y) > 45
    const c = far ? { x: q.wx, y: q.wy } : { x: a.x + d.x * (96 + n.w / 2), y: a.y + d.y * (66 + n.h / 2) }
    if (d.x === 0 && Math.abs(c.x - a.x) < 40) c.x = a.x
    if (d.y === 0 && Math.abs(c.y - a.y) < 40) c.y = a.y
    n.x = Math.round(c.x - n.w / 2); n.y = Math.round(c.y - n.h / 2)
    edit(p => addFlow({ ...p, nodes: [...p.nodes, n] }, q.from, { node: n.id }).page, '', { quick: null, sel: new Set([n.id]), edit: { id: n.id, part: 'text' } })
  }
  return <div className="quick" role="menu" style={{ left: Math.max(8, Math.min(q.x - 90, board.w - 196)), top: Math.max(8, Math.min(q.y, board.h - 230)) }}>
    {QUICK.map((k, i) => <button key={k} role="menuitem" autoFocus={!i} onClick={() => pick(k)}><Icon n={k} />{KIND_LABEL[k]}</button>)}
  </div>
}
/** Pergunta ao usuário quando a simulação depende de uma decisão ou valor. */
function Ask() {
  const waiting = useS(s => s.waiting), tl = useS(s => s.tl), v = useS(s => s.view), p = usePage()
  const [val, setVal] = useState('')
  const pd = tl?.run.pending
  useEffect(() => setVal(''), [tl])
  if (!waiting || !pd) return null
  const n = p.nodes.find(n => n.id === pd.node)
  if (!n) return null
  const x = Math.max(12, Math.min((n.x + n.w / 2 - v.x) * v.z - 130, board.w - 272)), y = Math.max(12, Math.min((n.y + n.h - v.y) * v.z + 14, board.h - 150))
  return <div className="ask" style={{ left: x, top: y }} role="dialog" aria-label="Escolha do próximo passo">
    {pd.kind === 'choice' ? <><p>Qual caminho seguir?</p><div className="row wrap">{pd.options.map((o, i) => <button key={o.id} className="btn mark" autoFocus={!i} onClick={() => answer({ edge: o.id })}>{o.label || p.nodes.find(n => n.id === o.to.node)?.text}</button>)}</div></>
      : <form onSubmit={e => { e.preventDefault(); if (val.trim()) answer({ value: val }) }}><label htmlFor="askv">Valor de <code>{pd.name}</code></label><div className="row"><input id="askv" autoFocus value={val} onChange={e => setVal(e.target.value)} placeholder="Ex.: 100, sim, texto" /><button className="btn mark" disabled={!val.trim()}>Continuar</button></div></form>}
  </div>
}
