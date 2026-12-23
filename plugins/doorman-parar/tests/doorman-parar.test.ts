import { expect, mock, test } from 'claude-code/testing'

function mundo(on: Parameters<Parameters<typeof test>[1]>[1], parar: boolean) {
  const clock = mock.clock(on)
  const perguntas: string[] = []
  const paradas: string[] = []
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: undefined }))
  on('http.fetch', (_, e) => { perguntas.push(`${e.url} ${e.init?.body}`); return { value: { ok: true, status: 200, headers: {}, text: JSON.stringify({ parar }) } } })
  on('turn.abort', (_, e) => { paradas.push(e.turnId); return { value: undefined } })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  return { clock, perguntas, paradas }
}

test('Esc na página: para o turno do loop principal', async ($, on) => {
  const w = mundo(on, true)
  await $.turn.start({ text: 'oi', turnId: 't1' })
  await w.clock.advance(1_000)
  expect(w.perguntas).toEqual(['http://127.0.0.1:4747/api/mod/parar {"session":"s1"}'])
  expect(w.paradas).toEqual(['t1'])
  await w.clock.advance(3_000)
  expect(w.perguntas.length).toBe(1) // parou de perguntar
})

test('sem Esc, pergunta só enquanto o turno roda; subagente não liga nada', async ($, on) => {
  const w = mundo(on, false)
  await $.turn.start({ text: '', turnId: 'sub', agentId: 'a1' })
  await w.clock.advance(2_000)
  expect(w.perguntas.length).toBe(0)
  await $.turn.start({ text: 'oi', turnId: 't2' })
  await w.clock.advance(2_000)
  expect(w.perguntas.length).toBe(2)
  await $.turn.complete({ turnId: 't2', reason: 'answer', answer: '', durationMs: 1, isAborted: false })
  await w.clock.advance(3_000)
  expect(w.perguntas.length).toBe(2)
  expect(w.paradas).toEqual([])
})
