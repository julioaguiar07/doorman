# Doorman

**Os seus agentes do Claude Code num prédio de Nova York.** Cada andar é um terminal. Você vê de longe quem está trabalhando, quem está esperando você e quem está livre; clica no andar e acompanha o código sendo escrito de um lado e a conversa do outro.

![Doorman: a torre com os agentes à esquerda, o código no meio e a conversa à direita](docs/screenshot.png)

> **English, in short:** Doorman is a visual office for your Claude Code agents. Each floor of a New York loft building is one agent; its windows light up while it works, glow amber when it needs you, and side windows turn teal when it spawns subagents. Click a floor to watch the code being written and to chat with that agent. A small Node server (`node server.mjs`, no dependencies) reads your live Claude Code sessions from `~/.claude`, so every open terminal becomes a floor; with Habblaud's Claude Code plugins installed you can also send prompts and approve permissions from the building. Opened as a plain file, it runs a demo.

## Status

Funciona com os seus terminais reais do Claude Code. Cada terminal aberto vira um andar, e o prédio cresce e diminui conforme você abre e fecha sessões. Aberto direto do arquivo, sem o servidor, o Doorman mostra uma demonstração com agentes de exemplo.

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

### Mandar mensagens e aprovar pelo prédio

Para **ver** os agentes, não precisa de mais nada. Para **mandar pedidos** e **aprovar permissões** pela tela, o Doorman usa os plugins do Claude Code do [Habblaud](https://github.com/marmottajr/habblaud) (MIT), que falam com a porta 4747:

```bash
claude plugin marketplace add marmottajr/habblaud
claude plugin install habblaud-mensagens@habblaud    # leva o que você digita no Doorman para a sessão, como se fosse no terminal
claude plugin install habblaud-permissoes@habblaud   # os pedidos "Do you want to…" aparecem no andar, com Permitir e Recusar
claude plugin install habblaud@habblaud              # grava o uso do plano, que aparece no outdoor
```

Os plugins valem para as sessões abertas **depois** da instalação. Sem eles, a caixa de mensagem avisa que a sessão não tem o plugin, e as aprovações continuam só no terminal. Com eles, o terminal continua funcionando igual: vale o que você responder primeiro.

### Nomes dos andares (opcional)

Por padrão, o andar leva o nome da sessão ou da pasta. Para dar nomes seus e fixar a ordem (de baixo para cima), copie `agentes.exemplo.json` para `agentes.json` e liste as pastas:

```json
[
  { "nome": "Suporte", "pasta": "C:\\Users\\voce\\projetos\\helpdesk" },
  { "nome": "Dados",   "pasta": "C:\\Users\\voce\\projetos\\analytics" }
]
```

O `agentes.json` fica fora do git. Pastas da lista que não têm terminal aberto não aparecem.

## Como usar

### A torre

- **Cada andar é um agente.** O nome e o estado aparecem na placa à esquerda do andar.
- **As janelas mostram o estado:**
  - **Escritório aceso, com mesa e monitor:** trabalhando. O monitor do meio mostra, em miniatura, o código que o agente está escrevendo naquele momento.
  - **Verde:** pronto, acabou de terminar. Fica verde por 1 minuto ou até você entrar no andar ou responder.
  - **Âmbar pulsando:** chamando você (o agente parou e precisa de uma resposta ou aprovação).
  - **Persiana descida:** livre, esperando o próximo pedido.
- **Subagentes:** as duas janelas laterais de um andar acendem em **verde-água** quando o agente chama subagentes, e mostram o que cada um está lendo ou rodando. Com mais de 2 ao mesmo tempo, aparece um selo **+1**, **+2**... ao lado do andar.
- **Clique num andar** para abri-lo. Ele ganha um contorno azul, e o código e a conversa mudam para aquele agente.
- **Mais terminais, prédio mais alto.** Abriu um terminal do Claude Code, ganhou um andar; fechou, o andar some. A torre se ajusta para caber na tela. (Na demonstração, o botão **Novo andar** acrescenta um andar de exemplo.)
- O resumo no topo diz quantos estão trabalhando, prontos, chamando você e livres.
- **Outdoor no prédio vizinho:** o uso do seu plano do Claude (janela de 5 horas e semana) e a hora em que a janela de 5 horas renova. A barra fica âmbar a partir de 80% e vermelha a partir de 95%. Os números vêm do mod do Habblaud, que os grava a cada turno em `~/.habblaud/usage/`; sem ele, o outdoor não aparece.

### Buscar em todas as conversas (Ctrl+K)

Aperte **Ctrl+K** (ou **⌘K** no Mac, ou o botão **Buscar** no topo) e digite. A busca procura nas conversas de todos os andares ao mesmo tempo, sem diferenciar acentos, e mostra o trecho com a palavra destacada. Use as setas para escolher e **Enter** para abrir o andar já rolado até aquela mensagem. Vale para as últimas 120 mensagens e passos de cada terminal aberto.

### O código (meio)

- Uma aba por arquivo que o agente leu ou mexeu (as 6 últimas). Ao editar, a aba abre no trecho alterado, com o arquivo em volta.
- **Aba Terminal:** cada comando que o agente roda, inteiro (com a descrição em cima), e a saída dele logo abaixo; enquanto roda, aparece "rodando…". Mostra também as buscas (`grep`, `glob`). Assim dá para ver até as edições que o agente faz por script.
- **O painel segue o agente ao vivo:** comando novo abre o Terminal no fim; edição nova abre o arquivo no trecho alterado. Se você escolher outra aba, ela fica até o agente fazer algo novo.
- Linhas removidas em vermelho, adicionadas em verde.
- O contador **+N −N** ao lado das abas soma o que entrou e saiu.

### A conversa (direita)

- **Seus pedidos** aparecem em azul, à direita.
- **Passos do agente** (Leu, Editou, Rodou, Consultou) aparecem em linhas curtas, com o arquivo ou comando ao lado.
- **Subagentes** viram um bloco recolhível com o nome, a tarefa e "trabalhando" ou "pronto, N passos". Fica aberto enquanto ele trabalha; clique para rever os passos depois.
- **Cartões** resumem o que mudou.
- **Pedidos de aprovação** aparecem num cartão âmbar com **Recusar** e **Permitir** (precisa do plugin de permissões). Perguntas com opções ficam no terminal.
- Escreva na caixa de baixo e aperte **Enviar** (ou Enter) para mandar um pedido ao agente aberto. Se ele estiver no meio de uma tarefa, o pedido entra na fila e roda quando ele terminar.

### Acessibilidade

- Tudo funciona pelo teclado (Tab até o andar, Enter para abrir).
- Com **reduzir movimento** ligado no sistema, a cena para de animar e o código aparece pronto, sem digitação.

## Como funciona e privacidade

- **Quem está aberto:** enquanto um terminal está aberto, o Claude Code mantém `~/.claude/sessions/<pid>.json` com a pasta e o status (trabalhando, livre, esperando). Cada um vira um andar.
- **O que está fazendo:** o servidor lê, a cada 1,5 s, só o que foi acrescentado à conversa em `~/.claude/projects/<pasta>/<sessão>.jsonl` e traduz em passos, código e respostas. O código vem do próprio arquivo no disco, em volta do trecho editado.
- **Mensagens e aprovações:** seguem o protocolo dos plugins do [Habblaud](https://github.com/marmottajr/habblaud), de quem veio a ideia de ler as sessões assim.
- **Nada sai da sua máquina.** O servidor escuta só em `127.0.0.1`, recusa pedidos com outro endereço (proteção contra DNS rebinding) e só aceita `POST` em JSON, então outro site aberto no navegador não consegue mandar mensagens aos seus agentes. Ele só **lê** os arquivos do Claude Code; não grava nada lá.
- Usa outra pasta de configuração? Ponha o caminho em `CLAUDE_CONFIG_DIR` antes do `node server.mjs`.

## Personalizar

A página é um arquivo só, o `index.html`; o servidor é o `server.mjs`.

- **Demonstração:** a lista `AGENTES` define cada andar de exemplo (nome, pasta, estado, arquivos e o roteiro inicial). A lista `TAREFAS` define o que cada um faz depois, em ciclo.
- **Porta:** `DOORMAN_PORT=5000 node server.mjs`. Os plugins do Habblaud procuram a 4747; com outra porta, defina também `HABBLAUD_PORT` no `settings.json` do Claude Code.
- **Cores:** todas ficam em variáveis no início do CSS (`:root`).
- **Imagens:** ficam em `img/`. Para trocar a torre por outro prédio, a imagem precisa ter **6 andares × 3 janelas pretas** alinhadas em grade, porque o Doorman recorta um andar e repete. As medidas do recorte (coroa, altura do andar, térreo e posição das janelas) estão no CSS, nas regras `.coroa`, `.andar`, `.terreo` e `.janelas`. Os prompts usados para gerar as imagens estão em [`docs/PROMPTS.md`](docs/PROMPTS.md).

## Estrutura

```
doorman/
├── index.html          a página inteira (HTML, CSS e JavaScript)
├── server.mjs          servidor local: lê as sessões do Claude Code e fala com os plugins
├── server.test.mjs     teste rápido (node server.test.mjs)
├── agentes.exemplo.json  modelo do agentes.json (nomes e ordem dos andares)
├── abrir-doorman.bat   sobe o servidor e abre como app no Windows
├── img/                camadas da cena: céu, skyline, prédios, torre, rua, pessoas, táxi
└── docs/
    ├── screenshot.png
    └── PROMPTS.md      prompts das imagens
```

## Próximos passos

- [x] Ligar cada andar a uma sessão real do Claude Code, com mensagens e aprovações pelo prédio.
- [ ] Mostrar os passos de cada subagente (hoje a janela lateral mostra só a tarefa).
- [ ] Abrir o código de um subagente ao clicar na janela lateral.
- [ ] Versão de fim de tarde da cena, seguindo o relógio.
- [ ] Passos de verdade para os pedestres (mais poses por pessoa).

## Imagens

As imagens da cena foram geradas com o ChatGPT a partir dos prompts em [`docs/PROMPTS.md`](docs/PROMPTS.md) e ajustadas (recorte e transparência) para virar camadas.

## Licença

[MIT](LICENSE).
