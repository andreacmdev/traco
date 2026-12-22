import { useEffect, useMemo, useRef, useState } from 'react'
import { isFlow } from '../core/model'
import { DIALECT, toSql, type Dialect } from '../core/sql'
import { Cancelled, movie, toGif, toMp4, toPdfHtml, toPng, toSvg, type Paper, type ThemeName } from '../core/export'
import { findStart, simulate, timeline } from '../core/sim'
import { extent } from '../core/render'
import type { Ctx } from '../core/svgctx'
import { fail, get, set, toast, usePage, useS } from '../store'
import { Modal } from './App'
import { Icon } from './icons'
import { Thumb } from './Thumb'

type Fmt = 'mp4' | 'gif' | 'pdf' | 'png' | 'svg' | 'sql'
const FM: { id: Fmt; name: string; about: string }[] = [{ id: 'pdf', name: 'PDF', about: 'Vetorial, para imprimir ou enviar' }, { id: 'mp4', name: 'Vídeo MP4', about: 'Animação para apresentar' }, { id: 'gif', name: 'GIF animado', about: 'Para documentos e mensagens' }, { id: 'png', name: 'Imagem PNG', about: 'Nítida em qualquer tamanho' }, { id: 'svg', name: 'Imagem SVG', about: 'Editável em outros programas' }, { id: 'sql', name: 'Script SQL', about: 'Tabelas prontas para criar' }]
export function ExportDialog() {
  const p = usePage(), doc = useS(s => s.doc), dark = useS(s => s.dark), cur = useS(s => s.scenario), answers = useS(s => s.answers)
  const flow = !!findStart(p) && p.nodes.filter(n => isFlow(n.kind)).length > 1, tables = p.nodes.some(n => n.kind === 'table')
  const [f, setF] = useState<Fmt>(get().mode === 'sim' ? 'mp4' : 'pdf'), [th, setTh] = useState<ThemeName>(dark ? 'escuro' : 'claro')
  const [paper, setPaper] = useState<Paper>('A4'), [land, setLand] = useState(true), [what, setWhat] = useState<'page' | 'all' | 'steps'>('page')
  const [scale, setScale] = useState(2), [clear, setClear] = useState(false), [dia, setDia] = useState<Dialect>((localStorage.getItem('dialeto') as Dialect) || 'postgres')
  const [kind, setKind] = useState<'sim' | 'build'>(flow ? 'sim' : 'build'), [sc, setSc] = useState<string>(cur ?? p.scenarios[0]?.id ?? ''), [follow, setFollow] = useState(() => { const b = extent(p); return !!b && (b.h > 620 || b.w > 1500) }), [hud, setHud] = useState(true), [sp, setSp] = useState(1), [res, setRes] = useState(1080)
  const [busy, setBusy] = useState<number | null>(null), stop = useRef(false)
  const anim = f === 'mp4' || f === 'gif', H = f === 'gif' ? 540 : res, W = (H * 16) / 9
  const scen = useMemo(() => { const one = (s?: { id: string; name: string; vars: Record<string, string> }) => ({ name: s?.name ?? '', vars: s?.vars ?? {}, answers: (s?.id ?? null) === cur ? answers : [] }); return sc === '*' ? p.scenarios.map(one) : [one(p.scenarios.find(s => s.id === sc))] }, [sc, p, cur, answers])
  const mv = useMemo(() => (anim ? movie({ page: p, docName: doc.name, kind, scenarios: scen, theme: th, follow, hud, speed: sp, w: W, h: H }) : null), [anim, p, doc.name, kind, scen, th, follow, hud, sp, W, H])
  const steps = what === 'steps' ? (() => { const run = simulate(p, scen[0].vars, scen[0].answers); return { page: p, tl: timeline(p, run), name: scen[0].name } })() : null
  const close = () => { if (busy === null) set({ modal: null }); else stop.current = true }
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !get().ask) close() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) })
  const go = async () => {
    const many = doc.pages.length > 1 && what !== 'all'
    const t = await window.desk.pick(many ? `${doc.name} ${p.name}` : doc.name, f).catch(e => { fail(e, 'Não foi possível exportar.'); return null })
    if (!t) return
    stop.current = false; setBusy(0)
    try {
      if (f === 'pdf') { const r = toPdfHtml({ pages: what === 'all' ? doc.pages.filter(p => p.nodes.length) : [p], docName: doc.name, paper: steps && paper === 'ajustado' ? 'A4' : paper, landscape: land, theme: th, steps }); await window.desk.pdf(t.token, r.html, r.size) }
      else await window.desk.write(t.token, f === 'png' ? await toPng(p, th, scale, clear) : f === 'svg' ? toSvg(p, th) : f === 'sql' ? toSql(p, dia) : await (f === 'mp4' ? toMp4 : toGif)(mv!, x => setBusy(x), () => stop.current))
      set({ modal: null }); toast(`${t.name} exportado`, { label: 'Mostrar na pasta', run: () => window.desk.reveal(t.token) })
    } catch (e) { if (!(e instanceof Cancelled)) fail(e, 'Não foi possível exportar.'); setBusy(null) }
  }
  const Sel = ({ l, v, on, o }: { l: string; v: string | number; on: (v: string) => void; o: [string | number, string][] }) => <label className="field"><span>{l}</span><select value={v} onChange={e => on(e.target.value)}>{o.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
  const Chk = ({ l, v, on }: { l: string; v: boolean; on: (v: boolean) => void }) => <label className="chk"><input type="checkbox" checked={v} onChange={e => on(e.target.checked)} />{l}</label>
  const scO: [string, string][] = p.scenarios.length ? p.scenarios.map(s => [s.id, s.name]) : [['', 'Sem cenário']]
  const theme = Sel({ l: 'Tema', v: th, on: v => setTh(v as ThemeName), o: [['claro', 'Claro'], ['escuro', 'Escuro']] })
  const secs = mv ? mv.duration / 1000 : 0
  return <Modal title="Exportar" wide onClose={close}>
    <div className="exp" aria-busy={busy !== null}>
      <div className="fmts" role="radiogroup" aria-label="Formato">{FM.map(x => <button key={x.id} role="radio" aria-checked={f === x.id} disabled={busy !== null || (x.id === 'sql' && !tables)} onClick={() => setF(x.id)}><b>{x.name}</b><span>{x.id === 'sql' && !tables ? 'Esta página não tem tabelas' : x.about}</span></button>)}</div>
      <div className="prev">{f === 'sql' ? <pre>{toSql(p, dia)}</pre> : mv ? <Preview m={mv} paused={busy !== null} /> : <Thumb page={p} w={560} h={315} />}
        {mv && <p className="hint">{secs.toFixed(0)} segundos, {W} × {H}</p>}
        {mv?.stuck.map(s => <p key={s} className="warn">{s}. {s.includes('espera') ? 'Escolha o caminho no modo Simular antes de exportar para incluir o restante.' : 'Confira o erro no modo Simular.'}</p>)}
        {steps && steps.tl.run.status === 'waiting' && <p className="warn">O fluxo espera uma resposta em "{steps.tl.run.steps.at(-1)?.title}". Escolha o caminho no modo Simular antes de exportar para incluir o restante.</p>}
      </div>
      <fieldset className="opts" disabled={busy !== null}>
        {f === 'pdf' && <>{Sel({ l: 'Conteúdo', v: what, on: v => setWhat(v as typeof what), o: [['page', 'Esta página'], ...(doc.pages.length > 1 ? [['all', 'Todas as páginas'] as [string, string]] : []), ...(flow ? [['steps', 'Simulação, um passo por folha'] as [string, string]] : [])] })}{what === 'steps' && Sel({ l: 'Cenário', v: sc === '*' ? scO[0][0] : sc, on: setSc, o: scO })}{Sel({ l: 'Papel', v: what === 'steps' && paper === 'ajustado' ? 'A4' : paper, on: v => setPaper(v as Paper), o: [['A4', 'A4'], ['A3', 'A3'], ...(what === 'steps' ? [] : [['ajustado', 'Do tamanho do desenho'] as [string, string]])] })}{(paper !== 'ajustado' || what === 'steps') && Sel({ l: 'Orientação', v: land ? 'l' : 'p', on: v => setLand(v === 'l'), o: [['l', 'Paisagem'], ['p', 'Retrato']] })}{theme}</>}
        {anim && <>{flow && Sel({ l: 'Animação', v: kind, on: v => setKind(v as typeof kind), o: [['sim', 'Simulação do fluxo'], ['build', 'Montagem do diagrama']] })}{kind === 'sim' && flow && <>{Sel({ l: 'Cenário', v: sc, on: setSc, o: p.scenarios.length > 1 ? [...scO, ['*', 'Todos, em sequência']] : scO })}{Chk({ l: 'Mostrar contas e variáveis', v: hud, on: setHud })}{Chk({ l: 'Câmera acompanha o passo', v: follow, on: setFollow })}</>}{Sel({ l: 'Velocidade', v: sp, on: v => setSp(Number(v)), o: [[0.5, '0,5×'], [1, '1×'], [1.5, '1,5×'], [2, '2×']] })}{f === 'mp4' && Sel({ l: 'Resolução', v: res, on: v => setRes(Number(v)), o: [[720, '720p'], [1080, '1080p'], [1440, '1440p']] })}{theme}</>}
        {f === 'png' && <>{Sel({ l: 'Tamanho', v: scale, on: v => setScale(Number(v)), o: [[1, 'Normal'], [2, 'Grande (2×)'], [4, 'Muito grande (4×)']] })}{Chk({ l: 'Fundo transparente', v: clear, on: setClear })}{theme}</>}
        {f === 'svg' && theme}
        {f === 'sql' && Sel({ l: 'Banco de dados', v: dia, on: v => { setDia(v as Dialect); localStorage.setItem('dialeto', v) }, o: Object.entries(DIALECT) })}
      </fieldset>
    </div>
    <div className="row end">{busy !== null && <div className="prog" role="progressbar" aria-valuenow={Math.round(busy * 100)}><i style={{ width: anim ? busy * 100 + '%' : '60%' }} /></div>}{busy !== null && anim && <><span className="pct">{Math.round(busy * 100)}%</span><button className="btn" onClick={() => { stop.current = true }}>Parar</button></>}<button className="btn solid" disabled={busy !== null || (anim && !secs)} onClick={go}><Icon n="export" s={16} />{busy !== null ? 'Exportando' : `Exportar ${FM.find(x => x.id === f)!.name}`}</button></div>
  </Modal>
}
function Preview({ m, paused }: { m: ReturnType<typeof movie>; paused: boolean }) {
  const r = useRef<HTMLCanvasElement>(null), t = useRef(0)
  useEffect(() => { t.current = 0 }, [m.duration])
  useEffect(() => {
    if (paused) return
    const c = r.current!, d = devicePixelRatio, g = c.getContext('2d')!
    c.width = 560 * d; c.height = 315 * d
    let raf = 0, last = performance.now()
    const f = (n: number) => { raf = requestAnimationFrame(f); t.current = (t.current + Math.min(60, n - last)) % Math.max(1, m.duration); last = n; g.setTransform(c.width / m.w, 0, 0, c.height / m.h, 0, 0); m.draw(g as unknown as Ctx, t.current) }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [m, paused])
  return <canvas ref={r} style={{ width: 560, height: 315 }} aria-label="Prévia da animação" />
}
