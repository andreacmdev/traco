// Exporta todos os formatos pelo diálogo real e confere os arquivos gerados.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'
import { launch } from './lib.mjs'
const { w, errs, dir, saveTo, close } = await launch(process.env.TRACO_EXE)
const D = process.env.OUT ?? dir
const exp = async (name, f, pre = async () => {}) => {
  const p = path.join(D, name); fs.rmSync(p, { force: true }); await saveTo(p)
  await w.keyboard.press('Control+e'); await w.click(`.fmts >> text="${f}"`); await pre()
  const t = Date.now(); await w.click('.row.end .btn.solid'); await w.waitForSelector('.modal', { state: 'detached', timeout: 80000 })
  assert.equal(await w.locator('.toast.err').count(), 0, name); const b = fs.readFileSync(p); console.log(name, (b.length / 1024).toFixed(0) + ' KB', Date.now() - t + ' ms'); return b
}
const opt = l => w.locator(`.opts .field:has(> span:text-is("${l}")) select`)
try {
  await w.click('text=Aprovar pedido'); await w.waitForTimeout(200)
  let b = await exp('fluxo.pdf', 'PDF'); assert.equal(b.subarray(0, 5).toString(), '%PDF-')
  await exp('passos.pdf', 'PDF', () => opt('Conteúdo').selectOption('steps'))
  b = await exp('fluxo.png', 'Imagem PNG'); assert.equal(b.readUInt32BE(0), 0x89504e47)
  b = await exp('fluxo.svg', 'Imagem SVG'); assert.ok(b.toString().includes('Tem estoque?'))
  b = await exp('sim.mp4', 'Vídeo MP4', () => opt('Resolução').selectOption('720')); assert.equal(b.subarray(4, 8).toString(), 'ftyp')
  b = await exp('sim.gif', 'GIF animado', async () => { await opt('Cenário').selectOption({ label: 'Sem estoque' }) }); assert.equal(b.subarray(0, 6).toString(), 'GIF89a')
  await w.click('.brand'); await w.click('text=Recentes e modelos'); await w.click('.cards >> text=Banco da loja'); await w.waitForTimeout(200)
  b = await exp('erd.pdf', 'PDF', () => opt('Papel').selectOption('ajustado'))
  b = await exp('erd.sql', 'Script SQL'); assert.ok(b.toString().includes('create table pedidos'))
  await exp('erd.gif', 'GIF animado')
  assert.deepEqual(errs, []); console.log('exportar: OK')
} catch (e) { if (process.env.SHOTS) await w.screenshot({ path: process.env.SHOTS + '/x-falha.png' }); console.error('exportar: FALHOU', e, errs); process.exitCode = 1 }
close()
