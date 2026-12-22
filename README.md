# Doorman

**Os seus agentes do Claude Code num escritório.** Cada mesa é um terminal aberto. Você vê de longe quem está trabalhando, quem terminou, quem está esperando você e quem está livre; clica na mesa e acompanha o código e os comandos ao vivo, comenta numa linha e conversa com o agente.

![Doorman: o escritório com as mesas à esquerda e, à direita, o código em cima e a conversa embaixo](docs/screenshot.png)

> **English, in short:** Doorman is a minimal visual office for your Claude Code agents. The office is a top-down floor plan: each open terminal is a small aluminum device on a white desk; a blue light runs around its edge while it works, it turns green when it finishes and amber when it needs you, and tiny teal devices appear for subagents. Your team stays listed on the left. Switch between office plus chat, full-screen chat with live code on the right, or office only. Click a desk to watch files and commands live, comment on a line and chat with that agent. A small Node server (`node server.mjs`, no dependencies) reads your live Claude Code sessions from `~/.claude`, so every open terminal becomes a desk; with Habblaud's Claude Code plugins installed you can also send prompts and approve permissions from the page. Opened as a plain file, it runs a demo.

## Status

Funciona com os seus terminais reais do Claude Code. Cada terminal aberto vira uma mesa, e o escritório cresce e diminui conforme você abre e fecha sessões. Aberto direto do arquivo, sem o servidor, o Doorman mostra uma demonstração com agentes de exemplo.

## Como abrir

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo e do Claude Code. Não há nada para instalar com `npm`.

1. Baixe o projeto: `git clone https://github.com/julioaguiar07/doorman.git`, ou **Code › Download ZIP** no GitHub e extraia.
2. Suba o servidor e abra a página:

```bash
node server.mjs          # Doorman em http://127.0.0.1:4747
```

No Windows, o **`abrir-doorman.bat`** faz os dois de uma vez: sobe o servidor numa janela minimizada (se ainda não estiver no ar) e abre o Doorman numa janela própria do Chrome, como um aplicativo. Para ter um atalho numa pasta sua, crie um `.bat` com uma linha:

```bat
@echo off
call "C:\caminho\para\doorman\abrir-doorman.bat"
```

No Mac ou no Linux, depois do `node server.mjs`:

```bash
open -na "Google Chrome" --args --app=http://127.0.0.1:4747     # Mac
google-chrome --app=http://127.0.0.1:4747                        # Linux
```

Para fechar, feche a janela **Doorman (servidor)** (ou `Ctrl+C` no terminal do `node`). Só a demonstração? Abra o `index.html` com duplo clique.

### Mandar mensagens e aprovar pela tela

Para **ver** os agentes, não precisa de mais nada. Para **mandar pedidos** e **aprovar permissões** pela tela, o Doorman usa os plugins do Claude Code do [Habblaud](https://github.com/marmottajr/habblaud) (MIT), que falam com a porta 4747:

```bash
claude plugin marketplace add marmottajr/habblaud
claude plugin install habblaud-mensagens@habblaud    # leva o que você digita no Doorman para a sessão, como se fosse no terminal
claude plugin install habblaud-permissoes@habblaud   # os pedidos "Do you want to…" aparecem na conversa, com Permitir e Recusar
claude plugin install habblaud@habblaud              # grava o uso do plano, que aparece no topo
```

Os plugins valem para as sessões abertas **depois** da instalação. Sem eles, a mensagem fica cinza na fila e um aviso explica o porquê; as aprovações continuam só no terminal. Se o servidor do Doorman acabou de abrir, a primeira mensagem pode levar até 30 s para sair: é o tempo de o plugin reencontrá-lo. Com eles, o terminal continua funcionando igual: vale o que você responder primeiro.

### Nomes das mesas (opcional)

Por padrão, a mesa leva o nome da sessão ou da pasta. Para dar nomes seus e fixar a ordem, copie `agentes.exemplo.json` para `agentes.json` e liste as pastas:

```json
[
  { "nome": "Suporte", "pasta": "C:\\Users\\voce\\projetos\\helpdesk" },
  { "nome": "Dados",   "pasta": "C:\\Users\\voce\\projetos\\analytics" }
]
```

O `agentes.json` fica fora do git. Pastas da lista que não têm terminal aberto não aparecem.

## Como usar

### Três jeitos de ver (e larguras ajustáveis)

À esquerda fica sempre o **time**: cada agente com o estado dele, a busca, o uso do plano e o botão de novo agente. No topo da área de trabalho há três botões. A escolha fica salva.

- **Os dois** (Alt+1): o escritório à esquerda e o agente à direita, com o código em cima e a conversa embaixo.
- **Conversa** (Alt+2): tela cheia de conversa, como no ChatGPT. A conversa fica no meio e o código e o Terminal ficam à direita, atualizando ao vivo.
- **Escritório** (Alt+3): só o escritório, na tela inteira.

As **divisórias se arrastam**:
- entre o escritório e o painel, para mudar a largura do painel;
- entre o código e a conversa, para mudar o tamanho de cada um. No modo Conversa, essa divisória fica entre a conversa e o código.

Duplo clique numa divisória volta ao tamanho padrão; com o foco nela, as setas do teclado também ajustam. Os tamanhos ficam salvos.

### O escritório

- **Cada mesa é um terminal aberto.** Abriu um terminal, ganhou uma mesa; fechou, a mesa some.
- **O escritório é uma planta baixa:** mesas brancas vistas de cima, e em cada uma o agente, um aparelho de alumínio com uma lente de vidro no centro. A luz mostra o estado: azul correndo pela borda é trabalhando; verde parado é pronto (por 1 minuto ou até você entrar); âmbar respirando é esperando você; sem luz é livre. O número de mesas por fileira e o tamanho delas se ajustam ao espaço da tela.
- **Subagentes** aparecem como aparelhos pequenos, de luz verde-água, no canto da mesa.
- **Placar de hoje** (canto de cima do escritório; no modo Conversa, na barra do topo): pedidos que você mandou, comandos rodados e arquivos editados hoje, somando todos os terminais. Conta o que o servidor viu desde que subiu, inclusive terminais já fechados.
- **Clique na mesa** (ou no rótulo) para abrir o agente.
- **No topo:** o resumo do time e os três modos. O uso do plano (5 horas e semana) fica no pé da lista do time.

### Buscar em todas as conversas (Ctrl+K)

Aperte **Ctrl+K** (ou **⌘K** no Mac, ou o botão **Buscar nas conversas** na lista do time) e digite. A busca procura nas conversas de todas as mesas ao mesmo tempo, sem diferenciar acentos, e mostra o trecho com a palavra destacada. Use as setas para escolher e **Enter** para abrir a mesa já rolada até aquela mensagem. Vale para as últimas 120 mensagens e passos de cada terminal aberto.

### O código (painel, em cima)

- Uma aba por arquivo que o agente leu ou mexeu (as 6 últimas), com os números de linha reais do arquivo. Ao editar, a aba abre no trecho alterado, com o arquivo em volta; linhas removidas em vermelho, adicionadas em verde. O contador **+N −N** soma o que entrou e saiu.
- **Aba Terminal:** cada comando que o agente roda, inteiro (com a descrição em cima), e a saída dele logo abaixo; enquanto roda, aparece "rodando…". Mostra também as buscas (`grep`, `glob`). Assim dá para ver até as edições que o agente faz por script.
- **O painel segue o agente ao vivo:** comando novo abre o Terminal no fim; edição nova abre o arquivo no trecho alterado. Se você escolher outra aba, ela fica até o agente fazer algo novo.
- **Comentar numa linha:** passe o mouse sobre a linha e clique no **+** à esquerda. Escreva o comentário e clique em **Mandar ao agente** (ou Ctrl+Enter). O agente recebe o arquivo, o número e o texto da linha junto com o seu comentário. Esc cancela.

### A conversa (painel, embaixo)

- **Seus pedidos** aparecem em azul, à direita. Enquanto esperam a entrega, ficam em cinza.
- **Passos do agente** (Leu, Editou, Rodou, Consultou) aparecem em linhas curtas, com o arquivo ou comando ao lado.
- **Respostas** saem formatadas: parágrafos, listas, negrito, código e **tabelas**.
- **Subagentes** viram um bloco recolhível com o nome, a tarefa e "trabalhando" ou "pronto, N passos".
- **Pedidos de aprovação** aparecem num cartão laranja com **Recusar** e **Permitir** (precisa do plugin de permissões). Perguntas com opções ficam no terminal.
- Escreva na caixa de baixo e aperte **Enviar** (ou Enter). Se o agente estiver no meio de uma tarefa, o pedido entra na fila e roda quando ele terminar.

### Acessibilidade

- Tudo funciona pelo teclado: Tab passa pelos rótulos das mesas, Enter abre; **Aproximar da tela** e **Ver tudo** também são botões; o **+** de comentário aparece ao focar a linha.
- Com **reduzir movimento** ligado no sistema, nada pisca nem anima, e a câmera pula direto em vez de voar.

## Como funciona e privacidade

- **Quem está aberto:** enquanto um terminal está aberto, o Claude Code mantém `~/.claude/sessions/<pid>.json` com a pasta e o status (trabalhando, livre, esperando). Cada um vira uma mesa.
- **O que está fazendo:** o servidor lê, a cada 1,5 s, só o que foi acrescentado à conversa em `~/.claude/projects/<pasta>/<sessão>.jsonl` e traduz em passos, código e respostas. O código vem do próprio arquivo no disco, em volta do trecho editado.
- **Mensagens e aprovações:** seguem o protocolo dos plugins do [Habblaud](https://github.com/marmottajr/habblaud), de quem veio a ideia de ler as sessões assim.
- **Nada sai da sua máquina.** O servidor escuta só em `127.0.0.1`, recusa pedidos com outro endereço (proteção contra DNS rebinding) e só aceita `POST` em JSON, então outro site aberto no navegador não consegue mandar mensagens aos seus agentes. Ele só **lê** os arquivos do Claude Code; não grava nada lá.
- Usa outra pasta de configuração? Ponha o caminho em `CLAUDE_CONFIG_DIR` antes do `node server.mjs`.

## Personalizar

A página é um arquivo só, o `index.html`; o servidor é o `server.mjs`.

- **Demonstração:** a lista `AGENTES` define cada mesa de exemplo (nome, pasta, estado, arquivos e o roteiro inicial). A lista `TAREFAS` define o que cada um faz depois, em ciclo.
- **Porta:** `DOORMAN_PORT=5000 node server.mjs`. Os plugins do Habblaud procuram a 4747; com outra porta, defina também `HABBLAUD_PORT` no `settings.json` do Claude Code.
- **Cores:** todas ficam em variáveis no início do CSS (`:root`).
- **Escritório:** o desenho é SVG gerado no `index.html` (funções `montaTorre` e `desenhoMesa`).

## Estrutura

```
doorman/
├── index.html          a página inteira (HTML, CSS e JavaScript)
├── server.mjs          servidor local: lê as sessões do Claude Code e fala com os plugins
├── server.test.mjs     teste rápido (node server.test.mjs)
├── agentes.exemplo.json  modelo do agentes.json (nomes e ordem das mesas)
├── abrir-doorman.bat   sobe o servidor e abre como app no Windows
└── docs/
    └── screenshot.png
```

## Próximos passos

- [x] Ligar cada mesa a uma sessão real do Claude Code, com mensagens e aprovações pela tela.
- [x] Comentar numa linha do código e mandar ao agente.
- [ ] Game do barista (rascunho no ramo `3d-cafeteria`).
- [ ] Mostrar os passos de cada subagente (hoje o robô menor e o bloco na conversa mostram só a tarefa).

## Licença

[MIT](LICENSE).
