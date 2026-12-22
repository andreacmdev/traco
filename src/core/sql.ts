import { uid, type Column, type Edge, type Node, type Page, syncRelations } from './model'
import { fit } from './text'
export type Dialect = 'postgres' | 'mysql' | 'sqlserver' | 'sqlite'
export const DIALECT: Record<Dialect, string> = { postgres: 'PostgreSQL', mysql: 'MySQL', sqlserver: 'SQL Server', sqlite: 'SQLite' }

const RESERVED = new Set('all and any array as asc between by case cast check column constraint create cross current_date current_user default desc distinct do else end except false fetch for foreign from full grant group having in index inner insert intersect into is join key left like limit not null offset on only or order outer primary references right row rows select session_user set some table then to true union unique update user using values view when where window with'.split(' '))
const quote = (s: string, d: Dialect) => s.split('.').map(p => (/^[a-z_][a-z0-9_]*$/.test(p) && !RESERVED.has(p) ? p : d === 'mysql' ? '`' + p.replace(/`/g, '``') + '`' : d === 'sqlserver' ? `[${p.replace(/]/g, ']]')}]` : `"${p.replace(/"/g, '""')}"`)).join('.')

function mapType(t: string, d: Dialect): string {
  const s = t.trim() || 'text', l = s.toLowerCase(), arg = l.match(/\(.*\)/)?.[0] ?? '', b = l.replace(/\s*\(.*\)/, '')
  const M: Record<string, Partial<Record<Dialect, string>>> = {
    uuid: { mysql: 'char(36)', sqlserver: 'uniqueidentifier', sqlite: 'text' }, uniqueidentifier: { postgres: 'uuid', mysql: 'char(36)', sqlite: 'text' },
    serial: { mysql: 'int auto_increment', sqlserver: 'int identity(1,1)', sqlite: 'integer' }, bigserial: { mysql: 'bigint auto_increment', sqlserver: 'bigint identity(1,1)', sqlite: 'integer' },
    text: { sqlserver: 'nvarchar(max)' }, varchar: { sqlserver: `nvarchar${arg || '(255)'}`, mysql: `varchar${arg || '(255)'}` }, nvarchar: { postgres: arg === '(max)' ? 'text' : `varchar${arg}`, mysql: arg === '(max)' ? 'text' : `varchar${arg || '(255)'}`, sqlite: 'text' },
    boolean: { mysql: 'tinyint(1)', sqlserver: 'bit', sqlite: 'integer' }, bool: { mysql: 'tinyint(1)', sqlserver: 'bit', sqlite: 'integer' }, bit: { postgres: arg ? s : 'boolean', sqlite: 'integer' },
    timestamptz: { mysql: 'datetime', sqlserver: 'datetimeoffset', sqlite: 'text' }, timestamp: { mysql: 'datetime', sqlserver: 'datetime2', sqlite: 'text' }, datetime: { postgres: 'timestamp', sqlserver: 'datetime2' }, datetime2: { postgres: 'timestamp', mysql: 'datetime' }, datetimeoffset: { postgres: 'timestamptz', mysql: 'datetime' },
    jsonb: { mysql: 'json', sqlserver: 'nvarchar(max)', sqlite: 'text' }, json: { sqlserver: 'nvarchar(max)', sqlite: 'text' }, bytea: { mysql: 'longblob', sqlserver: 'varbinary(max)', sqlite: 'blob' }, double: { postgres: 'double precision', sqlserver: 'float' }, 'double precision': { mysql: 'double', sqlserver: 'float', sqlite: 'real' },
    tinyint: { postgres: arg === '(1)' ? 'boolean' : 'smallint' }, int: { postgres: 'integer' },
  }
  return (Object.hasOwn(M, b) ? M[b][d] : undefined) ?? s
}
function mapDefault(v: string, c: Column, d: Dialect): string {
  const l = v.toLowerCase().trim(), date = /^date$/i.test(c.type.trim())
  if (/^(now\(\)|current_timestamp(\(\))?|getdate\(\)|sysdatetimeoffset\(\))$/.test(l)) return d === 'postgres' ? 'now()' : d === 'sqlserver' ? 'sysdatetimeoffset()' : d === 'mysql' && date ? '(current_date)' : 'current_timestamp'
  if (/^(gen_random_uuid\(\)|uuid_generate_v4\(\)|newid\(\)|uuid\(\))$/.test(l)) return d === 'postgres' ? 'gen_random_uuid()' : d === 'sqlserver' ? 'newid()' : d === 'mysql' ? '(uuid())' : '(lower(hex(randomblob(16))))'
  if (/^(true|false)$/.test(l) && (d === 'sqlserver' || d === 'sqlite')) return l === 'true' ? '1' : '0'
  if (d !== 'postgres') return v.replace(/::[a-z_ ]+(\(\d+\))?(\[\])?/gi, '')
  return v
}
export function toSql(p: Page, d: Dialect): string {
  const ts = p.nodes.filter(n => n.kind === 'table'), rels = p.edges.filter(e => e.kind === 'rel' && e.from.col && e.to.col)
  const by = new Map(ts.map(n => [n.id, n])), q = (s: string) => quote(s, d)
  // pais primeiro; ciclos viram ALTER TABLE
  const order: Node[] = [], done = new Set<string>()
  let rest = [...ts].sort((a, b) => a.x - b.x || a.y - b.y)
  while (rest.length) {
    const n = rest.find(n => rels.every(e => e.to.node !== n.id || e.from.node === n.id || done.has(e.from.node))) ?? rest[0]
    order.push(n); done.add(n.id); rest = rest.filter(x => x !== n)
  }
  const col = (n: string, c: string) => by.get(n)!.columns!.find(x => x.id === c)!.name
  const names = new Set<string>()
  const uniq = (s: string) => { let b = s.replace(/[^\p{L}\p{N}_]+/gu, '_').slice(0, 55), k = b, i = 2; while (names.has(k)) k = `${b}_${i++}`; names.add(k); return k }
  const fk = (e: Edge) => {
    const pairs = [{ from: e.from.col!, to: e.to.col! }, ...(e.more ?? [])], ch = by.get(e.to.node)!, pa = by.get(e.from.node)!
    return `constraint ${q(uniq(`fk_${ch.text}_${col(ch.id, e.to.col!)}`))} foreign key (${pairs.map(x => q(col(ch.id, x.to))).join(', ')}) references ${q(pa.text)} (${pairs.map(x => q(col(pa.id, x.from))).join(', ')})${e.onDelete ? ` on delete ${e.onDelete}` : ''}`
  }
  const out = [`-- Gerado pelo Traço para ${DIALECT[d]}`], late: string[] = [], idx: string[] = [], made = new Set<string>()
  for (const n of order) {
    made.add(n.id)
    const pks = n.columns!.filter(c => c.pk), lines: string[] = []
    for (const c of n.columns!) {
      const one = c.pk && pks.length === 1
      lines.push(`  ${q(c.name)} ${mapType(c.type, d)}${one ? ' primary key' : c.nn || c.pk ? ' not null' : ''}${c.uq && !c.pk ? ' unique' : ''}${c.def ? ` default ${mapDefault(c.def, c, d)}` : ''}`)
    }
    if (pks.length > 1) lines.push(`  primary key (${pks.map(c => q(c.name)).join(', ')})`)
    for (const e of rels.filter(e => e.to.node === n.id)) {
      if (made.has(e.from.node) || d === 'sqlite') lines.push('  ' + fk(e))
      else late.push(`alter table ${q(n.text)} add ${fk(e)};`)
      const c = n.columns!.find(c => c.id === e.to.col)!
      if (d !== 'mysql' && !c.uq && !(c.pk && pks[0] === c)) idx.push(`create index ${q(uniq(`idx_${n.text}_${c.name}`))} on ${q(n.text)} (${[e.to.col!, ...(e.more ?? []).map(m => m.to)].map(x => q(col(n.id, x))).join(', ')});`)
    }
    out.push(`create table ${q(n.text)} (\n${lines.join(',\n')}\n);`)
    if (n.comment && d === 'postgres') out.push(`comment on table ${q(n.text)} is '${n.comment.replace(/'/g, "''")}';`)
  }
  if (late.length) out.push(late.join('\n'))
  if (idx.length) out.push(idx.join('\n'))
  return out.join('\n\n') + '\n'
}

// ---------- importação ----------
interface Tk { v: string; id: boolean; q?: boolean; sp: boolean }
function lex(s: string): Tk[] {
  const o: Tk[] = []
  let i = 0, sp = false
  const put = (v: string, id: boolean, q = false) => { o.push({ v, id, q, sp }); sp = false }
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) { i++; sp = true; continue }
    if (s.startsWith('--', i) || (c === '#' && (i === 0 || s[i - 1] === '\n'))) { while (i < s.length && s[i] !== '\n') i++; continue }
    if (s.startsWith('/*', i)) { const j = s.indexOf('*/', i + 2); i = j < 0 ? s.length : j + 2; sp = true; continue }
    if (c === "'") { let j = i + 1; while (j < s.length) { if (s[j] === "'") { if (s[j + 1] === "'") { j += 2; continue } break } if (s[j] === '\\' && s[j + 1] === "'") j++; j++ } put(s.slice(i, j + 1), false); i = j + 1; continue }
    if (c === '"' || c === '`' || (c === '[' && /[\p{L}_]/u.test(s[i + 1] ?? ''))) { const e = c === '[' ? ']' : c, j = s.indexOf(e, i + 1), k = j < 0 ? s.length : j; put(s.slice(i + 1, k), true, true); i = k + 1; continue }
    if (c === '$') { const m = s.slice(i).match(/^\$[\w]*\$/); if (m) { const j = s.indexOf(m[0], i + m[0].length), k = j < 0 ? s.length : j + m[0].length; put(s.slice(i, k), false); i = k; continue } }
    const m = s.slice(i, i + 200).match(/^[\p{L}\p{N}_@$]+/u)
    if (m) { put(m[0], /^[\p{L}_@]/u.test(m[0])); i += m[0].length; continue }
    if (s.startsWith('::', i)) { put('::', false); i += 2; continue }
    put(c, false); i++
  }
  return o
}
const STOP = new Set(['not', 'null', 'default', 'primary', 'unique', 'references', 'check', 'constraint', 'generated', 'collate', 'auto_increment', 'autoincrement', 'identity', 'comment', 'on', 'foreign', 'key', 'as'])
export interface Imported { page: Page; tables: number; relations: number; skipped: string[] }
/** Regras check de cada tabela. O ERD não as desenha, então vão para a descrição da tabela em vez de sumir. */
export function checks(src: string): Map<string, string[]> {
  const o = new Map<string, string[]>(), t = src.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ')
  const close = (i: number) => { let d = 0, q = false; for (; i < t.length; i++) { const c = t[i]; if (c === "'") q = !q; else if (!q && c === '(') d++; else if (!q && c === ')' && !--d) return i } return t.length }
  for (const m of t.matchAll(/\b(?:create\s+table(?:\s+if\s+not\s+exists)?|alter\s+table(?:\s+only)?)\s+([^\s(;]+)([^(;]*)/gi)) {
    const at = m.index + m[0].length, alter = /^alter/i.test(m[0]), end = alter ? (t.indexOf(';', at) + 1 || t.length + 1) - 1 : close(at), name = m[1].replace(/["`[\]]/g, '').replace(/^(public|dbo)\./i, '').toLowerCase()
    const body = t.slice(alter ? m.index : at, end)
    for (const c of body.matchAll(/\bcheck\s*\(/gi)) { const a = (alter ? m.index : at) + c.index + c[0].length - 1; o.set(name, [...(o.get(name) ?? []), t.slice(a + 1, close(a)).replace(/\s+/g, ' ').trim()]) }
  }
  return o
}
export function fromSql(src: string, name = 'Banco'): Imported {
  const r = readSql(src, name), ck = checks(src)
  if (!ck.size) return r
  return { ...r, page: { ...r.page, nodes: r.page.nodes.map(n => { const l = ck.get(n.text.toLowerCase()); return l ? { ...n, comment: [n.comment, 'Regras: ' + l.join('; ')].filter(Boolean).join('\n') } : n }) } }
}
function readSql(src: string, name: string): Imported {
  const ts = lex(src), stm: Tk[][] = [[]]
  for (const t of ts) { if ((t.v === ';' && !t.q) || (t.v.toLowerCase() === 'go' && !t.q && stm[stm.length - 1].length === 0)) stm.push([]); else stm[stm.length - 1].push(t) }
  const tabs = new Map<string, Node>(), fks: { t: string; cols: string[]; rt: string; rc: string[]; del?: string }[] = [], skipped: string[] = []
  const key = (s: string) => s.toLowerCase()
  const find = (s: string) => tabs.get(key(s)) ?? [...tabs.values()].find(t => key(t.text.split('.').pop()!) === key(s.split('.').pop()!))
  for (const s of stm) {
    let i = 0
    const w = (k = 0) => (s[i + k] && !s[i + k].q ? s[i + k].v.toLowerCase() : '')
    const has = (...x: string[]) => x.every((v, k) => w(k) === v)
    const skip = (...x: string[]) => { if (has(...x)) { i += x.length; return true } return false }
    const ident = () => { let n = s[i++]?.v ?? ''; while (s[i]?.v === '.' && !s[i].q) { i++; n += '.' + (s[i++]?.v ?? '') } return n.replace(/^(public|dbo)\./i, '') }
    const list = () => { const o: string[] = []; if (w() !== '(') return o; i++; while (i < s.length && w() !== ')') { if (s[i].id) o.push(s[i].v); i++; if (w() === '(') par() } i++; return o }
    const par = () => { let d = 0; do { if (w() === '(') d++; if (w() === ')') d--; i++ } while (d > 0 && i < s.length) }
    const action = () => { let del: string | undefined; for (;;) { if (has('on')) { const k = w(1); i += 2; let a = w(); i++; if (a === 'set' || a === 'no') { a += ' ' + w(); i++ } if (k === 'delete' && a !== 'no action') del = a } else if (skip('match')) i++; else if (skip('deferrable') || skip('not', 'deferrable') || skip('initially', 'deferred') || skip('initially', 'immediate') || skip('enable') || skip('not', 'valid')) continue; else return del } }
    const table = (t: Node): boolean => {
      if (skip('constraint')) ident()
      if (skip('primary', 'key')) { while (i < s.length && w() !== '(') i++; for (const c of list()) { const k = t.columns!.find(x => key(x.name) === key(c)); if (k) k.pk = k.nn = true } return true }
      if (skip('foreign', 'key')) { if (w() !== '(') ident(); const cols = list(); skip('references'); const rt = ident(), rc = list(); fks.push({ t: t.text, cols, rt, rc, del: action() }); return true }
      if (skip('unique')) { while (i < s.length && w() !== '(') i++; const l = list(); if (l.length === 1) { const k = t.columns!.find(x => key(x.name) === key(l[0])); if (k) k.uq = true } return true }
      return has('check') || has('exclude') || ((has('key') || has('index') || has('fulltext')) && (s[i + 1]?.v === '(' || s[i + 2]?.v === '(') && s[i + 1]?.v !== undefined)
    }
    const column = (t: Node) => {
      const c: Column = { id: uid(), name: s[i++].v, type: '' }
      while (i < s.length && w() !== ',' && w() !== ')' && !STOP.has(w())) {
        if (w() === '(') { let d = 0; do { if (w() === '(') d++; if (w() === ')') d--; c.type += s[i].v; i++ } while (d > 0 && i < s.length) }
        else { c.type += (c.type && s[i].sp && s[i].v !== '[' ? ' ' : '') + s[i].v; i++ }
      }
      c.type = c.type.toLowerCase().replace(/^character varying/, 'varchar').replace(/^timestamp( ?\(\d\))? with time zone/, 'timestamptz').replace(/^timestamp( ?\(\d\))? without time zone/, 'timestamp').replace(/ (unsigned|zerofill)/g, '')
      while (i < s.length && w() !== ',' && w() !== ')') {
        if (skip('not', 'null')) c.nn = true
        else if (skip('primary', 'key')) c.pk = c.nn = true
        else if (skip('unique')) c.uq = true
        else if (skip('constraint')) ident()
        else if (skip('references')) { const rt = ident(), rc = list(); fks.push({ t: t.text, cols: [c.name], rt, rc, del: action() }) }
        else if (skip('default')) {
          let v = '', d = 0
          while (i < s.length) { const x = w(); if (d === 0 && (x === ',' || x === ')' || (v && STOP.has(x) && x !== 'as'))) break; if (x === '(') d++; if (x === ')') d--; v += (v && s[i].sp ? ' ' : '') + (s[i].q ? `"${s[i].v}"` : s[i].v); i++ }
          if (v.toLowerCase() !== 'null') c.def = v
        } else if (has('auto_increment') || has('identity') || has('autoincrement')) { i++; if (w() === '(') par(); if (/^(int|integer)$/.test(c.type)) c.type = 'serial'; else if (c.type === 'bigint') c.type = 'bigserial' }
        else if (w() === '(') par()
        else i++
      }
      t.columns!.push(c)
    }
    if (!s.length) continue
    if (has('create')) {
      let k = 1
      while (['temp', 'temporary', 'unlogged', 'global', 'local'].includes(w(k))) k++
      if (w(k) === 'table') {
        i += k + 1; skip('if', 'not', 'exists')
        const nm = ident()
        if (w() !== '(') { skipped.push(`create table ${nm}`); continue }
        const n: Node = { id: uid(), kind: 'table', x: 0, y: 0, w: 200, h: 60, text: nm, color: 'tinta', columns: [] }
        tabs.set(key(nm), n); i++
        while (i < s.length && w() !== ')') {
          if (!table(n) && s[i] && w() !== ',') { if (s[i].id) column(n); else i++ }
          let d = 0
          while (i < s.length && !(d === 0 && (w() === ',' || w() === ')'))) { if (w() === '(') d++; if (w() === ')') d--; i++ }
          if (w() === ',') i++
        }
        continue
      }
      if (w(1) === 'unique' && w(2) === 'index' && !s.some(t => t.v.toLowerCase() === 'where')) {
        const on = s.findIndex(t => t.v.toLowerCase() === 'on' && !t.q)
        if (on > 0) { i = on + 1; skip('only'); const t = find(ident()); if (skip('using')) i++; const l = list(); if (t && l.length === 1) { const c = t.columns!.find(c => key(c.name) === key(l[0])); if (c) c.uq = true } }
        continue
      }
      if (w(1) === 'index' || w(1) === 'extension' || w(1) === 'schema' || w(1) === 'sequence') continue
    } else if (has('alter', 'table')) {
      i += 2; skip('if', 'exists'); skip('only')
      const nm = ident(), t = find(nm)
      if (skip('with')) i++
      if (t) while (i < s.length) {
        if (skip('add')) { if (!table(t)) { skip('column'); skip('if', 'not', 'exists'); if (s[i]?.id && !has('constraint') && !has('check') && !has('generated')) column(t) } }
        while (i < s.length && w() !== ',') { if (w() === '(') par(); else i++ }
        i++
      }
      continue
    } else if (['set', 'comment', 'use', 'begin', 'commit', 'grant', 'revoke', 'insert', 'select', 'drop', 'lock', 'unlock'].includes(w())) continue
    skipped.push(s.slice(0, 4).map(t => t.v).join(' '))
  }
  const edges: Edge[] = []
  for (const f of fks) {
    const ch = find(f.t), pa = find(f.rt)
    if (!ch || !pa) { skipped.push(`relação ${f.t} → ${f.rt} (tabela não está no script)`); continue }
    const rc = f.rc.length ? f.rc : pa.columns!.filter(c => c.pk).map(c => c.name)
    const pairs = f.cols.map((c, i) => ({ to: ch.columns!.find(x => key(x.name) === key(c))?.id, from: pa.columns!.find(x => key(x.name) === key(rc[i] ?? ''))?.id })).filter((x): x is { from: string; to: string } => !!x.from && !!x.to)
    if (!pairs.length) { skipped.push(`relação ${f.t} → ${f.rt} (coluna não encontrada)`); continue }
    edges.push({ id: uid(), kind: 'rel', from: { node: pa.id, col: pairs[0].from }, to: { node: ch.id, col: pairs[0].to }, ct: 'n0', onDelete: f.del, more: pairs.length > 1 ? pairs.slice(1) : undefined })
  }
  const page = syncRelations({ id: uid(), name, nodes: [...tabs.values()].map(fit), edges, scenarios: [] })
  return { page, tables: tabs.size, relations: edges.length, skipped }
}
