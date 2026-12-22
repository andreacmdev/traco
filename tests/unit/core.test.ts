import { describe, expect, it } from 'vitest'
import { evaluate, explain, parseActions, literal } from '../../src/core/expr'
import { coverage, frameAt, neededVars, simulate, timeline, buildPlan } from '../../src/core/sim'
import { pageLogin, pageLoja, pagePedido } from '../../src/core/templates'
import { fromSql, toSql } from '../../src/core/sql'
import { routes } from '../../src/core/route'
import { parseColumn, parseDoc, syncRelations } from '../../src/core/model'
import { review } from '../../src/core/review'
import { drawPage, THEMES } from '../../src/core/render'
import { SvgCtx } from '../../src/core/svgctx'

describe('expressões', () => {
  it.each([
    ['1 + 2 * 3', 7], ['(1+2)*3', 9], ['10 - 2 - 3', 5], ['idade >= 18 e ativo', true], ['não ativo', false], ['nome = "ANA"', true], ['0.1 + 0.2', 0.3],
    ['não idade > 100 e ativo', true], ['tamanho(nome) == 3', true], ['idade <> 20', false], ['-idade + 1', -19], ['"a" + 1', 'a1'], ['idade < 18 ou nome == "ana"', true],
  ])('%s', (s, r) => expect(evaluate(s, { idade: 20, ativo: true, nome: 'ana' })).toBe(r))
  it('não alcança o ambiente JavaScript', () => {
    for (const s of ['constructor', '__proto__', 'toString', 'constructor("x")']) expect(() => evaluate(s, {})).toThrow()
  })
  it('explica e recusa', () => {
    expect(explain('saldo >= total', { saldo: 500, total: 200 })).toBe('500 >= 200')
    expect(() => evaluate('1 +', {})).toThrow(/incompleta/)
    expect(() => evaluate('1/0', {})).toThrow(/zero/)
    expect(parseActions('a = 1; b += 2\nc = "x;y"').map(x => x.name)).toEqual(['a', 'b', 'c'])
    expect(() => parseActions('a == 1')).toThrow()
    expect(literal('1,5')).toBe(1.5)
  })
})
describe('simulação', () => {
  const p = pagePedido()
  const ends = (i: number, a: any[] = []) => { const r = simulate(p, p.scenarios[i].vars, a); return [r.status, r.steps.at(-1)!.title] }
  it('segue os cenários', () => {
    expect(ends(0)).toEqual(['done', 'Pedido aprovado'])
    expect(ends(1)).toEqual(['done', 'Pedido recusado'])
    expect(ends(2)).toEqual(['waiting', 'Gerente aprova?'])
    const op = simulate(p, p.scenarios[2].vars, []).pending as any
    expect(ends(2, [{ edge: op.options[1].id }])).toEqual(['done', 'Pedido recusado'])
    expect(simulate(p, p.scenarios[0].vars, []).steps.at(-1)!.vars).toMatchObject({ estoque: 8, limite: 650 })
    expect(simulate(p, p.scenarios[1].vars, []).steps.find(s => s.say)!.say).toBe('Faltam 2 unidades no estoque')
  })
  it('pede valores que faltam', () => {
    const r = simulate(p, {}, [])
    expect(r.pending).toMatchObject({ kind: 'input', name: 'total' })
    expect(simulate(p, {}, ['10', '5', '1', '100'].map(value => ({ value }))).status).toBe('done')
    expect(neededVars(p).map(v => v.name).sort()).toEqual(['estoque', 'limite', 'quantidade', 'total'])
  })
  it('percorre laços e detecta laço infinito', () => {
    const l = pageLogin()
    expect(simulate(l, l.scenarios[0].vars, []).steps.at(-1)!.title).toBe('Entrou no sistema')
    expect(simulate(l, l.scenarios[1].vars, []).steps.at(-1)!.title).toBe('Conta bloqueada')
    expect(coverage(l).missing).toHaveLength(0)
    const loop = { ...l, nodes: l.nodes.map(n => (n.id === 'som' ? { ...n, actions: '' } : n)) }
    expect(simulate(loop, l.scenarios[1].vars, []).status).toBe('limit')
  })
  it('linha do tempo é contínua', () => {
    const tl = timeline(p, simulate(p, p.scenarios[0].vars, []))
    tl.items.forEach((i, k) => k && expect(i.t0).toBe(tl.items[k - 1].t1))
    expect(frameAt(p, tl, tl.total).active).toBe('ok')
    expect(buildPlan(p).order).toHaveLength(p.nodes.length)
  })
})
describe('sql', () => {
  const p = pageLoja()
  it('lê o exemplo', () => { expect(p.nodes).toHaveLength(7); expect(p.edges).toHaveLength(7); expect(review(p)).toEqual([]) })
  it.each(['postgres', 'mysql', 'sqlserver', 'sqlite'] as const)('ida e volta em %s', d => {
    const s = toSql(p, d), r = fromSql(s)
    expect(r.skipped).toEqual([]); expect(r.tables).toBe(7); expect(r.relations).toBe(7)
    expect(r.page.nodes.find(n => n.text === 'itens_pedido')!.columns!.filter(c => c.pk && c.fk)).toHaveLength(2)
    if (d === 'postgres') expect(toSql(r.page, d).split('\n').sort()).toEqual(s.split('\n').sort())
  })
  it('lê pg_dump, SQL Server, MySQL e chave composta', () => {
    const r = fromSql(`CREATE TABLE public.a (id bigint NOT NULL, nome character varying(20) DEFAULT 'x, y'::character varying, em timestamp with time zone DEFAULT now() NOT NULL);
      ALTER TABLE ONLY public.a ADD CONSTRAINT a_pkey PRIMARY KEY (id);
      CREATE TABLE [dbo].[b] ([id] int IDENTITY(1,1) NOT NULL, [a_id] bigint NULL, v decimal(10, 2) CHECK (v > 0), CONSTRAINT pk PRIMARY KEY CLUSTERED ([id] ASC));
      GO
      ALTER TABLE [dbo].[b] WITH CHECK ADD CONSTRAINT f FOREIGN KEY([a_id]) REFERENCES [dbo].[a] ([id]) ON DELETE SET NULL;
      CREATE TABLE \`c\` (\`x\` int unsigned NOT NULL AUTO_INCREMENT, \`y\` enum('p','q') NOT NULL COMMENT 'oi', PRIMARY KEY (\`x\`,\`y\`), KEY \`k\` (\`y\`)) ENGINE=InnoDB;
      create table d (x int, y text, foreign key (x, y) references c (x, y));
      create function f() returns void as $$ begin; create table no (id int); end $$ language plpgsql;`)
    expect(r.page.nodes.map(n => n.text)).toEqual(['a', 'b', 'c', 'd'])
    const [a, b, c] = r.page.nodes
    expect(a.columns!.map(c => [c.name, c.type, !!c.pk, !!c.nn])).toEqual([['id', 'bigint', true, true], ['nome', 'varchar(20)', false, false], ['em', 'timestamptz', false, true]])
    expect(b.columns!.map(c => c.type)).toEqual(['serial', 'bigint', 'decimal(10,2)']); expect(b.columns![0].pk).toBe(true)
    expect(c.columns!.map(c => [c.name, !!c.pk])).toEqual([['x', true], ['y', true]])
    expect(r.page.edges[0]).toMatchObject({ onDelete: 'set null', cf: '01', ct: 'n0' })
    expect(r.page.edges[1].more).toHaveLength(1)
    expect(toSql(r.page, 'postgres')).toContain('foreign key (x, y) references c (x, y)')
  })
  it('ciclo vira alter table', () => {
    const r = fromSql('create table a (id int primary key, b_id int references b(id)); create table b (id int primary key, a_id int references a(id));')
    expect(toSql(r.page, 'postgres')).toMatch(/alter table \w add constraint/)
  })
})
describe('modelo', () => {
  it('coluna em uma linha', () => {
    expect(parseColumn('email varchar(80) nn uq')).toMatchObject({ name: 'email', type: 'varchar(80)', nn: true, uq: true })
    expect(parseColumn('cliente_id').type).toBe('uuid'); expect(parseColumn('ativo = true')).toMatchObject({ type: 'boolean', def: 'true' })
  })
  it('recusa arquivo inválido e descarta ligações soltas', () => {
    expect(() => parseDoc('{')).toThrow(); expect(() => parseDoc('{"app":"x"}')).toThrow()
    const d = parseDoc(JSON.stringify({ app: 'traco', v: 1, name: 'a', pages: [{ nodes: [{ id: 'a', kind: 'process' }], edges: [{ id: 'e', kind: 'flow', from: { node: 'a' }, to: { node: 'z' } }] }] }))
    expect(d.pages[0].edges).toHaveLength(0)
  })
  it('cardinalidade acompanha a coluna', () => {
    const p = fromSql('create table a (id int primary key); create table b (id int primary key, a_id int references a(id));').page
    const q = syncRelations({ ...p, nodes: p.nodes.map(n => (n.columns!.length > 1 ? { ...n, columns: n.columns!.map(c => (c.name === 'a_id' ? { ...c, nn: true, uq: true } : c)) } : n)) })
    expect(q.edges[0]).toMatchObject({ cf: '1', ct: '01' })
  })
  it('linhas não atravessam blocos nos exemplos', () => {
    for (const p of [pagePedido(), pageLogin(), pageLoja()]) for (const [id, r] of routes(p)) for (let i = 1; i < r.pts.length; i++) for (const n of p.nodes) {
      const a = r.pts[i - 1], b = r.pts[i]
      const hit = Math.max(a.x, b.x) > n.x + 9 && Math.min(a.x, b.x) < n.x + n.w - 9 && Math.max(a.y, b.y) > n.y + 3 && Math.min(a.y, b.y) < n.y + n.h - 3
      expect(hit, `${p.name} ${id} ${n.text}`).toBe(false)
    }
  })
  it('desenho vetorial escapa texto', () => {
    const p = pagePedido(); p.nodes[0].text = '<script>&'
    const c = new SvgCtx(); drawPage(c as any, p, { theme: THEMES.claro })
    const s = c.svg(100, 100); expect(s).toContain('&lt;script&gt;&amp;'); expect(s).not.toContain('NaN'); expect(s).not.toContain('<script')
  })
  it('aguenta diagramas grandes', () => {
    const sql = Array.from({ length: 80 }, (_, i) => `create table t${i} (id int primary key, a int, b int${i ? `, p int references t${Math.floor(i / 3)}(id), q int references t${(i * 7) % i}(id)` : ''});`).join('\n')
    const p = fromSql(sql).page; p.nodes.forEach((n, i) => { n.x = (i % 9) * 300; n.y = Math.floor(i / 9) * 240 })
    const t = performance.now(); routes(p); const ms = performance.now() - t
    console.log('rotas 80 tabelas', p.edges.length, 'ligações', ms.toFixed(0), 'ms'); expect(ms).toBeLessThan(1500)
  })
})
