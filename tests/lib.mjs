import { _electron } from 'playwright-core'
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
export async function launch(exe, args = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traco-e2e-'))
  const app = await _electron.launch(exe ? { executablePath: exe, args: [`--user-data-dir=${dir}`, ...args] } : { args: ['.', `--user-data-dir=${dir}`, ...args] })
  const w = await app.firstWindow(); const errs = []
  w.on('pageerror', e => errs.push(String(e))); w.on('console', m => m.type() === 'error' && errs.push(m.text()))
  await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows()[0]; b.unmaximize(); b.setSize(1440, 900) })
  await w.waitForSelector('.board canvas')
  const saveTo = f => app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: !f, filePath: f }) }, f)
  const openFrom = f => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, f)
  return { app, w, errs, dir, saveTo, openFrom, close: async () => { await app.evaluate(({ app }) => app.exit()).catch(() => {}); setTimeout(() => process.exit(process.exitCode ?? 0), 500) } }
}
