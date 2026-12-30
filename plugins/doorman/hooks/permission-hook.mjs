#!/usr/bin/env node
// Hook PermissionRequest do plugin Doorman: manda o pedido ao Doorman local e espera você aprovar ou recusar pela
// página (até DOORMAN_PERMISSION_TIMEOUT segundos, padrão 300). Doorman fora do ar, sem página aberta ou tempo
// esgotado: sai sem decidir e a resposta fica no terminal, como sempre. Quem responder primeiro vale.
// Perguntas (AskUserQuestion) o Doorman não responde: ficam no terminal.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const portOf = (raw) => { const n = Number.parseInt(raw ?? '', 10); return Number.isInteger(n) && n > 0 && n < 65_536 ? n : 4747; };

/** Corta textos enormes (o conteúdo de um Write grande): o Doorman só mostra uma prévia. */
export function trim(v, max = 8_000, depth = 0) {
  if (typeof v === 'string') return v.length > max ? v.slice(0, max) : v;
  if (depth > 8 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => trim(x, max, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x, max, depth + 1)]));
}

/** Saída do hook para a decisão do Doorman; undefined = não decide (vale o terminal). "Sempre permitir" volta como
 * a posição da sugestão que o próprio Claude Code mandou, e é ela que vira a regra. */
export function output(behavior, suggestion, suggestions) {
  if (behavior !== 'allow' && behavior !== 'deny') return undefined;
  const decision = behavior === 'allow' ? { behavior } : { behavior, message: 'Denied in Doorman.' };
  const rule = behavior === 'allow' && Number.isInteger(suggestion) && Array.isArray(suggestions) ? suggestions[suggestion] : undefined;
  if (rule && typeof rule === 'object') decision.updatedPermissions = [rule];
  return { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } };
}

async function call(url, init, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { ...init, signal: ctl.signal }); return r.ok || r.status === 201 ? await r.json() : undefined; }
  catch { return undefined; } finally { clearTimeout(t); }
}

async function main() {
  let raw = '';
  for await (const c of process.stdin) { raw += c; if (raw.length > 8 * 1024 * 1024) return; }
  const input = JSON.parse(raw);
  if (input.tool_name === 'AskUserQuestion') return;
  const base = `http://127.0.0.1:${portOf(process.env.DOORMAN_PORT ?? process.env.HABBLAUD_PORT)}`;
  const t = Number(process.env.DOORMAN_PERMISSION_TIMEOUT);
  const fim = Date.now() + (Number.isFinite(t) && t > 0 ? Math.min(t, 1_800) : 300) * 1_000;
  const reg = await call(`${base}/api/permissions`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session_id: input.session_id, tool_name: input.tool_name, tool_input: trim(input.tool_input ?? {}), permission_suggestions: input.permission_suggestions }),
  }, 2_000);
  if (!reg?.id) return;
  while (Date.now() < fim) {
    const r = await call(`${base}/api/permissions/${encodeURIComponent(reg.id)}/wait?timeout=25`, {}, 30_000);
    if (!r) return; // Doorman caiu ou esqueceu o pedido (respondido no terminal)
    if (r.status === 'decided') { const o = output(r.behavior, r.suggestion, input.permission_suggestions); if (o) process.stdout.write(JSON.stringify(o)); return; }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch(() => {}); // sem process.exit: no Windows ele derruba o Node com o fetch ainda aberto
