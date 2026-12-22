import { describe as d, expect, it } from 'vitest'
import { dbPage, decision, describe, diff, flowPage, handEdits, newProposal, outcomes, putPage, report, unseen } from '../../src/core/agent'

const spec = { blocos: [
  { id: 'ini', tipo: 'inicio', texto: 'Pedir código', acoes: 'tentativas = 0' }, { id: 'ler', tipo: 'entrada', texto: 'Digitar código', le: 'codigo', motivo: 'O código chega por e-mail' },
  { id: 'ok', tipo: 'decisao', texto: 'Código certo?', condicao: 'codigo == esperado' }, { id: 'som', tipo: 'processo', texto: 'Contar', acoes: 'tentativas += 1' },
  { id: 'lim', tipo: 'decisao', texto: 'Três erros?', condicao: 'tentativas >= 3' }, { id: 'sim', tipo: 'fim', texto: 'Entrou', resultado: 'sucesso' }, { id: 'nao', tipo: 'fim', texto: 'Bloqueado', resultado: 'erro' },
], ligacoes: [{ de: 'ini', para: 'ler' }, { de: 'ler', para: 'ok' }, { de: 'ok', para: 'sim', rotulo: 'Sim' }, { de: 'ok', para: 'som', rotulo: 'Não' }, { de: 'som', para: 'lim' }, { de: 'lim', para: 'nao', rotulo: 'Sim' }, { de: 'lim', para: 'ler', rotulo: 'Não' }],
cenarios: [{ nome: 'Acerta', valores: { codigo: 12, esperado: 12 } }, { nome: 'Erra na primeira', valores: { codigo: '9; 12', esperado: 12 } }] }

d('desenho dos agentes', () => {
  it('monta o fluxo, simula e aponta caminho sem teste', () => {
    const { page, why } = flowPage('Código', spec)
    expect(outcomes(page).map(o => o.text)).toEqual(['termina em "Entrou"', 'termina em "Entrou"'])
    expect(report(page)).toContain('Nenhum problema'); expect(report(page)).toContain('Três erros? (Sim) -> Bloqueado')
    expect(why['pg-codigo/ler']).toContain('e-mail'); expect(new Set(page.nodes.map(n => `${n.x},${n.y}`)).size).toBe(7)
  })
  it('explica entradas inválidas', () => {
    expect(() => flowPage('x', { ...spec, blocos: [{ id: 'a', tipo: 'foo', texto: 'a' }] })).toThrow(/tipo desconhecido/)
    expect(() => flowPage('x', { ...spec, ligacoes: [{ de: 'ini', para: 'zzz' }] })).toThrow(/zzz/)
    expect(() => flowPage('x', { ...spec, blocos: [...spec.blocos, spec.blocos[0]] })).toThrow(/mais de um bloco/)
    expect(() => flowPage('x', null as any)).toThrow(/blocos/); expect(() => dbPage('x', 'select 1')).toThrow(/create table/)
  })
  it('o que descreve pode ser desenhado de novo sem mudança', () => {
    const { page } = flowPage('Código', spec), j = JSON.parse(describe(page).match(/```json\n([\s\S]+?)\n```/)![1])
    expect(diff(page, flowPage('Código', { ...j, cenarios: spec.cenarios }).page)).toEqual({ added: [], changed: [], removed: [] })
  })
  it('compara bancos por nome', () => {
    const a = dbPage('B', 'create table a (id uuid primary key); create table b (id uuid primary key, a_id uuid references a(id));').page
    const b = dbPage('B', 'create table a (id uuid primary key, nome text); create table c (id uuid primary key);').page
    expect(a.edges).toHaveLength(1); expect(diff(a, b)).toEqual({ added: ['c'], changed: ['a'], removed: ['b'] })
  })
  it('revisão destaca mudanças, limpa comentários e a decisão leva tudo', () => {
    const { page, why } = flowPage('Código', spec); let r = putPage(newProposal('X', 'T'), page, why)
    expect(r.version).toBe(1); expect(r.changed).toEqual([]); expect(decision(r)).toContain('pedir_aprovacao')
    r = { ...r, status: 'ajustes', general: 'expira em 10 min', comments: { 'pg-codigo/lim': 'são 5' }, doc: { ...r.doc, pages: [{ ...page, nodes: page.nodes.map(n => (n.id === 'som' ? { ...n, text: 'Somar erro', x: n.x + 9 } : n.id === 'ini' ? { ...n, x: n.x - 50 } : n)) }] } }
    expect(handEdits(r)).toEqual(['Código: alterou "Somar erro"'])
    for (const t of ['AJUSTES', 'expira em 10', '(id lim): são 5', 'Somar erro']) expect(decision(r)).toContain(t)
    const v2 = putPage(r, flowPage('Código', { ...spec, blocos: spec.blocos.map(b => (b.id === 'lim' ? { ...b, condicao: 'tentativas >= 5' } : b)) }).page, {})
    expect(v2.version).toBe(2); expect(v2.comments).toEqual({}); expect(v2.changed).toContain('pg-codigo/lim'); expect(v2.changed).not.toContain('pg-codigo/ok')
    expect(decision({ ...v2, status: 'aprovada' })).toMatch(/^DECISÃO: APROVADA/); expect(decision({ ...v2, status: 'recusada' })).not.toContain('"blocos"')
  })
  it('não perde regras check e avisa o que o ERD não mostra', () => {
    const sql = "create table public.cupons (id uuid primary key, tipo text not null check (tipo in ('fixo','a)b')), valor numeric(10,2) not null, constraint v check (valor > 0)); -- check (nada)\nalter table cupons add constraint u check (usos <= limite); create index i on cupons(tipo);"
    const { page } = dbPage('B', sql), t = page.nodes[0]
    expect(t.comment).toBe("Regras: tipo in ('fixo','a)b'); valor > 0; usos <= limite"); expect(t.columns).toHaveLength(3)
    expect(describe(page)).toContain('valor > 0'); expect(unseen(sql)).toEqual(['índices'])
    expect(dbPage('B', 'create table a (id uuid primary key);').page.nodes[0].comment).toBeUndefined()
  })
  it('correção antes da primeira avaliação não aparece como mudança', () => {
    const { page } = flowPage('Código', spec), alt = flowPage('Código', { ...spec, blocos: spec.blocos.map(b => (b.id === 'lim' ? { ...b, texto: 'Outro' } : b)) }).page
    let r = putPage(putPage(newProposal('X', 'T'), page, {}), alt, {}); expect(r.changed).toEqual([]); expect(r.version).toBe(1)
    r = putPage(putPage({ ...r, status: 'ajustes' }, page, {}), alt, {}); expect(r.version).toBe(2); expect(r.changed).toEqual([])
  })
})
