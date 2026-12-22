const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell, session } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { pathToFileURL } = require('node:url')

app.setAppUserModelId('br.com.traco.app')
let win = null
let pendingFile = null
/** O renderer só grava em caminhos que o usuário escolheu em um diálogo. */
const allowed = new Set()
const exportsMap = new Map()
const user = f => path.join(app.getPath('userData'), f)
const dist = path.join(__dirname, '../dist')
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
const EXT = { pdf: 'PDF', png: 'Imagem PNG', svg: 'Imagem SVG', gif: 'GIF animado', mp4: 'Vídeo MP4', sql: 'Script SQL' }

async function writeAtomic(p, data) {
  const tmp = `${p}.${process.pid}.tmp`
  await fs.writeFile(tmp, data)
  try { await fs.rename(tmp, p) } catch { await fs.writeFile(p, data); await fs.rm(tmp, { force: true }) }
}
const readRecents = async () => { try { const r = JSON.parse(await fs.readFile(user('recentes.json'), 'utf8')); return Array.isArray(r) ? r.filter(x => typeof x === 'string') : [] } catch { return [] } }
async function addRecent(p) { const r = [p, ...(await readRecents()).filter(x => x !== p)].slice(0, 10); await fs.writeFile(user('recentes.json'), JSON.stringify(r)); app.addRecentDocument(p) }
async function load(p) {
  const st = await fs.stat(p)
  if (st.size > 50e6) throw new Error('O arquivo é grande demais para um diagrama Traço.')
  const text = await fs.readFile(p, 'utf8'); allowed.add(p); return { path: p, text }
}
const fileArg = argv => argv.slice(1).find(a => /\.traco$/i.test(a))
async function sendFile(p) { try { win?.webContents.send('open-file', await load(path.resolve(p))) } catch (e) { win?.webContents.send('open-file', { error: `Não foi possível abrir ${path.basename(p)}. ${e.code === 'ENOENT' ? 'O arquivo não existe mais nesse local.' : ''}` }) } }

function create() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 940, minHeight: 620, show: false, backgroundColor: '#EDF1F0', title: 'Traço', icon: path.join(__dirname, 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#12303A', height: 48 },
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  })
  win.maximize()
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  let closing = false
  win.on('close', e => { if (!closing && !win.webContents.isCrashed()) { e.preventDefault(); win.webContents.send('ask-close') } })
  win.closeNow = () => { closing = true; win.close() }
  win.webContents.on('render-process-gone', () => { closing = true })
  win.on('closed', () => { win = null })
  win.loadURL('app://traco/index.html')
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  pendingFile = fileArg(process.argv)
  app.on('second-instance', (_, argv) => { const f = fileArg(argv); if (win) { if (win.isMinimized()) win.restore(); win.focus(); if (f) sendFile(f) } })
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_, perm, cb) => cb(perm === 'clipboard-sanitized-write'))
    protocol.handle('app', req => {
      const f = path.normalize(path.join(dist, decodeURIComponent(new URL(req.url).pathname)))
      return f.startsWith(dist + path.sep) ? net.fetch(pathToFileURL(f).href) : new Response(null, { status: 404 })
    })
    create()
  })
  app.on('window-all-closed', () => app.quit())
}

const on = (ch, f) => ipcMain.handle(ch, (e, ...a) => { if (!win || e.sender !== win.webContents) throw new Error('origem não autorizada'); return f(...a) })
on('win:ready', () => { if (pendingFile) { sendFile(pendingFile); pendingFile = null; return true } return false })
on('win:close', () => win.closeNow())
on('win:theme', dark => win.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#E8F1F0' : '#12303A', height: 48 }))
on('file:open', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Abrir diagrama', filters: [{ name: 'Diagrama Traço', extensions: ['traco'] }], properties: ['openFile'] })
  if (r.canceled || !r.filePaths[0]) return null
  const d = await load(r.filePaths[0]); await addRecent(d.path); return d
})
on('file:recent', async p => {
  if (!(await readRecents()).includes(p)) throw new Error('arquivo fora da lista')
  try { const d = await load(p); await addRecent(p); return d } catch { await fs.writeFile(user('recentes.json'), JSON.stringify((await readRecents()).filter(x => x !== p))); return null }
})
on('file:dropped', async p => { if (!/\.traco$/i.test(p)) return null; const d = await load(p); await addRecent(p); return d })
on('file:recents', async () => Promise.all((await readRecents()).map(async p => ({ path: p, name: path.basename(p, '.traco'), dir: path.dirname(p), text: await fs.readFile(p, 'utf8').catch(() => null) }))).then(l => l.filter(x => x.text !== null)))
on('file:save', async (p, text, name) => {
  if (!p || !allowed.has(p)) {
    const r = await dialog.showSaveDialog(win, { title: 'Salvar diagrama', defaultPath: path.join(app.getPath('documents'), `${clean(name)}.traco`), filters: [{ name: 'Diagrama Traço', extensions: ['traco'] }] })
    if (r.canceled || !r.filePath) return null
    p = /\.traco$/i.test(r.filePath) ? r.filePath : r.filePath + '.traco'; allowed.add(p)
  }
  await writeAtomic(p, text); await addRecent(p); return p
})
const clean = s => String(s || 'diagrama').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim().slice(0, 100) || 'diagrama'
on('export:pick', async (name, ext) => {
  if (!EXT[ext]) throw new Error('formato desconhecido')
  const r = await dialog.showSaveDialog(win, { title: 'Exportar', defaultPath: path.join(app.getPath('documents'), `${clean(name)}.${ext}`), filters: [{ name: EXT[ext], extensions: [ext] }] })
  if (r.canceled || !r.filePath) return null
  const token = randomUUID(); exportsMap.set(token, r.filePath); return { token, name: path.basename(r.filePath) }
})
const target = t => { const p = exportsMap.get(t); if (!p) throw new Error('destino desconhecido'); return p }
on('export:write', async (t, data) => { await writeAtomic(target(t), typeof data === 'string' ? data : Buffer.from(data)) })
on('export:reveal', t => shell.showItemInFolder(target(t)))
on('export:pdf', async (t, html, size) => {
  const out = target(t), tmp = path.join(app.getPath('temp'), `traco-${randomUUID()}.html`)
  await fs.writeFile(tmp, html)
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await w.loadFile(tmp)
    const pdf = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: { width: size.w, height: size.h }, margins: { top: 0, bottom: 0, left: 0, right: 0 } })
    await writeAtomic(out, pdf)
  } finally { w.destroy(); await fs.rm(tmp, { force: true }) }
})
on('draft:read', () => fs.readFile(user('rascunho.json'), 'utf8').catch(() => null))
on('draft:write', t => writeAtomic(user('rascunho.json'), t))
on('draft:clear', () => fs.rm(user('rascunho.json'), { force: true }))
