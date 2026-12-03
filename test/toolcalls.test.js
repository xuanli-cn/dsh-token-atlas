import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foldToolCalls, resolveCacheFile, TOOL_CALL_EVENT, ToolCallIndex } from '../src/host/toolcalls.js'

const event = (type, seq, time) => ({ type, seq, time })

/** A persistence double serving complete logs in pages. */
function fakePersistence(logs) {
  const opens = []
  return {
    opens,
    async open(id) {
      opens.push(id)
      const events = logs.get(id) ?? []
      return {
        async read(offset, length) {
          return { eventState: 'owned', events: events.slice(offset, offset + length) }
        },
        async close() {},
      }
    },
  }
}

const snapshot = (id, events, { revision = 'r1', sizeBytes = 100 } = {}) => ({
  header: { id },
  revision,
  eventCount: events.length,
  sizeBytes,
})

test('foldToolCalls counts tool/call events and tracks the event time range', () => {
  const state = foldToolCalls({ toolCalls: 0, firstAt: null, lastAt: null }, [
    event('turn/start', 0, 10),
    event(TOOL_CALL_EVENT, 1, 12),
    event('tool/result', 2, 13),
    event(TOOL_CALL_EVENT, 3, 20),
    { type: TOOL_CALL_EVENT, seq: 4 },
  ])
  assert.deepEqual(state, { toolCalls: 3, firstAt: 10, lastAt: 20 })
})

test('resolveCacheFile follows DSH_HOME and falls back to the home directory', () => {
  assert.equal(resolveCacheFile({ DSH_HOME: '/data/dsh' }), join('/data/dsh', 'token-atlas', 'toolcalls.json'))
  assert.match(resolveCacheFile({}), /\.dsh[/\\]token-atlas[/\\]toolcalls\.json$/)
})

test('ToolCallIndex pages a log, counts calls and remembers the revision', async () => {
  const events = Array.from({ length: 1200 }, (_, index) => event(
    index % 7 === 0 ? TOOL_CALL_EVENT : 'step/end', index, 1000 + index,
  ))
  const persistence = fakePersistence(new Map([['a', events]]))
  const directory = await mkdtemp(join(tmpdir(), 'tka-'))
  try {
    const index = new ToolCallIndex({ ctx: { sessionPersistence: persistence }, cacheFile: join(directory, 'c.json') })
    await index.load()
    const snap = snapshot('a', events, { revision: 'r9' })
    assert.equal(index.lookup('a', snap), null)
    await index.ensure([snap], 2000)
    const facts = index.lookup('a', snap)
    assert.equal(facts.toolCalls, Math.ceil(1200 / 7))
    assert.equal(facts.firstAt, 1000)
    assert.equal(facts.lastAt, 2199)
    assert.equal(persistence.opens.length, 1)
    // A second ensure under the same revision must not reopen the log.
    await index.ensure([snap], 2000)
    assert.equal(persistence.opens.length, 1)
    await index.flush()
    const written = JSON.parse(await readFile(join(directory, 'c.json'), 'utf8'))
    assert.equal(written.sessions.a.toolCalls, Math.ceil(1200 / 7))
    await index.dispose()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a new revision forces a rescan even when the watermark still matches', async () => {
  const logs = new Map([['a', [event(TOOL_CALL_EVENT, 0, 5)]]])
  const persistence = fakePersistence(logs)
  const directory = await mkdtemp(join(tmpdir(), 'tka-'))
  try {
    const index = new ToolCallIndex({ ctx: { sessionPersistence: persistence }, cacheFile: join(directory, 'c.json') })
    await index.load()
    const first = snapshot('a', logs.get('a'), { revision: 'r1' })
    await index.ensure([first], 2000)
    assert.equal(index.lookup('a', first).toolCalls, 1)
    logs.set('a', [event(TOOL_CALL_EVENT, 0, 5), event(TOOL_CALL_EVENT, 1, 6)])
    const second = snapshot('a', logs.get('a'), { revision: 'r2', sizeBytes: 100 })
    await index.ensure([second], 2000)
    assert.equal(index.lookup('a', second).toolCalls, 2)
    assert.equal(persistence.opens.length, 2)
    await index.dispose()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('the durable watermark lets a fresh process adopt counts without reopening logs', async () => {
  const events = [event(TOOL_CALL_EVENT, 0, 5), event(TOOL_CALL_EVENT, 1, 6)]
  const logs = new Map([['a', events]])
  const persistence = fakePersistence(logs)
  const directory = await mkdtemp(join(tmpdir(), 'tka-'))
  const cacheFile = join(directory, 'c.json')
  try {
    const first = new ToolCallIndex({ ctx: { sessionPersistence: persistence }, cacheFile })
    await first.load()
    await first.ensure([snapshot('a', events)], 2000)
    await first.flush()
    await first.dispose()

    const second = new ToolCallIndex({ ctx: { sessionPersistence: persistence }, cacheFile })
    await second.load()
    const reused = second.lookup('a', snapshot('a', events, { revision: 'fresh-process' }))
    assert.equal(reused.toolCalls, 2)
    assert.equal(persistence.opens.length, 1)
    await second.dispose()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a changed watermark invalidates the durable record', async () => {
  const events = [event(TOOL_CALL_EVENT, 0, 5)]
  const persistence = fakePersistence(new Map([['a', events]]))
  const directory = await mkdtemp(join(tmpdir(), 'tka-'))
  const cacheFile = join(directory, 'c.json')
  try {
    const first = new ToolCallIndex({ ctx: { sessionPersistence: persistence }, cacheFile })
    await first.load()
    await first.ensure([snapshot('a', events)], 2000)
    await first.flush()
    await first.dispose()

    const second = new ToolCallIndex({ ctx: { sessionPersistence: persistence }, cacheFile })
    await second.load()
    const grown = events.concat(event(TOOL_CALL_EVENT, 1, 9))
    assert.equal(second.lookup('a', snapshot('a', grown, { revision: 'other' })), null)
    await second.dispose()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a failing scan is reported and does not reject ensure', async () => {
  let attempts = 0
  const failing = {
    async open() {
      attempts += 1
      throw new Error('broken log')
    },
  }
  const directory = await mkdtemp(join(tmpdir(), 'tka-'))
  try {
    const warnings = []
    const index = new ToolCallIndex({
      ctx: { sessionPersistence: failing },
      cacheFile: join(directory, 'c.json'),
      logger: { warn: message => warnings.push(message) },
    })
    await index.load()
    await index.ensure([snapshot('a', [event(TOOL_CALL_EVENT, 0, 1)])], 2000)
    assert.equal(index.lookup('a', snapshot('a', [event(TOOL_CALL_EVENT, 0, 1)])), null)
    assert.equal(attempts, 1)
    // The failure cooldown suppresses an immediate retry.
    await index.ensure([snapshot('a', [event(TOOL_CALL_EVENT, 0, 1)])], 2000)
    assert.equal(attempts, 1)
    assert.ok(warnings.some(message => message.includes('scan failed')))
    await index.dispose()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
