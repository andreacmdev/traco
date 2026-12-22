import { useEffect, useMemo, useRef } from 'react'
import { uid, type Page } from '../core/model'
import { coverage, findStart, neededVars } from '../core/sim'
import { show } from '../core/expr'
import { clock, edit, fitView, leaveSim, play, resim, restart, reveal, seek, set, stepBy, useS, usePage } from '../store'
import { Icon } from './icons'

export function SimDock() {
  const tl = useS(s => s.tl), playing = useS(s => s.playing), speed = useS(s => s.speed), follow = useS(s => s.follow), step = useS(s => s.step), waiting = useS(s => s.waiting)
  const bar = useRef<HTMLInputElement>(null)
  useEffect(() => { let r = 0; const f = () => { r = requestAnimationFrame(f); const b = bar.current; if (b && tl) { b.value = String(clock.t); b.style.setProperty('--p', (100 * clock.t) / tl.total + '%') } }; f(); return () => cancelAnimationFrame(r) }, [tl])
  if (!tl) return null
  const st = tl.run.steps[step], n = tl.run.steps.length, last = step === n - 1, bad = tl.run.status === 'error' || tl.run.status === 'limit'
  return <div className="dock">
    <div className="ctl">
      <button className="ic" title="Recomeçar (R)" aria-label="Recomeçar" onClick={() => restart()}><Icon n="restart" /></button>
      <button className="ic" title="Passo anterior (←)" aria-label="Passo anterior" onClick={() => stepBy(-1)}><Icon n="prev" /></button>
      <button className="pl" title="Tocar ou pausar (espaço)" aria-label={playing ? 'Pausar' : 'Tocar'} disabled={waiting} onClick={() => play()}><Icon n={playing ? 'pause' : 'play'} s={22} /></button>
      <button className="ic" title="Próximo passo (→)" aria-label="Próximo passo" disabled={waiting} onClick={() => stepBy(1)}><Icon n="next" /></button>
    </div>
    <div className="scrub">
      <div className="now"><b>{st?.title.replace(/\n/g, ' ')}</b><span>{waiting ? 'Aguardando você no desenho' : last && bad ? tl.run.error : st?.detail.split('\n').join('   ')}</span><em>Passo {step + 1} de {n}{tl.run.status === 'waiting' ? '+' : ''}</em></div>
      <div className="track"><input ref={bar} type="range" min={0} max={tl.total} step={1} defaultValue={0} aria-label="Linha do tempo" onChange={e => seek(Number(e.target.value))} />
        {tl.items.filter(i => i.kind === 'node').map(i => <i key={i.step} style={{ left: (100 * i.t0) / tl.total + '%' }} />)}</div>
    </div>
    <label className="sp">Velocidade<select value={speed} onChange={e => set({ speed: Number(e.target.value) })}>{[0.5, 1, 1.5, 2, 4].map(v => <option key={v} value={v}>{String(v).replace('.', ',')}×</option>)}</select></label>
    <button className="btn" aria-pressed={follow} title="A tela acompanha o passo atual" onClick={() => { if (follow) set({ follow: false, view: fitView() }); else set({ follow: true }) }}><Icon n="eye" s={16} />Acompanhar</button>
  </div>
}
export function SimPanel() {
  const p = usePage(), id = useS(s => s.scenario), tl = useS(s => s.tl), step = useS(s => s.step)
  const need = useMemo(() => neededVars(p), [p]), cov = useMemo(() => coverage(p), [p])
  const log = useRef<HTMLOListElement>(null)
  useEffect(() => { const l = log.current, c = l?.children[step] as HTMLElement | undefined; if (l && c) { const a = c.offsetTop - l.offsetTop; if (a + c.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = a + c.offsetHeight - l.clientHeight; else if (a < l.scrollTop) l.scrollTop = a } }, [step])
  const sc = p.scenarios.find(s => s.id === id)
  const up = (f: (p: Page) => Page, k = '') => { edit(f, k); resim(false) }
  const pick = (id: string) => { set({ scenario: id, answers: [] }); resim(false, true) }
  const add = () => { const s = { id: uid(), name: `Cenário ${p.scenarios.length + 1}`, vars: { ...(sc?.vars ?? {}) } }; edit(p => ({ ...p, scenarios: [...p.scenarios, s] })); set({ scenario: s.id, answers: [] }); resim(false) }
  if (!findStart(p) || !tl) return <div className="insp"><h2>Nada para simular aqui</h2><p className="hint">Esta página não tem um fluxo. Desenhe um bloco de início e ligue os próximos passos, ou mude de página.</p><button className="btn" onClick={leaveSim}>Voltar a desenhar</button></div>
  const st = tl.run.steps[step], shown = tl.run.steps.slice(0, step + 1)
  return <div className="insp">
    <section><h3>Cenários</h3><p className="hint">Cada cenário guarda os valores de um teste do fluxo.</p>
      <div className="scs">{p.scenarios.map(s => <button key={s.id} aria-pressed={s.id === id} onClick={() => pick(s.id)}><Icon n="play" s={13} />{s.name}</button>)}<button onClick={add}><Icon n="plus" s={13} />Novo cenário</button></div>
      {sc && <><label className="field"><span>Nome</span><input value={sc.name} onChange={e => edit(p => ({ ...p, scenarios: p.scenarios.map(s => (s.id === sc.id ? { ...s, name: e.target.value } : s)) }), 'sn' + sc.id)} /></label>
        {need.map(v => <label key={v.name} className="var"><code>{v.name}</code><input value={sc.vars[v.name] ?? ''} placeholder="perguntar" title={v.read ? 'Separe por ; para dar um valor diferente a cada leitura' : undefined} onChange={e => up(p => ({ ...p, scenarios: p.scenarios.map(s => (s.id === sc.id ? { ...s, vars: { ...s.vars, [v.name]: e.target.value } } : s)) }), 'sv' + sc.id + v.name)} /></label>)}
        {need.some(v => v.read) && <small>Para dar um valor diferente a cada leitura, separe com ponto e vírgula: <code>errada; certa</code></small>}
        <button className="lnk bad" onClick={() => { up(p => ({ ...p, scenarios: p.scenarios.filter(s => s.id !== sc.id) })) }}>Excluir cenário</button></>}
    </section>
    {!!Object.keys(st?.vars ?? {}).length && <section><h3>Variáveis agora</h3><dl className="vals">{Object.entries(st.vars).map(([k, v]) => <div key={k} className={st.changed.includes(k) ? 'chg' : ''}><dt>{k}</dt><dd>{show(v)}</dd></div>)}</dl></section>}
    <section><h3>Passo a passo</h3><ol className="log" ref={log}>{shown.map((s, i) => <li key={i} className={i === step ? 'on' : ''}><button onClick={() => { const it = tl.items.find(x => x.step === i && x.kind === 'node')!; seek(it.t1 - 1) }}><b>{s.title}</b>{s.detail && <span>{s.detail}</span>}{s.result && <em>{s.result}</em>}</button></li>)}</ol>
      {step === tl.run.steps.length - 1 && (tl.run.status === 'error' || tl.run.status === 'limit') && <p className="bad">{tl.run.error}</p>}</section>
    {p.scenarios.length > 0 && cov.total > 0 && <section><h3>Cobertura dos cenários</h3><p className="hint">{cov.total - cov.missing.length} de {cov.total} ligações são testadas pelos cenários salvos.</p>{!!cov.missing.length && <ul className="issues">{cov.missing.map(e => <li key={e.id}><button className="aviso" onClick={() => { leaveSim(); reveal(e.id) }}><Icon n="warn" s={15} />{p.nodes.find(n => n.id === e.from.node)?.text}, {e.label ? `saída ${e.label}` : `até ${p.nodes.find(n => n.id === e.to.node)?.text}`}</button></li>)}</ul>}</section>}
  </div>
}
