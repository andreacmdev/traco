import { useEffect, useMemo, useRef, useState } from 'react'
import { handEdits, outcomes, type Proposal, type Status } from '../core/agent'
import { closeProposal, current, decide, keepProposal, openProposal, runScenario, setMap, setComment, setGeneral, useful } from '../agent'
import { get, goPage, guard, loadDoc, reveal, set, toast, useS, usePage } from '../store'
import { Modal } from './App'
import { Icon } from './icons'

const STATUS: Record<Status, string> = { desenhando: 'Desenhando', aguardando: 'Esperando você', aprovada: 'Aprovada', ajustes: 'Ajustes enviados', recusada: 'Recusada' }
const flat = (s: string) => s.replace(/\s*\n\s*/g, ' ')
const filled = (r: Proposal) => Object.entries(r.comments).filter(([, t]) => t.trim())

/** Faixa da proposta: some quando não há nada de um agente para ver. */
export function AgentBar() {
  const r = useS(s => current(s)), call = useS(s => s.props.find(p => p.id === s.call && p.id !== s.rev))
  const [sure, setSure] = useState(false)
  useEffect(() => setSure(false), [r?.id, r?.status])
  if (!r) return call ? <div className="agent call" role="status"><Icon n="agent" /><p><b>{call.agent}</b> {call.status === 'aguardando' ? 'espera sua aprovação em' : 'está desenhando'} <b>{call.title}</b></p><span className="grow" /><button className="btn" onClick={() => set({ call: null })}>Agora não</button><button className="btn mark" onClick={() => { set({ call: null }); openProposal(call.id, call.status === 'desenhando') }}>Ver proposta</button></div> : null
  const has = !!r.general.trim() || filled(r).length > 0, wait = r.status === 'aguardando'
  const adjust = () => { if (has) return decide('ajustes'); set({ sel: new Set(), mode: 'draw', tl: null, playing: false, waiting: false }); setTimeout(() => document.getElementById('geral')?.focus()); toast('Escreva o que precisa mudar, no geral ou em um bloco') }
  return <div className="agent" role="status">
    <Icon n="agent" /><p><b>{r.title}</b><span>{r.agent}{r.version > 1 ? `, versão ${r.version}` : ''}</span></p><em className={'st ' + r.status}>{r.map && r.status === 'aprovada' ? 'Confirmado' : STATUS[r.status]}</em>
    <span className="grow" />
    <button className="btn" onClick={closeProposal}>Voltar ao meu diagrama</button>
    {wait && (sure ? <><button className="btn danger" onClick={() => decide('recusada')}>Confirmar recusa</button><button className="btn" onClick={() => setSure(false)}>Cancelar</button></> : <><button className="btn danger" onClick={() => setSure(true)}>Recusar</button><button className="btn" onClick={adjust}>Pedir ajustes</button><button className="btn mark" onClick={() => decide('aprovada')}><Icon n="check" s={16} />{r.map ? 'Confirmar mapa' : 'Aprovar'}</button></>)}
    {r.status === 'aprovada' && <button className="btn mark" onClick={() => { const doc = get().doc; keepProposal(() => guard(() => { loadDoc({ ...doc, name: r.title }, null, false); toast('Agora é um diagrama seu. Salve com Ctrl S') })) }}>Usar como meu diagrama</button>}
  </div>
}
/** O que o agente explicou e o que o usuário quer responder. */
export function AgentPanel() {
  const r = useS(s => current(s)), p = usePage(), sel = useS(s => s.sel), doc = useS(s => s.doc)
  const outs = useMemo(() => outcomes(p), [p]), hand = useMemo(() => (r ? handEdits({ ...r, doc }) : []), [r?.sent, doc])
  if (!r) return null
  const n = sel.size === 1 ? p.nodes.find(n => sel.has(n.id)) : undefined, key = n && `${p.id}/${n.id}`, open = r.status === 'aguardando' || r.status === 'desenhando', notes = filled(r)
  const go = (k: string) => { const i = k.indexOf('/'); goPage(k.slice(0, i)); reveal(k.slice(i + 1)) }
  const title = (k: string) => { const i = k.indexOf('/'); return flat(doc.pages.find(q => q.id === k.slice(0, i))?.nodes.find(m => m.id === k.slice(i + 1))?.text ?? 'Bloco removido') }
  if (n && key) return <div className="insp talk"><section>
    <h2>{flat(n.text)}</h2>{r.why[key] && <p>{r.why[key]}</p>}
    {(open || r.comments[key]) && <label className="field"><span>Seu comentário neste bloco</span><textarea rows={3} readOnly={!open} value={r.comments[key] ?? ''} placeholder="O que o agente deve mudar aqui?" onChange={e => setComment(key, e.target.value)} /></label>}
  </section></div>
  return <div className="insp talk">
    {r.summary && <section><h2>{r.map ? 'Como funciona hoje' : 'O que será construído'}</h2><p className="pre">{r.summary}</p></section>}
    {open && <label className="chk"><input type="checkbox" checked={!!r.map} onChange={e => setMap(e.target.checked)} />É só um mapa do que já existe</label>}
    {open && r.map && <p className="hint">Confirmar o mapa não autoriza o agente a mudar código.</p>}
    {!r.summary && <section><h2>{r.title}</h2><p className="hint">{r.agent} ainda está desenhando. A aprovação é liberada quando a proposta ficar pronta.</p></section>}
    {!!(r.changed.length || r.removed.length) && <section><h3>Mudou nesta versão</h3><ul className="notes">{r.changed.map(k => <li key={k}><button onClick={() => go(k)}>{title(k)}</button></li>)}{r.removed.map((t, i) => <li key={'r' + i} className="gone">{t} (removido)</li>)}</ul></section>}
    {!!outs.length && <section><h3>Veja a lógica rodando</h3><div className="scs outs">{outs.map(o => <button key={o.id} onClick={() => runScenario(o.id)}><Icon n="play" s={13} /><span><b>{o.name}</b><small className={o.bad ? 'bad' : ''}>{o.text}</small></span></button>)}</div></section>}
    {p.nodes.some(n => n.kind === 'table' && n.comment) && <section><h3>Regras e descrições das tabelas</h3><ul className="notes">{p.nodes.filter(n => n.kind === 'table' && n.comment).map(n => <li key={n.id}><button onClick={() => reveal(n.id)}><b>{n.text}</b><span className="pre">{n.comment}</span></button></li>)}</ul></section>}
    <section><h3>Seus comentários</h3>{notes.length > 0 && <ul className="notes">{notes.map(([k, t]) => <li key={k}><button onClick={() => go(k)}><b>{title(k)}</b><span>{t}</span></button></li>)}</ul>}
      {open ? <label className="field"><span className="sr">Comentário geral</span><textarea id="geral" rows={4} value={r.general} placeholder="Comentário geral para o agente" onChange={e => setGeneral(e.target.value)} /></label> : r.general ? <p className="pre">{r.general}</p> : !notes.length && <p className="hint">Nenhum comentário.</p>}
      {open && <p className="hint">Selecione um bloco para comentar só nele. Você também pode mudar o desenho; o agente recebe a sua versão.</p>}</section>
    {!!hand.length && <section><h3>Você mudou no desenho</h3><ul className="notes">{hand.map((t, i) => <li key={i}>{t}</li>)}</ul></section>}
  </div>
}
/** Legenda durante a montagem: qual bloco apareceu e por quê. */
export function BuildCaption() {
  const b = useS(s => s.build), r = useS(s => current(s)), p = usePage(), [id, setId] = useState<string | null>(null)
  useEffect(() => { if (!b) return; const t = setInterval(() => { const f = b.plan.at((performance.now() - b.t0) * b.rate); setId([...b.plan.order].reverse().find(i => (f.nodes.get(i) ?? 0) > 0) ?? null) }, 80); return () => clearInterval(t) }, [b])
  if (!b || !r) return null
  const n = p.nodes.find(n => n.id === id)
  return <div className="cap" aria-live="off"><b>{n ? flat(n.text) : r.title}</b>{n && r.why[`${p.id}/${n.id}`] && <span>{r.why[`${p.id}/${n.id}`]}</span>}</div>
}
export function Proposals() {
  const l = useS(s => s.props), list = useful({ ...get(), props: l })
  return <Modal title="Propostas dos agentes" onClose={() => set({ modal: null })}>
    {list.length ? <div className="plist">{list.map(p => <button key={p.id} onClick={() => { set({ modal: null, call: null }); openProposal(p.id) }}><b>{p.title}</b><em className={'st ' + p.status}>{STATUS[p.status]}</em><span>{p.agent}, {new Date(p.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></button>)}</div>
      : <><p className="hint">Quando um agente desenhar uma funcionalidade aqui, ela aparece nesta lista.</p><div className="row end"><button className="btn solid" onClick={() => set({ modal: 'connect' })}>Conectar um agente</button></div></>}
  </Modal>
}
const ASK = 'Antes de escrever código, desenhe no Traço o banco e a lógica desta funcionalidade e espere a minha aprovação: '
type Way = { name: string; how: string; text: string }
export function Connect() {
  const [s, setS] = useState<{ command: string; script: string } | null>(null), [i, setI] = useState(0), box = useRef<HTMLPreElement>(null)
  useEffect(() => { window.desk.agent.setup().then(setS) }, [])
  if (!s) return null
  const env = { ELECTRON_RUN_AS_NODE: '1' }, base = { command: s.command, args: [s.script], env }, js = (o: unknown) => JSON.stringify(o, null, 2)
  const ways: Way[] = [
    { name: 'Claude Code', how: 'Rode no terminal, uma única vez. Depois abra uma sessão nova do Claude Code.', text: `claude mcp add traco "${s.command}" "${s.script}" --scope user --env ELECTRON_RUN_AS_NODE=1` },
    { name: 'Codex', how: 'Cole no fim do arquivo .codex\\config.toml, na sua pasta de usuário, e reinicie o Codex.', text: `[mcp_servers.traco]\ncommand = '${s.command}'\nargs = ['${s.script}']\ntool_timeout_sec = 120\n\n[mcp_servers.traco.env]\nELECTRON_RUN_AS_NODE = "1"` },
    { name: 'Copilot', how: 'No VS Code, crie o arquivo .vscode\\mcp.json no projeto e use o Copilot no modo agente.', text: js({ servers: { traco: { type: 'stdio', ...base } } }) },
    { name: 'Outro agente', how: 'A maioria dos agentes com suporte a MCP, como o Cursor, aceita este formato.', text: js({ mcpServers: { traco: base } }) },
  ]
  const w = ways[i], copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast('Copiado'), () => toast('Não foi possível copiar. Selecione o texto e use Ctrl C', undefined, true))
  return <Modal title="Conectar um agente de código" wide onClose={() => set({ modal: null })}>
    <p className="hint">O agente desenha a lógica aqui, você vê rodando e só depois de aprovar ele escreve o código. Ele também pode ler o diagrama aberto e os da sua biblioteca.</p>
    <div className="ways" role="tablist">{ways.map((x, k) => <button key={x.name} role="tab" aria-selected={k === i} onClick={() => setI(k)}>{x.name}</button>)}</div>
    <div className="step"><h2>Conecte</h2><p className="hint">{w.how}</p><pre ref={box}>{w.text}</pre><button className="btn solid" onClick={() => copy(w.text)}>Copiar</button></div>
    <div className="step"><h2>Peça a funcionalidade assim</h2><pre className="soft">{ASK}<i>login com código por e-mail</i></pre><button className="btn" onClick={() => copy(ASK)}>Copiar pedido</button></div>
  </Modal>
}
