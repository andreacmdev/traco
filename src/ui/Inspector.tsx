import { useMemo, useState } from 'react'
import { CARD_LABEL, FLOW, isFlow, KIND_LABEL, type Card, type ColorKey, type Column, type Edge, type Node, type Page } from '../core/model'
import { addJunction, addRel, align, patchColumn, patchEdge, patchNode, planRel, remove, removeColumn, type Align } from '../core/ops'
import { ExprError, FUNCTIONS, parse, parseActions } from '../core/expr'
import { review } from '../core/review'
import { autoLayout } from '../core/layout'
import { DIALECT, toSql, type Dialect } from '../core/sql'
import { THEMES } from '../core/render'
import { edit, enterSim, fitView, get, page, reveal, set, toast, usePage, useS } from '../store'
import { addColumn } from './Canvas'
import { Icon } from './icons'

const TYPES = ['uuid', 'bigserial', 'serial', 'integer', 'bigint', 'smallint', 'numeric(12,2)', 'boolean', 'text', 'varchar(160)', 'varchar(255)', 'char(2)', 'date', 'timestamptz', 'timestamp', 'time', 'jsonb', 'bytea']
const COLORS: ColorKey[] = ['tinta', 'azul', 'verde', 'ambar', 'vermelho', 'violeta', 'rosa', 'cinza']
export const organize = () => { edit(p => autoLayout(p)); set({ view: fitView(page()) }) }

export function Inspector() {
  const p = usePage(), sel = useS(s => s.sel)
  const ns = p.nodes.filter(n => sel.has(n.id)), es = p.edges.filter(e => sel.has(e.id))
  if (ns.length === 1 && !es.length) return ns[0].kind === 'table' ? <Table n={ns[0]} key={ns[0].id} /> : <Block n={ns[0]} key={ns[0].id} />
  if (es.length === 1 && !ns.length) return <Link e={es[0]} p={p} key={es[0].id} />
  if (ns.length + es.length > 1) return <Many ns={ns} sel={sel} />
  return <PageInfo p={p} />
}
function Field({ label, children, hint, bad }: { label: string; children: React.ReactNode; hint?: React.ReactNode; bad?: string | null }) {
  return <label className="field"><span>{label}</span>{children}{bad ? <small className="bad">{bad}</small> : hint ? <small>{hint}</small> : null}</label>
}
function Swatches({ value, on }: { value?: ColorKey; on: (c: ColorKey) => void }) {
  const dark = useS(s => s.dark), t = THEMES[dark ? 'escuro' : 'claro'].tones
  return <div className="field"><span>Cor</span><div className="swatches">{COLORS.map(c => <button key={c} aria-label={c} title={c} aria-pressed={value === c} style={{ background: t[c].fill, borderColor: t[c].stroke }} onClick={() => on(c)}>{value === c && <Icon n="check" s={14} />}</button>)}</div></div>
}
const Del = ({ label }: { label: string }) => <button className="btn danger wfull" onClick={() => edit(p => remove(p, get().sel), '', { sel: new Set() })}><Icon n="trash" s={16} />{label}</button>

function Table({ n }: { n: Node }) {
  const [drag, setDrag] = useState<string | null>(null)
  const up = (c: Column, f: Partial<Column>, k = '') => edit(p => patchColumn(p, n.id, c.id, f), k && k + c.id)
  const drop = (to: string) => { if (drag && drag !== to) edit(p => patchNode(p, n.id, n => { const cs = [...n.columns!], [c] = cs.splice(cs.findIndex(c => c.id === drag), 1); cs.splice(n.columns!.findIndex(c => c.id === to), 0, c); return { ...n, columns: cs } })); setDrag(null) }
  return <div className="insp">
    <Field label="Tabela"><input className="mono" value={n.text} spellCheck={false} onChange={e => edit(p => patchNode(p, n.id, { text: e.target.value }), 'name' + n.id)} /></Field>
    <div className="cols"><div className="chead"><span>Colunas</span><span title="Chave primária">PK</span><span title="Obrigatória (not null)">NN</span><span title="Valor único">UQ</span></div>
      {n.columns!.map(c => <div key={c.id} className={'col' + (drag === c.id ? ' dragging' : '')} onDragOver={e => { if (drag) e.preventDefault() }} onDrop={e => { e.preventDefault(); drop(c.id) }}>
        <span className="grip" draggable title="Arraste para reordenar" onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.name); setDrag(c.id) }} onDragEnd={() => setDrag(null)}><Icon n="grip" s={14} /></span>
        <input className="mono" value={c.name} aria-label="Nome da coluna" placeholder="nome" spellCheck={false} onChange={e => up(c, { name: e.target.value }, 'cn')} />
        <input className="mono type" value={c.type} aria-label={`Tipo de ${c.name}`} placeholder="tipo" list="types" spellCheck={false} onChange={e => up(c, { type: e.target.value }, 'ct')} />
        <input type="checkbox" checked={!!c.pk} aria-label={`${c.name} é chave primária`} onChange={e => up(c, { pk: e.target.checked })} />
        <input type="checkbox" checked={!!(c.nn || c.pk)} disabled={!!c.pk} aria-label={`${c.name} é obrigatória`} onChange={e => up(c, { nn: e.target.checked })} />
        <input type="checkbox" checked={!!(c.uq || c.pk)} disabled={!!c.pk} aria-label={`${c.name} é única`} onChange={e => up(c, { uq: e.target.checked })} />
        <button className="ic s" aria-label={`Excluir ${c.name}`} title="Excluir coluna" onClick={() => edit(p => removeColumn(p, n.id, c.id))}><Icon n="x" s={13} /></button>
        <div className="more"><span>{c.fk ? 'FK, padrão' : 'padrão'}</span><input className="mono" value={c.def ?? ''} aria-label={`Valor padrão de ${c.name}`} placeholder="nenhum" spellCheck={false} onChange={e => up(c, { def: e.target.value || undefined }, 'cd')} /></div>
      </div>)}
      <datalist id="types">{TYPES.map(t => <option key={t} value={t} />)}</datalist>
      <button className="btn wfull" onClick={() => addColumn(n.id)}><Icon n="plus" s={15} />Adicionar coluna</button></div>
    <Swatches value={n.color} on={color => edit(p => patchNode(p, n.id, { color }))} />
    <Field label="Para que serve"><textarea rows={2} value={n.comment ?? ''} placeholder="Vai como comentário no SQL do PostgreSQL" onChange={e => edit(p => patchNode(p, n.id, { comment: e.target.value || undefined }), 'cm' + n.id)} /></Field>
    <Del label="Excluir tabela" />
  </div>
}
const check = (f: () => unknown): string | null => { try { f(); return null } catch (e) { if (e instanceof ExprError) return e.message; throw e } }
function Block({ n }: { n: Node }) {
  const up = (f: Partial<Node>, k = '') => edit(p => patchNode(p, n.id, f), k && k + n.id)
  const flow = isFlow(n.kind)
  return <div className="insp">
    <Field label={flow ? 'Texto do bloco' : n.kind === 'frame' ? 'Nome da área' : 'Texto'}><textarea rows={n.kind === 'note' ? 5 : 2} value={n.text} onChange={e => up({ text: e.target.value }, 'tx')} /></Field>
    {flow && <Field label="Tipo"><select value={n.kind} onChange={e => up({ kind: e.target.value as Node['kind'] })}>{FLOW.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></Field>}
    {n.kind === 'decision' && <Field label="Condição" bad={n.expr?.trim() ? check(() => parse(n.expr!)) : null} hint={n.expr?.trim() ? 'A simulação segue a seta com o nome do resultado: Sim, Não, ou o próprio valor.' : 'Sem condição, a simulação para aqui e pergunta qual caminho seguir.'}><textarea className="mono" rows={2} spellCheck={false} value={n.expr ?? ''} placeholder="saldo >= total e ativo" onChange={e => up({ expr: e.target.value || undefined }, 'ex')} /></Field>}
    {n.kind === 'io' && <Field label="Lê a variável" hint="O valor vem do cenário ou é pedido durante a simulação." bad={n.ask?.trim() && !/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(n.ask.trim()) ? 'Use só letras, números e _ no nome, sem espaços.' : null}><input className="mono" spellCheck={false} value={n.ask ?? ''} placeholder="total" onChange={e => up({ ask: e.target.value || undefined }, 'as')} /></Field>}
    {(n.kind === 'io' || n.kind === 'end' || n.kind === 'doc') && <Field label="Mostra a mensagem" hint={<>Use chaves para incluir valores: <code>{'Total: {total}'}</code></>}><input value={n.say ?? ''} onChange={e => up({ say: e.target.value || undefined }, 'sy')} /></Field>}
    {flow && n.kind !== 'decision' && <Field label="Muda variáveis" bad={n.actions?.trim() ? check(() => parseActions(n.actions!)) : null} hint="Uma ação por linha."><textarea className="mono" rows={3} spellCheck={false} value={n.actions ?? ''} placeholder={'saldo = saldo - total\ntentativas += 1'} onChange={e => up({ actions: e.target.value || undefined }, 'ac')} /></Field>}
    {flow && <details><summary>O que posso escrever nas condições?</summary><p>Comparações <code>= != &lt; &gt; &lt;= &gt;=</code>, contas <code>+ - * / %</code> e as palavras <code>e</code>, <code>ou</code>, <code>não</code>.</p><p>Textos entre aspas: <code>status = "pago"</code></p><p>Funções: {FUNCTIONS.map(f => <code key={f}>{f}()</code>)}</p></details>}
    <Swatches value={n.color} on={color => up({ color })} />
    <Del label={n.kind === 'frame' ? 'Excluir área' : 'Excluir bloco'} />
  </div>
}
function Link({ e, p }: { e: Edge; p: Page }) {
  const a = p.nodes.find(n => n.id === e.from.node)!, b = p.nodes.find(n => n.id === e.to.node)!
  const up = (f: Partial<Edge>, k = '') => edit(p => patchEdge(p, e.id, f), k && k + e.id)
  if (e.kind === 'rel') {
    const pc = a.columns!.find(c => c.id === e.from.col), cc = b.columns!.find(c => c.id === e.to.col)
    const many = e.ct?.[0] === 'n'
    const setCt = (ct: Card) => edit(p => { const q = patchEdge(p, e.id, { ct }); return cc && !cc.pk ? patchColumn(q, b.id, cc.id, { uq: ct[0] !== 'n' }) : q })
    const toNN = () => edit(p => { const q = removeColumn(p, b.id, e.to.col!); const r = addJunction(q, q.nodes.find(n => n.id === a.id)!, q.nodes.find(n => n.id === b.id)!); return r ? r.page : p }, '', { sel: new Set() })
    return <div className="insp"><h2>Relação</h2>
      <p className="path mono">{b.text}.{cc?.name}<Icon n="swap" s={14} />{a.text}.{pc?.name}</p>
      <Field label={`Cada ${b.text} tem`}><select value={e.cf} onChange={x => cc && edit(p => patchColumn(p, b.id, cc.id, { nn: x.target.value === '1' }))} disabled={cc?.pk}>{(['1', '01'] as Card[]).map(k => <option key={k} value={k}>{CARD_LABEL[k]} em {a.text}</option>)}</select></Field>
      <Field label={`Cada ${a.text} tem`} hint={many ? undefined : 'A coluna fica com valor único para garantir isso.'}><select value={e.ct} onChange={x => setCt(x.target.value as Card)}>{(['n0', 'n1', '01', '1'] as Card[]).map(k => <option key={k} value={k}>{CARD_LABEL[k]} em {b.text}</option>)}</select></Field>
      <Field label={`Ao excluir ${a.text}`}><select value={e.onDelete ?? ''} onChange={x => up({ onDelete: x.target.value || undefined })}><option value="">Impedir se houver registros</option><option value="cascade">Excluir junto (cascade)</option><option value="set null">Deixar a coluna vazia (set null)</option></select></Field>
      <Field label="Nome na linha"><input value={e.label ?? ''} onChange={x => up({ label: x.target.value || undefined }, 'lb')} /></Field>
      {many && a !== b && !cc?.pk && <button className="btn wfull" onClick={toNN}>Transformar em muitos para muitos</button>}
      <Del label="Excluir relação" /></div>
  }
  const dec = a.kind === 'decision'
  return <div className="insp"><h2>Ligação</h2><p className="path">De <b>{a.text}</b> para <b>{b.text}</b></p>
    <Field label={dec ? 'Resultado que segue por aqui' : 'Nome'} hint={dec ? 'Use Sim, Não, um valor como "pago", ou Senão para o restante.' : undefined}><input value={e.label ?? ''} onChange={x => up({ label: x.target.value || undefined }, 'lb')} /></Field>
    {dec && <div className="row">{['Sim', 'Não', 'Senão'].map(l => <button key={l} className="btn s" onClick={() => up({ label: l })}>{l}</button>)}</div>}
    <label className="chk"><input type="checkbox" checked={!!e.dashed} onChange={x => up({ dashed: x.target.checked || undefined })} />Tracejada, só como referência</label>
    {e.dashed && isFlow(a.kind) && isFlow(b.kind) && <small>A simulação não passa por ligações tracejadas.</small>}
    <div className="row"><button className="btn" onClick={() => up({ from: e.to, to: e.from })}><Icon n="swap" s={15} />Inverter</button><button className="btn" disabled={!e.from.side && !e.to.side} onClick={() => up({ from: { ...e.from, side: undefined }, to: { ...e.to, side: undefined } })}>Rota automática</button></div>
    <Del label="Excluir ligação" /></div>
}
const AL: [Align, string, string][] = [['l', 'Alinhar à esquerda', 'M5 4v16M8 7h11v3H8zM8 14h7v3H8z'], ['c', 'Centralizar na horizontal', 'M12 4v16M6 7h12v3H6zM8 14h8v3H8z'], ['r', 'Alinhar à direita', 'M19 4v16M5 7h11v3H5zM9 14h7v3H9z'], ['t', 'Alinhar ao topo', 'M4 5h16M7 8v11h3V8zM14 8v7h3V8z'], ['m', 'Centralizar na vertical', 'M4 12h16M7 6v12h3V6zM14 8v8h3V8z'], ['b', 'Alinhar à base', 'M4 19h16M7 5v11h3V5zM14 9v7h3V9z'], ['dx', 'Distribuir na horizontal', 'M4 5v14M20 5v14M10 8h4v8h-4z'], ['dy', 'Distribuir na vertical', 'M5 4h14M5 20h14M8 10h8v4H8z']]
function Many({ ns, sel }: { ns: Node[]; sel: Set<string> }) {
  const two = ns.length === 2 && ns.every(n => n.kind === 'table') ? ns : null
  const one = (a: Node, b: Node) => edit(p => { const r = planRel(p, { node: a.id }, { node: b.id }); return r ? addRel(p, r).page : p })
  const nn = () => { let ok = true; edit(p => { const r = addJunction(p, two![0], two![1]); ok = !!r; return r ? r.page : p }, '', { sel: new Set() }); if (!ok) toast('As duas tabelas precisam ter chave primária', undefined, true) }
  return <div className="insp"><h2>{sel.size} itens selecionados</h2>
    {two && <div className="field"><span>Relacionar</span><button className="btn wfull" onClick={() => one(two[0], two[1])}>Um {two[0].text}, muitos {two[1].text}</button><button className="btn wfull" onClick={() => one(two[1], two[0])}>Um {two[1].text}, muitos {two[0].text}</button><button className="btn wfull" onClick={nn}>Muitos para muitos</button></div>}
    {ns.length > 1 && <><div className="field"><span>Alinhar</span><div className="aligns">{AL.map(([a, t, d]) => <button key={a} className="ic" title={t} aria-label={t} disabled={a[0] === 'd' && ns.length < 3} onClick={() => edit(p => align(p, sel, a))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d={d} /></svg></button>)}</div></div>
      <button className="btn wfull" onClick={() => edit(p => autoLayout(p, sel))}><Icon n="magic" s={16} />Organizar a seleção</button></>}
    {!!ns.length && <Swatches on={color => edit(p => ({ ...p, nodes: p.nodes.map(n => (sel.has(n.id) ? { ...n, color } : n)) }))} />}
    <Del label="Excluir seleção" /></div>
}
function PageInfo({ p }: { p: Page }) {
  const issues = useMemo(() => review(p), [p]), tables = p.nodes.filter(n => n.kind === 'table').length, flow = p.nodes.filter(n => isFlow(n.kind)).length
  const [d, setD] = useState<Dialect>(() => (localStorage.getItem('dialeto') as Dialect) || 'postgres')
  if (!p.nodes.length) return <div className="insp"><h2>{p.name}</h2><p className="hint">Ao selecionar um bloco, os detalhes dele aparecem aqui.</p><ul className="tips"><li>Para ligar dois blocos, passe o mouse sobre um deles e arraste a bolinha até o outro.</li><li>Entre tabelas, isso cria a chave estrangeira sozinho.</li><li>Tabelas e blocos de fluxo podem ficar na mesma página.</li></ul></div>
  const copySql = async () => { await navigator.clipboard.writeText(toSql(p, d)); toast(`SQL de ${DIALECT[d]} copiado`) }
  return <div className="insp"><h2>{p.name}</h2>
    <p className="hint">{[tables && `${tables} ${tables === 1 ? 'tabela' : 'tabelas'}`, flow && `${flow} ${flow === 1 ? 'bloco' : 'blocos'} de fluxo`, p.edges.length && `${p.edges.length} ${p.edges.length === 1 ? 'ligação' : 'ligações'}`].filter(Boolean).join(', ') || 'Só anotações por enquanto'}</p>
    <button className="btn wfull" onClick={organize}><Icon n="magic" s={16} />Organizar tudo</button>
    {flow > 1 && <button className="btn mark wfull" onClick={enterSim}><Icon n="play" s={16} />Simular este fluxo</button>}
    {(tables > 0 || flow > 1) && <section><h3>Revisão</h3>{issues.length ? <ul className="issues">{issues.map((i, k) => <li key={k}><button className={i.level} onClick={() => reveal(i.id)}><Icon n="warn" s={15} />{i.text}</button></li>)}</ul> : <p className="ok"><Icon n="check" s={15} />Nenhum problema encontrado</p>}</section>}
    {tables > 0 && <section><h3>SQL</h3><div className="row"><select aria-label="Banco de dados" value={d} onChange={e => { setD(e.target.value as Dialect); localStorage.setItem('dialeto', e.target.value) }}>{Object.entries(DIALECT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="btn" onClick={copySql}>Copiar</button></div><pre>{toSql(p, d)}</pre></section>}
  </div>
}
