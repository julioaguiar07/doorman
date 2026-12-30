<h1><picture><source media="(prefers-color-scheme: dark)" srcset="brand/doorman-logo-dark.svg"><img src="brand/doorman-logo-light.svg" alt="Doorman for Claude Code" width="420"></picture></h1>

**Doorman for Claude Code: one control room for all your Claude Code agents.** Local, real-time, zero dependencies.

Running several Claude Code sessions in parallel turns you into an orchestrator, but the terminal only shows one agent at a time. You end up switching windows to find out which agent finished, which one is stuck on a permission prompt, and which one is quietly about to run out of context.

Doorman puts the whole team on one screen. Every open terminal becomes an agent in a live roster with its state, its current action and its context usage. Pick any agent to watch its files and commands update in real time, review its diffs, comment on a specific line, approve its permission requests and send it the next task, with attachments, without leaving the page.

![Doorman for Claude Code: agents working in parallel, live code edits, and a comment on a code line sent straight to the agent](docs/demo.gif)

- **Zero setup on the agent side.** Doorman reads the files Claude Code already writes. There's nothing to wrap, no SDK, no special launcher: open terminals as usual and they appear.
- **Local and dependency-free.** One HTML file and one Node server (`node server.mjs`), no `npm install`. It listens on `127.0.0.1` only (unless you turn on phone access) and never sends anything off your machine.
- **Demo included.** Open `index.html` as a plain file and it runs a simulated team, so you can try it without any sessions.

> The interface follows your browser's language: English by default, Brazilian Portuguese when the browser is set to Portuguese. The **EN / PT** button at the top right switches it, and Doorman remembers your choice. To add a language, add a dictionary next to `EN` at the top of the script in `index.html`.

## Why orchestration needs its own screen

When you run several agents, the bottleneck stops being the agents and becomes your attention. Doorman is built around three questions you ask all day:

1. **Who needs me right now?** Agents waiting on a permission or a question are highlighted in amber at the top of your attention: in the roster, in the header summary ("2 waiting for you") and in the conversation, where you approve or deny with one click.
2. **What is each agent actually doing?** The roster shows the live action ("Editing fila.ts", "Running npm test"), and the code panel shows the exact lines being changed and every command with its output, as it happens.
3. **Is any agent about to lose the thread?** A context meter per agent shows how much of the model's context window the conversation already fills, so you can wrap up or restart a session before Claude Code compacts it and older details get summarized away.

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer and Claude Code.

```bash
git clone https://github.com/julioaguiar07/doorman.git
cd doorman
node server.mjs          # Doorman on http://127.0.0.1:4747
```

Then open `http://127.0.0.1:4747`. For a dedicated app-like window:

```bash
open -na "Google Chrome" --args --app=http://127.0.0.1:4747     # macOS
google-chrome --app=http://127.0.0.1:4747                        # Linux
```

On Windows, **`abrir-doorman.bat`** does both steps: it starts the server in a minimized window (if it isn't running yet) and opens Doorman in its own Chrome app window. To launch it from another folder, create a one-line `.bat`:

```bat
@echo off
call "C:\path\to\doorman\abrir-doorman.bat"
```

To stop, close the **Doorman (servidor)** window, or press `Ctrl+C` in the terminal running `node`.

### The plugin: send prompts, approve permissions, stop with Esc

Watching agents needs nothing else. To **send prompts**, **answer permission requests**, **stop an agent with Esc** and see your **plan usage** from the page, install the Doorman plugin for Claude Code, from this repository:

```bash
claude plugin marketplace add julioaguiar07/doorman
claude plugin install doorman@doorman
```

It applies to terminals opened **after** installation, and only ever talks to `127.0.0.1`. What it does in each session:

- **Prompts:** every 2 s it asks Doorman whether you typed something for that session and delivers it as if typed in the terminal. Without the plugin, a sent message stays grey in the queue with a note explaining why. Right after the Doorman server starts, the first message can take up to 30 s while the plugin finds it again.
- **Permissions:** "Do you want to…" prompts show up in Doorman with the full command or the diff of the edit, and **Allow**, **Always allow** (when Claude Code suggests a rule, such as `Bash(npm test:*)`, the same one its terminal offers) and **Deny**. The terminal keeps working as usual: whichever answer comes first wins. Questions (AskUserQuestion) stay in the terminal.
- **Esc:** while a session is working (and only then), it asks Doorman once a second whether you pressed Esc twice on that agent, and if so ends the turn with Claude Code's own `$.turn.abort`, which also stops the tools running in it. Esc in Doorman still closes the slash-command picker, a line comment or an open window first.
- **Plan usage:** it records the 5-hour and weekly windows in `~/.doorman/usage/` after each turn, and the sidebar shows them.

Coming from Habblaud? Doorman still speaks the protocol of its plugins, but install one or the other: with both, a permission prompt shows up twice. To switch, uninstall them first:

```bash
claude plugin uninstall habblaud-mensagens@habblaud
claude plugin uninstall habblaud-permissoes@habblaud
claude plugin uninstall habblaud@habblaud
```

The old `doorman-parar` plugin is now part of `doorman` (`claude plugin uninstall doorman-parar@doorman` if you had it).

### Desktop notifications

When Doorman is in the background, it tells you when an agent **needs you** (with the permission it is asking for) or **finishes** (with the start of its answer). The browser asks for permission the first time you click in Doorman. Clicking the notification brings Doorman forward on that agent. They only work on the computer (`127.0.0.1`), not over the phone link.

### Name and order your agents (optional)

By default an agent takes its session name or folder name. To set your own names and a fixed order, copy `agentes.exemplo.json` to `agentes.json` and list the folders:

```json
[
  { "nome": "Support", "pasta": "C:\\Users\\you\\projects\\helpdesk" },
  { "nome": "Data",    "pasta": "C:\\Users\\you\\projects\\analytics", "grupo": "backoffice" }
]
```

`agentes.json` is git-ignored. Folders without an open terminal don't appear. `grupo` is optional: it sets the project heading in the roster (see *Grouped by project*).

### Context window size

Claude Code's transcript records how many tokens each call used, but not how big the window is. To get the exact size, run **`/context`** in any Claude Code terminal: it prints something like `248k/400k tokens`, and the second number is your window. Then start Doorman with it:

```bash
DOORMAN_CONTEXTO=400000 node server.mjs
```

```bat
set DOORMAN_CONTEXTO=400000
call "C:\path\to\doorman\abrir-doorman.bat"
```

Without it, Doorman guesses: 1M when the model id asks for `[1m]`, 400k once a session has gone past 200k tokens, and 200k otherwise.

## Using it

![Doorman: the agent roster on the left, the conversation in the middle and live code on the right](docs/screenshot.png)

### The roster (left)

- **One entry per open terminal.** Open a terminal and it appears; close it and it's gone.
- **Each agent has its own mark:** a colour and a simple shape derived from its name, the same in the roster, the timeline and the replay, so you recognise agents without reading.
- **State at a glance:** a solid pill (blue working, amber waiting, green done for one minute or until you open it, grey idle), a ring that pulses around the mark while it works, and an amber row when it needs you. Under the name, the action in progress ("Editando fila.ts", "Rodando npm test") or how long it has been idle.
- **Activity pulse:** tiny bars in the agent's colour for each minute of the last hour, next to its context percentage (amber at 70%, red at 90%).
- **Grouped by project:** agents working in the same git repository (worktrees included) sit together under the repository's name; agents alone in their project go under **Other**. With no shared project, the roster is a plain list. `grupo` in `agentes.json` overrides the repository name.
- **Switch agents from the keyboard:** **Ctrl+Tab** goes to the next agent, **Ctrl+Shift+Tab** to the previous one, wrapping around. **Alt+↓ / Alt+↑** do the same, for browsers that keep Ctrl+Tab for themselves.
- **Collapse** with the icon next to the Doorman logo or **Ctrl+B**: the roster becomes a slim rail with each agent's mark and a state dot. Hover the rail and it works like a dock: the mark under the mouse grows and its neighbours grow a little less, so running the mouse down the rail sends a wave through the marks, while a small label slides alongside with the agent's name, state and what it's doing, so you don't need to open the roster. Hover the logo to expand the roster. The choice is saved.
- **Subagents under their agent:** while an agent runs subagents (code reviewers, explorers…), each one gets a small row under it with its type and what it's doing right now ("revisor-codigo Leu fila.ts"). Click the row to open that agent with the subagent's card expanded.
- The footer shows your plan usage (5-hour and weekly windows) and the **New agent** button.

### The header

- A one-line team summary ("4 working, 1 done, 2 waiting for you, 1 idle").
- **Today's scoreboard:** prompts you sent, commands run and files edited today, across all terminals, for the whole day: long conversations are counted from their first line of today, not just from the part Doorman displays. Terminals closed after Doorman saw them keep counting. The same numbers appear in the timeline and the day retrospective.
- The **window title** counts the agents waiting for you, "(2) Doorman", so the taskbar tells you even with Doorman minimised.
- In the agent header, the **context meter** with the exact count on hover ("333k of 1M tokens"). It drops right after a `/compact`, without waiting for the next reply.
- Next to it, the **cache timer** ("Cache 42 min", then "Cache cold"). Every model call refreshes the conversation's prompt cache for 5 minutes or 1 hour (Doorman reads which one from the usage data). While it is warm, each new message rereads the whole context at a tenth of the price; once it goes cold, the next message pays full price to write it again. It turns amber in the last 2 minutes, so you know when to batch your next request instead of sending it later.
- **Last test run:** when the agent runs tests (`npm test`, `vitest`, `pytest`, `go test`, `cargo test` and the like), a green "Tests passed, 3 min ago" or a red "Tests failed" badge appears. Click it to jump to that run in the Terminal tab. When the cache is cold and the conversation fills 40% or more of the context window, an amber hint above the message box suggests `/compact` first: the next message rereads everything at full price anyway, so compacting then costs little, and every message after it rereads a much shorter summary.

### Today's timeline

The lines icon at the top right opens one lane per agent across the day: when it was working (in its colour), when it was waiting for you (amber stripes) and every prompt you sent (tick marks), with a red line for now. Each lane totals working time, prompts and waiting time, and the header adds them up for the team ("2 h 53 min of agents working, 47 prompts, agents waited 20 min for you"). It shows where the day went and where you held the team up. Click any block to open the replay at that moment.

Working time comes from the conversation files, so it covers the whole day even for conversations that started before Doorman. Waiting time is only recorded while Doorman is open.

![Today's timeline: one lane per agent with working time, waiting time and prompts](docs/timeline.png)

### TV mode

The screen icon at the top right puts the team on full screen, made for a second monitor or a TV across the room: one large card per agent with its mark, state, current action, its latest messages (yours and the agent's, newest at the bottom, updating as they arrive), activity of the last hour and context, agents that need you first (with an amber frame) and a big clock. The title says how many agents are waiting for you. It updates live; **Esc** leaves.

**Arrange it your way:** by default the cards tile the whole screen, agents waiting for you first. Press **Unlock to arrange** and the board becomes a free canvas: drag a card anywhere, and pull any edge or corner to resize it, smoothly and without fixed slots. Cards gently snap to the screen edges and to their neighbours (aligned or with an even gap), with a thin guide line while they snap, and the card you touch comes to the front. A bigger card shows more messages, up to the last 20. With a card focused, the arrow keys move it and Shift+arrows resize it (hold Alt for 1-pixel steps). **Lock** keeps the layout. It is stored as fractions of the screen, so it adapts to any monitor, and **Reset** tiles everything again.

![TV mode in the dark theme: one card per agent with its latest messages, agents waiting for you first](docs/tv.png)

### Light and dark theme

The sun and moon icon at the top right switches between a light and a dark theme (neutral graphite, the roster one shade darker than the rest). Doorman follows your system setting until you choose; your choice is saved and applied before the page paints, so there is no flash.

![Doorman in the dark theme](docs/dark.png)

### Day retrospective

The star icon opens a summary of the day: hours of agent work, your prompts, files edited and commands run, who worked the most, the longest unbroken stretch, the moment with the most agents working at once, your first and last prompt, how long agents waited for you and an hour-by-hour chart stacked by agent colour. **Copy summary** puts it on the clipboard as one paragraph.

![Day retrospective: hours of work, prompts, highlights and an hour-by-hour chart](docs/retrospective.png)

### Session replay

The rewind icon in the agent header replays the conversation step by step: your prompts, the replies, every command and every edit as a diff with syntax highlighting. The list on the left jumps to any step, the slider scrubs through it (with marks for your prompts and edits), and **play** walks through it at 1×, 2×, 4× or 8×. Arrow keys move one step and space plays or pauses. It opens at your latest prompt, or at the moment you clicked in the timeline.

![Session replay showing an edit as a diff, with the step list and the slider](docs/replay.png)

### Agent X-ray

The pulse icon in the agent header opens the **X-ray**: what Claude Code loads into that agent and what it cost today. These are things that are otherwise spread over a dozen files or only visible as text in `/context`.

- **Context breakdown:** a stacked bar with instructions and memory, the skills list, and everything else (system prompt, tools and conversation), plus free space. Instructions and skills are estimated from file sizes (about 4 characters per token); `/context` in the terminal has the exact split.
- **Today's spend:** tokens read from cache, written to cache, fresh input and output, number of calls, and the cache state. A ranking shows each agent's share of the team's spend today, weighted by API prices (output 5× input, cache write 1.25× to 2×, cache read 0.1×). Subagents are not counted.
- **Instructions loaded:** every `CLAUDE.md` (yours, the project's and each folder above it, plus `CLAUDE.local.md`) and every file they pull in with `@imports`, largest first, with their size. The usual answer to "why is my context already full when I start?"
- **Skills and commands** by origin, **MCP servers** (names only, never their settings) and **hooks**, with the moment each one runs in plain words ("after every tool", "on every prompt you send") and its command.

![Agent X-ray: context breakdown, today's spend and the instructions it loads](docs/xray.png)

### Search every conversation (Ctrl+K)

Press **Ctrl+K** (**⌘K** on macOS) or the search button. It searches all agents' conversations at once, accent-insensitive, and shows the matching snippet. Arrow keys pick a result, **Enter** opens that agent scrolled to the message. It covers the last 120 messages and steps of each open terminal.

![Ctrl+K search across every agent's conversation](docs/search.png)

### The code panel (right)

- **One tab per file** the agent read or changed (the last six), with the file's real line numbers. Edited files open on the changed region, surrounded by the rest of the file: removed lines in red, added lines in green. The **+N −N** counter totals the session's changes.
- **Terminal tab:** every command the agent runs, in full, with its description and output; "rodando…" while it runs. A command that failed turns red, with its output. Searches (`grep`, `glob`) show up too, so you can follow even edits made by scripts.
- **Your tab stays put.** The panel never switches tabs on its own. When the agent touches another file or runs a command, that tab gets a **blue dot** and you open it when you want. Each tab remembers where you scrolled. If the tab you're reading changes out of view, a pill offers to take you there ("Linhas novas no Terminal", "Este arquivo mudou").
- **Code toolbar:** file path, line count and changed lines, plus **next change**, **wrap long lines**, **copy path** and **open in editor** (on the Terminal tab, **go to end**). Open in editor runs `code -g file:line` on the first changed line; double-click a line number to open at that line. Set `DOORMAN_EDITOR=cursor` (or any editor that takes `-g file:line`) to use another one. It only opens files the agent touched or files inside its folder. Tabs show the file's language (TS, PY, SQL…). Binary files (images, PDFs) never become code tabs.
- **Edits appear as they land:** when the agent edits the file you're viewing, the new lines are typed out in front of you (about a second and a half), then the panel settles. Claude Code writes each edit in one go, so this is a short replay of what just changed, not a delay; with reduce motion on, the lines simply appear.
- **Comment on a line:** hover a line and click the **+** on the left, write your note and press **Send to agent** (or Ctrl+Enter). The agent receives the file, line number and line text along with your comment. Esc cancels. This is the fastest way to steer an agent mid-task: point at the exact line instead of describing it.
- **Drag the divider** between the conversation and the code to resize; double-click resets it, arrow keys adjust it when focused. The width is saved.

![Commenting on a code line: the note goes straight to the agent with the file and line](docs/code-comment.png)

### The conversation (middle)

- **Your prompts** appear on the right, greyed while they wait for delivery.
- **Agent steps** (read, edited, ran, queried) as short lines with the file or command.
- **Replies** rendered as Markdown: paragraphs, lists, bold, code and **tables**.
- **Subagents** become a mini chat: a collapsible card with their name and task, and inside it every step and message of the subagent as it works, background ones included. It stays open while the subagent works and closes when it's done ("pronto, N passos", or "parado" if it was stopped); whatever you open or close stays that way.
- **The agent's plan** stays pinned at the top: its task list ("3 of 7 tasks" and the one in progress), or the steps of the plan you approved in plan mode. Click it to see every item.
- **Permission requests** appear as an amber card pinned above the message box, with the full command or the diff of the edit, so you know exactly what you approve. Buttons: **Deny**, **Always allow** (when Claude Code suggests a rule) and **Allow**, with the keys **1**, **2**, **3** as in the terminal. Multiple-choice questions stay in the terminal.

### The message box

- **Enter** sends, **Shift+Enter** adds a line, and the box grows with the text.
- **↑** in the empty box brings back your last prompt to that agent, ready to tweak and resend.
- **Slash commands:** type **/** to open a picker with Claude Code's own commands (`/compact`, `/context`, `/clear`, `/model`…) plus every skill and custom command available to that agent: yours (`~/.claude/skills`, `~/.claude/commands`), the project's (`.claude/skills`, `.claude/commands` in the agent's folder) and those from enabled plugins (`plugin:skill`). Arrow keys pick, Tab or Enter completes, Esc closes. Skills and custom commands are sent as a plain request ("Use a skill X com: …"), which the agent always runs. Claude Code's built-in commands (marked *só no terminal*) can't run from a message, since Claude Code drops them, so Doorman doesn't send them: it copies the command to your clipboard and tells you to paste it in that agent's terminal.
- **Attach files and images:** click the paperclip, drag files onto the panel, or **paste a copied image with Ctrl+V** (a screenshot, a photo from a chat). Attachments show as thumbnails above the box; × removes one. On send, the server saves each file to a temp folder (`doorman-anexos`, up to 20 MB each) and appends the paths to your prompt, so the agent opens them with its Read tool, which handles images and PDFs.
- If the agent is busy, the prompt is queued and runs when it finishes the current task.

### Keyboard

| Keys | What it does |
| --- | --- |
| **1 / 2 / 3** | Answer the open permission request, in the order Claude Code's terminal uses: allow, always allow, deny. In a text field, add **Alt**. |
| **W** (Alt+W in a text field) | Go to the next agent waiting for you. |
| **Ctrl+Tab**, **Alt+↓ / Alt+↑** | Next or previous agent. |
| **Ctrl+K** | Search every conversation. |
| **Ctrl+B** | Collapse or expand the roster. |
| **Esc Esc** | Stop the open agent (twice within 1.5 s, so a stray Esc does nothing). |
| **Enter / Shift+Enter / ↑** | Send, new line, repeat your last request. |

There are a few easter eggs. If you get stuck, the browser console has a hint.

### On your phone (same Wi-Fi)

Start the server with `DOORMAN_CELULAR=1` and Doorman also listens on your local network. The phone icon at the top right shows the address and a 10-character code. Open the address in the phone's browser and type the code (or open the full link, which already carries it). The phone keeps the key in a cookie, so you only type it once. No app to install.

- Without the key, the network gets a "use the link from the computer" page and nothing else. After 20 wrong keys in an hour, nobody from outside gets in until the hour is up.
- The plugin endpoints (messages and permission hooks) and the endpoint that reveals the key only answer the computer itself.
- The key lives in `.chave-celular` next to `server.mjs` (not in git). Delete the file and restart to issue a new one, which logs every phone out.
- On first start, Windows asks whether Node may use the network: allow private networks only. The Wi-Fi must be set as a private network in Windows.
- Anyone with the link on the same Wi-Fi can send prompts and approve permissions, so treat it like a password. Traffic on the local network is plain HTTP.

On a phone (below 600 px) the layout is made for one thumb:

- The roster strip is gone, so the conversation and the code use the full width. A button at the top shows the open agent and an amber "N esperando" badge when agents need you; tap it to open the team list over the page, then pick an agent.
- The X-ray, timeline, retrospective and replay open full screen, and the timeline labels every other hour so they fit.
- The message box uses 16 px text, so the iPhone doesn't zoom in when you tap it.
- The comment **+** on code lines stays visible on touch screens, since there's no mouse to hover.
- TV mode and the phone button are hidden, since they're meant for the computer.

<img src="docs/phone.png" alt="Doorman on a phone: the team button with the waiting badge at the top, the agent header and a permission request" width="300">

### Narrow windows

Below 1100 px wide (a split screen, a laptop with the window side by side) the roster becomes the slim rail automatically, and the conversation and the code turn into two tabs, **Conversa** and **Código**, so each gets the full width. A blue dot on **Código** means the code changed while you were reading the conversation. The roster icon opens the full list on top of the page; picking an agent closes it.

### Accessibility

- Everything works from the keyboard: Tab moves through the roster, Enter opens an agent, Ctrl+Tab and Alt+↓/↑ switch agents, Ctrl+B collapses the roster, and the comment **+** appears when a line is focused.
- With **reduce motion** on in your OS, nothing blinks or animates.

## How it works

- **Who's open:** while a terminal is open, Claude Code keeps `~/.claude/sessions/<pid>.json` with the folder and status (busy, idle, waiting). Each becomes an agent.
- **What it's doing:** every 1.5 s the server reads only what was appended to the conversation in `~/.claude/projects/<folder>/<session>.jsonl` and turns it into steps, code and replies. Code comes from the file on disk, around the edited region.
- **Context, spend and cache:** taken from the token usage Claude Code records on each model call (input plus cache read and cache write), the same number that decides when a session gets compacted. Spend adds up today's calls (each reply appears several times in the file, so it is counted once by message id); the cache timer is the last call plus the cache lifetime that call used.
- **Scoreboard and timeline:** one counting rule for both. A prompt is a text message you typed (not tool results or system notes), a command is a Bash or PowerShell call, a file counts once however many times it is edited. Every prompt, reply and tool result with today's date also marks its minute as active, and minutes less than 3 apart merge into one block. The first read of a long conversation starts near the end for display, so Doorman separately counts today's lines from the older part (up to 64 MB back). Waiting minutes are sampled every time the page polls.
- **Subagents:** each one writes its own conversation to `<session>/subagents/agent-<id>.jsonl`; the `.meta.json` beside it names the Agent call it came from and says when it finished or was stopped. Doorman reads it the same way, only what was appended.
- **Replay:** read on demand from the last 6 MB of the conversation file, up to 800 steps.
- **X-ray:** read on demand from the agent's folder, your `~/.claude` folder, enabled plugins and `~/.claude.json` (only MCP server names are taken from it). It only looks at folders of open sessions.
- **Messages, approvals, Esc and plan usage** go through the plugin in `plugins/doorman`, which follows the protocol of the [Habblaud](https://github.com/marmottajr/habblaud) plugins (MIT). Habblaud also inspired reading sessions this way.

## Privacy and security

- **Nothing leaves your machine.** The server listens on `127.0.0.1` only (with `DOORMAN_CELULAR=1`, also on your local network, behind a secret key), rejects requests with any other `Host` header (DNS-rebinding protection) and only accepts JSON `POST`s, so another website open in your browser can't send prompts to your agents.
- It only **reads** Claude Code's files and never writes there. The one thing it writes is attachments, into the OS temp folder, with sanitized file names.
- Using a different config folder? Set `CLAUDE_CONFIG_DIR` before `node server.mjs`.

## Configuration

The page is a single file, `index.html`; the server is `server.mjs`.

| Setting | How |
| --- | --- |
| Port | `DOORMAN_PORT=5000 node server.mjs`. The plugin looks for 4747; with another port, also set `DOORMAN_PORT` in the `env` of Claude Code's `settings.json`. |
| Context window | `DOORMAN_CONTEXTO=1000000` (see above). |
| Phone on the same Wi-Fi | `DOORMAN_CELULAR=1` (see *On your phone*). Off by default. |
| Claude config folder | `CLAUDE_CONFIG_DIR=/path/to/.claude` |
| Agent names, order and project | `agentes.json` (see above). |
| Editor for "open in editor" | `DOORMAN_EDITOR=cursor`. Default `code` (VS Code). |
| Colors | CSS variables at the top of `index.html` (`:root`). |
| Demo team | The `AGENTES` list in `index.html` defines each sample agent (name, folder, state, files, opening script); `TAREFAS` defines what they do next, in a loop. |

## Project layout

```
doorman/
├── index.html            the whole page (HTML, CSS and JavaScript)
├── server.mjs            local server: reads Claude Code sessions and talks to the plugins
├── server.test.mjs       quick test (node server.test.mjs)
├── plugins/doorman       the Claude Code plugin: prompts, permissions, Esc and plan usage (listed in .claude-plugin/marketplace.json)
├── agentes.exemplo.json  template for agentes.json (agent names and order)
├── abrir-doorman.bat     starts the server and opens Doorman as an app on Windows
├── brand/                app icon, light and dark logos (SVG and PNG) and the 16/32 px mark; palette in brand/README.txt
└── docs/
    └── *.png             screenshots for this README, taken from the demo with fictional data
```

## Roadmap

- [x] Connect each agent to a real Claude Code session, with prompts and approvals from the page.
- [x] Comment on a code line and send it to the agent.
- [x] Attachments and pasted images.
- [x] Context usage per agent.
- [x] Cache timer, today's spend per agent and the agent X-ray.
- [x] Today's timeline and session replay.
- [x] TV mode and day retrospective.
- [x] Dark theme, and the latest messages of each agent in TV mode.
- [x] Subagents as live mini chats under their agent, and Esc to stop an agent.
- [x] Desktop notification when an agent finishes or needs you.
- [x] English interface (Portuguese when the browser is in Portuguese).
- [x] One Doorman plugin for prompts, permissions, Esc and plan usage.
- [x] A counter in the window title when an agent needs you.
- [x] Jump to the next agent waiting for you and approve with the keyboard.
- [x] See the full command or diff before approving, and always allow from the page.
- [x] Open the current file in your editor at the changed line.
- [x] The agent's plan as a checklist, the last test run as a badge, and the roster grouped by project.
- [ ] Review everything an agent changed in its folder before letting it commit.
- [ ] Warn when two agents edit the same file.

## License

[MIT](LICENSE).
