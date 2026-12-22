/** Canal local entre o servidor MCP e a janela. Só aceita quem conhece a chave gravada na pasta do usuário. */
const net = require('node:net'), fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { randomBytes, timingSafeEqual } = require('node:crypto')
const dir = process.env.TRACO_PONTE || path.join(os.homedir(), '.traco'), file = path.join(dir, 'ponte.json')
const MAX = 4e6
exports.start = ask => {
  const chave = randomBytes(32).toString('hex'), tag = `traco-${randomBytes(12).toString('hex')}`
  const canal = process.platform === 'win32' ? `\\\\.\\pipe\\${tag}` : path.join(os.tmpdir(), `${tag}.sock`)
  const same = k => typeof k === 'string' && k.length === chave.length && timingSafeEqual(Buffer.from(k), Buffer.from(chave))
  const srv = net.createServer(s => {
    let buf = '', ok = false
    s.setEncoding('utf8'); s.on('error', () => {})
    const t = setTimeout(() => { if (!ok) s.destroy() }, 3000)
    s.on('close', () => clearTimeout(t))
    s.on('data', d => {
      buf += d
      if (buf.length > MAX) return s.destroy()
      for (let i; (i = buf.indexOf('\n')) >= 0;) {
        const l = buf.slice(0, i); buf = buf.slice(i + 1)
        let m; try { m = JSON.parse(l) } catch { return s.destroy() }
        if (!ok) { if (!same(m?.chave)) return s.destroy(); ok = true; continue }
        ask({ name: m.name, args: m.args, agent: m.agent }).then(result => ({ id: m.id, result }), e => ({ id: m.id, error: String(e?.message ?? e) })).then(r => { if (!s.destroyed) s.write(JSON.stringify(r) + '\n') })
      }
    })
  })
  srv.on('error', () => {})
  srv.listen(canal, () => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ canal, chave }), { mode: 0o600 }) } catch { /* sem a ponte o app segue funcionando */ } })
  return () => { srv.close(); try { if (JSON.parse(fs.readFileSync(file, 'utf8')).chave === chave) fs.rmSync(file) } catch { /* já removido */ } }
}
