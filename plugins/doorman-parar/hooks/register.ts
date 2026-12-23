// Esc no Doorman: enquanto a sessão trabalha (do turn.start ao turn.complete do loop principal), pergunta ao Doorman
// local, uma vez por segundo, se você apertou Esc na página deste agente (POST 127.0.0.1:<porta>/api/mod/parar
// {session}). Se sim, $.turn.abort encerra o turno e para as ferramentas em andamento, como o Esc do terminal.
// Fora de um turno não pergunta nada. Doorman fora do ar = silêncio. A rede é só 127.0.0.1.
import type { EngineInterface, Register } from 'claude-code'

export const POLL_MS = 1_000
const FETCH_TIMEOUT_MS = 1_500

let turno: string | undefined
let timer: { cancel: () => void } | undefined
let perguntando = false
let porta: number | undefined

export function portaDe(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isInteger(n) && n > 0 && n < 65_536 ? n : 4747
}

async function rodada($: EngineInterface): Promise<void> {
  if (perguntando || !turno) return
  perguntando = true
  try {
    porta ??= portaDe((await $.env.get('DOORMAN_PORT')) ?? (await $.env.get('HABBLAUD_PORT')))
    const session = await $.session.id()
    let espera: { cancel: () => void } | undefined
    const prazo = new Promise<undefined>((ok) => { espera = $.clock.after(FETCH_TIMEOUT_MS, () => ok(undefined)) })
    const res = await Promise.race([
      $.http.fetch(`http://127.0.0.1:${porta}/api/mod/parar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' }, // sem ele o Doorman recusa o POST (415)
        body: JSON.stringify({ session }),
      }),
      prazo,
    ])
    espera?.cancel()
    if (!res?.ok || !turno) return
    const resp = JSON.parse(res.text) as { parar?: boolean }
    if (resp.parar) {
      const t = turno
      turno = undefined
      timer?.cancel()
      timer = undefined
      await $.turn.abort({ turnId: t })
    }
  } catch {
    // Doorman fora do ar, resposta estranha ou o turno já acabou: a próxima rodada tenta de novo
  } finally {
    perguntando = false
  }
}

export const register: Register = (on) => {
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turno = e.turnId
      timer?.cancel()
      timer = $.clock.every(POLL_MS, () => { void rodada($) })
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.turnId === turno) {
      turno = undefined
      timer?.cancel()
      timer = undefined
    }
    return next(e)
  })
}
