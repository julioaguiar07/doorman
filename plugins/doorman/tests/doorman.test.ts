import { expect, mock, test, type TestBody } from 'claude-code/testing'
import { accountOf, usageRecord } from '../hooks/register'

type On = Parameters<TestBody>[1]

function world(on: On, answer: (url: string) => unknown) {
  const clock = mock.clock(on)
  const calls: string[] = []
  const stops: string[] = []
  const typed: string[] = []
  const written: string[] = []
  on('session.id', () => ({ value: 's1' }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.usage', () => ({ value: { rateLimits: [] } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/ana' : undefined }))
  on('http.fetch', (_, e) => {
    calls.push(`${e.url.replace('http://127.0.0.1:4747', '')} ${e.init?.body}`)
    return { value: { ok: true, status: 200, headers: {}, text: JSON.stringify(answer(e.url)) } }
  })
  on('prompt.submit', (_, e) => { typed.push(e.text); return { text: e.text } })
  on('fs.write', (_, e) => { written.push(`${e.path} ${e.content}`); return { value: undefined } })
  on('turn.abort', (_, e) => { stops.push(e.turnId); return { value: undefined } })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('session.start', (_, e) => e)
  return { clock, calls, stops, typed, written }
}

test('message typed in Doorman reaches the session and is acknowledged', async ($, on) => {
  let sent = false
  const w = world(on, (url) => url.endsWith('/inbox') ? { messages: sent ? [] : ((sent = true), [{ id: 'm1', text: 'run the tests' }]) } : { ok: true })
  await $.session.start({ source: 'startup', cwd: '/p' } as never)
  await w.clock.advance(2_000)
  expect(w.typed).toEqual(['run the tests'])
  expect(w.calls).toContain('/api/mod/inbox/ack {"session":"s1","results":[{"id":"m1","ok":true}]}')
})

test('Esc in Doorman stops the main turn only, and polling ends with the turn', async ($, on) => {
  const w = world(on, (url) => url.endsWith('/parar') ? { parar: true } : { messages: [] })
  await $.turn.start({ text: '', turnId: 'sub', agentId: 'a1' })
  await w.clock.advance(1_000)
  expect(w.stops).toEqual([])
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await w.clock.advance(1_000)
  expect(w.stops).toEqual(['t1'])
  const n = w.calls.length
  await w.clock.advance(3_000)
  expect(w.calls.length).toBe(n)
})

test('plan usage file name and shape', () => {
  expect(accountOf(undefined, 'C:\\Users\\ana')).toEqual({ dir: 'C:/Users/ana/.claude', id: '.claude' })
  expect(accountOf('~/.claude-work, /x', '/h')?.id).toBe('.claude-work')
  expect(usageRecord([], 1)).toBe(undefined)
  expect(usageRecord([{ kind: 'five_hour', percentUsed: 42.5, resetsAt: '2026-12-30T12:00:00Z' } as never], 7))
    .toEqual({ fetchedAt: 7, five_hour: { utilization: 42.5, resets_at: 1798632000 }, seven_day: undefined })
})
