/** Subconjunto da API do Canvas usado pelo desenho. A tela usa o contexto real; PDF e SVG usam a versão vetorial. */
export type Ctx = Pick<CanvasRenderingContext2D,
  'save' | 'restore' | 'translate' | 'scale' | 'beginPath' | 'closePath' | 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'bezierCurveTo' | 'fill' | 'stroke' | 'fillText' | 'setLineDash' | 'fillRect'> & {
  globalAlpha: number; fillStyle: any; strokeStyle: any; lineWidth: number; lineCap: CanvasLineCap; lineJoin: CanvasLineJoin; font: string; textAlign: CanvasTextAlign }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
const r = (n: number) => Math.round(n * 100) / 100
interface St { a: number; f: string; s: string; w: number; cap: string; join: string; font: string; al: string; dash: number[]; m: [number, number, number, number] }

export class SvgCtx {
  out: string[] = []
  private st: St = { a: 1, f: '#000', s: '#000', w: 1, cap: 'butt', join: 'miter', font: '400 12px sans-serif', al: 'left', dash: [], m: [1, 1, 0, 0] }
  private stack: St[] = []
  private d = ''
  get globalAlpha() { return this.st.a } set globalAlpha(v) { this.st.a = v }
  get fillStyle(): any { return this.st.f } set fillStyle(v) { this.st.f = v }
  get strokeStyle(): any { return this.st.s } set strokeStyle(v) { this.st.s = v }
  get lineWidth() { return this.st.w } set lineWidth(v) { this.st.w = v }
  get lineCap() { return this.st.cap as CanvasLineCap } set lineCap(v) { this.st.cap = v }
  get lineJoin() { return this.st.join as CanvasLineJoin } set lineJoin(v) { this.st.join = v }
  get font() { return this.st.font } set font(v) { this.st.font = v }
  get textAlign() { return this.st.al as CanvasTextAlign } set textAlign(v) { this.st.al = v }
  save() { this.stack.push({ ...this.st }) }
  restore() { const s = this.stack.pop(); if (s) this.st = s }
  translate(x: number, y: number) { const [a, b, c, d] = this.st.m; this.st.m = [a, b, c + x * a, d + y * b] }
  scale(x: number, y: number) { const [a, b, c, d] = this.st.m; this.st.m = [a * x, b * y, c, d] }
  setLineDash(d: Iterable<number>) { this.st.dash = [...d] }
  beginPath() { this.d = '' }
  closePath() { this.d += 'Z' }
  moveTo(x: number, y: number) { this.d += `M${this.p(x, y)}` }
  lineTo(x: number, y: number) { this.d += `L${this.p(x, y)}` }
  quadraticCurveTo(a: number, b: number, x: number, y: number) { this.d += `Q${this.p(a, b)} ${this.p(x, y)}` }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { this.d += `C${this.p(a, b)} ${this.p(c, d)} ${this.p(x, y)}` }
  private p(x: number, y: number) { const [a, b, c, d] = this.st.m; return `${r(x * a + c)} ${r(y * b + d)}` }
  private op() { return this.st.a < 1 ? ` opacity="${r(this.st.a)}"` : '' }
  fill() { if (this.st.a > 0) this.out.push(`<path d="${this.d}" fill="${this.st.f}"${this.op()}/>`) }
  stroke() {
    if (this.st.a <= 0) return
    const k = this.st.m[0]
    this.out.push(`<path d="${this.d}" fill="none" stroke="${this.st.s}" stroke-width="${r(this.st.w * k)}" stroke-linecap="${this.st.cap}" stroke-linejoin="${this.st.join}"${this.st.dash.length ? ` stroke-dasharray="${this.st.dash.map(x => r(x * k)).join(' ')}"` : ''}${this.op()}/>`)
  }
  fillRect(x: number, y: number, w: number, h: number) { this.beginPath(); this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); this.fill() }
  fillText(s: string, x: number, y: number) {
    if (!s || this.st.a <= 0) return
    const [a, b, c, d] = this.st.m, m = this.st.font.match(/^(\d+) ([\d.]+)px (.+)$/)!
    const an = this.st.al === 'center' ? ' text-anchor="middle"' : this.st.al === 'right' ? ' text-anchor="end"' : ''
    this.out.push(`<text x="${r(x * a + c)}" y="${r(y * b + d)}" font-family="${m[3].replace(/"/g, "'")}" font-size="${r(Number(m[2]) * a)}" font-weight="${m[1]}" fill="${this.st.f}"${an}${this.op()} xml:space="preserve">${esc(s)}</text>`)
  }
  svg(w: number, h: number, style = '') { return `<svg xmlns="http://www.w3.org/2000/svg" width="${r(w)}" height="${r(h)}" viewBox="0 0 ${r(w)} ${r(h)}">${style ? `<style>${style}</style>` : ''}${this.out.join('')}</svg>` }
}
