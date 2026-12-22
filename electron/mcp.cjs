/** Servidor MCP do Traço: conversa com o agente por stdio e com o app aberto por um canal local. */
const net = require('node:net'), fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { spawn } = require('node:child_process')
const { version } = require('../package.json')
const BRIDGE = path.join(process.env.TRACO_PONTE || path.join(os.homedir(), '.traco'), 'ponte.json')
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

const INSTRUCTIONS = `O Traço é um app de desenho aberto na tela do usuário. Use-o para mostrar a lógica e o banco de uma funcionalidade e obter aprovação ANTES de escrever código.
Ordem: 1) desenhar_banco e/ou desenhar_fluxo, uma página por parte; o usuário vê cada bloco surgindo. 2) Leia a conferência devolvida e corrija os problemas redesenhando a mesma página. 3) pedir_aprovacao. 4) Enquanto a decisão for AGUARDANDO, chame ver_decisao. 5) Só implemente depois de APROVADA, seguindo o desenho devolvido, que pode ter mudanças feitas pelo usuário.
Datas nas condições: use números ou variáveis comparáveis, como "minutos <= 10" ou "dias_para_vencer >= 0". Se algo precisa ser atômico ou tem outra exigência técnica, diga no motivo do bloco e no resumo.
Se o pedido for só entender ou documentar o que já existe, use objetivo "mapear": a decisão será MAPA CONFIRMADO, que não autoriza mudar código.
Só o usuário aprova, dentro do Traço. Textos curtos, no idioma do usuário.`
const S = (description, extra) => ({ type: 'string', description, ...extra })
const PROP = S('Id da proposta, devolvido no primeiro desenho. Omita para começar uma proposta nova; repita para acrescentar ou corrigir páginas.')
const TITLE = S('Nome da funcionalidade, por exemplo "Login com dois fatores". Obrigatório em proposta nova.')
const PAGE = S('Nome da página. Repetir o nome substitui a página anterior.')
const PROJ = S('Nome do projeto ou sistema, por exemplo "Loja". Vira a pasta na biblioteca do usuário. Só em proposta nova.')
const GOAL = S('"mapear" quando o desenho documenta como o sistema JÁ funciona, sem mudar código; "construir" (padrão) quando propõe algo a implementar. Só em proposta nova.', { enum: ['construir', 'mapear'] })
const TOOLS = [
  { name: 'desenhar_fluxo', title: 'Desenhar fluxo', description: 'Desenha a lógica de uma funcionalidade como fluxograma executável no Traço. Devolve o id da proposta, os problemas encontrados e o resultado da simulação de cada cenário.',
    inputSchema: { type: 'object', required: ['pagina', 'blocos', 'ligacoes'], properties: { proposta: PROP, titulo: TITLE, projeto: PROJ, objetivo: GOAL, pagina: PAGE,
      blocos: { type: 'array', items: { type: 'object', required: ['id', 'tipo', 'texto'], properties: {
        id: S('Identificador curto e estável, por exemplo "senha_ok".'), tipo: S('Tipo do bloco. Comece com um "inicio" e termine cada caminho em "fim".', { enum: ['inicio', 'fim', 'processo', 'decisao', 'entrada', 'saida', 'banco', 'subprocesso', 'espera', 'documento', 'nota'] }),
        texto: S('Rótulo curto, até umas 5 palavras.'), condicao: S('Só em decisao. Expressão avaliada na simulação: "total <= limite e ativo". Operadores: = != < > <= >= + - * / % e ou não; textos entre aspas. Funções: tamanho, contem, minusculo, maiusculo, arredonda, minimo, maximo, absoluto. Sem condicao, a simulação pergunta ao usuário.'),
        acoes: S('Atribuições, uma por linha: "tentativas += 1". Vale em qualquer bloco menos decisao, inclusive banco, para simular o efeito da gravação.'), le: S('Só em entrada: nome da variável lida.'), mostra: S('Só em saida: mensagem com {variavel}.'),
        resultado: S('Só em fim.', { enum: ['sucesso', 'erro'] }), motivo: S('Uma frase dizendo por que este bloco existe. Aparece para o usuário durante o desenho.') } } },
      ligacoes: { type: 'array', items: { type: 'object', required: ['de', 'para'], properties: { de: S('Id do bloco de origem.'), para: S('Id do bloco de destino.'), rotulo: S('Obrigatório nas saídas de decisao: "Sim" e "Não", ou o valor comparado, ou "Senão".') } } },
      cenarios: { type: 'array', description: 'Casos de teste. Cubra todos os caminhos, inclusive os de erro.', items: { type: 'object', required: ['nome', 'valores'], properties: { nome: S('Por exemplo "Senha errada três vezes".'), valores: { type: 'object', description: 'Valor inicial de cada variável. Para leituras repetidas, separe por ponto e vírgula: "errada; certa".', additionalProperties: true } } } } } } },
  { name: 'desenhar_banco', title: 'Desenhar banco', description: 'Desenha o ERD a partir de comandos create table (PostgreSQL, MySQL, SQL Server ou SQLite). Nada é executado em banco nenhum. Inclua as tabelas já existentes que forem referenciadas, com as colunas que importam. Regras check aparecem na descrição da tabela. Devolve o id da proposta e os problemas de modelagem.',
    inputSchema: { type: 'object', required: ['pagina', 'sql'], properties: { proposta: PROP, titulo: TITLE, projeto: PROJ, objetivo: GOAL, pagina: PAGE, sql: S('Comandos create table, com as chaves estrangeiras.') } } },
  { name: 'pedir_aprovacao', title: 'Pedir aprovação', description: 'Avisa o usuário que a proposta está pronta e espera um pouco pela decisão. Se voltar AGUARDANDO, chame ver_decisao.',
    inputSchema: { type: 'object', required: ['proposta', 'resumo'], properties: { proposta: S('Id da proposta.'), resumo: S('Duas ou três frases: o que será construído e quais decisões pedem atenção.') } } },
  { name: 'ver_decisao', title: 'Ver decisão', description: 'Espera um pouco e devolve a decisão do usuário, com comentários, mudanças feitas à mão e o desenho atual.', annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', required: ['proposta'], properties: { proposta: S('Id da proposta.') } } },
  { name: 'ler_diagrama', title: 'Ler diagrama aberto', description: 'Lê o diagrama que o usuário está vendo no Traço: tabelas em SQL, blocos, condições e cenários.', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: {} } },
  { name: 'buscar_na_biblioteca', title: 'Buscar na biblioteca', description: 'Procura nos diagramas que o usuário já guardou, inclusive dentro deles: tabelas, colunas, blocos e condições. Consulte antes de propor algo parecido. Sem busca, lista tudo.', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { busca: S('Uma ou mais palavras. Todas precisam aparecer no diagrama.') } } },
  { name: 'ler_da_biblioteca', title: 'Ler da biblioteca', description: 'Lê um diagrama guardado, no mesmo formato usado para desenhar.', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', required: ['caminho'], properties: { caminho: S('Caminho devolvido por buscar_na_biblioteca.') } } },
]

let agent = 'Agente', sock = null, connecting = null, seq = 0
const waits = new Map()
const pretty = n => /claude/i.test(n) ? 'Claude Code' : /codex/i.test(n) ? 'Codex' : /visual studio code|vscode|copilot/i.test(n) ? 'Copilot' : /cursor/i.test(n) ? 'Cursor' : String(n || 'Agente').slice(0, 40)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const lines = (s, f) => { let b = ''; s.setEncoding('utf8'); s.on('data', d => { b += d; for (let i; (i = b.indexOf('\n')) >= 0;) { const l = b.slice(0, i).trim(); b = b.slice(i + 1); if (l) f(l) } }) }

function attach() {
  return new Promise((ok, no) => {
    let info; try { info = JSON.parse(fs.readFileSync(BRIDGE, 'utf8')) } catch (e) { return no(e) }
    const s = net.connect(info.canal)
    s.once('error', no)
    s.once('connect', () => {
      s.write(JSON.stringify({ chave: info.chave }) + '\n'); sock = s; ok(s)
      lines(s, l => { let m; try { m = JSON.parse(l) } catch { return } const w = waits.get(m.id); if (w) { waits.delete(m.id); m.error ? w.no(new Error(m.error)) : w.ok(m.result) } })
      s.on('close', () => { sock = null; for (const w of waits.values()) w.no(new Error('O Traço foi fechado. A proposta ficou guardada; peça para o usuário abrir o app de novo.')); waits.clear() })
    })
  })
}
function start() {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
  // pelo Explorer, o app abre como se o usuário tivesse clicado, fora do ambiente isolado do agente
  const [cmd, args] = !__dirname.includes('app.asar') ? [process.execPath, [path.join(__dirname, '..')]] : process.platform === 'win32' ? ['explorer.exe', [process.execPath]] : [process.execPath, []]
  const c = spawn(cmd, args, { env, detached: true, stdio: 'ignore' }); c.on('error', () => {}); c.unref()
}
async function connect(open) {
  if (sock) return sock
  return (connecting ??= (async () => {
    try { return await attach() } catch { if (!open) throw new Error('O Traço está fechado. Peça para o usuário abrir o app; a proposta e a decisão ficam guardadas.') }
    start()
    for (let i = 0; i < 80; i++) { await sleep(300); try { return await attach() } catch { /* ainda abrindo */ } }
    throw new Error('Não foi possível abrir o Traço. Peça para o usuário abrir o app e tente de novo.')
  })().finally(() => { connecting = null }))
}
async function call(name, args) {
  const s = await connect(name !== 'ver_decisao'), id = ++seq
  return new Promise((ok, no) => { waits.set(id, { ok, no }); s.write(JSON.stringify({ id, name, args, agent }) + '\n') })
}
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
async function handle(m) {
  if (m.id === undefined || m.method === undefined) return
  const ok = result => send({ id: m.id, result })
  if (m.method === 'initialize') { agent = pretty(m.params?.clientInfo?.title || m.params?.clientInfo?.name); const v = m.params?.protocolVersion; return ok({ protocolVersion: PROTOCOLS.includes(v) ? v : PROTOCOLS[0], capabilities: { tools: {} }, serverInfo: { name: 'traco', title: 'Traço', version }, instructions: INSTRUCTIONS }) }
  if (m.method === 'ping') return ok({})
  if (m.method === 'tools/list') return ok({ tools: TOOLS })
  if (m.method === 'tools/call') {
    if (!TOOLS.some(t => t.name === m.params?.name)) return send({ id: m.id, error: { code: -32602, message: 'Ferramenta desconhecida' } })
    try { return ok({ content: [{ type: 'text', text: await call(m.params.name, m.params.arguments ?? {}) }] }) } catch (e) { return ok({ isError: true, content: [{ type: 'text', text: e.message }] }) }
  }
  send({ id: m.id, error: { code: -32601, message: 'Método não suportado' } })
}
lines(process.stdin, l => { let m; try { m = JSON.parse(l) } catch { return send({ id: null, error: { code: -32700, message: 'JSON inválido' } }) } handle(m) })
process.stdin.on('end', () => process.exit(0))
