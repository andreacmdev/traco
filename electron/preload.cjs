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
  agent: { ready: () => call('agent:ready'), answer: (id, r, e) => call('agent:answer', id, r, e), alert: (t, b) => call('agent:alert', t, b), setup: () => call('agent:setup'), onAsk: f => ipcRenderer.on('agent-ask', (_, m) => f(m)) },
  lib: { scan: () => call('lib:scan'), create: () => call('lib:create'), choose: () => call('lib:choose'), open: r => call('lib:open', r), put: (f, n, t) => call('lib:put', f, n, t), folder: n => call('lib:folder', n), move: (r, f, n) => call('lib:move', r, f, n), trash: r => call('lib:trash', r), show: () => call('lib:show') },
  props: { read: () => call('props:read'), write: t => call('props:write', t) },
})
