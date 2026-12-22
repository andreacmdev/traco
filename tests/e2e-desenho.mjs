// Desenha com mouse e teclado de verdade, salva, reabre e recupera rascunho.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'
import { launch } from './lib.mjs'
const { app, w, errs, dir, saveTo, openFrom, close } = await launch(process.env.TRACO_EXE)
const file = path.join(dir, 'meu.traco'), out = process.env.SHOTS
const shot = async n => out && w.screenshot({ path: `${out}/${n}.png` })
const doc = async () => { await saveTo(file); await w.keyboard.press('Control+s'); await w.waitForSelector('text=Diagrama salvo'); await w.waitForTimeout(150); return JSON.parse(fs.readFileSync(file, 'utf8')) }
const m = w.mouse, k = w.keyboard
try {
  await w.click('text=Diagrama em branco'); await w.waitForTimeout(150)
  const B = await w.locator('.board').boundingBox(), P = (x, y) => [B.x + x, B.y + y]
  // tabela pelo duplo clique, colunas só pelo teclado
  await m.dblclick(...P(200, 150)); await k.type('clientes'); await k.press('Enter')
  await k.type('nome varchar(80) nn'); await k.press('Enter'); await k.type('email varchar(120) nn uq'); await k.press('Enter'); await k.press('Escape')
  await k.press('Escape'); await k.press('t'); await m.move(...P(600, 170)); await m.click(...P(600, 170)); await k.type('pedidos'); await k.press('Enter'); await k.type('total'); await k.press('Enter'); await k.press('Enter'); await k.press('Escape')
  let d = await doc(); let [a, b] = d.pages[0].nodes
  assert.deepEqual(a.columns.map(c => c.name), ['id', 'nome', 'email']); assert.deepEqual(b.columns.map(c => [c.name, c.type]), [['id', 'uuid'], ['total', 'numeric(12,2)']])
  const v = await w.evaluate(() => 0); void v
  // liga arrastando a bolinha da linha id até a outra tabela. A visão inicial é x=-w/2, y=-h/2
  const S = (x, y) => P(x + B.width / 2, y + B.height / 2)
  await m.move(...S(a.x + a.w - 20, a.y + 48)); await m.move(...S(a.x + a.w + 13, a.y + 49)); await m.down(); await m.move(...S(b.x - 60, b.y + 40), { steps: 5 }); await m.move(...S(b.x + 40, b.y + 48), { steps: 5 }); await shot('d1-ligando'); await m.up()
  d = await doc(); [a, b] = d.pages[0].nodes
  assert.deepEqual(b.columns.map(c => c.name), ['id', 'cliente_id', 'total']); assert.equal(b.columns[1].fk, true); assert.equal(d.pages[0].edges[0].cf, '1')
  await w.selectOption('.insp select >> nth=0', '01'); d = await doc(); assert.equal(d.pages[0].nodes[1].columns[1].nn, false)
  // mover, desfazer, refazer
  const x0 = b.x; await m.move(...S(b.x + 60, b.y + 15)); await m.down(); await m.move(...S(b.x + 160, b.y + 115), { steps: 6 }); await m.up()
  d = await doc(); assert.ok(d.pages[0].nodes[1].x > x0 + 80)
  await k.press('Control+z'); d = await doc(); assert.equal(d.pages[0].nodes[1].x, x0); await k.press('Control+y'); d = await doc(); assert.ok(d.pages[0].nodes[1].x > x0 + 80)
  // muitos para muitos
  await k.press('Control+a'); await k.press('Escape'); const n0 = d.pages[0].nodes
  await m.click(...S(n0[0].x + 60, n0[0].y + 15)); await k.down('Shift'); await m.click(...S(n0[1].x + 60, n0[1].y + 15)); await k.up('Shift'); await w.click('text=Muitos para muitos')
  d = await doc(); const j = d.pages[0].nodes[2]; assert.equal(j.text, 'clientes_pedidos'); assert.equal(j.columns.filter(c => c.pk && c.fk).length, 2); await shot('d2-nn')
  // fluxo: criação encadeada pela bolinha, em outra página
  await w.click('[aria-label="Nova página"]'); await w.waitForTimeout(100)
  await k.press('i'); await m.click(...P(460, 90)); await k.type('Começo'); await k.press('Enter')
  d = await doc(); let s = d.pages[1].nodes[0]
  await m.move(...S(s.x + s.w / 2, s.y + 30)); await m.move(...S(s.x + s.w / 2, s.y + s.h + 15)); await m.down(); await m.up(); await w.click('.quick >> text=Decisão'); await k.type('Maior de idade?'); await k.press('Enter')
  await w.fill('textarea[placeholder^="saldo >="]', 'idade >= 18')
  for (const [side, name] of [['b', 'Entra'], ['r', 'Barrado']]) {
    d = await doc(); const q = d.pages[1].nodes[1], px = side === 'b' ? [q.x + q.w / 2, q.y + q.h + 15] : [q.x + q.w + 15, q.y + q.h / 2]
    await m.move(...S(q.x + q.w / 2, q.y + q.h / 2)); await m.move(...S(...px)); await m.down(); await m.up(); await w.click('.quick >> text=Fim'); await k.type(name); await k.press('Enter')
  }
  d = await doc(); const p = d.pages[1]; assert.deepEqual(p.edges.map(e => e.label), [undefined, 'Sim', 'Não']); assert.equal(p.nodes.length, 4); await shot('d3-fluxo')
  // simula sem cenário: pergunta o valor
  await k.press('Escape'); await k.press('F5'); await k.press('Space'); await w.waitForSelector('.ask input', { timeout: 15000 }); await w.fill('.ask input', '15'); await k.press('Enter')
  await w.waitForFunction(() => document.querySelector('.now b')?.textContent === 'Barrado', null, { timeout: 15000 }); await shot('d4-barrado')
  await w.click('text=Novo cenário'); await w.fill('.var input', '30'); for (let i = 0; i < 3; i++) { await k.press('Escape'); break }
  await w.click('role=tab[name=Simular]'); await w.click('[aria-label="Recomeçar"]'); await w.waitForFunction(() => document.querySelector('.now b')?.textContent === 'Entra', null, { timeout: 15000 })
  // importar SQL e organizar
  await w.click('.brand'); await w.click('text=Importar SQL'); await w.fill('.code', 'select 1'); await w.click('text=Criar ERD'); await w.waitForSelector('text=Nenhum comando create table')
  await w.fill('.code', 'create table a (id int primary key); create table b (id int primary key, a_id int references a(id));'); await w.click('text=Criar ERD'); await w.waitForSelector('text=2 tabelas importadas'); await shot('d5-import')
  // copiar, colar, excluir
  await k.press('Control+a'); await k.press('Control+c'); await k.press('Control+v'); d = await doc(); assert.equal(d.pages[2].nodes.length, 4); assert.equal(d.pages[2].edges.length, 2)
  await k.press('Delete'); d = await doc(); assert.equal(d.pages[2].nodes.length, 2)
  // reabrir do disco dá o mesmo conteúdo; arquivo inválido avisa
  await w.click('.brand'); await w.click('text=Novo diagrama'); await openFrom(file); await k.press('Control+o'); await w.waitForFunction(() => document.querySelectorAll('.tab').length === 3)
  fs.writeFileSync(path.join(dir, 'ruim.traco'), '{oi'); await openFrom(path.join(dir, 'ruim.traco')); await k.press('Control+o'); await w.waitForSelector('.toast.err'); assert.equal(await w.locator('.tab').count(), 3)
  // fechar com alterações pergunta; rascunho fica gravado
  await w.click('.toast.err button'); await m.dblclick(...P(80, 560)); await k.type('sobra'); await k.press('Escape'); await k.press('Escape'); await w.waitForTimeout(1900); assert.ok(fs.existsSync(path.join(dir, 'rascunho.json')))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await w.waitForSelector('text=Salvar as alterações em'); await shot('d6-fechar'); await w.click('text=Cancelar')
  assert.deepEqual(errs, []); console.log('desenho: OK')
} catch (e) { await shot('d-falha'); console.error('desenho: FALHOU', e, errs); process.exitCode = 1 }
close()
