<div align="center">

<img src="build/icon.png" width="88" alt="">

# Traço

Desenhe o ERD do banco e os fluxos do sistema, e veja a lógica funcionando antes de programar.

[**Baixar para Windows**](https://github.com/andreacmdev/traco/releases/latest) &nbsp;|&nbsp; [Primeiros passos](#primeiros-passos) &nbsp;|&nbsp; [Condições e variáveis](#condições-e-variáveis) &nbsp;|&nbsp; [Desenvolvimento](#desenvolvimento)

<img src="docs/simulacao.gif" width="820" alt="Simulação de um login: a primeira senha está errada, o fluxo volta e a segunda tentativa entra no sistema">

</div>

O Traço é um app desktop para Windows. Funciona sem internet e sem conta, e os diagramas ficam em arquivos no seu computador.

## Instalação

1. Baixe o `Traco-Instalador` na [página de versões](https://github.com/andreacmdev/traco/releases/latest).
2. Execute e siga as etapas. Não precisa ser administrador.

Requer Windows 10 ou 11 de 64 bits.

> O instalador não tem assinatura digital, então o Windows pode mostrar um aviso de fornecedor desconhecido. Para continuar, clique em **Mais informações** e em **Executar assim mesmo**. Se preferir, [compile você mesmo](#desenvolvimento).

## O que dá para fazer

### Modelar o banco

<img src="docs/erd.png" alt="ERD de uma loja com sete tabelas, revisão do modelo e SQL gerado ao lado">

- **Colunas pelo teclado:** digite `email varchar(160) nn uq` e Enter para ir à próxima. Sem o tipo, ele é sugerido pelo nome.
- **Chaves estrangeiras automáticas:** arraste de `clientes` até `pedidos` e a coluna `cliente_id` é criada e ligada.
- **Cardinalidade em pé de galinha**, coerente com as colunas obrigatórias e únicas.
- **Muitos para muitos** com a tabela de ligação criada para você.
- **Importação de SQL:** cole os `create table` de PostgreSQL, Supabase, MySQL, SQL Server ou SQLite e o ERD sai organizado.
- **Geração de SQL** para PostgreSQL, MySQL, SQL Server e SQLite.
- **Revisão do modelo:** aponta tabela sem chave primária, tipos incompatíveis entre chaves, nomes repetidos e colunas `_id` sem ligação.

### Desenhar e simular fluxos

<img src="docs/simulador.png" alt="Simulação parada em uma decisão, perguntando se o gerente aprova ou recusa">

- **Decisões que decidem:** cada uma pode ter uma condição, como `total <= limite`, e a simulação segue a saída certa.
- **Variáveis ao vivo:** os blocos leem, calculam e alteram valores, e cada conta aparece: `1800 <= 1000: falso`.
- **Escolha manual:** sem condição, a simulação para e pergunta qual caminho seguir.
- **Cenários salvos:** guarde os valores de cada teste e veja quais caminhos nenhum deles percorre.
- **Linha do tempo:** toque, pause, avance, volte ou arraste até qualquer passo.

### Aprovar a lógica antes do código

<img src="docs/agente.png" alt="Proposta desenhada por um agente, com um comentário do usuário em um bloco e os botões de aprovar, pedir ajustes e recusar">

Conecte o Claude Code, o Codex, o Copilot ou outro agente com suporte a MCP. Ele desenha a funcionalidade no Traço e espera a sua decisão antes de programar.

- **Ao vivo:** cada bloco surge na tela com o motivo de existir.
- **Conferência automática:** o agente recebe os problemas do desenho, o resultado de cada cenário e os caminhos sem teste.
- **Você decide:** rode os cenários, comente em um bloco, mude o desenho à mão e aprove, peça ajustes ou recuse. O agente não tem como aprovar por você.
- **Versões:** a cada ajuste, o que mudou aparece destacado.
- **Mapa do que já existe:** peça para o agente desenhar como o sistema funciona hoje. Confirmar o mapa não autoriza mudar código.
- **Seu trabalho fica à parte:** a proposta abre separada do diagrama em que você está mexendo.

[Como conectar](#conectar-um-agente)

### Reencontrar o que já desenhou

<img src="docs/biblioteca.png" alt="Biblioteca com pastas por projeto à esquerda, busca no topo e miniaturas dos diagramas">

- **Uma pasta sua:** a Biblioteca (`Ctrl L`) é uma pasta comum do computador, com um projeto em cada subpasta.
- **Busca por dentro:** procure por tabela, coluna, bloco, condição ou nome, e abra direto no ponto encontrado.
- **Organização:** crie pastas, mova, renomeie e exclua. O que é excluído vai para a Lixeira.
- **Propostas aprovadas** entram sozinhas na pasta do projeto, sempre em arquivo novo.

### Exportar

<img src="docs/exportar.png" alt="Janela de exportação com prévia do vídeo da simulação">

| Formato | O que sai |
| --- | --- |
| PDF | Desenho vetorial com texto selecionável, em A4, A3 ou no tamanho do diagrama. Também exporta a simulação com um passo por folha |
| MP4 | Vídeo da simulação ou da montagem do diagrama, em 720p, 1080p ou 1440p |
| GIF | A mesma animação, para documentos e mensagens |
| PNG | Imagem em até 4×, com fundo transparente opcional |
| SVG | Vetor editável em outros programas |
| SQL | Script de criação das tabelas |

<details>
<summary>Ver a montagem animada de um ERD</summary>
<br>
<img src="docs/montagem.gif" alt="Tabelas de um ERD aparecendo uma a uma, com as relações sendo desenhadas">
</details>

## Primeiros passos

**Veja um fluxo rodando**

1. Na tela inicial, abra o exemplo **Aprovar pedido**.
2. Aperte `F5` e escolha o cenário **Acima do limite**.
3. Quando a simulação perguntar se o gerente aprova, escolha um caminho.

**Crie um ERD**

1. Comece um diagrama em branco e clique duas vezes na área de desenho.
2. Digite o nome da tabela, Enter, e depois uma coluna por linha.
3. Passe o mouse sobre a linha `id` e arraste a bolinha até outra tabela.

Tabelas e fluxos podem ficar na mesma página, e cada arquivo pode ter várias páginas.

## Conectar um agente

1. No menu do Traço, abra **Conectar um agente** e escolha o seu.
2. Copie o comando ou a configuração, que já vem com os caminhos da sua instalação.
3. Peça ao agente: *"Antes de escrever código, desenhe no Traço o banco e a lógica desta funcionalidade e espere a minha aprovação: ..."*

Se o Traço estiver fechado, o agente abre o app.

| Ferramenta MCP | O que faz |
| --- | --- |
| `desenhar_fluxo` | Desenha a lógica com condições e cenários, e devolve a simulação |
| `desenhar_banco` | Desenha o ERD a partir de `create table`, sem executar nada |
| `pedir_aprovacao` | Avisa você e espera a decisão |
| `ver_decisao` | Devolve a decisão, os comentários e o desenho final |
| `buscar_na_biblioteca` | Procura nos diagramas guardados antes de propor algo parecido |
| `ler_da_biblioteca` | Lê um diagrama guardado |
| `ler_diagrama` | Lê o diagrama aberto, para o agente implementar o que você desenhou |

A aprovação é um combinado com o agente: o Traço informa a decisão, mas não impede tecnicamente que ele edite arquivos antes dela.

## Condições e variáveis

Condições ficam nos blocos de **Decisão**. Ações ficam nos demais blocos, uma por linha.

```text
saldo >= total e ativo          condição
status = "pago" ou total == 0   condição
saldo = saldo - total           ação
tentativas += 1                 ação
```

| Recurso | Como escrever |
| --- | --- |
| Comparar | `=` `==` `!=` `<` `>` `<=` `>=` |
| Calcular | `+` `-` `*` `/` `%` e parênteses |
| Combinar | `e` `ou` `não` |
| Textos | `"entre aspas"`, sem diferenciar maiúsculas na comparação |
| Funções | `arredonda` `tamanho` `maiusculo` `minusculo` `contem` `minimo` `maximo` `absoluto` |
| Mensagens | `Total: {total}` nos blocos de saída |

**Nome das saídas:** use `Sim` e `Não`, um valor como `pago`, ou `Senão` para o restante.

**Leituras repetidas:** em um laço, separe os valores do cenário com ponto e vírgula. Com `errada; certa`, a primeira leitura recebe `errada` e a segunda recebe `certa`.

As expressões são interpretadas por uma linguagem própria e nunca executam JavaScript. A simulação para em 300 passos, para detectar laços sem saída.

## Atalhos

| Desenho | | Simulação e arquivo | |
| --- | --- | --- | --- |
| Duplo clique | Criar ou editar | `F5` | Simular |
| `T` `D` `P` `E` `B` | Tabela, decisão, processo, entrada, banco | `Espaço` | Tocar ou pausar |
| `I` `F` | Início e fim | `←` `→` | Passo anterior e próximo |
| `X` `N` `A` | Texto, nota e área | `R` | Recomeçar |
| `Ctrl` + roda | Aproximar ou afastar | `Ctrl S` | Salvar |
| `Espaço` + arrastar | Mover a tela | `Ctrl E` | Exportar |
| `Ctrl 0` | Ver tudo | `?` | Todos os atalhos |

## Arquivos e privacidade

- Os diagramas são salvos em arquivos `.traco`, em JSON legível, que funcionam bem com Git.
- O app não envia dados para nenhum servidor.
- A conexão com agentes é local, protegida por uma chave que muda a cada abertura. O agente conectado recebe as propostas e pode ler o diagrama aberto e os guardados na Biblioteca, de todos os projetos. O que ele lê segue para o provedor de IA dele.
- Alterações não salvas ficam em um rascunho local, recuperado na próxima abertura se o app fechar de repente.

## Limitações atuais

- Só há versão para Windows.
- Não há atualização automática. Para atualizar, instale a versão nova por cima.
- Não há edição simultânea por várias pessoas.
- Confira o SQL gerado antes de usar em produção. Os testes verificam a ida e volta entre os formatos, mas não executam os scripts em bancos reais.

## Desenvolvimento

Requer [Node.js](https://nodejs.org) 22.12 ou mais recente.

```bash
git clone https://github.com/andreacmdev/traco.git
cd traco
npm install
npm start
```

| Comando | O que faz |
| --- | --- |
| `npm start` | Compila e abre o app |
| `npm test` | Testa expressões, simulação, SQL e rotas das linhas |
| `npm run e2e` | Abre o app e testa desenho, exportação, agentes e biblioteca |
| `npm run dist` | Gera o instalador em `release/` |

```text
electron/      janela, arquivos, biblioteca, PDF e servidor MCP
src/core/      modelo, rotas, simulador, SQL, desenho e exportação
src/ui/        editor em React
tests/         testes unitários e do app completo
```

O mesmo código desenha a tela, o vídeo e o PDF. `render.ts` usa a API do Canvas, e `svgctx.ts` implementa essa API em vetor, por isso o arquivo exportado sai igual ao que está na tela.

Feito com Electron, TypeScript, React e Vite. Usa [dagre](https://github.com/dagrejs/dagre) para organizar diagramas, [Mediabunny](https://github.com/Vanilagy/mediabunny) para MP4 e [gifenc](https://github.com/mattdesl/gifenc) para GIF. As fontes são Schibsted Grotesk e Spline Sans Mono, sob a licença SIL OFL 1.1.

Encontrou um problema ou tem uma ideia? [Abra uma issue](https://github.com/andreacmdev/traco/issues).

## Licença

[MIT](LICENSE). Você pode usar, modificar e distribuir, inclusive comercialmente, mantendo o aviso de copyright. As bibliotecas e fontes incluídas seguem as próprias licenças.
