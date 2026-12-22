import { emptyDoc, makeNode, syncRelations, uid, type Edge, type Node, type Page, type Side, type Kind } from './model'
import { fromSql } from './sql'
import { autoLayout } from './layout'
import { fit } from './text'

const N = (id: string, kind: Kind, x: number, y: number, text: string, extra: Partial<Node> = {}): Node => { const n = fit({ ...makeNode(kind, x, y, { text, ...extra }), id }); return { ...n, y: Math.round(y - n.h / 2) } }
const E = (a: string, b: string, label?: string, sa?: Side, sb?: Side): Edge => ({ id: uid(), kind: 'flow', from: { node: a, side: sa }, to: { node: b, side: sb }, label })

const loja = `
create table clientes (id uuid primary key, nome varchar(160) not null, email varchar(160) not null unique, telefone varchar(20), criado_em timestamptz not null default now());
create table enderecos (id uuid primary key, cliente_id uuid not null references clientes(id) on delete cascade, cep varchar(9) not null, rua text not null, numero varchar(10), cidade varchar(80) not null, uf char(2) not null);
create table categorias (id uuid primary key, nome varchar(80) not null unique);
create table produtos (id uuid primary key, categoria_id uuid references categorias(id), nome varchar(160) not null, preco numeric(12,2) not null, estoque integer not null default 0, ativo boolean not null default true);
create table pedidos (id uuid primary key, cliente_id uuid not null references clientes(id), endereco_id uuid references enderecos(id), status varchar(20) not null default 'aberto', total numeric(12,2) not null default 0, criado_em timestamptz not null default now());
create table itens_pedido (pedido_id uuid not null references pedidos(id) on delete cascade, produto_id uuid not null references produtos(id), quantidade integer not null, preco_unitario numeric(12,2) not null, primary key (pedido_id, produto_id));
create table pagamentos (id uuid primary key, pedido_id uuid not null unique references pedidos(id), metodo varchar(20) not null, valor numeric(12,2) not null, pago_em timestamptz);`

export const pageLoja = (): Page => {
  const p = autoLayout(fromSql(loja, 'Banco da loja').page)
  const c: Record<string, Node['color']> = { clientes: 'azul', enderecos: 'azul', categorias: 'verde', produtos: 'verde', pedidos: 'tinta', itens_pedido: 'tinta', pagamentos: 'violeta' }
  return syncRelations({ ...p, nodes: p.nodes.map(n => ({ ...n, color: c[n.text] ?? 'tinta' })) })
}
export const pagePedido = (): Page => ({
  id: uid(), name: 'Aprovar pedido',
  nodes: [
    N('ini', 'start', 0, 0, 'Pedido recebido'),
    N('ler', 'io', 0, 110, 'Ler dados do pedido', { ask: 'total' }),
    N('est', 'decision', 0, 260, 'Tem estoque?', { expr: 'estoque >= quantidade' }),
    N('avi', 'io', 330, 260, 'Avisar o cliente', { say: 'Faltam {quantidade - estoque} unidades no estoque' }),
    N('cre', 'decision', 0, 450, 'Cliente tem crédito?', { expr: 'total <= limite' }),
    N('ger', 'decision', 330, 450, 'Gerente aprova?'),
    N('res', 'process', 0, 620, 'Reservar e debitar', { actions: 'estoque = estoque - quantidade\nlimite = limite - total' }),
    N('sal', 'db', 0, 750, 'Gravar pedido'),
    N('ok', 'end', 0, 870, 'Pedido aprovado', { color: 'verde' }),
    N('nao', 'end', 620, 450, 'Pedido recusado', { color: 'vermelho' }),
  ],
  edges: [
    E('ini', 'ler', undefined, 'b', 't'), E('ler', 'est', undefined, 'b', 't'), E('est', 'cre', 'Sim', 'b', 't'), E('est', 'avi', 'Não', 'r', 'l'), E('avi', 'nao', undefined, 'r', 't'),
    E('cre', 'res', 'Sim', 'b', 't'), E('cre', 'ger', 'Não', 'r', 'l'), E('ger', 'res', 'Aprova', 'b', 'r'), E('ger', 'nao', 'Recusa', 'r', 'l'), E('res', 'sal', undefined, 'b', 't'), E('sal', 'ok', undefined, 'b', 't'),
  ],
  scenarios: [
    { id: uid(), name: 'Tudo certo', vars: { total: '350', quantidade: '2', estoque: '10', limite: '1000' } },
    { id: uid(), name: 'Sem estoque', vars: { total: '350', quantidade: '5', estoque: '3', limite: '1000' } },
    { id: uid(), name: 'Acima do limite', vars: { total: '1800', quantidade: '2', estoque: '10', limite: '1000' } },
  ],
})
export const pageLogin = (): Page => ({
  id: uid(), name: 'Login com tentativas',
  nodes: [
    N('ini', 'start', 0, 0, 'Abrir login', { actions: 'tentativas = 0' }),
    N('ler', 'io', 0, 125, 'Digitar senha', { ask: 'senha' }),
    N('cer', 'decision', 0, 280, 'Senha correta?', { expr: 'senha == senha_correta' }),
    N('ses', 'process', 0, 440, 'Criar sessão'),
    N('fim', 'end', 0, 550, 'Entrou no sistema', { color: 'verde' }),
    N('som', 'process', 330, 280, 'Contar tentativa', { actions: 'tentativas += 1' }),
    N('lim', 'decision', 330, 440, 'Passou do limite?', { expr: 'tentativas >= 3' }),
    N('blo', 'end', 330, 590, 'Conta bloqueada', { color: 'vermelho' }),
  ],
  edges: [
    E('ini', 'ler', undefined, 'b', 't'), E('ler', 'cer', undefined, 'b', 't'), E('cer', 'ses', 'Sim', 'b', 't'), E('ses', 'fim', undefined, 'b', 't'), E('cer', 'som', 'Não', 'r', 'l'),
    E('som', 'lim', undefined, 'b', 't'), E('lim', 'blo', 'Sim', 'b', 't'), E('lim', 'ler', 'Não', 'r', 'r'),
  ],
  scenarios: [
    { id: uid(), name: 'Acerta na segunda', vars: { senha: 'gato; cavalo', senha_correta: 'cavalo' } },
    { id: uid(), name: 'Erra três vezes', vars: { senha: 'gato; pato; rato', senha_correta: 'cavalo' } },
  ],
})
export const TEMPLATES = [
  { id: 'pedido', name: 'Aprovar pedido', about: 'Fluxo com decisões, variáveis e três cenários', make: pagePedido },
  { id: 'login', name: 'Login com tentativas', about: 'Fluxo com repetição e bloqueio na terceira falha', make: pageLogin },
  { id: 'loja', name: 'Banco da loja', about: 'ERD com sete tabelas relacionadas', make: pageLoja },
] as const
export const docFrom = (name: string, pages: Page[]) => ({ ...emptyDoc(name), pages })
