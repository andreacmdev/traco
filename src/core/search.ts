import type { Doc } from './model'
export interface Hit { page: string; node?: string; label: string; text: string; score: number }
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Procura dentro do diagrama. Todas as palavras precisam aparecer, no nome, na pasta ou no conteúdo. */
export function searchDoc(d: Doc, where: string, query: string): Hit[] | null {
  const q = plain(query).split(/\s+/).filter(Boolean)
  if (!q.length) return []
  const left = new Set(q), hits: Hit[] = []
  const see = (s: string | undefined) => { const t = plain(s ?? ''), n = q.filter(w => t.includes(w)); n.forEach(w => left.delete(w)); return n.length }
  see(where)
  for (const p of d.pages) {
    const n = see(p.name); if (n) hits.push({ page: p.id, label: 'Página', text: p.name, score: n * 10 + 4 })
    for (const b of p.nodes) {
      const add = (label: string, text: string | undefined, w: number) => { const k = text ? see(text) : 0; if (k) hits.push({ page: p.id, node: b.id, label, text: text!.replace(/\s*\n\s*/g, ' '), score: k * 10 + w }) }
      add(b.kind === 'table' ? 'Tabela' : 'Bloco', b.text, 3)
      b.columns?.forEach(c => add(`Coluna de ${b.text}`, c.name, 2))
      add('Condição', b.expr, 1); add('Ação', b.actions, 1); add('Lê', b.ask, 1); add('Mostra', b.say, 1); add('Descrição', b.comment, 1)
    }
    for (const s of p.scenarios) { const k = see(s.name); if (k) hits.push({ page: p.id, label: 'Cenário', text: s.name, score: k * 10 }) }
    for (const e of p.edges) if (e.label) see(e.label)
  }
  return left.size ? null : hits.sort((a, b) => b.score - a.score)
}
