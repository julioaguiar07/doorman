# Doorman

**Os seus agentes do Claude Code num prédio de Nova York.** Cada andar é um terminal. Você vê de longe quem está trabalhando, quem está esperando você e quem está livre; clica no andar e acompanha o código sendo escrito de um lado e a conversa do outro.

![Doorman: a torre com os agentes à esquerda, o código no meio e a conversa à direita](docs/screenshot.png)

> **English, in short:** Doorman is a visual office for your Claude Code agents. Each floor of a New York loft building is one agent; its windows light up while it works, glow amber when it needs you, and side windows turn teal when it spawns subagents. Click a floor to watch the code being written and to chat with that agent. It is an early prototype with simulated agents; wiring it to real Claude Code sessions is the next step.

## Status

Protótipo visual. **Os agentes ainda são simulados**: o que aparece na tela vem de um roteiro de exemplo dentro do `index.html`, no mesmo formato dos eventos do Claude Code (texto, uso de ferramenta, pergunta). O próximo passo é ligar cada andar a uma sessão real (veja [Próximos passos](#próximos-passos)).

## Como abrir

Não precisa instalar nada.

1. Baixe o projeto: `git clone https://github.com/julioaguiar07/doorman.git`, ou **Code › Download ZIP** no GitHub e extraia.
2. Abra o `index.html` no Chrome ou no Edge (duplo clique já funciona).

### Como app, sem barra do navegador (Windows)

Dê duplo clique em **`abrir-doorman.bat`**. Ele abre o Doorman numa janela própria do Chrome, como um aplicativo. Para ter um atalho na área de trabalho ou numa pasta sua, crie um `.bat` com uma linha apontando para ele:

```bat
@echo off
call "C:\caminho\para\doorman\abrir-doorman.bat"
```

No Mac ou no Linux, o equivalente é:

```bash
google-chrome --app="file://$PWD/index.html"      # Linux
open -na "Google Chrome" --args --app="file://$PWD/index.html"   # Mac
```

### Servidor local (opcional)

Se preferir abrir por `http://`:

```bash
python -m http.server 8080     # ou: npx serve .
```

e acesse `http://localhost:8080`.

## Como usar

### A torre

- **Cada andar é um agente.** O nome e o estado aparecem na placa à esquerda do andar.
- **As janelas mostram o estado:**
  - **Vidro refletindo o céu:** livre.
  - **Escritório aceso, com mesa e monitor:** trabalhando. O monitor do meio mostra, em miniatura, o código que o agente está escrevendo naquele momento.
  - **Âmbar pulsando:** chamando você (o agente parou e precisa de uma resposta ou aprovação).
- **Subagentes:** as duas janelas laterais de um andar acendem em **verde-água** quando o agente chama subagentes, e mostram o que cada um está lendo ou rodando. Com mais de 2 ao mesmo tempo, aparece um selo **+1**, **+2**... ao lado do andar.
- **Clique num andar** para abri-lo. Ele ganha um contorno azul, e o código e a conversa mudam para aquele agente.
- **Mais agentes, prédio mais alto.** A torre ganha um andar por agente e se ajusta para caber na tela. O botão **Novo andar**, no topo, acrescenta um andar.
- O resumo no topo diz quantos estão trabalhando, chamando você e livres.

### O código (meio)

- Uma aba por arquivo que o agente mexeu.
- Linhas removidas em vermelho, adicionadas em verde, e o cursor onde o agente está digitando agora.
- O contador **+N −N** ao lado das abas soma o que entrou e saiu.

### A conversa (direita)

- **Seus pedidos** aparecem em azul, à direita.
- **Passos do agente** (Leu, Editou, Rodou, Consultou) aparecem em linhas curtas, com o arquivo ou comando ao lado.
- **Subagentes** viram um bloco recolhível com o nome, a tarefa e "trabalhando" ou "pronto, N passos". Fica aberto enquanto ele trabalha; clique para rever os passos depois.
- **Cartões** resumem o que mudou.
- **Pedidos de aprovação** aparecem num cartão âmbar com **Ainda não** e **Pode subir**.
- Escreva na caixa de baixo e aperte **Enviar** (ou Enter) para mandar um pedido ao agente aberto.

### Acessibilidade

- Tudo funciona pelo teclado (Tab até o andar, Enter para abrir).
- Com **reduzir movimento** ligado no sistema, a cena para de animar e o código aparece pronto, sem digitação.

## Personalizar

Tudo está num arquivo só, o `index.html`.

- **Agentes:** a lista `AGENTES` define cada andar (nome, pasta, estado, arquivos e o roteiro inicial). A lista `TAREFAS` define o que cada agente faz depois, em ciclo.
- **Cores:** todas ficam em variáveis no início do CSS (`:root`).
- **Imagens:** ficam em `img/`. Para trocar a torre por outro prédio, a imagem precisa ter **6 andares × 3 janelas pretas** alinhadas em grade, porque o Doorman recorta um andar e repete. As medidas do recorte (coroa, altura do andar, térreo e posição das janelas) estão no CSS, nas regras `.coroa`, `.andar`, `.terreo` e `.janelas`. Os prompts usados para gerar as imagens estão em [`docs/PROMPTS.md`](docs/PROMPTS.md).

## Estrutura

```
doorman/
├── index.html          a aplicação inteira (HTML, CSS e JavaScript)
├── abrir-doorman.bat   abre como app no Windows
├── img/                camadas da cena: céu, skyline, prédios, torre, rua, pessoas, táxi
└── docs/
    ├── screenshot.png
    └── PROMPTS.md      prompts das imagens
```

## Próximos passos

- [ ] Ligar cada andar a uma sessão real do Claude Code (via [Claude Agent SDK](https://docs.claude.com/en/docs/agent-sdk/overview)), com um servidor local que transmite os eventos para a tela e entrega os seus pedidos ao agente.
- [ ] Abrir o código de um subagente ao clicar na janela lateral.
- [ ] Versão de fim de tarde da cena, seguindo o relógio.
- [ ] Passos de verdade para os pedestres (mais poses por pessoa).

## Imagens

As imagens da cena foram geradas com o ChatGPT a partir dos prompts em [`docs/PROMPTS.md`](docs/PROMPTS.md) e ajustadas (recorte e transparência) para virar camadas.

## Licença

[MIT](LICENSE).
