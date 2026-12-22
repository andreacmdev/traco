import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import electron from 'electron'
import { launch } from './lib.mjs'; import { agent } from './mcp-client.mjs'
const exe = process.env.TRACO_EXE, S = process.env.SHOTS, { app, w, errs, dir, close } = await launch(exe), root = path.join(dir, 'Meus desenhos'); fs.mkdirSync(root)
const shot = async n => { if (S) await w.screenshot({ path: `${S}/${n}.png` }) }, wait = async (f, m) => { for (let i = 0; i < 60; i++) { if (await f()) return; await w.waitForTimeout(80) } assert.fail(m) }
const a = await agent(exe ?? electron, [exe ? path.join(path.dirname(exe), 'resources/app.asar/electron/mcp.cjs') : 'electron/mcp.cjs'], { TRACO_PONTE: process.env.TRACO_PONTE })
try {
  await app.evaluate(({ dialog, shell }, r) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [r] }); shell.trashItem = async p => { const fs = process.getBuiltinModule('fs'); fs.renameSync(p, p + '.lixeira') } }, root)
  const none = await a.call('buscar_na_biblioteca', { busca: 'x' }); assert(none.text.includes('ainda não criou'), none.text)
  // aprova antes de a biblioteca existir: precisa ser guardada quando ela for criada
  const fluxo = (extra, t = 'Validar cupom') => ({ titulo: t, projeto: 'Loja', pagina: 'Cupom', blocos: [{ id: 'i', tipo: 'inicio', texto: 'Aplicar cupom' }, { id: 'v', tipo: 'decisao', texto: 'Cupom vale?', condicao: 'dias >= 0' }, { id: 's', tipo: 'fim', texto: 'Desconto aplicado', resultado: 'sucesso' }, { id: 'n', tipo: 'fim', texto: 'Cupom recusado', resultado: 'erro' }], ligacoes: [{ de: 'i', para: 'v' }, { de: 'v', para: 's', rotulo: 'Sim' }, { de: 'v', para: 'n', rotulo: 'Não' }], cenarios: [{ nome: 'Vencido', valores: { dias: -1 } }], ...extra })
  const propose = async f => { const id = (await a.call('desenhar_fluxo', f)).text.match(/Proposta: (\S+)/)[1], p = a.call('pedir_aprovacao', { proposta: id, resumo: 'Teste' }); if (await w.locator('.agent.call').count() || !(await w.locator('.st').count())) await w.click('.agent.call >> text=Ver proposta'); await w.waitForSelector('.st.aguardando'); return { p } }
  let { p } = await propose(fluxo()); await w.click('.agent >> role=button[name=Aprovar]'); assert((await p).text.startsWith('DECISÃO: APROVADA')); await w.click('.toast >> text=Guardar na biblioteca')
  await w.click('text=Usar outra pasta'); await w.waitForSelector('.lib article'); assert(fs.existsSync(path.join(root, 'Loja', 'Validar cupom.traco')))
  await w.keyboard.press('Escape'); await w.click('.agent >> text=Voltar ao meu diagrama')
  // mapa do que já existe
  ;({ p } = await propose(fluxo({ objetivo: 'mapear', pagina: 'Cupom' }, 'Cupom hoje'))); await w.waitForSelector('.talk >> text=Como funciona hoje'); assert(await w.locator('.chk input').isChecked()); await w.waitForTimeout(400); await shot('b1-mapa')
  await w.click('text=Confirmar mapa'); const m = (await p).text; assert(m.startsWith('DECISÃO: MAPA CONFIRMADO') && !m.includes('Implemente')); await wait(() => fs.existsSync(path.join(root, 'Loja', 'Cupom hoje.traco')), 'mapa não guardado')
  await w.click('.agent >> text=Voltar ao meu diagrama')
  // mais diagramas, um deles estragado
  for (const [n, f] of [['Banco da loja', 'Loja'], ['Login com tentativas', 'Acessos']]) { if (!(await w.locator('.modal').count())) { await w.click('.brand'); await w.click('text=Recentes e modelos') } await w.click(`.cards >> text=${n}`); if (await w.locator('text=Não salvar').count()) await w.click('text=Não salvar'); await w.waitForSelector('.modal', { state: 'detached' }); fs.mkdirSync(path.join(root, f), { recursive: true }); await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, path.join(root, f, n + '.traco')); await w.keyboard.press('Control+s'); await wait(() => fs.existsSync(path.join(root, f, n + '.traco')), 'não salvou') }
  fs.writeFileSync(path.join(root, 'estragado.traco'), '{oi')
  await w.keyboard.press('Control+l'); await w.waitForSelector('.lib article'); assert.equal(await w.locator('.lib article').count(), 4); await w.waitForSelector('text=1 arquivo não pôde ser lido'); await w.waitForTimeout(200); await shot('b2-biblioteca')
  await w.fill('.lib input[type=search]', 'cupom vale'); assert.equal(await w.locator('.lib article').count(), 2)
  await w.fill('.lib input[type=search]', 'cliente_id'); assert.equal(await w.locator('.lib article').count(), 1); await shot('b3-busca'); await w.click('.lib .hit >> nth=0'); await w.waitForSelector('.modal', { state: 'detached' }); assert.equal(await w.locator('.fname').innerText(), 'Banco da loja'); assert(await w.locator('aside .cols').count(), 'não selecionou a tabela')
  // mover e renomear o diagrama aberto: salvar tem de ir para o novo lugar
  const card = n => w.locator('.lib article', { has: w.locator(`.open b:text-is("${n}")`) })
  await w.keyboard.press('Control+l'); await w.click('text=Nova pasta'); await w.fill('.lib nav input', 'Dados'); await w.keyboard.press('Enter'); await w.waitForSelector('text=Esta pasta está vazia'); await w.click('.lib nav >> text=Tudo')
  await card('Banco da loja').locator('.dots').click(); await w.click('.acts >> text=Mover'); await card('Banco da loja').locator('select').selectOption('Dados'); await wait(() => fs.existsSync(path.join(root, 'Dados', 'Banco da loja.traco')), 'não moveu')
  await card('Banco da loja').locator('.dots').click(); await w.click('.acts >> text=Renomear'); await w.keyboard.type('Banco novo'); await w.keyboard.press('Enter'); const now = path.join(root, 'Dados', 'Banco novo.traco'); await wait(() => fs.existsSync(now), 'não renomeou')
  await card('Banco novo').waitFor(); await w.keyboard.press('Escape'); assert.equal(await w.locator('.fname').innerText(), 'Banco novo')
  const t0 = fs.statSync(now).mtimeMs; await w.click('role=button[name="Nova página"]'); await w.keyboard.press('Control+s'); await wait(() => fs.statSync(now).mtimeMs !== t0, 'não salvou no lugar novo'); assert(!fs.existsSync(path.join(root, 'Loja', 'Banco da loja.traco')))
  // excluir o que está aberto vai para a lixeira e o desenho fica como não salvo
  await w.keyboard.press('Control+l'); await card('Banco novo').locator('.dots').click(); await w.click('.acts >> text=Excluir'); assert(fs.existsSync(now)); await w.click('text=Mover para a Lixeira'); await wait(() => !fs.existsSync(now), 'não excluiu'); await w.waitForSelector('.toast >> text=Lixeira'); await w.keyboard.press('Escape'); assert(await w.locator('.fname i').count())
  // o agente consulta
  const b = await a.call('buscar_na_biblioteca', { busca: 'senha' }); assert(b.text.includes('Acessos/Login com tentativas.traco'), b.text); assert((await a.call('ler_da_biblioteca', { caminho: 'Acessos/Login com tentativas.traco' })).text.includes('tentativas >= 3')); assert((await a.call('ler_da_biblioteca', { caminho: '../../x.traco' })).bad)
  await w.click('role=button[name="Alternar tema"]'); await w.keyboard.press('Control+l'); await w.waitForSelector('.lib article'); await w.waitForTimeout(200); await shot('b4-escuro')
  assert.deepEqual(errs, []); console.log('biblioteca: OK')
} catch (e) { console.log('biblioteca: FALHOU', e, errs); await shot('b-falha'); process.exitCode = 1 }
a.close(); await close()
