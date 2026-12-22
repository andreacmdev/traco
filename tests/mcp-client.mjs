import { spawn } from 'node:child_process'
/** Cliente MCP mínimo, como um agente faria. */
export async function agent(command, args, env, name = 'claude-code') {
  const c = spawn(command, args, { env: { ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] }); let b = '', id = 0; const w = new Map()
  c.stdout.setEncoding('utf8'); c.stdout.on('data', d => { b += d; for (let i; (i = b.indexOf('\n')) >= 0;) { const m = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); w.get(m.id)?.(m); w.delete(m.id) } })
  const rpc = (method, params) => new Promise(ok => { w.set(++id, ok); c.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') })
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1' } })
  c.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  return { init: init.result, rpc, close: () => c.stdin.end(), call: async (name, args) => { const r = (await rpc('tools/call', { name, arguments: args })).result; return { bad: !!r.isError, text: r.content[0].text } } }
}
