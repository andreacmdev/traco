/** Linguagem pequena e segura para condições e ações. Nunca executa JavaScript. */
export type Val = number | string | boolean | null
export type Vars = Record<string, Val>
export class ExprError extends Error {}
export class UndefinedVar extends Error { constructor(public name: string) { super(`A variável "${name}" ainda não tem valor.`) } }

interface Tok { t: 'num' | 'str' | 'id' | 'op' | 'end'; v: string; at: number; end: number }
type Ast =
  | { k: 'lit'; v: Val } | { k: 'var'; n: string } | { k: 'un'; o: string; a: Ast }
  | { k: 'bin'; o: string; a: Ast; b: Ast } | { k: 'call'; f: string; args: Ast[] }

const WORD: Record<string, string> = { e: '&&', and: '&&', ou: '||', or: '||', não: '!', nao: '!', not: '!' }
const LIT: Record<string, Val> = { true: true, false: false, verdadeiro: true, falso: false, sim: true, nulo: null, null: null, vazio: '' }
const OPS = ['===', '!==', '==', '!=', '<>', '<=', '>=', '&&', '||', '<', '>', '=', '!', '+', '-', '*', '/', '%', '(', ')', ',']

const num = (v: Val, o: string) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  if (typeof n !== 'number' || Number.isNaN(n)) throw new ExprError(`"${show(v)}" não é um número para usar com "${o}".`)
  return n
}
const FN: Record<string, (a: Val[]) => Val> = {
  arredonda: a => { const p = 10 ** Number(a[1] ?? 0); return Math.round(num(a[0], 'arredonda') * p) / p },
  tamanho: a => String(a[0] ?? '').length,
  maiusculo: a => String(a[0] ?? '').toUpperCase(),
  minusculo: a => String(a[0] ?? '').toLowerCase(),
  contem: a => String(a[0] ?? '').toLowerCase().includes(String(a[1] ?? '').toLowerCase()),
  minimo: a => Math.min(...a.map(x => num(x, 'minimo'))),
  maximo: a => Math.max(...a.map(x => num(x, 'maximo'))),
  absoluto: a => Math.abs(num(a[0], 'absoluto')),
}
export const FUNCTIONS = Object.keys(FN)

function lex(s: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < s.length) {
    if (/\s/.test(s[i])) { i++; continue }
    const at = i
    const rest = s.slice(i)
    let m: RegExpMatchArray | null
    if ((m = rest.match(/^\d+(\.\d+)?/))) { i += m[0].length; out.push({ t: 'num', v: m[0], at, end: i }) }
    else if (s[i] === '"' || s[i] === "'") {
      const j = s.indexOf(s[i], i + 1)
      if (j < 0) throw new ExprError('Falta fechar as aspas do texto.')
      out.push({ t: 'str', v: s.slice(i + 1, j), at, end: j + 1 }); i = j + 1
    } else if ((m = rest.match(/^[\p{L}_][\p{L}\p{N}_.]*/u))) {
      i += m[0].length
      const w = WORD[m[0].toLowerCase()]
      out.push(w ? { t: 'op', v: w, at, end: i } : { t: 'id', v: m[0], at, end: i })
    } else {
      const op = OPS.find(o => rest.startsWith(o))
      if (!op) throw new ExprError(`O símbolo "${s[i]}" não é reconhecido.`)
      i += op.length
      out.push({ t: 'op', v: op === '===' || op === '=' ? '==' : op === '!==' || op === '<>' ? '!=' : op, at, end: i })
    }
  }
  out.push({ t: 'end', v: '', at: s.length, end: s.length })
  return out
}
const PREC: Record<string, number> = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 }

export function parse(src: string): Ast {
  const ts = lex(src)
  let i = 0
  const eat = (v: string) => { if (ts[i].v !== v || ts[i].t !== 'op') throw new ExprError(`Falta "${v}" na expressão.`); i++ }
  const unary = (): Ast => {
    const t = ts[i++]
    if (t.t === 'op' && (t.v === '!' || t.v === '-')) return t.v === '!' ? { k: 'un', o: '!', a: bin(3) } : { k: 'un', o: '-', a: unary() }
    if (t.t === 'num') return { k: 'lit', v: Number(t.v) }
    if (t.t === 'str') return { k: 'lit', v: t.v }
    if (t.t === 'op' && t.v === '(') { const a = bin(1); eat(')'); return a }
    if (t.t === 'id') {
      if (ts[i].t === 'op' && ts[i].v === '(') {
        const f = t.v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        if (!Object.hasOwn(FN, f)) throw new ExprError(`A função "${t.v}" não existe. Use: ${FUNCTIONS.join(', ')}.`)
        i++
        const args: Ast[] = []
        while (!(ts[i].t === 'op' && ts[i].v === ')')) { args.push(bin(1)); if (ts[i].v === ',') i++; else break }
        eat(')')
        return { k: 'call', f, args }
      }
      const l = t.v.toLowerCase()
      return Object.hasOwn(LIT, l) ? { k: 'lit', v: LIT[l] } : { k: 'var', n: t.v }
    }
    throw new ExprError(t.t === 'end' ? 'A expressão está incompleta.' : `"${t.v}" está fora do lugar.`)
  }
  const bin = (min: number): Ast => {
    let a = unary()
    while (ts[i].t === 'op' && PREC[ts[i].v] >= min) { const o = ts[i++].v; a = { k: 'bin', o, a, b: bin(PREC[o] + 1) } }
    return a
  }
  const a = bin(1)
  if (ts[i].t !== 'end') throw new ExprError(`"${ts[i].v}" está fora do lugar.`)
  return a
}
const truthy = (v: Val) => !(v === false || v === null || v === 0 || v === '')
const loose = (a: Val, b: Val): boolean => {
  if (typeof a === 'string' && typeof b === 'string') return a.trim().toLowerCase() === b.trim().toLowerCase()
  if (typeof a === 'number' && typeof b === 'string') return b.trim() !== '' && a === Number(b)
  if (typeof a === 'string' && typeof b === 'number') return loose(b, a)
  return a === b
}
function run(a: Ast, v: Vars): Val {
  switch (a.k) {
    case 'lit': return a.v
    case 'var': if (!Object.hasOwn(v, a.n)) throw new UndefinedVar(a.n); return v[a.n]
    case 'un': { const x = run(a.a, v); return a.o === '!' ? !truthy(x) : -num(x, '-') }
    case 'call': return FN[a.f](a.args.map(x => run(x, v)))
    case 'bin': {
      if (a.o === '&&') return truthy(run(a.a, v)) && truthy(run(a.b, v))
      if (a.o === '||') return truthy(run(a.a, v)) || truthy(run(a.b, v))
      const x = run(a.a, v), y = run(a.b, v)
      switch (a.o) {
        case '==': return loose(x, y)
        case '!=': return !loose(x, y)
        case '+': return typeof x === 'number' && typeof y === 'number' ? fix(x + y) : show(x) + show(y)
        case '-': return fix(num(x, '-') - num(y, '-'))
        case '*': return fix(num(x, '*') * num(y, '*'))
        case '/': { const d = num(y, '/'); if (d === 0) throw new ExprError('Divisão por zero.'); return fix(num(x, '/') / d) }
        case '%': { const d = num(y, '%'); if (d === 0) throw new ExprError('Divisão por zero.'); return num(x, '%') % d }
      }
      if (typeof x === 'string' && typeof y === 'string' && (Number.isNaN(Number(x)) || Number.isNaN(Number(y)))) {
        const c = x.localeCompare(y, 'pt-BR'); return a.o === '<' ? c < 0 : a.o === '>' ? c > 0 : a.o === '<=' ? c <= 0 : c >= 0
      }
      const p = num(x, a.o), q = num(y, a.o)
      return a.o === '<' ? p < q : a.o === '>' ? p > q : a.o === '<=' ? p <= q : p >= q
    }
  }
}
const fix = (n: number) => Number(n.toPrecision(14))
export const show = (v: Val): string => (v === null ? 'nulo' : v === true ? 'verdadeiro' : v === false ? 'falso' : typeof v === 'number' ? String(v).replace('.', ',') : v)
export const evaluate = (src: string, v: Vars) => run(parse(src), v)

/** Troca os nomes pelos valores atuais: "saldo >= total" vira "500 >= 200". */
export function explain(src: string, v: Vars): string {
  const ts = lex(src)
  let out = '', at = 0
  ts.forEach((t, i) => {
    if (t.t !== 'id' || !Object.hasOwn(v, t.v) || ts[i + 1]?.v === '(') return
    const x = v[t.v]
    out += src.slice(at, t.at) + (typeof x === 'string' ? `"${x}"` : show(x)); at = t.end
  })
  return out + src.slice(at)
}
export function identifiers(src: string): string[] {
  const out = new Set<string>()
  const walk = (a: Ast) => { if (a.k === 'var') out.add(a.n); else if (a.k === 'un') walk(a.a); else if (a.k === 'bin') { walk(a.a); walk(a.b) } else if (a.k === 'call') a.args.forEach(walk) }
  walk(parse(src))
  return [...out]
}

export interface Assign { name: string; expr: string }
/** Uma ação por linha: "saldo = saldo - total" ou "tentativas += 1". */
export function parseActions(src: string): Assign[] {
  const lines: string[] = []
  let cur = '', q = ''
  for (const ch of src) {
    if (q) { cur += ch; if (ch === q) q = '' }
    else if (ch === '"' || ch === "'") { q = ch; cur += ch }
    else if (ch === '\n' || ch === ';') { lines.push(cur); cur = '' }
    else cur += ch
  }
  lines.push(cur)
  return lines.map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^([\p{L}_][\p{L}\p{N}_.]*)\s*(\+|-|\*|\/)?=(?!=)\s*(.+)$/u)
    if (!m) throw new ExprError(`A ação "${l}" precisa ter o formato nome = valor.`)
    if (Object.hasOwn(WORD, m[1].toLowerCase()) || Object.hasOwn(LIT, m[1].toLowerCase())) throw new ExprError(`"${m[1]}" é uma palavra reservada. Escolha outro nome.`)
    const expr = m[2] ? `${m[1]} ${m[2]} (${m[3]})` : m[3]
    parse(expr)
    return { name: m[1], expr }
  })
}
/** Valor digitado pelo usuário: número, sim/não ou texto (aspas opcionais). */
export function literal(s: string): Val {
  const t = s.trim()
  if (/^-?\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'))
  const l = t.toLowerCase()
  if (l === 'sim' || l === 'verdadeiro' || l === 'true') return true
  if (l === 'não' || l === 'nao' || l === 'falso' || l === 'false') return false
  if (l === 'nulo' || l === 'null') return null
  return t.replace(/^(["'])(.*)\1$/, '$2')
}
