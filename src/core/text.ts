import { HEAD_H, ROW_H, type Node } from './model'
export const UI = '"Schibsted Grotesk Variable", "Segoe UI", sans-serif'
export const MONO = '"Spline Sans Mono Variable", Consolas, monospace'
export const F = {
  node: `560 14px ${UI}`, small: `450 11.5px ${MONO}`, head: `650 14px ${UI}`, col: `450 12.5px ${MONO}`, colb: `600 12.5px ${MONO}`, tag: `650 9.5px ${UI}`,
  label: `600 12px ${UI}`, note: `450 13.5px ${UI}`, frame: `650 14px ${UI}`, text: `600 18px ${UI}`,
}
let mctx: CanvasRenderingContext2D | null | undefined
const memo = new Map<string, number>()
export const clearMeasure = () => memo.clear()
export function measure(s: string, font: string): number {
  const k = font + '|' + s
  let v = memo.get(k)
  if (v === undefined) {
    if (mctx === undefined) mctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
    if (mctx) { mctx.font = font; v = mctx.measureText(s).width } else v = s.length * 7
    if (memo.size > 20000) memo.clear()
    memo.set(k, v)
  }
  return v
}
export function wrap(s: string, font: string, w: number): string[] {
  const out: string[] = []
  for (const para of s.split('\n')) {
    let line = ''
    for (let word of para.split(' ')) {
      const t = line ? line + ' ' + word : word
      if (measure(t, font) <= w) { line = t; continue }
      if (line) out.push(line)
      while (measure(word, font) > w && word.length > 1) { let k = word.length - 1; while (k > 1 && measure(word.slice(0, k), font) > w) k--; out.push(word.slice(0, k)); word = word.slice(k) }
      line = word
    }
    out.push(line)
  }
  return out
}
export function ellipsis(s: string, font: string, w: number): string {
  if (measure(s, font) <= w) return s
  let k = s.length
  while (k > 0 && measure(s.slice(0, k) + '…', font) > w) k--
  return s.slice(0, k) + '…'
}
/** Linha técnica mostrada sob o nome do bloco (condição, ação, leitura). */
export function subLines(n: Node): string[] {
  const o: string[] = []
  if (n.kind === 'decision') { if (n.expr?.trim()) o.push(n.expr.trim()) }
  else if (n.kind !== 'table') {
    if (n.kind === 'io' && n.ask?.trim()) o.push(`lê ${n.ask.trim()}`)
    if (n.actions?.trim()) o.push(...n.actions.split(/[\n;]/).map(s => s.trim()).filter(Boolean))
  }
  return o
}
export const innerW = (n: Node) => (n.kind === 'decision' ? n.w * 0.66 : n.kind === 'io' ? n.w - 48 : n.kind === 'sub' ? n.w - 44 : n.w - 28)
export function flowText(n: Node) {
  const w = innerW(n), title = wrap(n.text, F.node, w), sub = subLines(n).flatMap(s => wrap(s, F.small, w))
  return { title, sub, h: title.length * 18 + (sub.length ? 4 + sub.length * 15 : 0) }
}
/** Ajusta o tamanho do bloco ao conteúdo, sem encolher o que o usuário aumentou. */
export function fit(n: Node): Node {
  if (n.kind === 'table') {
    let w = Math.max(180, measure(n.text, F.head) + 40)
    for (const c of n.columns!) w = Math.max(w, 44 + measure(c.name, F.colb) + 28 + measure(c.type + (c.nn ? '' : '?'), F.col) + (c.uq ? 22 : 0) + 12)
    return { ...n, w: Math.min(460, Math.ceil(w)), h: HEAD_H + Math.max(1, n.columns!.length) * ROW_H + 4 }
  }
  if (n.kind === 'text') {
    const ls = n.text.split('\n')
    return { ...n, w: Math.ceil(Math.max(24, ...ls.map(l => measure(l, F.text)))) + 8, h: ls.length * 24 + 6 }
  }
  if (n.kind === 'frame') return n
  if (n.kind === 'note') { const h = wrap(n.text, F.note, n.w - 28).length * 19 + 28; return h > n.h ? { ...n, h } : n }
  let m = n
  for (let i = 0; i < 12; i++) {
    const { h } = flowText(m)
    const room = m.kind === 'decision' ? m.h * 0.52 : m.kind === 'db' ? m.h - 34 : m.kind === 'doc' ? m.h - 28 : m.h - 20
    if (h <= room) break
    m = { ...m, h: m.h + (m.kind === 'decision' ? 24 : 12), w: m.kind === 'decision' ? m.w + 20 : m.w }
  }
  return m === n ? n : { ...m, x: n.x - (m.w - n.w) / 2 }
}
