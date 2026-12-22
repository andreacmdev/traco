import { useEffect, useMemo, useState } from 'react'
import { fileOld } from '../agent'
import { hitsFor, library, moveFile, openFromLib, trashFile, type Lib, type LibFile } from '../library'
import { fail, get, set, toast, useS } from '../store'
import { Modal } from './App'
import { Icon } from './icons'
import { Thumb } from './Thumb'

const ALL = '\0'
const count = (f: LibFile) => { const n = f.doc.pages.flatMap(p => p.nodes), t = n.filter(x => x.kind === 'table').length, b = n.length - t; return [t && `${t} ${t === 1 ? 'tabela' : 'tabelas'}`, b && `${b} ${b === 1 ? 'bloco' : 'blocos'}`].filter(Boolean).join(', ') || 'Vazio' }
export function Library() {
  const [lib, setLib] = useState<Lib | null>(null), [q, setQ] = useState(''), [dir, setDir] = useState(ALL), [act, setAct] = useState<{ rel: string; k: 'menu' | 'name' | 'move' | 'del' } | null>(null), [nf, setNf] = useState(false), [max, setMax] = useState(48), [old, setOld] = useState(0)
  const pend = useS(s => s.props).filter(p => p.status === 'aprovada' && !p.file && p.doc.pages.length).length
  const load = () => library().then(setLib, e => fail(e, 'Não foi possível ler a biblioteca.'))
  useEffect(() => { load(); addEventListener('focus', load); return () => removeEventListener('focus', load) }, [old])
  useEffect(() => setMax(48), [q, dir])
  const inDir = useMemo(() => (lib?.files ?? []).filter(f => dir === ALL || (dir === '' ? f.folder === '' : f.folder === dir || f.folder.startsWith(dir + '/'))), [lib, dir])
  const found = useMemo(() => hitsFor(inDir, q), [inDir, q])
  const run = async (f: () => Promise<unknown>) => { try { await f(); setAct(null); await load() } catch (e) { fail(e, '') } }
  const begin = (f: () => Promise<string | null>) => run(async () => { if (await f()) { const n = await fileOld(); toast(n ? `Biblioteca pronta, com ${n} ${n === 1 ? 'proposta aprovada' : 'propostas aprovadas'}` : 'Biblioteca pronta'); setOld(x => x + 1) } })
  const close = () => set({ modal: get().path || get().doc.pages.some(p => p.nodes.length) ? null : 'home' })
  if (!lib) return null
  if (!lib.root || lib.lost) return <Modal title={lib.lost ? 'A pasta da biblioteca não foi encontrada' : 'Crie a sua biblioteca'} onClose={close}>
    <p className="hint">{lib.lost ? `O Traço procurou em ${lib.root}. A pasta pode ter sido movida, renomeada ou estar em um disco desconectado.` : 'Uma pasta no seu computador para guardar os diagramas por projeto e procurar dentro deles. As propostas que você aprovar vão para lá sozinhas.'}</p>
    {!lib.lost && <p className="path">{lib.suggest}</p>}
    <div className="row end"><button className="btn" onClick={() => begin(window.desk.lib.choose)}>{lib.lost ? 'Escolher a pasta' : 'Usar outra pasta'}</button>{!lib.lost && <button className="btn solid" onClick={() => begin(window.desk.lib.create)}>Criar aqui</button>}</div>
  </Modal>
  const n = (d: string) => lib.files.filter(f => f.folder === d || f.folder.startsWith(d + '/')).length, loose = lib.files.filter(f => !f.folder).length
  return <Modal title="Biblioteca" wide onClose={close}>
    <div className="lib">
      <nav aria-label="Pastas">
        <button aria-pressed={dir === ALL} onClick={() => setDir(ALL)}>Tudo<i>{lib.files.length}</i></button>
        {lib.folders.map(d => <button key={d} aria-pressed={dir === d} title={d} style={{ paddingLeft: 10 + (d.split('/').length - 1) * 14 }} onClick={() => setDir(d)}><span>{d.split('/').pop()}</span><i>{n(d)}</i></button>)}
        {loose > 0 && lib.folders.length > 0 && <button aria-pressed={dir === ''} onClick={() => setDir('')}>Sem pasta<i>{loose}</i></button>}
        {nf ? <input autoFocus aria-label="Nome da pasta" placeholder="Nome do projeto" onBlur={e => { const v = e.target.value.trim(); setNf(false); if (v) run(async () => setDir(await window.desk.lib.folder(v))) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); e.currentTarget.value = ''; e.currentTarget.blur() } }} /> : <button className="new" onClick={() => setNf(true)}><Icon n="plus" s={14} />Nova pasta</button>}
        <span className="grow" /><button className="lnk" onClick={() => window.desk.lib.show()}>Abrir no Windows</button><button className="lnk" onClick={() => begin(window.desk.lib.choose)}>Trocar de pasta</button>
      </nav>
      <section>
        <input type="search" autoFocus value={q} aria-label="Buscar" placeholder="Busque por tabela, coluna, bloco, condição ou nome" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && q.trim() && found[0]) openFromLib(found[0].file, found[0].hits[0]) }} />
        {pend > 0 && <p className="path">{pend} {pend === 1 ? 'proposta aprovada ainda não está' : 'propostas aprovadas ainda não estão'} aqui.<button className="btn s" onClick={() => run(fileOld)}>Guardar</button></p>}
        {found.length ? <div className="cards">{found.slice(0, max).map(({ file: f, hits }) => { const pg = f.doc.pages.find(p => p.id === hits[0]?.page) ?? f.doc.pages.find(p => p.nodes.length) ?? f.doc.pages[0], a = act?.rel === f.rel ? act.k : null
          return <article key={f.rel}>
            <button className="open" onClick={() => openFromLib(f, hits[0])}><Thumb page={pg} /><b>{f.name}</b><span>{[f.folder, new Date(f.at).toLocaleDateString('pt-BR')].filter(Boolean).join(', ')}</span>{q.trim() ? null : <span>{count(f)}</span>}</button>
            {hits.slice(0, 3).map((h, i) => <button key={i} className="hit" onClick={() => openFromLib(f, h)}><span>{h.label}</span> {h.text}</button>)}
            <button className="ic s dots" aria-label={`Opções de ${f.name}`} aria-expanded={!!a} onClick={() => setAct(a ? null : { rel: f.rel, k: 'menu' })}><Icon n="more" s={16} /></button>
            {a === 'menu' && <div className="acts"><button className="btn s" onClick={() => setAct({ rel: f.rel, k: 'name' })}>Renomear</button>{lib.folders.length > 0 && <button className="btn s" onClick={() => setAct({ rel: f.rel, k: 'move' })}>Mover</button>}<button className="btn s danger" onClick={() => setAct({ rel: f.rel, k: 'del' })}>Excluir</button></div>}
            {a === 'name' && <input autoFocus defaultValue={f.name} aria-label="Novo nome" onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Enter') { const v = e.currentTarget.value.trim(); run(async () => { if (v && v !== f.name) await moveFile(f, f.folder, v) }) } if (e.key === 'Escape') { e.nativeEvent.stopImmediatePropagation(); setAct(null) } }} />}
            {a === 'move' && <select autoFocus aria-label="Mover para" value={f.folder} onChange={e => { const v = e.target.value; run(() => moveFile(f, v)) }}><option value="">Sem pasta</option>{lib.folders.map(d => <option key={d} value={d}>{d}</option>)}</select>}
            {a === 'del' && <div className="acts"><button className="btn s danger" onClick={() => run(() => trashFile(f))}>Mover para a Lixeira</button><button className="btn s" onClick={() => setAct(null)}>Cancelar</button></div>}
          </article> })}</div>
          : <p className="hint none">{q.trim() ? `Nada encontrado para "${q.trim()}"${dir === ALL ? '' : ' nesta pasta'}.` : dir === ALL ? 'Nenhum diagrama aqui ainda. Salve um diagrama nesta pasta ou aprove uma proposta.' : 'Esta pasta está vazia.'}</p>}
        {found.length > max && <button className="btn" onClick={() => setMax(max + 48)}>Mostrar mais</button>}
        {(lib.bad > 0 || lib.more) && <p className="hint">{lib.bad > 0 && (lib.bad === 1 ? '1 arquivo não pôde ser lido. ' : `${lib.bad} arquivos não puderam ser lidos. `)}{lib.more && 'A biblioteca mostra até 2.000 diagramas.'}</p>}
      </section>
    </div>
  </Modal>
}
