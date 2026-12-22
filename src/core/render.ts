import { HEAD_H, ROW_H, type Card, type ColorKey, type Edge, type Node, type Page, type Pt, type Rect, type Side, bounds } from './model'
import { DIR, routes, slice, type Route } from './route'
import { ellipsis, F, flowText, measure, wrap } from './text'
import type { Ctx } from './svgctx'
import type { BuildFrame, SimFrame } from './sim'

interface Tone { fill: string; stroke: string; head: string }
export interface Theme { name: 'claro' | 'escuro'; board: string; dot: string; surface: string; ink: string; muted: string; line: string; rule: string; marker: string; onMarker: string; sel: string; tones: Record<ColorKey, Tone> }
const T = (fill: string, stroke: string, head = stroke): Tone => ({ fill, stroke, head })
export const THEMES: Record<'claro' | 'escuro', Theme> = {
  claro: {
    name: 'claro', board: '#EDF1F0', dot: '#C6D2D0', surface: '#FFFFFF', ink: '#12303A', muted: '#5C727A', line: '#47626B', rule: '#DDE5E4', marker: '#FFE03D', onMarker: '#12303A', sel: '#2456E6',
    tones: { tinta: T('#E1EAEB', '#12303A', '#17404D'), azul: T('#DEE9FF', '#2C5BD4'), verde: T('#D3F0DF', '#17794C'), ambar: T('#FFEEC4', '#8F5D00'), vermelho: T('#FFE1DD', '#B93326'), violeta: T('#EBE1FF', '#6B3FC4'), rosa: T('#FFDFEF', '#B32C74'), cinza: T('#E6EBEC', '#5A6B71') },
  },
  escuro: {
    name: 'escuro', board: '#0D2027', dot: '#21404A', surface: '#15303A', ink: '#E8F1F0', muted: '#93ABB0', line: '#9BB4B9', rule: '#24434D', marker: '#FFD93B', onMarker: '#12303A', sel: '#86A8FF',
    tones: { tinta: T('#1D3C47', '#A9C3C8', '#2B5563'), azul: T('#1B3566', '#8FB1FF', '#2B50A8'), verde: T('#134231', '#6FD6A4', '#1B6B4A'), ambar: T('#4A3812', '#F2C25B', '#7A5A14'), vermelho: T('#52231F', '#FF9A8E', '#923229'), violeta: T('#36265F', '#BFA3FF', '#5B3BA6'), rosa: T('#4D1F38', '#FF9CCB', '#8F2C62'), cinza: T('#263E46', '#A3B5BA', '#40585F') },
  },
}

export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number | [number, number, number, number]) {
  const [a, b, d, e] = typeof r === 'number' ? [r, r, r, r] : r
  c.beginPath(); c.moveTo(x + a, y); c.lineTo(x + w - b, y); c.quadraticCurveTo(x + w, y, x + w, y + b); c.lineTo(x + w, y + h - d); c.quadraticCurveTo(x + w, y + h, x + w - d, y + h)
  c.lineTo(x + e, y + h); c.quadraticCurveTo(x, y + h, x, y + h - e); c.lineTo(x, y + a); c.quadraticCurveTo(x, y, x + a, y); c.closePath()
}
export function circle(c: Ctx, x: number, y: number, r: number) {
  const k = r * 0.5523
  c.beginPath(); c.moveTo(x + r, y); c.bezierCurveTo(x + r, y + k, x + k, y + r, x, y + r); c.bezierCurveTo(x - k, y + r, x - r, y + k, x - r, y); c.bezierCurveTo(x - r, y - k, x - k, y - r, x, y - r); c.bezierCurveTo(x + k, y - r, x + r, y - k, x + r, y); c.closePath()
}
export function shapePath(c: Ctx, n: Node, g = 0) {
  const x = n.x - g, y = n.y - g, w = n.w + g * 2, h = n.h + g * 2
  switch (n.kind) {
    case 'start': case 'end': return rr(c, x, y, w, h, h / 2)
    case 'decision': {
      const cx = x + w / 2, cy = y + h / 2, k = 0.06
      c.beginPath(); c.moveTo(cx - w * k, y + h * k); c.quadraticCurveTo(cx, y, cx + w * k, y + h * k); c.lineTo(x + w - w * k, cy - h * k); c.quadraticCurveTo(x + w, cy, x + w - w * k, cy + h * k)
      c.lineTo(cx + w * k, y + h - h * k); c.quadraticCurveTo(cx, y + h, cx - w * k, y + h - h * k); c.lineTo(x + w * k, cy + h * k); c.quadraticCurveTo(x, cy, x + w * k, cy - h * k); c.closePath(); return
    }
    case 'io': c.beginPath(); c.moveTo(x + 16, y); c.lineTo(x + w, y); c.lineTo(x + w - 16, y + h); c.lineTo(x, y + h); c.closePath(); return
    case 'db': { const e = 11; c.beginPath(); c.moveTo(x, y + e); c.bezierCurveTo(x, y - e * 0.35, x + w, y - e * 0.35, x + w, y + e); c.lineTo(x + w, y + h - e); c.bezierCurveTo(x + w, y + h + e * 0.35, x, y + h + e * 0.35, x, y + h - e); c.closePath(); return }
    case 'doc': c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - 10); c.bezierCurveTo(x + w * 0.72, y + h - 26, x + w * 0.4, y + h + 12, x, y + h - 6); c.closePath(); return
    case 'wait': rr(c, x, y, w, h, [h / 2, 6, 6, h / 2]); return
    case 'table': return rr(c, x, y, w, h, 7)
    case 'note': c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - 18); c.lineTo(x + w - 18, y + h); c.lineTo(x, y + h); c.closePath(); return
    case 'frame': return rr(c, x, y, w, h, 12)
    case 'text': return rr(c, x, y, w, h, 4)
    default: return rr(c, x, y, w, h, 7)
  }
}
export function drawNode(c: Ctx, n: Node, th: Theme, skipText = false) {
  const t = th.tones[n.color ?? 'tinta'] ?? th.tones.tinta
  if (n.kind === 'frame') {
    c.save(); c.globalAlpha *= 0.42; c.fillStyle = t.fill; shapePath(c, n); c.fill(); c.restore()
    c.strokeStyle = t.stroke; c.lineWidth = 1.25; c.setLineDash([6, 5]); shapePath(c, n); c.stroke(); c.setLineDash([])
    if (!skipText) { c.fillStyle = t.stroke; c.font = F.frame; c.textAlign = 'left'; c.fillText(ellipsis(n.text, F.frame, n.w - 28), n.x + 14, n.y + 24) }
    return
  }
  if (n.kind === 'text') {
    if (skipText) return
    c.fillStyle = n.color === 'tinta' || !n.color ? th.ink : t.stroke; c.font = F.text; c.textAlign = 'left'
    n.text.split('\n').forEach((l, i) => c.fillText(l, n.x + 4, n.y + 21 + i * 24)); return
  }
  if (n.kind === 'note') {
    c.fillStyle = t.fill; shapePath(c, n); c.fill()
    c.save(); c.globalAlpha *= 0.35; c.fillStyle = t.stroke; c.beginPath(); c.moveTo(n.x + n.w, n.y + n.h - 18); c.lineTo(n.x + n.w - 18, n.y + n.h - 18); c.lineTo(n.x + n.w - 18, n.y + n.h); c.closePath(); c.fill(); c.restore()
    if (!skipText) { c.fillStyle = th.ink; c.font = F.note; c.textAlign = 'left'; wrap(n.text, F.note, n.w - 28).forEach((l, i) => c.fillText(l, n.x + 14, n.y + 25 + i * 19)) }
    return
  }
  if (n.kind === 'table') {
    c.fillStyle = th.surface; shapePath(c, n); c.fill()
    c.fillStyle = t.head; rr(c, n.x, n.y, n.w, HEAD_H, [7, 7, 0, 0]); c.fill()
    c.fillStyle = '#FFFFFF'; c.font = F.head; c.textAlign = 'left'
    if (!skipText) c.fillText(ellipsis(n.text, F.head, n.w - 24), n.x + 13, n.y + 23)
    n.columns!.forEach((k, i) => {
      const y = n.y + HEAD_H + i * ROW_H
      if (i) { c.strokeStyle = th.rule; c.lineWidth = 1; c.beginPath(); c.moveTo(n.x + 1, y); c.lineTo(n.x + n.w - 1, y); c.stroke() }
      c.textAlign = 'left'; c.font = F.tag
      if (k.pk) { c.fillStyle = th.marker; rr(c, n.x + 9, y + 6, 22, 14, 3); c.fill(); c.fillStyle = th.onMarker; c.fillText('PK', n.x + 14, y + 16.5) }
      else if (k.fk) { c.fillStyle = t.fill; rr(c, n.x + 9, y + 6, 22, 14, 3); c.fill(); c.fillStyle = t.stroke; c.fillText('FK', n.x + 14, y + 16.5) }
      const tp = k.type + (k.nn || k.pk ? '' : '?'), tw = Math.min(measure(tp, F.col), n.w * 0.5), font = k.pk ? F.colb : F.col
      c.fillStyle = th.ink; c.font = font; c.fillText(ellipsis(k.name, font, n.w - 44 - tw - 20 - (k.uq ? 20 : 0)), n.x + 40, y + 17.5)
      c.fillStyle = th.muted; c.font = F.col; c.textAlign = 'right'; c.fillText(ellipsis(tp, F.col, tw + 1), n.x + n.w - 12, y + 17.5)
      if (k.uq && !k.pk) { c.font = F.tag; c.fillText('UQ', n.x + n.w - 18 - tw, y + 16.5) }
    })
    c.strokeStyle = t.head; c.lineWidth = 1.25; shapePath(c, n); c.stroke()
    return
  }
  c.fillStyle = t.fill; shapePath(c, n); c.fill(); c.strokeStyle = t.stroke; c.lineWidth = 1.6; c.lineJoin = 'round'; c.stroke()
  if (n.kind === 'db') { c.beginPath(); c.moveTo(n.x, n.y + 11); c.bezierCurveTo(n.x, n.y + 25, n.x + n.w, n.y + 25, n.x + n.w, n.y + 11); c.stroke() }
  if (n.kind === 'sub') { c.beginPath(); c.moveTo(n.x + 11, n.y); c.lineTo(n.x + 11, n.y + n.h); c.moveTo(n.x + n.w - 11, n.y); c.lineTo(n.x + n.w - 11, n.y + n.h); c.stroke() }
  if (skipText) return
  const f = flowText(n), cx = n.x + n.w / 2
  let y = n.y + n.h / 2 - f.h / 2 + 13.5 + (n.kind === 'db' ? 7 : n.kind === 'doc' ? -5 : 0)
  c.textAlign = 'center'; c.fillStyle = th.ink; c.font = F.node
  for (const l of f.title) { c.fillText(l, cx, y); y += 18 }
  y += 2; c.font = F.small; c.fillStyle = t.stroke
  for (const l of f.sub) { c.fillText(l, cx, y); y += 15 }
}

export function trace(c: Ctx, pts: Pt[]) { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))) }
function crow(c: Ctx, p: Pt, s: Side, k: Card, th: Theme) {
  const d = DIR[s], nx = -d.y, ny = d.x
  const P = (a: number, b: number): [number, number] => [p.x + d.x * a + nx * b, p.y + d.y * a + ny * b]
  const bar = (a: number) => { c.beginPath(); c.moveTo(...P(a, -6)); c.lineTo(...P(a, 6)); c.stroke() }
  if (k[0] === 'n') { c.beginPath(); c.moveTo(...P(12, 0)); c.lineTo(...P(0, -7)); c.moveTo(...P(12, 0)); c.lineTo(...P(0, 7)); c.stroke() } else bar(7)
  if (k === '01' || k === 'n0') { const [x, y] = P(k === 'n0' ? 16.5 : 14, 0); c.fillStyle = th.board; circle(c, x, y, 4.2); c.fill(); c.stroke() } else bar(k === 'n1' ? 16 : 12)
}
export function drawEdge(c: Ctx, e: Edge, r: Route, th: Theme, o: { color?: string; width?: number; p?: number } = {}) {
  const p = o.p ?? 1
  if (p <= 0) return
  c.strokeStyle = o.color ?? th.line; c.lineWidth = o.width ?? 1.6; c.lineJoin = 'round'; c.lineCap = 'round'
  if (e.dashed) c.setLineDash([5, 5])
  trace(c, p < 1 ? slice(r, 0, r.len * p) : r.flat); c.stroke(); c.setLineDash([])
  const a = r.flat[0], b = r.flat[r.flat.length - 1]
  if (e.kind === 'rel') { if (p > 0.1) crow(c, a, r.a, e.cf ?? '1', th); if (p >= 1) crow(c, b, r.b, e.ct ?? 'n0', th) }
  else if (!e.dashed && p >= 1) {
    const d = DIR[r.b]
    c.fillStyle = o.color ?? th.line; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x + d.x * 10 - d.y * 5, b.y + d.y * 10 + d.x * 5); c.lineTo(b.x + d.x * 10 + d.y * 5, b.y + d.y * 10 - d.x * 5); c.closePath(); c.fill()
  }
  c.lineCap = 'butt'
}
export function drawLabel(c: Ctx, text: string, at: Pt, th: Theme, on = false, ink = 1) {
  const w = measure(text, F.label) + 14
  c.fillStyle = on ? th.marker : th.board; rr(c, at.x - w / 2, at.y - 10, w, 20, 5); c.fill()
  c.globalAlpha *= ink; c.fillStyle = on ? th.onMarker : th.ink; c.font = F.label; c.textAlign = 'center'; c.fillText(text, at.x, at.y + 4)
}

export interface DrawOpts { theme: Theme; sim?: SimFrame; build?: BuildFrame; time?: number; hideText?: string; hot?: Set<string>; warn?: Set<string>; /** blocos que mudaram e blocos comentados na revisão */ mark?: Set<string>; noted?: Set<string> }
export function drawPage(c: Ctx, p: Page, o: DrawOpts) {
  const th = o.theme, rs = routes(p), s = o.sim, b = o.build
  const vis = (id: string) => !s || s.visited.has(id)
  const pop = (n: Node, f: () => void) => {
    const k = b ? (b.nodes.get(n.id) ?? 0) : 1
    if (k <= 0) return
    c.save()
    if (k < 1) { c.globalAlpha *= k; const z = 0.94 + 0.06 * k, x = n.x + n.w / 2, y = n.y + n.h / 2; c.translate(x, y); c.scale(z, z); c.translate(-x, -y) }
    f(); c.restore()
  }
  for (const n of p.nodes) if (n.kind === 'frame') pop(n, () => drawNode(c, n, th, o.hideText === n.id))
  if (o.mark && !b) for (const n of p.nodes) if (o.mark.has(n.id)) { c.save(); c.fillStyle = th.marker; if (th.name === 'escuro') c.globalAlpha = 0.6; shapePath(c, n, 5); c.fill(); c.restore() }
  // marca-texto: o caminho percorrido fica pintado por baixo das linhas
  if (s) {
    c.save(); c.strokeStyle = th.marker; c.lineWidth = 13; c.lineCap = 'round'; c.lineJoin = 'round'; if (th.name === 'escuro') c.globalAlpha = 0.6
    for (const [id, k] of s.edges) { const r = rs.get(id); if (r && k > 0.01) { trace(c, slice(r, 0, r.len * k)); c.stroke() } }
    c.restore()
    for (const n of p.nodes) if (s.visited.has(n.id)) {
      c.save(); c.fillStyle = th.marker; if (th.name === 'escuro' && s.active !== n.id) c.globalAlpha = 0.6
      shapePath(c, n, s.active === n.id ? 7 + 2.5 * Math.sin(Math.min(1, s.phase * 2) * Math.PI) : 5); c.fill(); c.restore()
    }
  }
  for (const e of p.edges) {
    const r = rs.get(e.id); if (!r) continue
    c.save()
    const opt = s?.options?.has(e.id), on = s ? s.edges.has(e.id) : true
    if (s && !on && !opt) c.globalAlpha = 0.38
    drawEdge(c, e, r, th, { p: b ? (b.edges.get(e.id) ?? 0) : 1, color: opt || o.hot?.has(e.id) ? th.sel : o.warn?.has(e.id) ? th.tones.vermelho.stroke : undefined, width: opt || o.hot?.has(e.id) ? 2.6 : undefined })
    c.restore()
  }
  for (const n of p.nodes) if (n.kind !== 'frame') pop(n, () => { if (s && !vis(n.id) && n.kind !== 'text' && n.kind !== 'note') { c.fillStyle = th.board; shapePath(c, n); c.fill(); c.globalAlpha *= 0.45 } drawNode(c, n, th, o.hideText === n.id) })
  for (const e of p.edges) {
    if (!e.label || o.hideText === e.id) continue
    const r = rs.get(e.id); if (!r) continue
    c.save()
    const on = !!s && (s.edges.get(e.id) ?? 0) > 0.4
    if (b) c.globalAlpha = Math.max(0, ((b.edges.get(e.id) ?? 0) - 0.5) * 2)
    if (c.globalAlpha > 0) drawLabel(c, e.label, r.label, th, on, s && !on && !s.options?.has(e.id) ? 0.6 : 1)
    c.restore()
  }
  if (o.noted) for (const n of p.nodes) if (o.noted.has(n.id)) {
    const x = n.x + n.w - (n.kind === 'decision' ? n.w * 0.2 : 8), y = n.y + (n.kind === 'decision' ? n.h * 0.14 : 0)
    c.save(); c.fillStyle = th.sel; rr(c, x - 12, y - 11, 24, 18, 5); c.fill(); c.beginPath(); c.moveTo(x - 5, y + 6); c.lineTo(x - 5, y + 12); c.lineTo(x + 2, y + 6); c.fill()
    c.fillStyle = th.board; for (const d of [-5, 0, 5]) { circle(c, x + d, y - 2, 1.5); c.fill() } c.restore()
  }
  if (s?.token) {
    const q = s.token
    c.save(); c.globalAlpha = 0.25; c.fillStyle = th.ink; circle(c, q.x, q.y, 13); c.fill(); c.globalAlpha = 1
    c.fillStyle = th.ink; circle(c, q.x, q.y, 8); c.fill(); c.fillStyle = th.marker; circle(c, q.x, q.y, 3.6); c.fill(); c.restore()
  }
  if (s?.result && s.active) {
    const n = p.nodes.find(n => n.id === s.active)!
    const k = Math.min(1, (s.phase - 0.3) * 6), w = measure(s.result, F.head) + 24, x = n.x + n.w * 0.84 + w * 0.2, y = n.y + n.h * 0.1 - 5 * k
    c.save(); c.globalAlpha = k; c.fillStyle = th.ink; rr(c, x - w / 2, y - 14, w, 28, 14); c.fill()
    c.fillStyle = th.board; c.font = F.head; c.textAlign = 'center'; c.fillText(s.result, x, y + 5); c.restore()
  }
}
/** Área ocupada pelo desenho, contando as linhas que passam por fora dos blocos. */
export function extent(p: Page): Rect | null {
  const rs: Rect[] = p.nodes.map(n => ({ x: n.x, y: n.y, w: n.w, h: n.h }))
  for (const r of routes(p).values()) for (const q of r.pts) rs.push({ x: q.x, y: q.y, w: 0, h: 0 })
  for (const e of p.edges) if (e.label) { const r = routes(p).get(e.id); if (r) { const w = measure(e.label, F.label) + 14; rs.push({ x: r.label.x - w / 2, y: r.label.y - 10, w, h: 20 }) } }
  return bounds(rs)
}
