import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'
import electron from 'electron'
import { launch } from './lib.mjs'; import { agent } from './mcp-client.mjs'
const ponte = fs.mkdtempSync(path.join(os.tmpdir(), 'traco-ponte-')); process.env.TRACO_PONTE = ponte
const exe = process.env.TRACO_EXE, S = process.env.SHOTS, { app, w, errs, close } = await launch(exe)
const shot = async n => { if (S) await w.screenshot({ path: `${S}/${n}.png` }) }
const a = await agent(exe ?? electron, [exe ? path.join(path.dirname(exe), 'resources/app.asar/electron/mcp.cjs') : 'electron/mcp.cjs'], { TRACO_PONTE: ponte })
try {
  assert.equal(a.init.serverInfo.name, 'traco'); assert.equal((await a.rpc('tools/list')).result.tools.length, 7)
  // o usuário está no meio de um desenho: o agente não pode tomar a tela
  await w.click('.modal >> text=Diagrama em branco'); await w.mouse.dblclick(600, 400); await w.keyboard.type('minha_tabela'); await w.keyboard.press('Enter'); await w.keyboard.press('Escape')
  const sql = 'create table usuarios (id uuid primary key, email varchar(160) not null unique); create table codigos (id uuid primary key, usuario_id uuid not null references usuarios(id), codigo varchar(6) not null, expira_em timestamptz not null);'
  const db = await a.call('desenhar_banco', { titulo: 'Login com código', pagina: 'Banco', sql }); assert(!db.bad, db.text)
  const id = db.text.match(/Proposta: (\S+)/)[1]
  await w.waitForSelector('.agent.call >> text=está desenhando'); assert.equal(await w.locator('.tab').innerText(), 'Página 1')
  const mine = await a.call('ler_diagrama', {}); assert(mine.text.includes('minha_tabela'), mine.text)
  await w.click('text=Ver proposta'); await w.waitForSelector('.cap'); assert(await w.locator('.tab.on >> text=Banco').count())
  const flow = { proposta: id, pagina: 'Entrar', blocos: [
    { id: 'ini', tipo: 'inicio', texto: 'Pedir acesso', acoes: 'erros = 0' }, { id: 'env', tipo: 'saida', texto: 'Enviar código', mostra: 'Código enviado para {email}', motivo: 'O e-mail prova que a conta é da pessoa' },
    { id: 'ler', tipo: 'entrada', texto: 'Digitar código', le: 'codigo' }, { id: 'exp', tipo: 'decisao', texto: 'Ainda vale?', condicao: 'minutos <= 10', motivo: 'Código antigo pode ter vazado' }, { id: 'ok', tipo: 'decisao', texto: 'Código certo?', condicao: 'codigo == esperado' },
    { id: 'som', tipo: 'processo', texto: 'Contar erro', acoes: 'erros += 1' }, { id: 'lim', tipo: 'decisao', texto: 'Três erros?', condicao: 'erros >= 3', motivo: 'Impede tentar todos os códigos' },
    { id: 'ses', tipo: 'banco', texto: 'Criar sessão' }, { id: 'fim', tipo: 'fim', texto: 'Entrou', resultado: 'sucesso' }, { id: 'blo', tipo: 'fim', texto: 'Acesso negado', resultado: 'erro' }],
    ligacoes: [['ini', 'env'], ['env', 'ler'], ['ler', 'exp'], ['exp', 'ok', 'Sim'], ['exp', 'blo', 'Não'], ['ok', 'ses', 'Sim'], ['ok', 'som', 'Não'], ['som', 'lim'], ['lim', 'ler', 'Não'], ['lim', 'blo', 'Sim'], ['ses', 'fim']].map(([de, para, rotulo]) => ({ de, para, rotulo })),
    cenarios: [{ nome: 'Acerta de primeira', valores: { email: 'ana@exemplo.com', codigo: '1234', esperado: '1234', minutos: 2 } }, { nome: 'Erra três vezes', valores: { email: 'ana@exemplo.com', codigo: '1; 2; 3', esperado: '1234', minutos: 2 } }] }
  const f = await a.call('desenhar_fluxo', flow); assert(!f.bad, f.text); assert(f.text.includes('Erra três vezes: termina em "Acesso negado"')); assert(f.text.includes('Ainda vale? (Não) -> Acesso negado'))
  await w.waitForSelector('.tab.on >> text=Entrar', { timeout: 9000 }); await w.waitForSelector('.cap >> text=O e-mail prova'); await w.waitForTimeout(2500); await shot('a1-montando')
  assert.equal(await w.locator('.agent >> text=Aprovar').count(), 0)
  await w.waitForSelector('.cap', { state: 'detached', timeout: 15000 })
  let got = null; const p1 = a.call('pedir_aprovacao', { proposta: id, resumo: 'Login por código de seis dígitos enviado por e-mail.\nO código vale 10 minutos.' }).then(r => (got = r))
  await w.waitForSelector('.st >> text=Esperando você'); await w.waitForTimeout(300); assert.equal(got, null); await shot('a2-esperando')
  // roda um cenário e volta
  await w.click('.outs >> text=Erra três vezes'); await w.waitForSelector('.dock'); await w.waitForTimeout(1500); await shot('a3-simulando'); await w.click('role=tab[name=Desenhar]')
  // comenta em um bloco clicando nele
  const lim = await w.locator('.board canvas').boundingBox(); await w.keyboard.press('Control+0')
  let hit = false
  for (let y = lim.y + 30; y < lim.y + lim.height - 20 && !hit; y += 22) for (let x = lim.x + 60; x < lim.x + lim.width - 40; x += 44) { await w.mouse.click(x, y); if (await w.locator('.talk h2 >> text="Três erros?"').count()) { hit = true; break } }
  assert(hit, 'bloco não encontrado'); await w.getByLabel('Seu comentário neste bloco').fill('Pode deixar cinco tentativas'); await shot('a4-comentando')
  await w.click('.agent >> text=Pedir ajustes'); await p1; assert(got.text.startsWith('DECISÃO: AJUSTES')); assert(got.text.includes('(id lim): Pode deixar cinco')); 
  // segunda versão, com o usuário de volta ao próprio diagrama
  await w.click('.agent >> text=Voltar ao meu diagrama'); assert.equal(await w.locator('.tab').innerText(), 'Página 1'); assert(await w.locator('.fname i').count())
  flow.blocos[6] = { ...flow.blocos[6], texto: 'Cinco erros?', condicao: 'erros >= 5' }
  const v2 = await a.call('desenhar_fluxo', flow); assert(v2.text.includes('versão 2'))
  const p2 = a.call('pedir_aprovacao', { proposta: id, resumo: 'Agora são cinco tentativas.' })
  await w.click('.agent.call >> text=Ver proposta'); await w.click('.tab >> text=Entrar'); await w.waitForSelector('.notes >> text="Cinco erros?"'); await w.waitForTimeout(300); await shot('a5-versao2')
  await w.click('.agent >> text=Aprovar'); const r2 = await p2; assert(r2.text.startsWith('DECISÃO: APROVADA')); assert(r2.text.includes('erros >= 5')); assert(r2.text.toLowerCase().includes('create table usuarios'))
  // erros claros, chave errada recusada e proposta guardada
  assert((await a.call('desenhar_fluxo', { titulo: 'x', pagina: 'x', blocos: [{ id: 'a', tipo: 'zzz', texto: 'a' }], ligacoes: [] })).text.includes('tipo desconhecido')); assert((await a.call('ver_decisao', { proposta: 'nada' })).bad)
  const { canal } = JSON.parse(fs.readFileSync(path.join(ponte, 'ponte.json'), 'utf8'))
  assert.equal(await new Promise(ok => { const s = net.connect(canal, () => s.write('{"chave":"errada"}\n{"id":1,"name":"ler_diagrama"}\n')); let b = ''; s.on('data', d => (b += d)); s.on('close', () => ok(b)); s.on('error', () => {}) }), '')
  await w.click('.agent >> text=Voltar ao meu diagrama'); await w.click('.brand'); await w.click('text=Propostas dos agentes'); await w.waitForSelector('.plist .aprovada'); await w.keyboard.press('Escape')
  await w.click('.brand'); await w.click('text=Conectar um agente'); await w.waitForSelector('.step pre'); await shot('a6-conectar'); await w.keyboard.press('Escape')
  await w.click('role=button[name="Alternar tema"]'); await w.click('.brand'); await w.click('text=Propostas dos agentes'); await w.click('.plist button'); await w.click('.tab >> text=Entrar'); await w.waitForTimeout(300); await shot('a7-escuro')
  assert.deepEqual(errs, []); console.log('agente: OK')
} catch (e) { console.log('agente: FALHOU', e, errs); await shot('a-falha'); process.exitCode = 1 }
a.close(); await close()
