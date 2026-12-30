// Plugin do Doorman: liga cada sessão do Claude Code ao Doorman local (127.0.0.1, porta DOORMAN_PORT, padrão 4747).
//
// 1. Mensagens: a cada 2 s pergunta se você digitou algo para esta sessão (POST /api/mod/inbox) e entrega com
//    $.prompt.submit, como se tivesse sido digitado no terminal; confirma em /api/mod/inbox/ack.
//    Doorman fora do ar: pergunta a cada 30 s até ele voltar.
// 2. Esc: enquanto um turno do loop principal roda, pergunta uma vez por segundo se você apertou Esc na página
//    deste agente (POST /api/mod/parar) e, se sim, encerra o turno com $.turn.abort.
// 3. Uso do plano: grava os limites de 5 h e da semana em ~/.doorman/usage/<conta>.json (ou DOORMAN_USAGE_DIR)
//    no início da sessão e a cada session.measure; o servidor mostra na lateral.
// As permissões ficam no hook de comando hooks/permission-hook.mjs.
//
// Nenhum hook lança: falha = silêncio, e a sessão segue como se o Doorman não existisse.
import type { EngineInterface, HttpResponse, Register, SessionRateLimit } from 'claude-code'

export const POLL_MS = 2_000
export const OFFLINE_POLL_MS = 30_000
export const STOP_POLL_MS = 1_000
const FETCH_TIMEOUT_MS = 1_500
const SUBMIT_WAIT_MS = 2_000

export function portOf(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isInteger(n) && n > 0 && n < 65_536 ? n : 4747
}

/** Conta = nome da pasta de config (".claude", ".claude-conta2"), o mesmo nome que o servidor procura. */
export function accountOf(configDir: string | undefined, home: string | undefined): { dir: string; id: string } | undefined {
  const first = (configDir ?? '').split(',')[0]?.trim()
  const dir = (first || (home ? `${home}/.claude` : '')).replace(/\\/g, '/').replace(/\/+$/, '')
  const id = dir.split('/').pop()
  return dir && id ? { dir, id } : undefined
}

/** Os limites do plano no formato que o servidor lê; undefined sem nenhum limite (fora de assinatura). */
export function usageRecord(limits: readonly SessionRateLimit[], now: number) {
  const win = (kind: string) => {
    const r = limits.find((x) => x.kind === kind)
    if (!r || typeof r.percentUsed !== 'number' || !Number.isFinite(r.percentUsed)) return undefined
    const ms = typeof r.resetsAt === 'string' ? Date.parse(r.resetsAt) : Number.NaN
    return { utilization: Math.min(100, Math.max(0, r.percentUsed)), ...(Number.isFinite(ms) ? { resets_at: Math.round(ms / 1_000) } : {}) }
  }
  const five_hour = win('five_hour'), seven_day = win('seven_day')
  return five_hour || seven_day ? { fetchedAt: now, five_hour, seven_day } : undefined
}

let port: number | undefined
let usageFile: string | null | undefined
let lastUsage = ''
let inboxTimer: { cancel: () => void } | undefined
let inboxMs = 0
let polling = false
let turn: string | undefined
let stopTimer: { cancel: () => void } | undefined
let asking = false

async function getPort($: EngineInterface): Promise<number> {
  port ??= portOf((await $.env.get('DOORMAN_PORT')) ?? (await $.env.get('HABBLAUD_PORT')))
  return port
}

async function within<T>($: EngineInterface, p: Promise<T>, ms: number): Promise<T | undefined> {
  let t: { cancel: () => void } | undefined
  const late = new Promise<undefined>((ok) => { t = $.clock.after(ms, () => ok(undefined)) })
  try { return await Promise.race([p, late]) } finally { t?.cancel() }
}

async function post($: EngineInterface, path: string, body: unknown): Promise<HttpResponse | undefined> {
  try {
    return await within($, $.http.fetch(`http://127.0.0.1:${await getPort($)}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' }, // sem ele o Doorman recusa o POST (415)
      body: JSON.stringify(body),
    }), FETCH_TIMEOUT_MS)
  } catch { return undefined }
}

// --- 1. mensagens ---
function schedule($: EngineInterface, ms: number): void {
  if (inboxTimer && inboxMs === ms) return
  inboxTimer?.cancel()
  inboxMs = ms
  inboxTimer = $.clock.every(ms, () => { void inbox($) })
}

async function inbox($: EngineInterface): Promise<void> {
  if (polling) return
  polling = true
  try {
    if (!(await $.session.surfaces()).length) return // claude -p / SDK: não há onde digitar
    const session = await $.session.id()
    const res = await post($, '/api/mod/inbox', { session })
    let msgs: { id: string; text: string }[] | undefined
    try { msgs = res?.ok ? (JSON.parse(res.text) as { messages?: { id: string; text: string }[] }).messages : undefined } catch { msgs = undefined }
    if (!Array.isArray(msgs)) { schedule($, OFFLINE_POLL_MS); return }
    schedule($, POLL_MS)
    if (!msgs.length) return
    const results: { id: string; ok: boolean; error?: string }[] = []
    let busy = false // a sessão está ocupada: as seguintes entram na fila atrás, sem esperar
    for (const m of msgs) {
      if (typeof m?.id !== 'string') continue
      if (typeof m.text !== 'string' || !m.text.trim()) { results.push({ id: m.id, ok: false, error: 'empty message' }); continue }
      const sent = $.prompt.submit({ text: m.text, asUser: true }).then(
        (r) => (typeof r?.drop === 'string' ? { ok: false, error: r.drop.slice(0, 500) } : { ok: true }),
        (err: unknown) => ({ ok: false, error: String((err as Error)?.message ?? err).slice(0, 500) }),
      )
      const out = busy ? undefined : await within($, sent, SUBMIT_WAIT_MS)
      if (!out) busy = true
      results.push({ id: m.id, ...(out ?? { ok: true }) })
    }
    await post($, '/api/mod/inbox/ack', { session, results })
  } catch {
    // tenta de novo na próxima rodada
  } finally { polling = false }
}

// --- 2. Esc ---
async function askStop($: EngineInterface): Promise<void> {
  if (asking || !turn) return
  asking = true
  try {
    const res = await post($, '/api/mod/parar', { session: await $.session.id() })
    if (!res?.ok || !turn) return
    if ((JSON.parse(res.text) as { parar?: boolean }).parar) {
      const t = turn
      turn = undefined
      stopTimer?.cancel()
      stopTimer = undefined
      await $.turn.abort({ turnId: t })
    }
  } catch {
    // Doorman fora do ar ou o turno já acabou
  } finally { asking = false }
}

// --- 3. uso do plano ---
async function writeUsage($: EngineInterface, limits: readonly SessionRateLimit[]): Promise<void> {
  if (!limits.length) return
  if (usageFile === undefined) {
    const home = (await $.env.get('HOME'))?.trim() || (await $.env.get('USERPROFILE'))?.trim() || undefined
    const acc = accountOf(await $.env.get('CLAUDE_CONFIG_DIR'), home)
    const dir = ((await $.env.get('DOORMAN_USAGE_DIR'))?.trim() || (home ? `${home}/.doorman/usage` : '')).replace(/\\/g, '/')
    usageFile = acc && dir ? `${dir}/${acc.id}.json` : null
  }
  if (!usageFile) return
  const rec = usageRecord(limits, await $.clock.now())
  if (!rec) return
  const key = JSON.stringify([rec.five_hour, rec.seven_day])
  if (key === lastUsage) return
  await $.fs.write(usageFile, `${JSON.stringify(rec)}\n`)
  lastUsage = key
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    try { schedule($, POLL_MS) } catch { /* sem mensagens, o resto segue */ }
    try { await writeUsage($, (await $.session.usage()).rateLimits) } catch { /* silêncio */ }
    return next(e)
  })
  on('session.measure', async ($, e, next) => {
    try { await writeUsage($, e.rateLimits) } catch { /* silêncio */ }
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turn = e.turnId
      stopTimer?.cancel()
      stopTimer = $.clock.every(STOP_POLL_MS, () => { void askStop($) })
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.turnId === turn) {
      turn = undefined
      stopTimer?.cancel()
      stopTimer = undefined
    }
    return next(e)
  })
}
