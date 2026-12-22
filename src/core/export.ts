import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output } from 'mediabunny'
import sans from '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2?inline'
import mono from '@fontsource-variable/spline-sans-mono/files/spline-sans-mono-latin-wght-normal.woff2?inline'
import type { Page, Rect } from './model'
import { drawPage, extent, rr, THEMES, type DrawOpts, type Theme } from './render'
import { buildPlan, focusAt, frameAt, simulate, timeline, type Answer, type Timeline } from './sim'
import { show } from './expr'
import { ellipsis, measure, MONO, UI, wrap } from './text'
import { SvgCtx, type Ctx } from './svgctx'

const FONTS = `@font-face{font-family:'Schibsted Grotesk Variable';font-weight:400 900;src:url(${sans})}@font-face{font-family:'Spline Sans Mono Variable';font-weight:300 700;src:url(${mono})}`
export type ThemeName = 'claro' | 'escuro'

/** Desenha a página dentro de um retângulo, centralizada. */
function into(c: Ctx, p: Page, box: Rect, o: DrawOpts, max = 4) {
  const b = extent(p); if (!b) return
  const z = Math.min(max, box.w / (b.w + 16), box.h / (b.h + 60))
  c.save(); c.translate(box.x + box.w / 2, box.y + box.h / 2); c.scale(z, z); c.translate(-(b.x + b.w / 2), -(b.y + b.h / 2)); drawPage(c, p, o); c.restore()
}
export async function toPng(p: Page, th: ThemeName, scale: number, clear: boolean): Promise<Uint8Array> {
  const b = extent(p)!, pad = 40, theme = THEMES[th]
  const k = Math.min(scale, 16000 / (b.w + pad * 2), 16000 / (b.h + pad * 2))
  const cv = new OffscreenCanvas(Math.ceil((b.w + pad * 2) * k), Math.ceil((b.h + pad * 2) * k)), c = cv.getContext('2d')! as unknown as Ctx
  if (!clear) { c.fillStyle = theme.board; c.fillRect(0, 0, cv.width, cv.height) }
  c.scale(k, k); c.translate(pad - b.x, pad - b.y); drawPage(c, p, { theme })
  return new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer())
}
export function toSvg(p: Page, th: ThemeName): string {
  const b = extent(p)!, pad = 40, c = new SvgCtx(), theme = THEMES[th]
  c.fillStyle = theme.board; c.fillRect(0, 0, b.w + pad * 2, b.h + pad * 2)
  c.translate(pad - b.x, pad - b.y); drawPage(c as unknown as Ctx, p, { theme })
  return c.svg(b.w + pad * 2, b.h + pad * 2, FONTS)
}

// ---------- PDF vetorial ----------
export type Paper = 'ajustado' | 'A4' | 'A3'
export interface PdfOpts { pages: Page[]; docName: string; paper: Paper; landscape: boolean; theme: ThemeName; steps: { page: Page; tl: Timeline; name: string } | null }
const IN = 96
export function toPdfHtml(o: PdfOpts): { html: string; size: { w: number; h: number }; count: number } {
  const theme = { ...THEMES[o.theme] }
  if (o.theme === 'claro') theme.board = '#FFFFFF'
  let [w, h] = o.paper === 'A3' ? [11.69 * IN, 16.54 * IN] : [8.27 * IN, 11.69 * IN]
  if (o.landscape) [w, h] = [h, w]
  if (o.paper === 'ajustado') {
    const bs = o.pages.map(p => extent(p)).filter(b => !!b)
    w = Math.min(14000, Math.max(420, ...bs.map(b => b.w + 110))); h = Math.min(14000, Math.max(320, ...bs.map(b => b.h + 170)))
  }
  const titleOf = (p: Page) => (p.name === o.docName ? p.name : `${o.docName}, ${p.name}`)
  const out: string[] = [], date = new Date().toLocaleDateString('pt-BR')
  const sheet = (title: string, right: string, body: (c: Ctx) => void) => {
    const s = new SvgCtx(), c = s as unknown as Ctx
    c.fillStyle = theme.board; c.fillRect(0, 0, w, h)
    body(c)
    c.strokeStyle = theme.rule; c.lineWidth = 1; c.beginPath(); c.moveTo(32, h - 40); c.lineTo(w - 32, h - 40); c.stroke()
    c.font = `650 11px ${UI}`; c.fillStyle = theme.ink; c.textAlign = 'left'; c.fillText(ellipsis(title, c.font, w - 220), 32, h - 22)
    c.font = `450 11px ${UI}`; c.fillStyle = theme.muted; c.textAlign = 'right'; c.fillText(right, w - 32, h - 22)
    out.push(s.svg(w, h))
  }
  if (o.steps) {
    const { page: p, tl, name } = o.steps, nodes = tl.items.filter(i => i.kind === 'node')
    nodes.forEach((it, i) => {
      const st = tl.run.steps[it.step], f = frameAt(p, tl, it.t1 - 1)
      sheet(`${titleOf(p)}${name ? `, cenário ${name}` : ''}`, `Passo ${i + 1} de ${nodes.length}`, c => {
        const hud = 118
        into(c, p, { x: 32, y: 28, w: w - 64, h: h - 84 - hud }, { theme, sim: f }, 1.6)
        drawHud(c, { x: 32, y: h - 56 - hud, w: w - 64, h: hud }, st, i, nodes.length, theme, 0.8, false)
      })
    })
  } else o.pages.forEach(p => sheet(titleOf(p), date, c => into(c, p, { x: 32, y: 32, w: w - 64, h: h - 88 }, { theme }, o.paper === 'ajustado' ? 1 : 1.5)))
  return { count: out.length, size: { w: w / IN, h: h / IN }, html: `<!doctype html><meta charset="utf-8"><title>${o.docName.replace(/[<&]/g, '')}</title><style>${FONTS}@page{size:${w / IN}in ${h / IN}in;margin:0}*{margin:0}svg{display:block;break-after:page;break-inside:avoid}svg:last-child{break-after:auto}</style>${out.join('')}` }
}

/** Legenda da simulação: passo atual, conta feita e variáveis. */
function drawHud(c: Ctx, b: Rect, st: { title: string; detail: string; result?: string; vars: Record<string, any>; changed: string[] }, i: number, n: number, th: Theme, k: number, bar = true) {
  c.fillStyle = th.surface; rr(c, b.x, b.y, b.w, b.h, bar ? 0 : 8); c.fill()
  if (bar) { c.fillStyle = th.rule; c.fillRect(b.x, b.y, b.w, 5 * k); c.fillStyle = th.marker; c.fillRect(b.x, b.y, (b.w * (i + 1)) / n, 5 * k) }
  const x = b.x + 26 * k, tf = `650 ${22 * k}px ${UI}`, df = `450 ${15 * k}px ${MONO}`
  c.textAlign = 'left'; c.fillStyle = th.ink; c.font = tf; c.fillText(ellipsis(st.title.replace(/\n/g, ' '), tf, b.w * 0.5), x, b.y + 40 * k)
  c.font = df; c.fillStyle = th.muted
  st.detail.split('\n').flatMap(l => wrap(l, df, b.w * 0.5)).slice(0, 3).forEach((l, j) => c.fillText(l, x, b.y + (66 + j * 21) * k))
  const vs = Object.entries(st.vars), nf = `450 ${13 * k}px ${MONO}`, vf = `650 ${19 * k}px ${UI}`
  let rx = b.x + b.w - 26 * k
  for (const [name, v] of [...vs].reverse()) {
    const t = ellipsis(show(v), vf, 150 * k), w = Math.max(measure(name, nf), measure(t, vf)) + 22 * k
    if (rx - w < b.x + b.w * 0.54) break
    rx -= w
    if (st.changed.includes(name)) { c.fillStyle = th.marker; if (th.name === 'escuro') { c.save(); c.globalAlpha = 0.9 } rr(c, rx, b.y + 22 * k, w, 62 * k, 7 * k); c.fill(); if (th.name === 'escuro') c.restore() }
    const on = st.changed.includes(name)
    c.font = nf; c.fillStyle = on ? th.onMarker : th.muted; c.fillText(name, rx + 11 * k, b.y + 45 * k)
    c.font = vf; c.fillStyle = on ? th.onMarker : th.ink; c.fillText(t, rx + 11 * k, b.y + 70 * k)
    rx -= 8 * k
  }
}

// ---------- animação ----------
export interface MovieOpts { page: Page; docName: string; kind: 'sim' | 'build'; scenarios: { name: string; vars: Record<string, string>; answers: Answer[] }[]; theme: ThemeName; follow: boolean; hud: boolean; speed: number; w: number; h: number }
export interface Movie { w: number; h: number; duration: number; draw(c: Ctx, ms: number): void; stuck: string[] }
export function movie(o: MovieOpts): Movie {
  const { page: p, w, h } = o, theme = THEMES[o.theme], k = h / 720, TAIL = 1400
  const bg = (c: Ctx) => { c.fillStyle = theme.board; c.fillRect(0, 0, w, h) }
  if (o.kind === 'build') {
    const plan = buildPlan(p)
    return { w, h, stuck: [], duration: (plan.total + TAIL) / o.speed, draw: (c, ms) => { bg(c); into(c, p, { x: 40 * k, y: 30 * k, w: w - 80 * k, h: h - 60 * k }, { theme, build: plan.at(ms * o.speed) }, 2 * k) } }
  }
  const parts = o.scenarios.map(s => { const run = simulate(p, s.vars, s.answers); return { s, run, tl: timeline(p, run) } }).filter(x => x.tl.items.length)
  let at = 0
  const segs = parts.map(x => { const t0 = at; at += x.tl.total + TAIL; return { ...x, t0 } })
  const hud = o.hud ? 132 * k : 0, b = extent(p)!, full = Math.min(2 * k, (w - 60 * k) / (b.w + 24), (h - hud - 40 * k) / (b.h + 76))
  return {
    w, h, duration: at / o.speed, stuck: parts.filter(x => x.run.status !== 'done').map(x => `${x.s.name}: ${x.run.status === 'waiting' ? 'o fluxo espera uma resposta em' : 'o fluxo para em'} "${x.run.steps[x.run.steps.length - 1].title}"`),
    draw(c, ms) {
      bg(c)
      const T = ms * o.speed, g = segs.findLast(s => s.t0 <= T) ?? segs[0]; if (!g) return
      const t = Math.min(g.tl.total - 1, T - g.t0), f = frameAt(p, g.tl, t); f.options = undefined
      const vh = h - hud, z = o.follow ? Math.max(full, 1.15 * k) : full
      let cx = b.x + b.w / 2, cy = b.y + b.h / 2 - (o.follow ? 0 : 8)
      if (z > full) {
        const q = focusAt(p, g.tl, t), mx = Math.max(0, (b.w + 80 - w / z) / 2), my = Math.max(0, (b.h + 100 - vh / z) / 2)
        cx = Math.max(cx - mx, Math.min(cx + mx, q.x)); cy = Math.max(cy - my, Math.min(cy + my, q.y))
      }
      c.save(); c.translate(w / 2, vh / 2); c.scale(z, z); c.translate(-cx, -cy); drawPage(c, p, { theme, sim: f }); c.restore()
      if (o.hud) {
        const st = g.run.steps[f.step]
        drawHud(c, { x: 0, y: vh, w, h: hud }, f.kind === 'node' ? st : { ...st, changed: [], detail: '', vars: g.run.steps[Math.max(0, f.step - 1)].vars, title: st.title }, f.step, g.run.steps.length, theme, k)
        if (g.s.name) { const ft = `650 ${17 * k}px ${UI}`, tw = measure(g.s.name, ft) + 26 * k; c.fillStyle = theme.ink; rr(c, 22 * k, 20 * k, tw, 34 * k, 7 * k); c.fill(); c.fillStyle = theme.board; c.font = ft; c.textAlign = 'left'; c.fillText(g.s.name, 35 * k, 43 * k) }
      }
    },
  }
}
export class Cancelled extends Error {}
type Progress = (p: number) => void
const breathe = () => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0) })

export async function toMp4(m: Movie, on: Progress, stop: () => boolean, fps = 30): Promise<Uint8Array> {
  const w = m.w & ~1, h = m.h & ~1, cv = new OffscreenCanvas(w, h), c = cv.getContext('2d', { alpha: false })! as unknown as Ctx
  // o codificador H.264 do Windows deixa resíduos em fundos lisos entre quadros-chave; por isso eles são frequentes
  const bitrate = Math.round(w * h * fps * 0.3)
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h, bitrate })
  if (!codec) throw new Error('Este computador não tem um codificador de vídeo disponível. Exporte como GIF.')
  const target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), src = new CanvasSource(cv, { codec, bitrate, keyFrameInterval: 4 / fps })
  out.addVideoTrack(src, { frameRate: fps }); await out.start()
  const n = Math.max(1, Math.round((m.duration / 1000) * fps))
  for (let i = 0; i < n; i++) {
    if (stop()) { await out.cancel(); throw new Cancelled() }
    m.draw(c, (i * 1000) / fps); await src.add(i / fps, 1 / fps); on(i / n)
    if (i % 8 === 0) await breathe()
  }
  await out.finalize(); on(1)
  return new Uint8Array(target.buffer!)
}
export async function toGif(m: Movie, on: Progress, stop: () => boolean, fps = 12.5): Promise<Uint8Array> {
  const { w, h } = m, cv = new OffscreenCanvas(w, h), raw = cv.getContext('2d', { willReadFrequently: true, alpha: false })!, c = raw as unknown as Ctx
  const step = 1000 / fps, n = Math.max(1, Math.round(m.duration / step))
  // paleta única, montada a partir de amostras do vídeo inteiro
  const S = 8, px = new Uint8Array(S * Math.ceil((w * h) / 5) * 4)
  let k = 0
  for (let i = 0; i < S; i++) { m.draw(c, (m.duration * (i + 0.5)) / S); const d = raw.getImageData(0, 0, w, h).data; for (let j = i % 5; j < w * h && k < px.length; j += 5) { px.set(d.subarray(j * 4, j * 4 + 4), k); k += 4 } if (stop()) throw new Cancelled(); await breathe() }
  const pal = quantize(px.subarray(0, k), 255, { format: 'rgb565' }); while (pal.length < 256) pal.push([0, 0, 0])
  const g = GIFEncoder(), TR = 255
  let prev: Uint32Array | null = null, held: { idx: Uint8Array; delay: number; first: boolean } | null = null
  const flush = () => { if (held) g.writeFrame(held.idx, w, h, { palette: held.first ? pal : undefined, delay: held.delay, transparent: !held.first, transparentIndex: TR, dispose: 1 }) }
  for (let i = 0; i < n; i++) {
    if (stop()) throw new Cancelled()
    m.draw(c, i * step)
    const d = raw.getImageData(0, 0, w, h).data, u = new Uint32Array(d.buffer)
    let same = !!prev
    if (prev) for (let j = 0; j < u.length; j++) if (u[j] !== prev[j]) { same = false; break }
    if (same) held!.delay += step
    else {
      flush()
      const idx = applyPalette(d, pal.slice(0, 255), 'rgb565')
      if (prev) for (let j = 0; j < u.length; j++) if (u[j] === prev[j]) idx[j] = TR
      held = { idx, delay: step, first: !prev }; prev = u
    }
    on(i / n)
    if (i % 3 === 0) await breathe()
  }
  flush(); g.finish(); on(1)
  return g.bytes()
}
