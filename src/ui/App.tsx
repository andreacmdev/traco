import { useEffect, useRef, useState } from 'react'
import { emptyDoc, emptyPage, FLOW, KIND_LABEL, parseDoc, uid, type Kind } from '../core/model'
import { copy, paste, remove, withContents } from '../core/ops'
import { TEMPLATES, docFrom } from '../core/templates'
import { fromSql } from '../core/sql'
import { autoLayout } from '../core/layout'
import { dirty, clipboard, edit, editDoc, enterSim, fail, fitView, get, goPage, guard, leaveSim, loadDoc, open, page, play, redo, restart, save, set, stepBy, take, toast, undo, usePage, useS, zoomTo } from '../store'
import { Canvas } from './Canvas'
import { Inspector } from './Inspector'
import { SimDock, SimPanel } from './Sim'
import { ExportDialog } from './Export'
import { Thumb } from './Thumb'
import { Icon, Logo } from './icons'
import { AgentBar, AgentPanel, BuildCaption, Connect, Proposals } from './Agent'
import { Library } from './Library'
import { closeProposal, saveAll, startAgents, useful } from '../agent'

const TOOLS: { name: string; kinds: Kind[] }[] = [{ name: 'Banco', kinds: ['table'] }, { name: 'Fluxo', kinds: FLOW }, { name: 'Livre', kinds: ['text', 'note', 'frame'] }]
const KEYS: Record<string, Kind | 'select' | 'hand'> = { v: 'select', h: 'hand', t: 'table', i: 'start', f: 'end', p: 'process', d: 'decision', e: 'io', b: 'db', x: 'text', n: 'note', a: 'frame' }
const keyOf = (k: string) => Object.entries(KEYS).find(([, v]) => v === k)?.[0].toUpperCase()
const typing = (e: Event) => e.target instanceof HTMLElement && (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable)
export const newDoc = () => guard(() => { loadDoc(emptyDoc(), null); toast('Clique duas vezes na área para criar o primeiro bloco') })

export function App() {
  const dark = useS(s => s.dark), mode = useS(s => s.mode), modal = useS(s => s.modal), rev = useS(s => s.rev), one = useS(s => s.sel.size > 0)
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('dark', dark ? '1' : '0'); window.desk.theme(dark) }, [dark])
  useEffect(() => {
    window.desk.onOpen(d => guard(() => take(d)))
    window.desk.onAskClose(async () => { closeProposal(); await saveAll(); if (!dirty()) { window.desk.draft.clear().finally(() => window.desk.closeNow()); return } guard(() => { window.desk.draft.clear().finally(() => window.desk.closeNow()) }) })
    ;(async () => {
      if (await window.desk.ready()) return startAgents()
      const t = await window.desk.draft.read()
      if (t) try {
        const d = JSON.parse(t), doc = parseDoc(JSON.stringify(d.doc))
        if (doc.pages.some(p => p.nodes.length)) { loadDoc(doc, null, false); toast('Recuperamos o diagrama que não tinha sido salvo') }
      } catch { window.desk.draft.clear() }
      startAgents()
    })()
    const key = (e: KeyboardEvent) => {
      const s = get(), c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
      if (s.ask) { if (k === 'escape') set({ ask: null }); return }
      if (c && k === 's') { e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.(); save(e.shiftKey); return }
      if (c && k === 'o') { e.preventDefault(); open(); return }
      if (c && k === 'l') { e.preventDefault(); if (s.modal !== 'export') set({ modal: 'library', playing: false }); return }
      if (c && k === 'n') { e.preventDefault(); newDoc(); return }
      if (c && k === 'e') { e.preventDefault(); if (page().nodes.length) set({ modal: 'export', playing: false }); return }
      if (k === 'escape' && s.modal) { if (s.modal !== 'export') set({ modal: null }); return }
      if (s.modal || typing(e)) return
      if (c && k === '0') { e.preventDefault(); set({ view: fitView() }); return }
      if (c && (k === '+' || k === '=')) { e.preventDefault(); zoomTo(s.view.z * 1.2); return }
      if (c && k === '-') { e.preventDefault(); zoomTo(s.view.z / 1.2); return }
      if (k === 'f5') { e.preventDefault(); if (s.mode === 'sim') play(); else enterSim(); return }
      if (s.mode === 'sim') {
        if (e.target instanceof HTMLButtonElement && (k === ' ' || k === 'enter')) return
        if (k === ' ') { e.preventDefault(); play() } else if (k === 'arrowright') stepBy(1); else if (k === 'arrowleft') stepBy(-1); else if (k === 'r') restart(); else if (k === 'escape') leaveSim()
        return
      }
      if (c && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
      if (c && k === 'y') { e.preventDefault(); redo(); return }
      if (c && k === 'a') { e.preventDefault(); const p = page(); set({ sel: new Set([...p.nodes, ...p.edges].map(x => x.id)) }); return }
      if (c && (k === 'c' || k === 'x')) { const p = page(), ids = withContents(p, s.sel); if (ids.size) { clipboard.set(copy(p, ids)); if (k === 'x') edit(p => remove(p, ids), '', { sel: new Set() }) } return }
      if (c && (k === 'v' || k === 'd')) { e.preventDefault(); const p = page(), cl = k === 'd' ? copy(p, withContents(p, s.sel)) : clipboard.get(); if (cl?.nodes.length) { const o = k === 'd' ? 32 : clipboard.next() * 32; const r = paste(p, cl, o, o); edit(() => r.page, '', { sel: r.ids }) } return }
      if (c || e.altKey) return
      if (k === 'delete' || k === 'backspace') { if (s.sel.size) edit(p => remove(p, s.sel), '', { sel: new Set() }) }
      else if (k.startsWith('arrow') && s.sel.size) { e.preventDefault(); const n = e.shiftKey ? 24 : 4, dx = k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, dy = k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0, ids = withContents(page(), s.sel); edit(p => ({ ...p, nodes: p.nodes.map(m => (ids.has(m.id) ? { ...m, x: m.x + dx, y: m.y + dy } : m)) }), 'nudge') }
      else if (k === 'escape') set({ sel: new Set(), tool: 'select', quick: null })
      else if (k === 'enter' && s.sel.size === 1) { e.preventDefault(); const id = [...s.sel][0]; set({ edit: { id, part: page().nodes.some(n => n.id === id) ? 'text' : 'label' } }) }
      else if (k === '?') set({ modal: 'keys' })
      else if (KEYS[k]) set({ tool: KEYS[k], quick: null })
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return (
    <div className="app" onDragOver={e => e.preventDefault()} onDrop={async e => { const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); if (/\.sql$/i.test(f.name)) { importSql(await f.text(), f.name.replace(/\.sql$/i, '')); return } try { const d = await window.desk.openDropped(f); if (d) guard(() => take(d)); else toast('Solte aqui um arquivo .traco ou .sql', undefined, true) } catch (x) { fail(x, 'Não foi possível abrir.') } }}>
      <Bar /><AgentBar />
      <main className={mode}>
        {mode === 'draw' && <Tools />}
        <div className="stage"><Canvas />{mode === 'draw' && <Empty />}<BuildCaption /></div>
        <aside>{mode === 'draw' ? <>{rev && <AgentPanel />}{(!rev || one) && <Inspector />}</> : <SimPanel />}</aside>
      </main>
      {mode === 'sim' && <SimDock />}
      <Foot />
      {modal === 'home' && <Home />}{modal === 'export' && <ExportDialog />}{modal === 'import' && <Import />}{modal === 'keys' && <Keys />}{modal === 'props' && <Proposals />}{modal === 'connect' && <Connect />}{modal === 'library' && <Library />}
      <Confirm /><Toast />
    </div>
  )
}
function Bar() {
  const name = useS(s => s.doc.name), mode = useS(s => s.mode), mod = useS(s => dirty(s)), dark = useS(s => s.dark), past = useS(s => s.past.length), fut = useS(s => s.future.length), p = usePage(), np = useS(s => useful(s).length)
  const [menu, setMenu] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!menu) return; const f = (e: Event) => { if (!(e instanceof KeyboardEvent) ? !ref.current?.contains(e.target as HTMLElement) : e.key === 'Escape') setMenu(false) }; addEventListener('pointerdown', f); addEventListener('keydown', f); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', f) } }, [menu])
  const go = (f: () => void) => () => { setMenu(false); f() }
  return <header>
    <div className="menu" ref={ref}>
      <button className="brand" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Logo />Traço<Icon n="down" s={14} /></button>
      {menu && <div className="pop" role="menu">
        <button role="menuitem" onClick={go(newDoc)}>Novo diagrama<kbd>Ctrl N</kbd></button>
        <button role="menuitem" onClick={go(open)}>Abrir<kbd>Ctrl O</kbd></button>
        <button role="menuitem" onClick={go(() => set({ modal: 'home' }))}>Recentes e modelos</button>
        <button role="menuitem" onClick={go(() => set({ modal: 'library' }))}>Biblioteca<kbd>Ctrl L</kbd></button><hr />
        <button role="menuitem" onClick={go(() => save())}>Salvar<kbd>Ctrl S</kbd></button>
        <button role="menuitem" onClick={go(() => save(true))}>Salvar como<kbd>Ctrl Shift S</kbd></button><hr />
        <button role="menuitem" onClick={go(() => set({ modal: 'import' }))}>Importar SQL</button>
        <button role="menuitem" disabled={!p.nodes.length} onClick={go(() => set({ modal: 'export', playing: false }))}>Exportar<kbd>Ctrl E</kbd></button><hr />
        <button role="menuitem" onClick={go(() => set({ modal: 'connect' }))}>Conectar um agente</button>
        <button role="menuitem" onClick={go(() => set({ modal: 'props' }))}>Propostas dos agentes{np > 0 && <kbd>{np}</kbd>}</button><hr />
        <button role="menuitem" onClick={go(() => set({ modal: 'keys' }))}>Atalhos do teclado<kbd>?</kbd></button>
      </div>}
    </div>
    <span className="fname">{name}{mod && <i title="Alterações não salvas" />}</span>
    {mode === 'draw' && <><button className="ic" title="Desfazer (Ctrl Z)" aria-label="Desfazer" disabled={!past} onClick={undo}><Icon n="undo" /></button><button className="ic" title="Refazer (Ctrl Y)" aria-label="Refazer" disabled={!fut} onClick={redo}><Icon n="redo" /></button></>}
    <div className="seg" role="tablist"><button role="tab" aria-selected={mode === 'draw'} onClick={() => mode !== 'draw' && leaveSim()}>Desenhar</button><button role="tab" aria-selected={mode === 'sim'} title="Simular (F5)" onClick={() => mode !== 'sim' && enterSim()}>Simular</button></div>
    <span className="grow" />
    <button className="ic" title={dark ? 'Usar tema claro' : 'Usar tema escuro'} aria-label="Alternar tema" onClick={() => set({ dark: !dark })}><Icon n={dark ? 'sun' : 'moon'} /></button>
    <button className="btn solid" disabled={!p.nodes.length} onClick={() => set({ modal: 'export', playing: false })}><Icon n="export" s={16} />Exportar</button>
  </header>
}
function Tools() {
  const tool = useS(s => s.tool)
  return <nav className="tools" aria-label="Ferramentas">
    <div className="pair"><button aria-pressed={tool === 'select'} title="Selecionar (V)" aria-label="Selecionar" onClick={() => set({ tool: 'select' })}><Icon n="select" /></button><button aria-pressed={tool === 'hand'} title="Mover a tela (H ou espaço)" aria-label="Mover a tela" onClick={() => set({ tool: 'hand' })}><Icon n="hand" /></button></div>
    {TOOLS.map(g => <section key={g.name}><h2>{g.name}</h2>{g.kinds.map(k => <button key={k} aria-pressed={tool === k} draggable onDragStart={e => { e.dataTransfer.setData('text/traco-kind', k); e.dataTransfer.effectAllowed = 'copy' }} title={`${KIND_LABEL[k]}${keyOf(k) ? ` (${keyOf(k)})` : ''}. Clique ou arraste para o desenho`} onClick={() => set({ tool: tool === k ? 'select' : k })}><Icon n={k} />{KIND_LABEL[k]}</button>)}</section>)}
  </nav>
}
function Empty() {
  const n = usePage().nodes.length, modal = useS(s => s.modal)
  if (n || modal) return null
  return <div className="empty"><p>Clique duas vezes em qualquer lugar para começar com uma tabela, ou escolha um bloco à esquerda.</p><div className="row"><button className="btn" onClick={() => set({ modal: 'import' })}>Importar SQL</button><button className="btn" onClick={() => set({ modal: 'home' })}>Ver modelos</button></div></div>
}
function Foot() {
  const pages = useS(s => s.doc.pages), id = useS(s => s.pageId), z = useS(s => s.view.z), [ren, setRen] = useState<string | null>(null)
  const add = () => { const p = emptyPage(`Página ${pages.length + 1}`); editDoc(d => ({ ...d, pages: [...d.pages, p] })); goPage(p.id); if (get().mode === 'sim') leaveSim() }
  const del = (pid: string) => { const i = pages.findIndex(p => p.id === pid); if (id === pid) goPage(pages[i ? i - 1 : 1].id); editDoc(d => ({ ...d, pages: d.pages.filter(p => p.id !== pid) })); toast('Página excluída', { label: 'Desfazer', run: undo }) }
  const dup = () => { const p = page(), e = { ...emptyPage(`${p.name} (cópia)`), scenarios: p.scenarios.map(s => ({ ...s, id: uid() })) }, r = paste(e, { nodes: p.nodes, edges: p.edges }, 0, 0).page; editDoc(d => ({ ...d, pages: [...d.pages, r] })); goPage(r.id) }
  return <footer>
    <div className="tabs" role="tablist" aria-label="Páginas">{pages.map(p => ren === p.id
      ? <input key={p.id} autoFocus defaultValue={p.name} aria-label="Nome da página" onFocus={e => e.target.select()} onBlur={e => { const v = e.target.value.trim(); setRen(null); if (v && v !== p.name) editDoc(d => ({ ...d, pages: d.pages.map(q => (q.id === p.id ? { ...q, name: v } : q)) })) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = p.name; e.currentTarget.blur() } }} />
      : <span key={p.id} className={p.id === id ? 'tab on' : 'tab'}><button role="tab" aria-selected={p.id === id} title="Clique duas vezes para renomear" onClick={() => goPage(p.id)} onDoubleClick={() => setRen(p.id)}>{p.name}</button>{p.id === id && pages.length > 1 && <button className="tx" aria-label={`Excluir ${p.name}`} title="Excluir página" onClick={() => del(p.id)}><Icon n="x" s={12} /></button>}</span>)}
      <button className="ic s" title="Nova página" aria-label="Nova página" onClick={add}><Icon n="plus" s={15} /></button>
      <button className="lnk" onClick={dup}>Duplicar página</button></div>
    <span className="grow" />
    <button className="ic s" aria-label="Diminuir zoom" onClick={() => zoomTo(z / 1.2)}>−</button><button className="zoom" title="Voltar a 100%" onClick={() => zoomTo(1)}>{Math.round(z * 100)}%</button><button className="ic s" aria-label="Aumentar zoom" onClick={() => zoomTo(z * 1.2)}>+</button>
    <button className="ic s" title="Ver tudo (Ctrl 0)" aria-label="Ver tudo" onClick={() => set({ view: fitView() })}><Icon n="fit" s={15} /></button>
  </footer>
}
export function Modal({ title, children, onClose, wide }: { title: string; children: React.ReactNode; onClose?: () => void; wide?: boolean }) {
  const r = useRef<HTMLDivElement>(null)
  useEffect(() => { const old = document.activeElement as HTMLElement | null; if (!r.current?.contains(old)) r.current?.focus(); return () => old?.focus?.() }, [])
  return <div className="veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose?.() }}><div ref={r} tabIndex={-1} className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal aria-label={title}
    onKeyDown={e => { if (e.key !== 'Tab') return; const f = [...r.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea')]; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault() } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault() } }}>
    <div className="mhead"><h1>{title}</h1>{onClose && <button className="ic" aria-label="Fechar" onClick={onClose}><Icon n="x" /></button>}</div>{children}</div></div>
}
function Home() {
  const [rec, setRec] = useState<{ path: string; name: string; dir: string; page: ReturnType<typeof page> }[] | null>(null)
  const [tpl] = useState(() => TEMPLATES.map(t => ({ ...t, page: t.make() })))
  useEffect(() => { window.desk.recents().then(l => setRec(l.flatMap(r => { try { return [{ ...r, page: parseDoc(r.text).pages[0] }] } catch { return [] } }).slice(0, 6))) }, [])
  const reopen = (p: string) => guard(async () => { const d = await window.desk.openRecent(p); if (d) take(d); else toast('Esse arquivo não está mais no lugar', undefined, true) })
  return <Modal title="O que vamos desenhar?" wide onClose={() => set({ modal: null })}>
    <div className="starts"><button onClick={newDoc}><Icon n="plus" s={22} /><b>Diagrama em branco</b><span>Tabelas, fluxo ou os dois</span></button><button onClick={open}><Icon n="file" s={22} /><b>Abrir arquivo</b><span>Diagramas .traco salvos</span></button><button onClick={() => set({ modal: 'library' })}><Icon n="library" s={22} /><b>Biblioteca</b><span>Busque no que já desenhou</span></button><button onClick={() => set({ modal: 'import' })}><Icon n="table" s={22} /><b>Começar por um SQL</b><span>O ERD sai pronto dos create table</span></button></div>
    {!!rec?.length && <><h2>Recentes</h2><div className="cards">{rec.map(r => <button key={r.path} title={r.path} onClick={() => reopen(r.path)}><Thumb page={r.page} /><b>{r.name}</b><span>{r.dir}</span></button>)}</div></>}
    <h2>Exemplos para abrir e mexer</h2>
    <div className="cards">{tpl.map(t => <button key={t.id} onClick={() => guard(() => { loadDoc(docFrom(t.name, [t.make()]), null) })}><Thumb page={t.page} /><b>{t.name}</b><span>{t.about}</span></button>)}</div>
  </Modal>
}
export function importSql(sql: string, name = 'Banco'): string | null {
  const r = fromSql(sql, name)
  if (!r.tables) return 'Nenhum comando create table foi encontrado nesse texto.'
  const p = autoLayout(r.page), cur = page(), here = !cur.nodes.length
  if (get().mode === 'sim') leaveSim()
  const q = here ? { ...p, id: cur.id } : p
  editDoc(d => ({ ...d, pages: here ? d.pages.map(x => (x.id === cur.id ? q : x)) : [...d.pages, q] }), { modal: null })
  if (!here) goPage(q.id)
  set({ view: fitView(q), sel: new Set() })
  toast(`${r.tables} ${r.tables === 1 ? 'tabela importada' : 'tabelas importadas'}, ${r.relations} ${r.relations === 1 ? 'relação' : 'relações'}${r.skipped.length ? `. ${r.skipped.length} comando(s) não reconhecido(s)` : ''}`)
  return null
}
function Import() {
  const [t, setT] = useState(''), [err, setErr] = useState<string | null>(null)
  return <Modal title="Importar SQL" wide onClose={() => set({ modal: null })}>
    <p className="hint">Cole os comandos <code>create table</code> de PostgreSQL, Supabase, MySQL, SQL Server ou SQLite. As relações vêm das chaves estrangeiras.</p>
    <textarea className="code" autoFocus spellCheck={false} aria-label="Script SQL" value={t} onChange={e => { setT(e.target.value); setErr(null) }} placeholder={'create table clientes (\n  id uuid primary key,\n  nome text not null\n);'} />
    {err && <p className="bad">{err}</p>}
    <div className="row end"><label className="btn">Escolher arquivo .sql<input type="file" accept=".sql,.txt" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) { setT(await f.text()); setErr(null) } }} /></label><button className="btn solid" disabled={!t.trim()} onClick={() => setErr(importSql(t))}>Criar ERD</button></div>
  </Modal>
}
const HELP: [string, [string, string][]][] = [
  ['Desenhar', [['Duplo clique', 'Criar bloco ou editar texto'], ['Arrastar a bolinha', 'Ligar dois blocos'], ['T, D, P, E, B', 'Tabela, decisão, processo, entrada, banco'], ['I, F', 'Início e fim'], ['X, N, A', 'Texto, nota e área'], ['Enter', 'Editar o selecionado'], ['Alt ao arrastar', 'Ignorar o alinhamento automático']]],
  ['Tela', [['Roda do mouse', 'Rolar'], ['Ctrl e roda', 'Aproximar ou afastar'], ['Espaço e arrastar', 'Mover a tela'], ['Ctrl 0', 'Ver tudo']]],
  ['Edição', [['Ctrl L', 'Abrir a biblioteca'], ['Ctrl Z, Ctrl Y', 'Desfazer e refazer'], ['Ctrl C, V, X, D', 'Copiar, colar, recortar, duplicar'], ['Setas', 'Mover o selecionado'], ['Delete', 'Excluir']]],
  ['Simulação', [['F5', 'Simular'], ['Espaço', 'Tocar ou pausar'], ['Setas', 'Passo anterior e próximo'], ['R', 'Recomeçar']]],
]
const Keys = () => <Modal title="Atalhos do teclado" wide onClose={() => set({ modal: null })}><div className="keys">{HELP.map(([t, l]) => <section key={t}><h2>{t}</h2><dl>{l.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>)}</div></Modal>
function Confirm() {
  const a = useS(s => s.ask)
  if (!a) return null
  return <Modal title={a.title}><p className="hint">{a.text}</p><div className="row end"><button className="btn" onClick={() => set({ ask: null })}>Cancelar</button><button className="btn danger" onClick={() => a.go('drop')}>Não salvar</button><button className="btn solid" autoFocus onClick={() => a.go('save')}>Salvar</button></div></Modal>
}
function Toast() {
  const t = useS(s => s.toast)
  return <div aria-live="polite">{t && <div className={'toast' + (t.bad ? ' err' : '')}>{t.text}{t.act && <button onClick={() => { t.act!.run(); set({ toast: null }) }}>{t.act.label}</button>}{t.bad && <button onClick={() => set({ toast: null })}>Fechar</button>}</div>}</div>
}
