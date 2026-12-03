import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReport, buildRow, combineTallies, finalize, normalizeStats, normalizeTokens, summarize, withShares,
} from '../src/host/aggregate.js'

const usage = (uncachedInputTokens, outputTokens, cacheReadTokens, cacheWriteTokens = 0) => ({
  totals: { uncachedInputTokens, outputTokens, cacheReadTokens, cacheWriteTokens },
})

const stats = (turns, steps, llmMs = 0, toolMs = 0) => ({ turns, steps, llmMs, toolMs })

test('normalizeTokens drops garbage and sums the four buckets', () => {
  assert.deepEqual(normalizeTokens(undefined), {
    uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0,
  })
  assert.deepEqual(normalizeTokens({ uncachedInputTokens: -4, outputTokens: 2.9, cacheReadTokens: Number.NaN }), {
    uncachedInputTokens: 0, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 2,
  })
  assert.equal(normalizeTokens(usage(10, 5, 100, 1).totals).totalTokens, 116)
})

test('normalizeStats reads only the counts the dialog uses', () => {
  assert.deepEqual(normalizeStats(null), { turns: 0, steps: 0, llmMs: 0, toolMs: 0 })
  assert.deepEqual(normalizeStats({ turns: 3, steps: 9, llmMs: 1200, toolMs: 400, ttftMs: 99 }), {
    turns: 3, steps: 9, llmMs: 1200, toolMs: 400,
  })
})

test('buildRow marks a session active only when it carries usage', () => {
  const blank = buildRow({ sessionId: 's0', title: '', isSubagent: false, parentSessionId: null })
  assert.equal(blank.active, false)
  assert.equal(blank.title, null)
  assert.equal(blank.toolCalls, null)

  const used = buildRow({
    sessionId: 's1', title: 'A chat', isSubagent: false, parentSessionId: null,
    usage: usage(100, 20, 300), stats: stats(2, 4, 500, 100), toolCalls: 7, firstAt: 10, lastAt: 90,
  })
  assert.equal(used.active, true)
  assert.deepEqual(used.tokens, {
    uncachedInputTokens: 100, outputTokens: 20, cacheReadTokens: 300, cacheWriteTokens: 0, totalTokens: 420,
  })
  assert.equal(used.turns, 2)
  assert.equal(used.steps, 4)
  assert.equal(used.toolCalls, 7)
  assert.equal(used.updatedAt, 90)
  assert.equal(used.share, undefined)
})

test('buildRow accepts the flat wire shape emitted for tokenUsage', () => {
  const row = buildRow({ sessionId: 's', usage: { uncachedInputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 } })
  assert.equal(row.tokens.totalTokens, 10)
})

test('a tool-call-only session still counts as active', () => {
  const row = buildRow({ sessionId: 's', toolCalls: 1 })
  assert.equal(row.active, true)
  assert.equal(row.tokens.totalTokens, 0)
})

test('summarize skips blank rows and reports pending tool counts', () => {
  const rows = [
    buildRow({ sessionId: 'a', usage: usage(100, 0, 0), stats: stats(1, 2), toolCalls: 3, firstAt: 10, lastAt: 30 }),
    buildRow({ sessionId: 'b', usage: usage(0, 50, 0), stats: stats(1, 1), toolCalls: null, firstAt: 20, lastAt: 40 }),
    buildRow({ sessionId: 'blank' }),
  ]
  const tally = summarize(rows)
  assert.equal(tally.sessions, 2)
  assert.equal(tally.turns, 2)
  assert.equal(tally.steps, 3)
  assert.equal(tally.toolCalls, 3)
  assert.equal(tally.pendingToolCalls, 1)
  assert.equal(tally.tokens.totalTokens, 150)
  assert.equal(tally.firstActivityAt, 10)
  assert.equal(tally.lastActivityAt, 40)
})

test('finalize derives hit rate and averages, and nulls empty denominators', () => {
  const done = finalize(summarize([
    buildRow({ sessionId: 'a', usage: usage(100, 100, 800), stats: stats(2, 4), toolCalls: 0 }),
  ]))
  assert.equal(done.cacheHitRate, 800 / 900)
  assert.equal(done.avgTokensPerSession, 1000)
  assert.equal(done.avgTokensPerTurn, 500)
  assert.equal(done.avgTokensPerStep, 250)
  assert.equal(done.pending, false)

  const empty = finalize(summarize([]))
  assert.equal(empty.cacheHitRate, null)
  assert.equal(empty.avgTokensPerSession, null)
  assert.equal(empty.avgTokensPerTurn, null)
  assert.equal(empty.avgTokensPerStep, null)
})

test('combineTallies adds both sides without mutating either', () => {
  const left = summarize([buildRow({ sessionId: 'a', usage: usage(1, 0, 0), stats: stats(1, 1), toolCalls: 1, firstAt: 5, lastAt: 9 })])
  const right = summarize([buildRow({ sessionId: 'b', usage: usage(2, 0, 0), stats: stats(1, 2), toolCalls: 2, firstAt: 3, lastAt: 20 })])
  const combined = combineTallies(left, right)
  assert.equal(combined.sessions, 2)
  assert.equal(combined.steps, 3)
  assert.equal(combined.toolCalls, 3)
  assert.equal(combined.tokens.totalTokens, 3)
  assert.equal(combined.firstActivityAt, 3)
  assert.equal(combined.lastActivityAt, 20)
  assert.equal(left.sessions, 1)
  assert.equal(right.steps, 2)
})

test('withShares divides by the category total and tolerates a zero total', () => {
  const rows = [buildRow({ sessionId: 'a', usage: usage(30, 0, 0) }), buildRow({ sessionId: 'b', usage: usage(10, 0, 0) })]
  assert.deepEqual(withShares(rows, 40).map(row => row.share), [0.75, 0.25])
  assert.deepEqual(withShares(rows, 0).map(row => row.share), [0, 0])
})

test('buildReport keeps main, subagent and total categories separate', () => {
  const mainRows = [buildRow({
    sessionId: 'main', title: 'Main chat', usage: usage(100, 100, 800), stats: stats(2, 4), toolCalls: 5,
    firstAt: 10, lastAt: 20,
  })]
  const subagentRows = [buildRow({
    sessionId: 'sub', title: 'explorer', isSubagent: true, parentSessionId: 'main',
    usage: usage(50, 0, 0), stats: stats(1, 1), toolCalls: 2, firstAt: 15, lastAt: 30,
  })]
  const report = buildReport({
    workspace: { id: 'w', title: 'ws', path: '/tmp/ws' },
    mainRows, subagentRows, warnings: ['one session skipped'], includeArchived: false, generatedAt: 123,
  })
  assert.equal(report.generatedAt, 123)
  assert.equal(report.main.sessions, 1)
  assert.equal(report.subagents.sessions, 1)
  assert.equal(report.total.sessions, 2)
  assert.equal(report.total.tokens.totalTokens, 1050)
  assert.equal(report.conversations[0].share, 1)
  assert.equal(report.subagentConversations[0].share, 1)
  assert.deepEqual(report.warnings, ['one session skipped'])
  assert.equal(report.includeArchived, false)
})

test('buildReport surfaces pending call counts from either category', () => {
  const report = buildReport({
    workspace: { id: 'w', title: 'ws', path: '/tmp/ws' },
    mainRows: [buildRow({ sessionId: 'a', usage: usage(1, 0, 0), toolCalls: null })],
    subagentRows: [],
  })
  assert.equal(report.pending, true)
  assert.equal(report.main.toolCalls, 0)
  assert.equal(report.main.pendingToolCalls, 1)
})
