import { afterAll, describe as d, expect, it } from 'vitest'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'
import { searchDoc } from '../../src/core/search'
import { docFrom, pageLogin, pageLoja, pagePedido } from '../../src/core/templates'
import { decision, newProposal } from '../../src/core/agent'
const lib = createRequire(import.meta.url)('../../electron/library.cjs'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'traco-lib-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

d('busca', () => {
  const doc = docFrom('Loja', [pageLoja(), pagePedido(), pageLogin()])
  it('acha por tabela, coluna, condição e sem acento', () => {
    expect(searchDoc(doc, 'Loja', 'pagamentos')![0]).toMatchObject({ label: 'Tabela', text: 'pagamentos' })
    expect(searchDoc(doc, '', 'preco_unitario')![0].label).toBe('Coluna de itens_pedido')
    expect(searchDoc(doc, '', 'tentativas >= 3')).not.toBeNull(); expect(searchDoc(doc, '', 'CREDITO')![0].text).toBe('Cliente tem crédito?')
  })
  it('exige todas as palavras e aceita o nome da pasta', () => {
    expect(searchDoc(doc, 'Loja', 'pedidos foguete')).toBeNull(); expect(searchDoc(doc, 'Projeto X', 'projeto gerente')![0].text).toBe('Gerente aprova?'); expect(searchDoc(doc, '', '  ')).toEqual([])
  })
})
d('arquivos da biblioteca', () => {
  it('nunca substitui um diagrama', async () => {
    const a = await lib.put(root, 'Loja', 'Cupom', 'um'), b = await lib.put(root, 'Loja', 'Cupom', 'dois')
    expect(path.basename(b)).toBe('Cupom (2).traco'); expect(fs.readFileSync(a, 'utf8')).toBe('um')
    const m = await lib.move(root, 'Loja/Cupom (2).traco', 'Loja', 'Cupom'); expect(fs.readFileSync(a, 'utf8')).toBe('um'); expect(fs.readFileSync(m.to, 'utf8')).toBe('dois')
    expect(path.basename((await lib.move(root, 'Loja/Cupom.traco', 'Loja', 'cupom')).to)).toBe('cupom.traco')
  })
  it('não sai da pasta escolhida', async () => {
    for (const p of ['../x.traco', 'C:/Windows/x.traco', '..\\..\\x.traco']) { expect(() => lib.file(root, p)).toThrow(/fora/); await expect(lib.move(root, p, '')).rejects.toThrow(/fora/) }
    await expect(lib.move(root, 'Loja/cupom.traco', '../..')).rejects.toThrow(/fora/); expect(() => lib.file(root, 'Loja/a.txt')).toThrow(/Não é/)
    const p = await lib.put(root, '../../fora', '../nome: ?', 'x'); expect(p.startsWith(root + path.sep)).toBe(true); expect(fs.existsSync(p)).toBe(true)
  })
  it('lista pastas e só diagramas', async () => {
    await lib.folder(root, 'Vazia'); fs.writeFileSync(path.join(root, 'nota.txt'), 'x'); fs.mkdirSync(path.join(root, 'node_modules')); fs.writeFileSync(path.join(root, 'node_modules', 'a.traco'), 'x')
    const s = await lib.scan(root); expect(s.folders).toEqual(expect.arrayContaining(['Loja', 'Vazia'])); expect(s.folders).not.toContain('node_modules'); expect(s.files.every((f: any) => f.rel.endsWith('.traco') && !f.rel.includes('node_modules'))).toBe(true)
    await expect(lib.scan(path.join(root, 'sumiu'))).rejects.toThrow()
  })
  it('confirmar um mapa não autoriza código', () => { const t = decision({ ...newProposal('X', 'T'), status: 'aprovada', map: true }); expect(t).toContain('MAPA CONFIRMADO'); expect(t).toContain('não autoriza'); expect(t).not.toContain('Implemente') })
})
