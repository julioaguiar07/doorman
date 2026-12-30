#!/usr/bin/env node
// Doorman: liga a torre às sessões reais do Claude Code desta máquina.
//
// Lê (só leitura) o que o próprio Claude Code grava:
//   ~/.claude/sessions/<pid>.json             quem está aberto, em que pasta e o status (busy, idle, waiting...)
//   ~/.claude/projects/<pasta>/<sessão>.jsonl  a conversa: texto, ferramentas, edições, subagentes
// e fala o mesmo protocolo dos plugins do Habblaud (MIT), para mandar mensagens e responder permissões:
//   POST /api/mod/inbox, /api/mod/inbox/ack   plugin doorman busca o que você digitou e entrega à sessão
//   GET  /api/comandos?pasta=...              skills e comandos "/" do usuário, do projeto e dos plugins (para a caixa de mensagem)
//   POST /api/anexo                           grava um anexo do chat numa pasta temporária (a sessão lê pelo caminho)
//   POST /api/permissions, GET .../:id/wait   hook de permissão do plugin doorman espera você aprovar ou recusar
//   POST /api/mod/parar                       plugin doorman pergunta se você apertou Esc
//   POST /api/editor                          abre no seu editor (DOORMAN_EDITOR, padrão code) um arquivo que o agente tocou
// Sem esses plugins a torre funciona igual, só que para ver: mandar e aprovar continuam no terminal.
//
// Segurança: escuta só em 127.0.0.1, recusa Host que não seja local (DNS rebinding) e POST sem JSON (formulário
// de outro site). Nada sai desta máquina.
import { createServer } from 'node:http';
import { readFileSync, readdirSync, statSync, openSync, readSync, closeSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, extname, basename, dirname, resolve, sep } from 'node:path';
import { homedir, tmpdir, networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';

const RAIZ = dirname(fileURLToPath(import.meta.url));
const PORTA = Number(process.env.DOORMAN_PORT || 4747); // 4747 é a porta que o plugin doorman procura (os do Habblaud também)
const CLAUDE = (process.env.CLAUDE_CONFIG_DIR || '').split(',')[0].trim() || join(homedir(), '.claude');
const INICIO_MAX = 1_500_000; // na primeira leitura de uma conversa grande, só o fim
const ANEXOS = join(tmpdir(), 'doorman-anexos'), ANEXO_MAX = 20 * 1024 * 1024; // anexos do chat: a sessão lê pelo caminho
// janela de contexto (o arquivo da conversa não diz): DOORMAN_CONTEXTO manda (o /context do Claude Code mostra o valor certo);
// sem ela, 1 milhão se o modelo pede [1m], 400 mil se a sessão já passou de 200 mil, e 200 mil no resto
const JANELA_CTX = Number(process.env.DOORMAN_CONTEXTO) || 0;
const janela = (s) => JANELA_CTX || (/\[1m\]/i.test(s.modelo || '') ? 1_000_000 : (s.ctxMax || 0) > 200_000 ? 400_000 : 200_000);
// celular no mesmo Wi-Fi (opcional, DOORMAN_CELULAR=1): escuta na rede local e exige a chave do link mostrado no PC
const CELULAR = process.env.DOORMAN_CELULAR === '1';
function chaveCelular() { // fica num arquivo fora do git: o celular continua entrando depois de reiniciar
  const arq = join(RAIZ, '.chave-celular');
  try { const k = readFileSync(arq, 'utf8').trim(); if (/^[A-Z2-9]{10}$/.test(k)) return k; } catch {}
  const k = [...randomBytes(10)].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join(''); writeFileSync(arq, k); return k;
}
const CHAVE = CELULAR ? chaveCelular() : '';
const igual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
let erros = { n: 0, desde: 0 }; // chave errada: depois de 20 em uma hora, ninguém de fora entra até a hora passar
function ipsLocais() { // os da rede de casa (Wi-Fi/cabo) primeiro; VPNs só se não houver nenhum
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => i.address);
  const casa = ips.filter((ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
  return casa.length ? casa : ips;
}
const FIO_MAX = 120, ABAS_MAX = 6, ARQ_MAX = 1_000_000, JANELA = 60, TERM_MAX = 1500, SAIDA_MAX = 120;

// agentes.json (opcional, fica fora do git): [{"nome":"Financeiro","pasta":"C:\\...\\dre-gerencial"}]
// Só dá nome e ordem aos andares: o prédio mostra apenas as sessões abertas, um andar por terminal.
function lerConfig() {
  try { return JSON.parse(readFileSync(join(RAIZ, 'agentes.json'), 'utf8')).filter((a) => a && a.pasta); } catch { return []; }
}
const chavePasta = (p) => resolve(p).toLowerCase();
// projeto de uma pasta, para agrupar a lista: o repositório git (uma worktree conta como o repositório principal); fora do git, nenhum
const repos = new Map();
export function repoDe(cwd, casa = homedir()) {
  if (repos.has(cwd)) return repos.get(cwd);
  let d = resolve(cwd), nome = null;
  while (d && chavePasta(d) !== chavePasta(casa)) {
    try {
      const st = statSync(join(d, '.git'));
      if (st.isDirectory()) nome = basename(d);
      else { const g = /gitdir:\s*(.+)/.exec(readFileSync(join(d, '.git'), 'utf8'))?.[1]?.trim(); nome = g && /[\\/]worktrees[\\/]/.test(g) ? basename(resolve(d, g, '..', '..', '..')) : basename(d); }
      break;
    } catch { /* sem .git aqui: sobe uma pasta */ }
    const cima = dirname(d); if (cima === d) break; d = cima;
  }
  repos.set(cwd, nome); return nome;
}
const pastaProjeto = (cwd) => join(CLAUDE, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));

// ---------- texto das respostas: markdown simples, escapado ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function inline(s) {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}
export function md(texto) {
  const out = []; let lista = null, bloco = null, tabela = null;
  const celulas = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const fecha = () => {
    if (lista) { out.push(`<ul>${lista.join('')}</ul>`); lista = null; }
    if (tabela) {
      const [cab, ...corpo] = tabela.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c))); // tira a linha |---|
      out.push(`<div class="tabela"><table><thead><tr>${cab.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${corpo.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      tabela = null;
    }
  };
  for (const l of String(texto).replace(/\r/g, '').split('\n')) {
    if (bloco) { if (/^\s*```/.test(l)) { out.push(`<pre>${esc(bloco.join('\n'))}</pre>`); bloco = null; } else bloco.push(l); continue; }
    if (/^\s*```/.test(l)) { fecha(); bloco = []; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) { if (lista) { const t = tabela; tabela = null; fecha(); tabela = t; } (tabela ||= []).push(celulas(l)); continue; }
    const li = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/.exec(l);
    if (li) { (lista ||= []).push(`<li>${inline(li[1])}</li>`); continue; }
    fecha();
    if (!l.trim()) continue;
    const h = /^#{1,6}\s+(.*)$/.exec(l);
    out.push(h ? `<p><b>${inline(h[1])}</b></p>` : `<p>${inline(l)}</p>`);
  }
  if (bloco) out.push(`<pre>${esc(bloco.join('\n'))}</pre>`);
  fecha();
  return out.join('');
}

// ---------- código: o arquivo inteiro em volta do trecho, com o que saiu e o que entrou marcados ----------
function lerArquivo(p) {
  try {
    if (statSync(p).size > ARQ_MAX) return null;
    const buf = readFileSync(p);
    if (buf.subarray(0, 8000).includes(0) || /\.(png|jpe?g|gif|webp|bmp|ico|pdf|zip|xlsx?|docx?|exe|dll)$/i.test(p)) return null; // binário (foto, PDF...): não vira aba de código
    return buf.toString('utf8').replace(/\r/g, '');
  } catch { return null; }
}
const ctx = (ls, de = 0) => ls.map((txt, k) => ({ txt, tipo: 'ctx', n: de + k + 1 })); // n: número da linha no arquivo
export function linhasEdicao(texto, antes, depois) {
  const del = antes.replace(/\r/g, '').split('\n').map((txt) => ({ txt, tipo: 'del' }));
  const add = depois.replace(/\r/g, '').split('\n').map((txt, k) => ({ txt, tipo: 'add', n: k + 1 }));
  const i = texto == null || !depois ? -1 : texto.indexOf(depois.replace(/\r/g, ''));
  if (i < 0) return [...del, ...add.map(({ txt, tipo }) => ({ txt, tipo }))]; // sem achar no arquivo, sem número
  const linhas = texto.split('\n'), ini = texto.slice(0, i).split('\n').length - 1, fim = ini + add.length;
  const de = Math.max(0, ini - JANELA);
  for (const a of add) a.n += ini;
  return [...ctx(linhas.slice(de, ini), de), ...del, ...add, ...ctx(linhas.slice(fim, fim + JANELA), fim)];
}

// ---------- uma sessão: lê a conversa aos poucos e mantém o andar ----------
const sessoes = new Map(); // sessionId -> estado
export function novaSessao(id) {
  return { id, arq: null, pos: 0, resto: '', fio: [], abas: new Map(), aba: null, versao: 0, mais: 0, menos: 0, subs: new Map(), ferr: new Map(), term: [], rodando: new Map(), contexto: 0, ctxMax: 0, modelo: '', vistas: new Set(), gasto: null, ultima: 0, ttl: 0, ultimas: [], plano: null, testando: new Map(), testes: null };
}
function abre(s, caminho, linhas) {
  s.abas.delete(caminho); s.abas.set(caminho, linhas);
  while (s.abas.size > ABAS_MAX) s.abas.delete(s.abas.keys().next().value);
  s.aba = caminho; s.versao++;
}
const nomeArq = (p) => String(p || '').split(/[\\/]/).pop();
const curto = (s, n = 90) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
// as últimas mensagens (suas e do agente) à parte dos passos, para o modo TV mostrar quantas couberem
function poe(s, m) { if (m.t === 'voce' || m.t === 'texto') { s.ultimas.push({ t: m.t, v: String(m.v).slice(0, 1200) }); if (s.ultimas.length > 20) s.ultimas.shift(); }
  s.fio.push(m); if (s.fio.length > FIO_MAX) s.fio.splice(0, s.fio.length - FIO_MAX); return m; }

// o passo como aparece na conversa ("Leu fila.ts"); null para o que não vale mostrar
export function passoDe(n, i = {}) {
  if (/^(TodoWrite|TaskCreate|TaskUpdate|TaskList|TaskGet|ToolSearch|SubagentHandback)$/.test(n)) return null;
  if (n === 'Read') return { verbo: 'Leu', alvo: nomeArq(i.file_path) };
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(n)) return { verbo: 'Editou', alvo: nomeArq(i.file_path || i.notebook_path) };
  if (n === 'Bash' || n === 'PowerShell') return { verbo: 'Rodou', alvo: curto(i.description || i.command) };
  if (/^(Grep|Glob|WebSearch|WebFetch)$/.test(n)) return { verbo: 'Consultou', alvo: curto(i.pattern || i.query || i.url) };
  if (n === 'Agent' || n === 'Task') return { verbo: 'Chamou', alvo: i.subagent_type || 'subagente' };
  return { verbo: 'Usou', alvo: curto(n.replace(/^mcp__/, '').replace(/__/g, ' ')) };
}
// o plano do agente: a lista de tarefas (TodoWrite, ou TaskCreate/TaskUpdate nas versões novas) ou o plano do modo plano
const limpaMd = (t) => curto(String(t || '').replace(/[*`_]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'), 140);
export function itensDoPlano(md) { // ExitPlanMode: os itens numerados de primeiro nível; sem eles, os marcadores; sem eles, os títulos ##
  const ls = String(md || '').replace(/\r/g, '').split('\n');
  for (const re of [/^\d+[.)]\s+(.+)/, /^[-*]\s+(.+)/, /^##\s+(.+)/]) {
    const it = ls.map((l) => re.exec(l)?.[1]).filter(Boolean).map(limpaMd).filter((x) => !/^contexto$/i.test(x));
    if (it.length >= 2) return it.slice(0, 15);
  }
  return [];
}
function anotaPlano(s, n, i) {
  if (n === 'TodoWrite' && Array.isArray(i.todos)) s.plano = { tipo: 'tarefas', itens: i.todos.map((x) => ({ txt: limpaMd(x.content), st: x.status, ativo: limpaMd(x.activeForm) })) };
  else if (n === 'TaskCreate') { // shortcut: os ids das tarefas são contados em ordem (1, 2, 3...), como o Claude Code numera; se ele mudar a numeração, o checklist erra o item
    if (s.plano?.tipo !== 'tarefas' || !s.plano.porId) s.plano = { tipo: 'tarefas', itens: [], porId: true };
    s.plano.itens.push({ id: String(s.plano.itens.length + 1), txt: limpaMd(i.subject || i.description), st: 'pending', ativo: limpaMd(i.activeForm) });
  } else if (n === 'TaskUpdate' && s.plano?.porId) {
    const it = s.plano.itens.find((x) => x.id === String(i.taskId)); if (it && i.status) it.st = i.status === 'deleted' ? 'removida' : i.status;
    if (it && i.subject) it.txt = limpaMd(i.subject);
  } else if (n === 'ExitPlanMode') {
    const itens = itensDoPlano(i.plan); if (!itens.length) return;
    s.plano = { tipo: 'plano', titulo: limpaMd(/^#\s+(.+)/m.exec(String(i.plan))?.[1] || ''), itens: itens.map((txt) => ({ txt })) };
  }
}
// comandos que rodam testes: o último de cada agente vira o selo verde ou vermelho no cabeçalho
export const TESTE = /(^|[\s;&|(])((npm|pnpm|yarn|bun)\s+(run\s+)?test\b|npx\s+(vitest|jest|playwright\s+test)\b|vitest\b|jest\b|pytest\b|python3?\s+-m\s+(pytest|unittest)\b|go\s+test\b|cargo\s+test\b|dotnet\s+test\b|mvnw?\s+([-\w.=]+\s+)*test\b|gradlew?\s+test\b|node\s+--test\b|node\s+\S*\.test\.[cm]?js\b|deno\s+test\b|rspec\b|phpunit\b|claude\s+plugin\s+test\b)/;
function ferramenta(s, b) {
  const i = b.input || {}, n = b.name;
  let m;
  anotaPlano(s, n, i);
  if (n === 'Read') {
    const t = lerArquivo(i.file_path);
    if (t != null) { const de = Math.max(0, (i.offset || 1) - 1); abre(s, i.file_path, ctx(t.split('\n').slice(de, de + (i.limit || 400)), de)); }
  } else if (n === 'Edit' || n === 'MultiEdit') {
    const eds = n === 'Edit' ? [i] : i.edits || [], t = lerArquivo(i.file_path);
    let ls = [];
    for (const e of eds) { const l = linhasEdicao(t, e.old_string || '', e.new_string || ''); ls = eds.length > 1 ? ls.concat(l.filter((x) => x.tipo !== 'ctx')) : l; }
    s.mais += ls.filter((x) => x.tipo === 'add').length; s.menos += ls.filter((x) => x.tipo === 'del').length;
    abre(s, i.file_path, ls);
  } else if (n === 'Write') {
    const ls = String(i.content || '').replace(/\r/g, '').split('\n').slice(0, 600).map((txt, k) => ({ txt, tipo: 'add', n: k + 1 }));
    s.mais += ls.length; abre(s, i.file_path, ls);
  } else if (n === 'Bash' || n === 'PowerShell') {
    terminal(s, b.id, i.description, String(i.command || ''));
    const l1 = String(i.command || '').split('\n')[0]; // só a 1ª linha: o corpo de um heredoc não é o comando que roda
    if (TESTE.test(l1)) s.testando.set(b.id, l1);
  } else if (n === 'Grep' || n === 'Glob') {
    terminal(s, b.id, '', `${n.toLowerCase()} "${i.pattern}"${i.path ? ' ' + i.path : ''}`);
  } else if (n === 'Agent' || n === 'Task') {
    // os passos dele chegam de subagents/agent-*.jsonl (subagentes(), a cada leitura do estado)
    m = { t: 'sub', id: b.id, nome: i.subagent_type || 'agente', tarefa: curto(i.description || i.prompt, 120), passos: [], ativo: true };
    s.subs.set(b.id, { m, arq: null, pos: 0, resto: '', fim: false });
  } else if (n === 'AskUserQuestion') {
    m = { t: 'cartao', titulo: 'Pergunta para você', linhas: (i.questions || []).map((q) => q.question) };
  }
  if (!m) { const p = passoDe(n, i); if (!p) return; m = { t: 'passo', ...p, agora: true }; }
  s.ferr.set(b.id, poe(s, m));
}

// Aba "Terminal": cada comando inteiro, ao vivo, e a saída quando ele termina
function terminal(s, id, desc, cmd) {
  if (desc) s.term.push({ txt: `# ${desc}`, tipo: 'nota' });
  cmd.replace(/\r/g, '').split('\n').slice(0, 400).forEach((txt, k) => s.term.push({ txt, tipo: k ? 'cmd2' : 'cmd' }));
  const espera = { txt: 'rodando…', tipo: 'out' }; s.term.push(espera, { txt: '', tipo: 'out' });
  s.rodando.set(id, espera);
  if (s.term.length > TERM_MAX) s.term.splice(0, s.term.length - TERM_MAX);
  abre(s, 'Terminal', s.term);
}
export function saidaDe(conteudo) {
  const t = typeof conteudo === 'string' ? conteudo : Array.isArray(conteudo) ? conteudo.filter((x) => x.type === 'text').map((x) => x.text).join('\n') : '';
  const ls = t.replace(/\r/g, '').replace(/\n+$/, '').split('\n');
  return ls.length > SAIDA_MAX ? [...ls.slice(0, SAIDA_MAX), `… mais ${ls.length - SAIDA_MAX} linhas`] : ls;
}
function terminou(s, b, d) {
  const tc = s.testando.get(b.tool_use_id);
  if (tc) { // seguidas: falhas do mesmo comando em sequência (3 viram "funciona na minha máquina")
    s.testando.delete(b.tool_use_id); const cmd = curto(tc, 160), ant = s.testes, ok = !b.is_error;
    s.testes = { cmd, ok, quando: Date.parse(d?.timestamp) || Date.now(), seguidas: ok ? 0 : ant && !ant.ok && ant.cmd === cmd ? ant.seguidas + 1 : 1 };
  }
  const espera = s.rodando.get(b.tool_use_id); if (!espera) return;
  s.rodando.delete(b.tool_use_id);
  const i = s.term.indexOf(espera), ls = saidaDe(b.content);
  const tipo = b.is_error ? 'err' : 'out';
  if (b.is_error) for (let k = i - 1; k >= 0; k--) if (s.term[k].tipo === 'cmd') { s.term[k].falhou = true; break; } // o comando fica vermelho
  if (i >= 0) s.term.splice(i, 1, ...(ls.length && ls[0] !== '' ? ls : ['(sem saída)']).map((txt) => ({ txt, tipo })));
  if (s.term.length > TERM_MAX) s.term.splice(0, s.term.length - TERM_MAX);
  abre(s, 'Terminal', s.term);
}

// placar do dia: pedidos, comandos e arquivos editados hoje (pelo horário de cada linha da conversa)
const hojeDia = () => new Date().toLocaleDateString('sv');
function conta(s, d, tipo, valor) {
  if (!d.timestamp || new Date(d.timestamp).toLocaleDateString('sv') !== hojeDia()) return;
  if (s.hoje?.dia !== hojeDia()) s.hoje = { dia: hojeDia(), pedidos: 0, comandos: 0, arquivos: new Set() };
  if (tipo === 'arquivo') s.hoje.arquivos.add(valor); else s.hoje[tipo]++;
}
// diário de hoje por pasta (sobrevive ao /clear): minutos com atividade, minutos esperando você e seus pedidos
const diario = new Map(); // pasta -> { dia, nome, min: Map(minuto -> linhas), esp: Set(minuto), ped: [minuto] }
const minutoDe = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
function diaDe(cwd, nome) {
  const k = chavePasta(cwd); let r = diario.get(k);
  if (!r || r.dia !== hojeDia()) diario.set(k, r = { dia: hojeDia(), nome: nome || basename(cwd), pasta: cwd, min: new Map(), esp: new Set(), ped: [] });
  return r;
}
function anota(s, d, pedido) { // pela pasta do terminal (s.pasta), não a de cada linha: o agente pode dar cd
  if (!d.timestamp || !s.pasta || new Date(d.timestamp).toLocaleDateString('sv') !== hojeDia()) return;
  const r = diaDe(s.pasta), m = minutoDe(d.timestamp);
  if (pedido) r.ped.push(m); else r.min.set(m, (r.min.get(m) || 0) + 1);
}

// gasto do dia e cache: cada chamada ao modelo renova o cache da conversa por 5 min ou 1 h (o uso diz qual)
function gastou(s, d, u) {
  s.vistas.add(d.message.id);
  const quando = Date.parse(d.timestamp) || 0, cc = u.cache_creation || {};
  if (quando > s.ultima) { s.ultima = quando; s.ttl = cc.ephemeral_1h_input_tokens ? 3_600_000 : cc.ephemeral_5m_input_tokens ? 300_000 : s.ttl || 300_000; }
  if (!d.timestamp || new Date(d.timestamp).toLocaleDateString('sv') !== hojeDia()) return;
  if (s.gasto?.dia !== hojeDia()) s.gasto = { dia: hojeDia(), entrada: 0, gravou5: 0, gravou1h: 0, leu: 0, saida: 0, chamadas: 0 };
  const g = s.gasto, grav = u.cache_creation_input_tokens || 0, h1 = cc.ephemeral_1h_input_tokens || 0;
  g.entrada += u.input_tokens || 0; g.leu += u.cache_read_input_tokens || 0; g.saida += u.output_tokens || 0; g.chamadas++;
  g.gravou1h += h1; g.gravou5 += grav - h1;
}
// contagem do dia (placar e linha do tempo): a mesma regra na leitura normal e na varredura do começo das conversas longas
export function contaDia(s, d) {
  if (d.isSidechain || d.isMeta || d.isCompactSummary) return;
  const c = d.message?.content;
  if (d.type === 'user') {
    const textos = typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter((b) => b.type === 'text').map((b) => b.text) : [];
    for (const x of textos) if (x?.trim() && !x.startsWith('<')) { conta(s, d, 'pedidos'); anota(s, d, true); }
    if (Array.isArray(c) && c.some((b) => b.type === 'tool_result')) anota(s, d);
  } else if (d.type === 'assistant' && Array.isArray(c)) {
    anota(s, d);
    for (const b of c) if (b.type === 'tool_use') {
      if (/^(Bash|PowerShell)$/.test(b.name)) conta(s, d, 'comandos');
      const arq = b.input?.file_path || b.input?.notebook_path;
      if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(b.name) && arq) conta(s, d, 'arquivo', arq);
    }
  }
}
export function linha(s, d) {
  contaDia(s, d);
  if (d.isSidechain || d.isMeta || d.isCompactSummary) return;
  // depois do /compact o tamanho novo só viria na próxima resposta; o marcador já traz o valor
  if (d.subtype === 'compact_boundary') { if (d.compactMetadata?.postTokens) s.contexto = d.compactMetadata.postTokens; return; }
  const c = d.message?.content;
  if (d.type === 'user') {
    if (typeof c === 'string') { if (!c.startsWith('<') && c.trim()) { poe(s, { t: 'voce', v: c }); } return; }
    if (!Array.isArray(c)) return;
    for (const b of c) {
      if (b.type === 'text' && b.text?.trim() && !b.text.startsWith('<')) poe(s, { t: 'voce', v: b.text });
      if (b.type === 'tool_result') {
        terminou(s, b, d);
        const m = s.ferr.get(b.tool_use_id); s.ferr.delete(b.tool_use_id);
        if (m) { m.agora = false; if (m.t === 'sub' && !d.toolUseResult?.isAsync) { m.ativo = false; } } // em segundo plano: o fim vem do .meta.json
      }
    }
  } else if (d.type === 'assistant' && Array.isArray(c)) {
    // contexto em uso = tudo o que entrou na última chamada ao modelo (entrada + cache lido + cache gravado)
    const u = d.message?.usage;
    if (u) { s.contexto = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); s.modelo = d.message.model || s.modelo; s.ctxMax = Math.max(s.ctxMax || 0, s.contexto); }
    if (u && !s.vistas.has(d.message.id)) gastou(s, d, u); // a mesma resposta vem em várias linhas, com o mesmo uso
    for (const b of c) {
      if (b.type === 'text' && b.text?.trim()) poe(s, { t: 'texto', v: md(b.text) });
      else if (b.type === 'tool_use') {
        ferramenta(s, b);
      }
    }
  }
}

// conversa grande: a leitura começa no fim, mas o placar e a linha do tempo querem o dia todo; aqui só conta, sem montar nada
function diaDoInicio(s, caminho, ate) {
  const fd = openSync(caminho, 'r'), ini = Math.max(0, ate - 64_000_000), buf = Buffer.alloc(ate - ini);
  try { readSync(fd, buf, 0, buf.length, ini); } finally { closeSync(fd); }
  for (const l of buf.toString('utf8').split('\n')) { // só as linhas de hoje passam pelo JSON.parse
    const m = /"timestamp":"([^"]+)"/.exec(l); if (!m || new Date(m[1]).toLocaleDateString('sv') !== hojeDia()) continue;
    try { contaDia(s, JSON.parse(l)); } catch { /* primeira linha cortada ao meio */ }
  }
}
function acompanha(s, caminho) {
  let st; try { st = statSync(caminho); } catch { return; }
  if (s.arq !== caminho || st.size < s.pos) { // conversa nova (ou /clear): recomeça o andar
    Object.assign(s, novaSessao(s.id), { arq: caminho, pos: Math.max(0, st.size - INICIO_MAX), hoje: null });
    s.pular = s.pos > 0; // começou no meio de uma linha
    if (s.pos > 0) diaDoInicio(s, caminho, s.pos);
  }
  if (st.size === s.pos) return;
  const fd = openSync(caminho, 'r');
  try {
    const buf = Buffer.alloc(st.size - s.pos); readSync(fd, buf, 0, buf.length, s.pos); s.pos = st.size;
    const partes = (s.resto + buf.toString('utf8')).split('\n'); s.resto = partes.pop();
    if (s.pular) { partes.shift(); s.pular = false; }
    for (const p of partes) { if (!p) continue; try { linha(s, JSON.parse(p)); } catch { /* linha quebrada: ignora */ } }
  } finally { closeSync(fd); }
}

// Subagentes: cada um grava a própria conversa em <sessão>/subagents/agent-<id>.jsonl, e o .meta.json ao lado diz de
// qual chamada Agent ele veio (toolUseId) e se já terminou (finished, ou stoppedByUser). Vira o mini chat dentro do cartão do subagente.
const SUB_MAX = 80;
export function linhaSub(m, d) {
  const c = d.message?.content;
  if (d.type !== 'assistant' || !Array.isArray(c)) return;
  for (const b of c) {
    if (b.type === 'text' && b.text?.trim()) m.passos.push({ t: 'texto', v: md(b.text) });
    else if (b.type === 'tool_use') { const p = passoDe(b.name, b.input); if (p) m.passos.push({ t: 'passo', ...p }); }
  }
  if (m.passos.length > SUB_MAX) m.passos.splice(0, m.passos.length - SUB_MAX);
}
function subagentes(s, dir) {
  const faltam = [...s.subs.values()].filter((x) => !x.fim);
  if (!faltam.length) return;
  if (faltam.some((x) => !x.arq)) { // acha o arquivo de quem ainda não tem
    let nomes = []; try { nomes = readdirSync(dir).filter((f) => f.endsWith('.meta.json')); } catch { /* pasta ainda não existe */ }
    for (const f of nomes) {
      try { const meta = JSON.parse(readFileSync(join(dir, f), 'utf8')), x = s.subs.get(meta.toolUseId); if (x && !x.arq) x.arq = join(dir, f.replace(/\.meta\.json$/, '.jsonl')); } catch { /* em escrita */ }
    }
  }
  for (const x of faltam) {
    if (!x.arq) { if (!x.m.ativo) x.fim = true; continue; } // já acabou e não deixou arquivo (Claude Code antigo): para de procurar
    let fim = false; // terminou sozinho (finished) ou alguém parou (stoppedByUser)
    try { const meta = JSON.parse(readFileSync(x.arq.replace(/\.jsonl$/, '.meta.json'), 'utf8')); fim = !!(meta.finished || meta.stoppedByUser); if (meta.stoppedByUser) x.m.parado = true; } catch { /* em escrita */ }
    let st; try { st = statSync(x.arq); } catch { continue; }
    if (st.size > x.pos) {
      const fd = openSync(x.arq, 'r');
      try {
        const buf = Buffer.alloc(st.size - x.pos); readSync(fd, buf, 0, buf.length, x.pos); x.pos = st.size;
        const partes = (x.resto + buf.toString('utf8')).split('\n'); x.resto = partes.pop();
        for (const p of partes) { if (!p) continue; try { linhaSub(x.m, JSON.parse(p)); } catch { /* linha quebrada */ } }
      } finally { closeSync(fd); }
      x.m.passos.forEach((p, k, l) => { p.agora = x.m.ativo && !fim && k === l.length - 1 && p.t === 'passo'; });
    }
    if (fim) { x.fim = true; x.m.ativo = false; x.m.passos.forEach((p) => { p.agora = false; }); }
  }
}

// ---------- quem está aberto ----------
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function abertas() {
  const dir = join(CLAUDE, 'sessions'), out = [];
  let nomes = []; try { nomes = readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { return out; }
  for (const f of nomes) {
    try { const d = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (d.sessionId && d.cwd && vivo(d.pid)) out.push(d); } catch { /* arquivo em escrita */ }
  }
  return out;
}

// ---------- mensagens e permissões (protocolo dos plugins do Habblaud) ----------
const presenca = new Map(); // sessionId -> último pedido do plugin de mensagens
const caixa = new Map();    // sessionId -> [{id, text}]
const entregando = new Map(); // id -> {session, text, quando}
const pedidos = new Map();  // id da permissão -> {session, tool, input, sugs, decisao, sugestao, visto}
let paginaVista = 0;
const paradas = new Map(); // sessionId -> quando você apertou Esc na página
const vigia = new Map();   // sessionId -> última pergunta de Esc do plugin doorman (só pergunta enquanto a sessão trabalha)
// 45 s: depois de o Doorman reiniciar, o plugin só volta a perguntar a cada 30 s até reencontrá-lo
const temPlugin = (id) => Date.now() - (presenca.get(id) || 0) < 45_000;

// o que exatamente está sendo pedido: o comando inteiro, o diff da edição ou o endereço
export function detalhePedido(tool, i) {
  if (tool === 'Bash' || tool === 'PowerShell') return { tipo: 'cmd', txt: String(i.command || '').slice(0, 4000), desc: curto(i.description, 200) };
  if (tool === 'Edit' || tool === 'MultiEdit') {
    const t = lerArquivo(i.file_path), eds = tool === 'Edit' ? [i] : i.edits || [];
    const ls = eds.flatMap((e, k) => { const l = linhasEdicao(t, e.old_string || '', e.new_string || ''); return eds.length > 1 && k ? [{ txt: '…', tipo: 'ctx' }, ...l] : l; });
    return { tipo: 'diff', arq: i.file_path, linhas: ls.slice(0, 120) };
  }
  if (tool === 'Write') return { tipo: 'diff', arq: i.file_path, linhas: String(i.content || '').replace(/\r/g, '').split('\n').slice(0, 60).map((txt, k) => ({ txt, tipo: 'add', n: k + 1 })) };
  if (tool === 'WebFetch') return { tipo: 'cmd', txt: String(i.url || ''), desc: curto(i.prompt, 200) };
  const j = JSON.stringify(i, null, 2); return j && j !== '{}' ? { tipo: 'cmd', txt: j.slice(0, 2000) } : null;
}
// "Sempre permitir": a primeira regra que o próprio Claude Code sugeriu, como ele mostra ("Bash(npm test:*)")
export function regraSugerida(sugs) {
  const k = (sugs || []).findIndex((x) => x?.type === 'addRules' && x.behavior === 'allow' && x.rules?.length);
  return k < 0 ? null : { k, txt: sugs[k].rules.map((r) => r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName).join(', ') };
}
function textoPedido(tool, i) {
  if (tool === 'Bash' || tool === 'PowerShell') return `Quer rodar: ${curto(i.command, 240)}`;
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool)) return `Quer editar ${nomeArq(i.file_path || i.notebook_path)}`;
  if (tool === 'WebFetch') return `Quer abrir ${curto(i.url, 160)}`;
  return `Quer usar ${curto(tool.replace(/^mcp__/, '').replace(/__/g, ' '))}`;
}

// Uso do plano (5 h e semana), gravado pelo plugin doorman a cada turno em ~/.doorman/usage/<conta>.json
// (o mod do Habblaud grava o mesmo formato em ~/.habblaud/usage: vale o mais recente dos dois)
function uso() {
  const ler = (dir) => { try { return JSON.parse(readFileSync(join(dir, basename(CLAUDE) + '.json'), 'utf8')); } catch { return null; } };
  const ds = [ler(process.env.DOORMAN_USAGE_DIR || join(homedir(), '.doorman', 'usage')), ler(process.env.HABBLAUD_USAGE_DIR || join(homedir(), '.habblaud', 'usage'))];
  const d = ds.filter(Boolean).sort((a, b) => (b.fetchedAt || 0) - (a.fetchedAt || 0))[0];
  try {
    const j = (x) => x && { pct: Math.round(x.utilization), volta: x.resets_at * 1000 };
    return { cinco: j(d.five_hour), semana: j(d.seven_day), em: d.fetchedAt };
  } catch { return null; }
}

const ESTADO = { busy: 'trabalhando', shell: 'trabalhando', waiting: 'esperando', idle: 'livre' };
function estado() {
  const config = lerConfig(), vivas = abertas(), andares = [], usadas = new Set();
  for (const [id, p] of pedidos) if (Date.now() - p.visto > 35_000) pedidos.delete(id); // hook sumiu: respondido no terminal
  for (const [id, e] of entregando) if (Date.now() - e.quando > 60_000) entregando.delete(id);
  const andar = (sess, cfg) => {
    const s = sessoes.get(sess.sessionId) || sessoes.set(sess.sessionId, novaSessao(sess.sessionId)).get(sess.sessionId);
    s.pasta = sess.cwd; acompanha(s, join(pastaProjeto(sess.cwd), sess.sessionId + '.jsonl'));
    subagentes(s, join(pastaProjeto(sess.cwd), sess.sessionId, 'subagents'));
    const meus = [...pedidos].filter(([, p]) => p.session === sess.sessionId && !p.decisao);
    const dia = diaDe(sess.cwd); dia.nome = cfg?.nome || sess.name || basename(sess.cwd); dia.id = sess.sessionId;
    const agoraMin = minutoDe(Date.now());
    if (meus.length || sess.status === 'waiting') dia.esp.add(agoraMin);
    const fio = s.fio.concat((caixa.get(sess.sessionId) || []).concat([...entregando.values()].filter((e) => e.session === sess.sessionId)).map((e) => ({ t: 'voce', v: e.text, pendente: true })),
      meus.map(([id, p]) => ({ t: 'pede', id, v: textoPedido(p.tool, p.input), sim: 'Permitir', nao: 'Recusar', detalhe: detalhePedido(p.tool, p.input), sempre: regraSugerida(p.sugs)?.txt || null })));
    return {
      id: sess.sessionId, nome: cfg?.nome || sess.name || basename(sess.cwd), pasta: sess.cwd, sessao: sess.name || '', grupo: cfg?.grupo || repoDe(sess.cwd),
      plano: s.plano, testes: s.testes,
      estado: meus.length ? 'esperando' : ESTADO[sess.status] || 'trabalhando',
      linhas: Object.fromEntries(s.abas), aba: s.aba, versao: s.versao, mais: s.mais, menos: s.menos,
      subs: [...s.subs.values()].filter((x) => x.m.ativo).map(({ m }) => ({ id: m.id, nome: m.nome, faz: m.passos.at(-1)?.t === 'passo' ? `${m.passos.at(-1).verbo} ${m.passos.at(-1).alvo}` : m.tarefa })), fio, ultimas: s.ultimas, plugin: temPlugin(sess.sessionId),
      contexto: s.contexto ? { usado: s.contexto, janela: janela(s) } : null,
      atividade: Array.from({ length: 60 }, (_, k) => dia.min.get(agoraMin - 59 + k) || 0), ultimo: s.ultima || 0,
      gasto: s.gasto?.dia === hojeDia() ? s.gasto : null, cache: s.ultima ? { ate: s.ultima + s.ttl, ttl: s.ttl } : null,
    };
  };
  for (const cfg of config) {
    for (const v of vivas.filter((x) => chavePasta(x.cwd) === chavePasta(cfg.pasta))) { andares.push(andar(v, cfg)); usadas.add(v.sessionId); }
  }
  for (const v of vivas) if (!usadas.has(v.sessionId)) andares.push(andar(v));
  // soma de todas as sessões vistas desde que o servidor subiu (as fechadas hoje continuam contando)
  const placar = { pedidos: 0, comandos: 0, arquivos: 0 }, arqs = new Set();
  for (const s of sessoes.values()) if (s.hoje?.dia === hojeDia()) { placar.pedidos += s.hoje.pedidos; placar.comandos += s.hoje.comandos; s.hoje.arquivos.forEach((a) => arqs.add(a)); }
  placar.arquivos = arqs.size;
  return { agentes: andares, uso: uso(), placar };
}

// ---------- comandos "/" para a caixa de mensagem: skills e comandos do usuário, do projeto e dos plugins ativos ----------
function frente(texto) { // nome e descrição do cabeçalho --- ... --- de um SKILL.md ou comando .md
  const m = /^---\s*\n([\s\S]*?)\n---/.exec(texto.replace(/\r/g, '')); const o = {};
  if (m) for (const l of m[1].split('\n')) { const k = /^(name|description):\s*(.*)$/.exec(l); if (k) o[k[1]] = k[2].replace(/^["']|["']$/g, '').trim(); }
  return o;
}
const ler = (p) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
const lista = (p) => { try { return readdirSync(p, { withFileTypes: true }); } catch { return []; } };
function comandosDe(raiz, origem, prefixo = '') {
  const out = [];
  for (const d of lista(join(raiz, 'skills'))) if (d.isDirectory()) {
    const f = frente(ler(join(raiz, 'skills', d.name, 'SKILL.md'))); if (!f.name && !ler(join(raiz, 'skills', d.name, 'SKILL.md'))) continue;
    out.push({ nome: prefixo + (f.name || d.name), desc: (f.description || '').slice(0, 160), origem });
  }
  for (const d of lista(join(raiz, 'commands'))) if (d.isFile() && d.name.endsWith('.md')) {
    const f = frente(ler(join(raiz, 'commands', d.name)));
    out.push({ nome: prefixo + d.name.slice(0, -3), desc: (f.description || '').slice(0, 160), origem });
  }
  return out;
}
let cacheCmd = { quando: 0, dados: [] };
function comandosGerais() { // usuário + plugins ativos; relido no máximo a cada 30 s
  if (Date.now() - cacheCmd.quando < 30_000) return cacheCmd.dados;
  const out = comandosDe(CLAUDE, 'sua');
  for (const p of pluginsAtivos()) out.push(...comandosDe(p.pasta, 'plugin ' + p.nome, p.nome + ':'));
  cacheCmd = { quando: Date.now(), dados: out };
  return out;
}

// ---------- linha do tempo de hoje e replay de uma sessão ----------
function linhaDoTempo() {
  const agentes = [...diario.values()].filter((r) => r.dia === hojeDia() && (r.min.size || r.ped.length))
    .map((r) => ({ nome: r.nome, pasta: r.pasta, id: r.id || '', min: [...r.min.keys()].sort((a, b) => a - b), esp: [...r.esp].sort((a, b) => a - b), ped: r.ped }));
  return { agora: minutoDe(Date.now()), agentes };
}
const REPLAY_MAX = 6_000_000, EVENTOS_MAX = 800, TXT_MAX = 4000;
export function eventos(texto) { // a conversa inteira em passos com horário, para rever
  const out = [];
  for (const l of texto.split('\n')) {
    let d; try { d = JSON.parse(l); } catch { continue; }
    if (d.isSidechain || d.isMeta || d.isCompactSummary || !d.timestamp) continue;
    const t = Date.parse(d.timestamp), c = d.message?.content;
    if (d.type === 'user') {
      const txt = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : '';
      if (txt.trim() && !txt.startsWith('<')) out.push({ t, k: 'voce', txt: txt.slice(0, TXT_MAX) });
    } else if (d.type === 'assistant' && Array.isArray(c)) {
      for (const b of c) {
        if (b.type === 'text' && b.text?.trim()) out.push({ t, k: 'texto', html: md(b.text.slice(0, TXT_MAX)) });
        if (b.type !== 'tool_use') continue;
        const i = b.input || {}, n = b.name, arq = i.file_path || i.notebook_path || '';
        if (n === 'Edit') out.push({ t, k: 'edit', arq, antes: String(i.old_string || '').slice(0, 20000), depois: String(i.new_string || '').slice(0, 20000) });
        else if (n === 'MultiEdit') for (const e of i.edits || []) out.push({ t, k: 'edit', arq, antes: String(e.old_string || '').slice(0, 20000), depois: String(e.new_string || '').slice(0, 20000) });
        else if (n === 'Write') out.push({ t, k: 'write', arq, depois: String(i.content || '').split('\n').slice(0, 400).join('\n') });
        else if (n === 'Bash' || n === 'PowerShell') out.push({ t, k: 'cmd', txt: String(i.command || '').slice(0, 2000), desc: i.description || '' });
        else if (n === 'Read') out.push({ t, k: 'passo', txt: `Leu ${nomeArq(arq)}` });
        else if (n !== 'TodoWrite' && n !== 'ToolSearch') out.push({ t, k: 'passo', txt: `${n === 'Agent' || n === 'Task' ? 'Chamou o subagente' : 'Usou'} ${curto(n === 'Agent' || n === 'Task' ? i.subagent_type || i.description : n.replace(/^mcp__/, '').replace(/__/g, ' '))}` });
      }
    }
  }
  return out.slice(-EVENTOS_MAX);
}
function replay(s) {
  let st; try { st = statSync(s.arq); } catch { return null; }
  const fd = openSync(s.arq, 'r'), ini = Math.max(0, st.size - REPLAY_MAX), buf = Buffer.alloc(st.size - ini);
  try { readSync(fd, buf, 0, buf.length, ini); } finally { closeSync(fd); }
  return { eventos: eventos(buf.toString('utf8')) };
}

// ---------- raio-X de um agente: o que o Claude Code carrega nele (só nomes e tamanhos; nada de segredo) ----------
const tokens = (txt) => Math.round(txt.length / 4); // shortcut: ~4 caracteres por token, basta para comparar
function instrucoes(cwd) { // CLAUDE.md do usuário e de cada pasta acima, com os @imports (até 4 níveis)
  const achados = [], vistos = new Set();
  const segue = (arq, de, nivel) => {
    const k = resolve(arq).toLowerCase(); if (vistos.has(k)) return; const txt = ler(arq); if (!txt) return;
    vistos.add(k); achados.push({ caminho: arq, tokens: tokens(txt), de });
    if (nivel >= 4) return;
    for (const m of txt.replace(/```[\s\S]*?```/g, '').matchAll(/(?:^|\s)@((?:~[\\/]|[A-Za-z]:[\\/]|\.{0,2}[\\/]?)[^\s`]+\.\w+)/g)) {
      const alvo = m[1].startsWith('~') ? join(homedir(), m[1].slice(2)) : resolve(dirname(arq), m[1]);
      segue(alvo, basename(arq), nivel + 1);
    }
  };
  segue(join(CLAUDE, 'CLAUDE.md'), 'sua pasta', 0);
  const pastas = []; for (let d = resolve(cwd); ; d = dirname(d)) { pastas.unshift(d); if (dirname(d) === d) break; }
  for (const d of pastas) for (const n of ['CLAUDE.md', join('.claude', 'CLAUDE.md'), 'CLAUDE.local.md']) segue(join(d, n), 'pasta do projeto', 0);
  return achados;
}
function pluginsAtivos() { // [{nome, pasta}] da versão mais nova de cada plugin ligado
  let ativos = {}; try { ativos = JSON.parse(ler(join(CLAUDE, 'settings.json')) || '{}').enabledPlugins || {}; } catch {}
  return Object.entries(ativos).filter(([, on]) => on).map(([chave]) => {
    const [plugin, mercado] = chave.split('@'), base = join(CLAUDE, 'plugins', 'cache', mercado || '', plugin);
    const v = lista(base).filter((d) => d.isDirectory()).map((d) => d.name).sort((a, b) => statSync(join(base, b)).mtimeMs - statSync(join(base, a)).mtimeMs)[0];
    return v && { nome: plugin, pasta: join(base, v) };
  }).filter(Boolean);
}
const lerJson = (p) => { try { return JSON.parse(ler(p) || 'null'); } catch { return null; } };
function mcps(cwd, plugins) {
  const out = [], poe = (obj, origem) => { for (const nome of Object.keys(obj || {})) out.push({ nome, origem }); };
  const conf = lerJson(join(homedir(), '.claude.json')) || {};
  poe(conf.mcpServers, 'sua');
  for (const [k, v] of Object.entries(conf.projects || {})) if (chavePasta(k) === chavePasta(cwd)) poe(v.mcpServers, 'deste projeto');
  poe(lerJson(join(cwd, '.mcp.json'))?.mcpServers, 'projeto (.mcp.json)');
  for (const p of plugins) { const m = lerJson(join(p.pasta, '.mcp.json')); poe(m?.mcpServers || m, 'plugin ' + p.nome); }
  return out;
}
function hooks(cwd, plugins) {
  const out = [], le = (obj, origem) => {
    for (const [evento, regras] of Object.entries(obj?.hooks || {})) for (const r of [].concat(regras)) for (const h of r?.hooks || [])
      out.push({ evento, quando: r.matcher || '', origem, comando: curto(String(h.command || h.prompt || h.type || ''), 120) });
  };
  le(lerJson(join(CLAUDE, 'settings.json')), 'sua');
  le(lerJson(join(cwd, '.claude', 'settings.json')), 'projeto');
  le(lerJson(join(cwd, '.claude', 'settings.local.json')), 'projeto (local)');
  for (const p of plugins) { // hooks/hooks.json, ou o que o plugin.json apontar (arquivo, lista de arquivos ou os hooks direto)
    const h = lerJson(join(p.pasta, '.claude-plugin', 'plugin.json'))?.hooks;
    if (h && typeof h === 'object' && !Array.isArray(h)) le({ hooks: h.hooks || h }, 'plugin ' + p.nome);
    else for (const a of h ? [].concat(h) : ['hooks/hooks.json']) le(lerJson(join(p.pasta, a)), 'plugin ' + p.nome);
  }
  return out;
}
function raiox(sess) {
  const s = sessoes.get(sess.sessionId), plugins = pluginsAtivos();
  const memoria = join(pastaProjeto(sess.cwd), 'memory');
  const indice = ler(join(memoria, 'MEMORY.md')).split('\n').slice(0, 200).join('\n'); // o Claude Code carrega as 200 primeiras linhas
  const skills = [...comandosDe(join(sess.cwd, '.claude'), 'projeto'), ...comandosGerais()];
  const porOrigem = {}; for (const c of skills) porOrigem[c.origem] = (porOrigem[c.origem] || 0) + 1;
  return {
    instrucoes: instrucoes(sess.cwd),
    memoria: { tokens: tokens(indice), arquivos: lista(memoria).filter((d) => d.isFile() && d.name.endsWith('.md')).length },
    skills: { total: skills.length, tokens: tokens(skills.map((c) => c.nome + c.desc).join(' ')), porOrigem },
    mcps: mcps(sess.cwd, plugins), hooks: hooks(sess.cwd, plugins),
    contexto: s?.contexto ? { usado: s.contexto, janela: janela(s) } : null, modelo: s?.modelo || '',
  };
}

// ---------- HTTP ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css', '.js': 'text/javascript', '.md': 'text/markdown; charset=utf-8' };
const json = (res, cod, obj) => { res.writeHead(cod, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
function corpo(req, max = 300_000) {
  return new Promise((ok) => { let t = ''; req.on('data', (c) => { t += c; if (t.length > max) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(t || '{}')); } catch { ok({}); } }); });
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  const doPc = /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '') && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '');
  if (!doPc) { // de fora do PC: só com o modo celular ligado e a chave certa; plugins e o link da chave nunca
    if (!CELULAR || /^\/api\/(mod|permissions|celular)/.test(p)) return json(res, 403, { erro: 'host' });
    const cookie = /(?:^|;\s*)doorman=([A-Z2-9]+)/.exec(req.headers.cookie || '')?.[1] || '', dada = url.searchParams.get('c') || '';
    if (Date.now() - erros.desde > 3_600_000) erros = { n: 0, desde: Date.now() };
    if (!igual(cookie, CHAVE)) {
      if (erros.n < 20 && dada && igual(dada.toUpperCase(), CHAVE)) { // link certo: guarda a chave no celular e volta para a página
        res.writeHead(302, { 'set-cookie': `doorman=${CHAVE}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`, location: '/' }); return res.end();
      }
      if (dada || cookie) erros.n++;
      res.writeHead(401, { 'content-type': 'text/html; charset=utf-8' });
      const pt = /^pt/i.test(req.headers['accept-language'] || ''), L = (a, b) => (pt ? a : b); // inglês, ou português se o celular estiver em português
      return res.end(`<!doctype html><html lang="${L('pt-BR', 'en')}"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Doorman</title>
<body style="font:18px/1.4 system-ui;margin:0;padding:32px 24px;background:#121315;color:#f4f4f2"><h1 style="font-size:24px;margin:0 0 8px">Doorman</h1>
<p style="margin:0 0 20px;color:#b8b8b4">${L('Digite o código que aparece no botão do celular, no topo do Doorman do computador.', 'Type the code shown under the phone button at the top of Doorman on your computer.')}</p>
<form method="get"><input name="c" autofocus required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="10" aria-label="${L('Código', 'Code')}" placeholder="${L('Código', 'Code')}"
style="box-sizing:border-box;width:100%;font:600 26px ui-monospace,monospace;letter-spacing:.12em;padding:14px 16px;border-radius:12px;border:1px solid #45464a;background:#1d1d1f;color:#f4f4f2">
<button style="margin-top:14px;width:100%;font:600 18px system-ui;padding:14px;border:0;border-radius:12px;background:#f4f4f2;color:#121315">${L('Entrar', 'Enter')}</button></form>
${erros.n >= 20 ? `<p style="color:#ffb547">${L('Muitas tentativas erradas. Tente de novo daqui a uma hora.', 'Too many wrong tries. Try again in an hour.')}</p>` : dada ? `<p style="color:#ffb547">${L('Código errado.', 'Wrong code.')}</p>` : ''}</body></html>`);
    }
  }
  if (req.method === 'POST' && !String(req.headers['content-type']).startsWith('application/json')) return json(res, 415, { erro: 'json' });

  if (p === '/api/comandos') { // ?pasta=<cwd do agente>: junta as skills e comandos do projeto
    const pasta = url.searchParams.get('pasta') || '';
    const doProjeto = pasta && abertas().some((v) => chavePasta(v.cwd) === chavePasta(pasta)) ? comandosDe(join(pasta, '.claude'), 'projeto') : [];
    return json(res, 200, { comandos: [...doProjeto, ...comandosGerais()] });
  }
  if (p === '/api/raiox') { // ?id=<sessão aberta>: só olha pastas de sessões abertas
    const sess = abertas().find((v) => v.sessionId === url.searchParams.get('id'));
    return sess ? json(res, 200, raiox(sess)) : json(res, 404, {});
  }
  if (p === '/api/linha') return json(res, 200, linhaDoTempo());
  if (p === '/api/celular') return json(res, 200, CELULAR ? { ativo: true, links: ipsLocais().map((ip) => `http://${ip}:${PORTA}/?c=${CHAVE}`) } : { ativo: false });
  if (p === '/api/replay') { // ?id=<sessão que o servidor já acompanhou>
    const s = sessoes.get(url.searchParams.get('id')), r = s?.arq && replay(s);
    return r ? json(res, 200, r) : json(res, 404, {});
  }
  if (p === '/api/estado') { paginaVista = Date.now(); return json(res, 200, estado()); }

  if (p === '/api/mensagem' && req.method === 'POST') {
    const { id, texto } = await corpo(req);
    if (!id || !String(texto || '').trim()) return json(res, 400, { erro: 'vazio' });
    // entra sempre na fila: o plugin entrega quando perguntar de novo (a página mostra como pendente)
    const fila = caixa.get(id) || caixa.set(id, []).get(id); fila.push({ id: randomUUID(), text: String(texto) });
    return json(res, 201, { ok: true, plugin: temPlugin(id) });
  }
  // anexo (arquivo, foto ou imagem colada): grava numa pasta temporária e devolve o caminho para ir junto da mensagem
  if (p === '/api/anexo' && req.method === 'POST') {
    const { nome, dados } = await corpo(req, Math.ceil(ANEXO_MAX * 1.4));
    const buf = Buffer.from(String(dados || ''), 'base64');
    if (!buf.length || buf.length > ANEXO_MAX) return json(res, 400, { erro: 'tamanho' });
    const limpo = basename(String(nome || 'anexo')).replace(/[^\w.\-]+/g, '_').slice(-80) || 'anexo';
    mkdirSync(ANEXOS, { recursive: true });
    const caminho = join(ANEXOS, `${randomUUID().slice(0, 8)}-${limpo}`);
    writeFileSync(caminho, buf);
    return json(res, 201, { caminho });
  }
  if (p === '/api/permissao' && req.method === 'POST') {
    const { id, r } = await corpo(req), ped = pedidos.get(id);
    if (!ped) return json(res, 404, {});
    ped.decisao = r === 'sim' || r === 'sempre' ? 'allow' : 'deny';
    if (r === 'sempre') ped.sugestao = regraSugerida(ped.sugs)?.k; // o hook aplica a regra que o Claude Code sugeriu, pela posição
    return json(res, 200, {});
  }

  if (p === '/api/editor' && req.method === 'POST') { // só arquivos que o agente leu ou editou, ou que estão na pasta dele
    const { id, arq, linha } = await corpo(req), s = sessoes.get(id), alvo = typeof arq === 'string' ? resolve(arq) : '';
    if (!s || !alvo) return json(res, 404, {});
    const dele = [...s.abas.keys()].some((k) => k !== 'Terminal' && chavePasta(k) === chavePasta(alvo)) || (s.pasta && chavePasta(alvo).startsWith(chavePasta(s.pasta) + sep));
    let arquivo = false; try { arquivo = statSync(alvo).isFile(); } catch { /* não existe */ }
    if (!dele || !arquivo || /["&|<>^%!\r\n`$]/.test(alvo)) return json(res, 403, { erro: 'arquivo' }); // nada que o shell do Windows interprete
    const editor = process.env.DOORMAN_EDITOR || 'code', ln = Math.max(1, Math.min(1e7, Number.parseInt(linha, 10) || 1));
    const win = process.platform === 'win32'; // code/cursor no Windows são .cmd: precisam do shell, por isso o caminho vai entre aspas e sem caracteres especiais
    try { const c = spawn(editor, ['-g', win ? `"${alvo}:${ln}"` : `${alvo}:${ln}`], { shell: win, detached: true, stdio: 'ignore', windowsHide: true }); c.on('error', () => {}); c.unref(); }
    catch { return json(res, 500, { erro: 'editor' }); }
    return json(res, 200, { ok: true, editor });
  }
  if (p === '/api/parar' && req.method === 'POST') { // Esc na página: o plugin doorman interrompe o turno
    const { id } = await corpo(req); if (!id) return json(res, 400, {});
    paradas.set(id, Date.now());
    return json(res, 200, { plugin: Date.now() - (vigia.get(id) || 0) < 5_000 });
  }
  if (p === '/api/mod/parar' && req.method === 'POST') {
    const { session } = await corpo(req); if (!session) return json(res, 200, { parar: false });
    vigia.set(session, Date.now());
    const t = paradas.get(session); paradas.delete(session);
    return json(res, 200, { parar: !!t && Date.now() - t < 10_000 }); // Esc velho (o turno já tinha acabado) não para o próximo
  }

  // plugin doorman (mensagens)
  if (p === '/api/mod/inbox' && req.method === 'POST') {
    const { session } = await corpo(req); if (!session) return json(res, 200, { messages: [] });
    presenca.set(session, Date.now());
    const msgs = caixa.get(session) || []; caixa.delete(session);
    for (const m of msgs) entregando.set(m.id, { session, text: m.text, quando: Date.now() });
    return json(res, 200, { messages: msgs });
  }
  if (p === '/api/mod/inbox/ack' && req.method === 'POST') {
    const { results = [] } = await corpo(req);
    for (const r of results) entregando.delete(r.id); // entregue: a conversa já mostra a mensagem de verdade
    return json(res, 200, { ok: true });
  }

  // hook de permissão do plugin doorman
  if (p === '/api/permissions' && req.method === 'POST') {
    const b = await corpo(req);
    // Pergunta (AskUserQuestion) fica no terminal; sem a página aberta, o pedido não tem quem responda
    if (b.tool_name === 'AskUserQuestion' || Date.now() - paginaVista > 10_000 || !sessoes.has(b.session_id)) return json(res, 409, {});
    const id = randomUUID(); pedidos.set(id, { session: b.session_id, tool: b.tool_name, input: b.tool_input || {}, sugs: Array.isArray(b.permission_suggestions) ? b.permission_suggestions : [], visto: Date.now() });
    return json(res, 201, { id });
  }
  const w = /^\/api\/permissions\/([^/]+)\/wait$/.exec(p);
  if (w) {
    const ped = pedidos.get(decodeURIComponent(w[1])); if (!ped) return json(res, 404, {});
    const ate = Date.now() + Math.min(25, Number(url.searchParams.get('timeout')) || 25) * 1000;
    while (!ped.decisao && Date.now() < ate) { ped.visto = Date.now(); await espera(300); }
    if (!ped.decisao) return json(res, 200, { status: 'pending' });
    pedidos.delete(decodeURIComponent(w[1]));
    return json(res, 200, { status: 'decided', behavior: ped.decisao, ...(Number.isInteger(ped.sugestao) ? { suggestion: ped.sugestao } : {}) });
  }
  if (p.startsWith('/api/')) return json(res, 404, {});

  // arquivos da página
  const arq = resolve(RAIZ, '.' + decodeURIComponent(p === '/' ? '/index.html' : p));
  if (!arq.startsWith(RAIZ + sep) || !TIPOS[extname(arq)] || /agentes\.json$/.test(arq)) { res.writeHead(404); return res.end(); }
  try { const dados = readFileSync(arq); res.writeHead(200, { 'content-type': TIPOS[extname(arq)] }); res.end(dados); } catch { res.writeHead(404); res.end(); }
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  servidor.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORTA} is already in use (is Doorman already running?).` : e.message); process.exit(1); });
  servidor.listen(PORTA, CELULAR ? '0.0.0.0' : '127.0.0.1', () => console.log(`Doorman on http://127.0.0.1:${PORTA} (reading ${CLAUDE})${CELULAR ? `; on your phone: ${ipsLocais().map((ip) => `http://${ip}:${PORTA}`).join(' ')}` : ''}`));
}
