const { contextBridge, ipcRenderer, webUtils } = require('electron')
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a)
contextBridge.exposeInMainWorld('desk', {
  open: () => call('file:open'),
  openRecent: p => call('file:recent', p),
  openDropped: f => call('file:dropped', webUtils.getPathForFile(f)),
  save: (path, text, name) => call('file:save', path, text, name),
  recents: () => call('file:recents'),
  pick: (name, ext) => call('export:pick', name, ext),
  write: (token, bytes) => call('export:write', token, bytes),
  pdf: (token, html, size) => call('export:pdf', token, html, size),
  reveal: token => call('export:reveal', token),
  draft: { read: () => call('draft:read'), write: t => call('draft:write', t), clear: () => call('draft:clear') },
  theme: dark => call('win:theme', dark),
  closeNow: () => call('win:close'),
  onOpen: f => ipcRenderer.on('open-file', (_, d) => f(d)),
  onAskClose: f => ipcRenderer.on('ask-close', () => f()),
  ready: () => call('win:ready'),
})
