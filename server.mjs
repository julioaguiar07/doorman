#!/usr/bin/env node
// Doorman: liga a torre às sessões reais do Claude Code desta máquina.
//
// Lê (só leitura) o que o próprio Claude Code grava:
//   ~/.claude/sessions/<pid>.json             quem está aberto, em que pasta e o status (busy, idle, waiting...)
//   ~/.claude/projects/<pasta>/<sessão>.jsonl  a conversa: texto, ferramentas, edições, subagentes
// e fala o mesmo protocolo dos plugins do Habblaud (MIT), para mandar mensagens e responder permissões:
//   POST /api/mod/inbox, /api/mod/inbox/ack   plugin habblaud-mensagens busca o que você digitou e entrega à sessão
//   GET  /api/comandos?pasta=...              skills e comandos "/" do usuário, do projeto e dos plugins (para a caixa de mensagem)
//   POST /api/anexo                           grava um anexo do chat numa pasta temporária (a sessão lê pelo caminho)
//   POST /api/permissions, GET .../:id/wait   hook habblaud-permissoes espera você aprovar ou recusar pelo prédio
// Sem esses plugins a torre funciona igual, só que para ver: mandar e aprovar continuam no terminal.
//
// Segurança: escuta só em 127.0.0.1, recusa Host que não seja local (DNS rebinding) e POST sem JSON (formulário
// de outro site). Nada sai desta máquina.
import { createServer } from 'node:http';
import { readFileSync, readdirSync, statSync, openSync, readSync, closeSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, basename, dirname, resolve, sep } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const RAIZ = dirname(fileURLToPath(import.meta.url));
const PORTA = Number(process.env.DOORMAN_PORT || 4747); // 4747 é a porta que os plugins do Habblaud procuram
const CLAUDE = (process.env.CLAUDE_CONFIG_DIR || '').split(',')[0].trim() || join(homedir(), '.claude');
const INICIO_MAX = 1_500_000; // na primeira leitura de uma conversa grande, só o fim
const ANEXOS = join(tmpdir(), 'doorman-anexos'), ANEXO_MAX = 20 * 1024 * 1024; // anexos do chat: a sessão lê pelo caminho
// janela de contexto (o arquivo da conversa não diz): DOORMAN_CONTEXTO manda (o /context do Claude Code mostra o valor certo);
// sem ela, 1 milhão se o modelo pede [1m], 400 mil se a sessão já passou de 200 mil, e 200 mil no resto
const JANELA_CTX = Number(process.env.DOORMAN_CONTEXTO) || 0;
const janela = (s) => JANELA_CTX || (/\[1m\]/i.test(s.modelo || '') ? 1_000_000 : (s.ctxMax || 0) > 200_000 ? 400_000 : 200_000);
const FIO_MAX = 120, ABAS_MAX = 6, ARQ_MAX = 1_000_000, JANELA = 60, TERM_MAX = 1500, SAIDA_MAX = 120;

// agentes.json (opcional, fica fora do git): [{"nome":"Financeiro","pasta":"C:\\...\\dre-gerencial"}]
// Só dá nome e ordem aos andares: o prédio mostra apenas as sessões abertas, um andar por terminal.
function lerConfig() {
  try { return JSON.parse(readFileSync(join(RAIZ, 'agentes.json'), 'utf8')).filter((a) => a && a.pasta); } catch { return []; }
}
const chavePasta = (p) => resolve(p).toLowerCase();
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
  return { id, arq: null, pos: 0, resto: '', fio: [], abas: new Map(), aba: null, versao: 0, mais: 0, menos: 0, subs: new Map(), ferr: new Map(), term: [], rodando: new Map(), contexto: 0, ctxMax: 0, modelo: '' };
}
function abre(s, caminho, linhas) {
  s.abas.delete(caminho); s.abas.set(caminho, linhas);
  while (s.abas.size > ABAS_MAX) s.abas.delete(s.abas.keys().next().value);
  s.aba = caminho; s.versao++;
}
const nomeArq = (p) => String(p || '').split(/[\\/]/).pop();
const curto = (s, n = 90) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
function poe(s, m) { s.fio.push(m); if (s.fio.length > FIO_MAX) s.fio.splice(0, s.fio.length - FIO_MAX); return m; }

function ferramenta(s, b) {
  const i = b.input || {}, n = b.name;
  let m;
  if (n === 'Read') {
    const t = lerArquivo(i.file_path);
    if (t != null) { const de = Math.max(0, (i.offset || 1) - 1); abre(s, i.file_path, ctx(t.split('\n').slice(de, de + (i.limit || 400)), de)); }
    m = { t: 'passo', verbo: 'Leu', alvo: nomeArq(i.file_path) };
  } else if (n === 'Edit' || n === 'MultiEdit') {
    const eds = n === 'Edit' ? [i] : i.edits || [], t = lerArquivo(i.file_path);
    let ls = [];
    for (const e of eds) { const l = linhasEdicao(t, e.old_string || '', e.new_string || ''); ls = eds.length > 1 ? ls.concat(l.filter((x) => x.tipo !== 'ctx')) : l; }
    s.mais += ls.filter((x) => x.tipo === 'add').length; s.menos += ls.filter((x) => x.tipo === 'del').length;
    abre(s, i.file_path, ls);
    m = { t: 'passo', verbo: 'Editou', alvo: nomeArq(i.file_path) };
  } else if (n === 'Write') {
    const ls = String(i.content || '').replace(/\r/g, '').split('\n').slice(0, 600).map((txt, k) => ({ txt, tipo: 'add', n: k + 1 }));
    s.mais += ls.length; abre(s, i.file_path, ls);
    m = { t: 'passo', verbo: 'Editou', alvo: nomeArq(i.file_path) };
  } else if (n === 'Bash' || n === 'PowerShell') {
    terminal(s, b.id, i.description, String(i.command || ''));
    m = { t: 'passo', verbo: 'Rodou', alvo: curto(i.description || i.command) };
  } else if (n === 'Grep' || n === 'Glob' || n === 'WebSearch' || n === 'WebFetch') {
    if (n === 'Grep' || n === 'Glob') terminal(s, b.id, '', `${n.toLowerCase()} "${i.pattern}"${i.path ? ' ' + i.path : ''}`);
    m = { t: 'passo', verbo: 'Consultou', alvo: curto(i.pattern || i.query || i.url) };
  } else if (n === 'Agent' || n === 'Task') {
    m = { t: 'sub', nome: i.subagent_type || 'agente', tarefa: curto(i.description || i.prompt, 120), passos: [], ativo: true };
    s.subs.set(b.id, { nome: m.nome, linhas: [`> ${m.tarefa}`] });
  } else if (n === 'AskUserQuestion') {
    m = { t: 'cartao', titulo: 'Pergunta para você', linhas: (i.questions || []).map((q) => q.question) };
  } else if (n === 'TodoWrite' || n === 'ToolSearch') {
    return;
  } else {
    m = { t: 'passo', verbo: 'Usou', alvo: curto(n.replace(/^mcp__/, '').replace(/__/g, ' ')) };
  }
  if (m.t === 'passo') m.agora = true;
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
function terminou(s, b) {
  const espera = s.rodando.get(b.tool_use_id); if (!espera) return;
  s.rodando.delete(b.tool_use_id);
  const i = s.term.indexOf(espera), ls = saidaDe(b.content);
  const tipo = b.is_error ? 'err' : 'out';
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
export function linha(s, d) {
  if (d.isSidechain || d.isMeta || d.isCompactSummary) return;
  // depois do /compact o tamanho novo só viria na próxima resposta; o marcador já traz o valor
  if (d.subtype === 'compact_boundary') { if (d.compactMetadata?.postTokens) s.contexto = d.compactMetadata.postTokens; return; }
  const c = d.message?.content;
  if (d.type === 'user') {
    if (typeof c === 'string') { if (!c.startsWith('<') && c.trim()) { poe(s, { t: 'voce', v: c }); conta(s, d, 'pedidos'); } return; }
    if (!Array.isArray(c)) return;
    for (const b of c) {
      if (b.type === 'text' && b.text && !b.text.startsWith('<')) { poe(s, { t: 'voce', v: b.text }); conta(s, d, 'pedidos'); }
      if (b.type === 'tool_result') {
        terminou(s, b);
        const m = s.ferr.get(b.tool_use_id); s.ferr.delete(b.tool_use_id);
        if (m) { m.agora = false; if (m.t === 'sub') { m.ativo = false; s.subs.delete(b.tool_use_id); } }
      }
    }
  } else if (d.type === 'assistant' && Array.isArray(c)) {
    // contexto em uso = tudo o que entrou na última chamada ao modelo (entrada + cache lido + cache gravado)
    const u = d.message?.usage;
    if (u) { s.contexto = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); s.modelo = d.message.model || s.modelo; s.ctxMax = Math.max(s.ctxMax || 0, s.contexto); }
    for (const b of c) {
      if (b.type === 'text' && b.text?.trim()) poe(s, { t: 'texto', v: md(b.text) });
      else if (b.type === 'tool_use') {
        ferramenta(s, b);
        if (/^(Bash|PowerShell)$/.test(b.name)) conta(s, d, 'comandos');
        if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(b.name) && (b.input?.file_path || b.input?.notebook_path)) conta(s, d, 'arquivo', b.input.file_path || b.input.notebook_path);
      }
    }
  }
}

function acompanha(s, caminho) {
  let st; try { st = statSync(caminho); } catch { return; }
  if (s.arq !== caminho || st.size < s.pos) { // conversa nova (ou /clear): recomeça o andar
    Object.assign(s, novaSessao(s.id), { arq: caminho, pos: Math.max(0, st.size - INICIO_MAX), hoje: null });
    s.pular = s.pos > 0; // começou no meio de uma linha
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
const pedidos = new Map();  // id da permissão -> {session, tool, input, decisao, visto}
let paginaVista = 0;
// 45 s: depois de o Doorman reiniciar, o plugin só volta a perguntar a cada 30 s até reencontrá-lo
const temPlugin = (id) => Date.now() - (presenca.get(id) || 0) < 45_000;

function textoPedido(tool, i) {
  if (tool === 'Bash' || tool === 'PowerShell') return `Quer rodar: ${curto(i.command, 240)}`;
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool)) return `Quer editar ${nomeArq(i.file_path || i.notebook_path)}`;
  if (tool === 'WebFetch') return `Quer abrir ${curto(i.url, 160)}`;
  return `Quer usar ${curto(tool.replace(/^mcp__/, '').replace(/__/g, ' '))}`;
}

// Uso do plano (5 h e semana), gravado pelo mod do Habblaud a cada turno em ~/.habblaud/usage/<conta>.json
function uso() {
  const dir = process.env.HABBLAUD_USAGE_DIR || join(homedir(), '.habblaud', 'usage');
  try {
    const d = JSON.parse(readFileSync(join(dir, basename(CLAUDE) + '.json'), 'utf8'));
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
    acompanha(s, join(pastaProjeto(sess.cwd), sess.sessionId + '.jsonl'));
    const meus = [...pedidos].filter(([, p]) => p.session === sess.sessionId && !p.decisao);
    const fio = s.fio.concat((caixa.get(sess.sessionId) || []).concat([...entregando.values()].filter((e) => e.session === sess.sessionId)).map((e) => ({ t: 'voce', v: e.text, pendente: true })),
      meus.map(([id, p]) => ({ t: 'pede', id, v: textoPedido(p.tool, p.input), sim: 'Permitir', nao: 'Recusar' })));
    return {
      id: sess.sessionId, nome: cfg?.nome || sess.name || basename(sess.cwd), pasta: sess.cwd, sessao: sess.name || '',
      estado: meus.length ? 'esperando' : ESTADO[sess.status] || 'trabalhando',
      linhas: Object.fromEntries(s.abas), aba: s.aba, versao: s.versao, mais: s.mais, menos: s.menos,
      subs: [...s.subs.values()], fio, plugin: temPlugin(sess.sessionId),
      contexto: s.contexto ? { usado: s.contexto, janela: janela(s) } : null,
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
  let ativos = {}; try { ativos = JSON.parse(ler(join(CLAUDE, 'settings.json')) || '{}').enabledPlugins || {}; } catch {}
  for (const [chave, on] of Object.entries(ativos)) {
    if (!on) continue; const [plugin, mercado] = chave.split('@');
    const base = join(CLAUDE, 'plugins', 'cache', mercado || '', plugin);
    const versoes = lista(base).filter((d) => d.isDirectory()).map((d) => d.name).sort((a, b) => statSync(join(base, b)).mtimeMs - statSync(join(base, a)).mtimeMs);
    if (versoes[0]) out.push(...comandosDe(join(base, versoes[0]), 'plugin ' + plugin, plugin + ':'));
  }
  cacheCmd = { quando: Date.now(), dados: out };
  return out;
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
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return json(res, 403, { erro: 'host' });
  if (req.method === 'POST' && !String(req.headers['content-type']).startsWith('application/json')) return json(res, 415, { erro: 'json' });

  if (p === '/api/comandos') { // ?pasta=<cwd do agente>: junta as skills e comandos do projeto
    const pasta = url.searchParams.get('pasta') || '';
    const doProjeto = pasta && abertas().some((v) => chavePasta(v.cwd) === chavePasta(pasta)) ? comandosDe(join(pasta, '.claude'), 'projeto') : [];
    return json(res, 200, { comandos: [...doProjeto, ...comandosGerais()] });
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
    ped.decisao = r === 'sim' ? 'allow' : 'deny'; return json(res, 200, {});
  }

  // plugin habblaud-mensagens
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

  // hook habblaud-permissoes
  if (p === '/api/permissions' && req.method === 'POST') {
    const b = await corpo(req);
    // Pergunta (AskUserQuestion) fica no terminal; sem a página aberta, o pedido não tem quem responda
    if (b.tool_name === 'AskUserQuestion' || Date.now() - paginaVista > 10_000 || !sessoes.has(b.session_id)) return json(res, 409, {});
    const id = randomUUID(); pedidos.set(id, { session: b.session_id, tool: b.tool_name, input: b.tool_input || {}, visto: Date.now() });
    return json(res, 201, { id });
  }
  const w = /^\/api\/permissions\/([^/]+)\/wait$/.exec(p);
  if (w) {
    const ped = pedidos.get(decodeURIComponent(w[1])); if (!ped) return json(res, 404, {});
    const ate = Date.now() + Math.min(25, Number(url.searchParams.get('timeout')) || 25) * 1000;
    while (!ped.decisao && Date.now() < ate) { ped.visto = Date.now(); await espera(300); }
    if (!ped.decisao) return json(res, 200, { status: 'pending' });
    pedidos.delete(decodeURIComponent(w[1]));
    return json(res, 200, { status: 'decided', behavior: ped.decisao });
  }
  if (p.startsWith('/api/')) return json(res, 404, {});

  // arquivos da página
  const arq = resolve(RAIZ, '.' + decodeURIComponent(p === '/' ? '/index.html' : p));
  if (!arq.startsWith(RAIZ + sep) || !TIPOS[extname(arq)] || /agentes\.json$/.test(arq)) { res.writeHead(404); return res.end(); }
  try { const dados = readFileSync(arq); res.writeHead(200, { 'content-type': TIPOS[extname(arq)] }); res.end(dados); } catch { res.writeHead(404); res.end(); }
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  servidor.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso (o Doorman já está aberto?).` : e.message); process.exit(1); });
  servidor.listen(PORTA, '127.0.0.1', () => console.log(`Doorman em http://127.0.0.1:${PORTA} (lendo ${CLAUDE})`));
}
