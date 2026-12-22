import { type Page } from './model'
import { ExprError, parse, parseActions } from './expr'
import { findStart, flowNodes, outgoing } from './sim'
export interface Issue { id: string; text: string; level: 'erro' | 'aviso' }
/** Aponta problemas de modelagem e de lógica antes do desenvolvimento. */
export function review(p: Page): Issue[] {
  const o: Issue[] = [], add = (id: string, level: Issue['level'], text: string) => o.push({ id, level, text })
  const names = new Map<string, number>()
  const tables = p.nodes.filter(n => n.kind === 'table')
  tables.forEach(t => names.set(t.text.toLowerCase(), (names.get(t.text.toLowerCase()) ?? 0) + 1))
  for (const t of tables) {
    if (!t.text.trim()) add(t.id, 'erro', 'Há uma tabela sem nome.')
    if (names.get(t.text.toLowerCase())! > 1) add(t.id, 'erro', `O nome ${t.text} aparece em mais de uma tabela.`)
    if (!t.columns!.some(c => c.pk)) add(t.id, 'aviso', `${t.text} não tem chave primária.`)
    const cs = new Set<string>()
    for (const c of t.columns!) { const k = c.name.toLowerCase(); if (!k) add(t.id, 'erro', `${t.text} tem uma coluna sem nome.`); else if (cs.has(k)) add(t.id, 'erro', `${t.text} repete a coluna ${c.name}.`); cs.add(k) }
    for (const c of t.columns!) if (!c.fk && !c.pk && /(_id$|^id_)/i.test(c.name)) add(t.id, 'aviso', `${t.text}.${c.name} parece uma chave estrangeira, mas não está ligada.`)
  }
  const base = (t: string) => t.toLowerCase().replace(/^bigserial$/, 'bigint').replace(/^(serial|int|int4)$/, 'integer').replace(/\s/g, '')
  for (const e of p.edges) if (e.kind === 'rel' && e.from.col && e.to.col) {
    const a = tables.find(t => t.id === e.from.node), b = tables.find(t => t.id === e.to.node)
    const x = a?.columns!.find(c => c.id === e.from.col), y = b?.columns!.find(c => c.id === e.to.col)
    if (x && y && base(x.type) !== base(y.type)) add(b!.id, 'erro', `${b!.text}.${y.name} é ${y.type}, mas ${a!.text}.${x.name} é ${x.type}.`)
  }
  const fl = flowNodes(p)
  if (fl.length > 1) {
    const s = findStart(p), seen = new Set<string>(), q = s ? [s.id] : []
    if (!s) add(fl[0].id, 'erro', 'O fluxo não tem um bloco de início.')
    while (q.length) { const i = q.pop()!; if (!seen.has(i)) { seen.add(i); outgoing(p, i).forEach(e => q.push(e.to.node)) } }
    for (const n of fl) {
      const nm = `"${n.text || 'Sem nome'}"`, out = outgoing(p, n.id)
      if (s && !seen.has(n.id)) add(n.id, 'aviso', `${nm} nunca é alcançado a partir do início.`)
      if (n.kind === 'decision') {
        if (out.length < 2) add(n.id, 'aviso', `A decisão ${nm} tem ${out.length === 1 ? 'só uma saída' : 'nenhuma saída'}.`)
        else if (out.some(e => !e.label?.trim())) add(n.id, 'aviso', `A decisão ${nm} tem uma saída sem nome.`)
        if (n.expr?.trim()) try { parse(n.expr) } catch (e) { if (e instanceof ExprError) add(n.id, 'erro', `${nm}: ${e.message}`) }
      } else {
        if (n.kind !== 'end' && !out.length && seen.has(n.id)) add(n.id, 'aviso', `O fluxo termina em ${nm} sem um bloco de fim.`)
        if (n.actions?.trim()) try { parseActions(n.actions) } catch (e) { if (e instanceof ExprError) add(n.id, 'erro', `${nm}: ${e.message}`) }
      }
      if (n.say) for (const m of n.say.matchAll(/\{([^{}]+)\}/g)) try { parse(m[1]) } catch (e) { if (e instanceof ExprError) add(n.id, 'erro', `${nm}: ${e.message}`) }
    }
  }
  return o.sort((a, b) => (a.level === b.level ? 0 : a.level === 'erro' ? -1 : 1))
}
