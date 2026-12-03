import test from 'node:test'
import assert from 'node:assert/strict'
import { collectWorkspaceReport, WorkspaceNotFoundError } from '../src/host/report.js'
import { createWorkspaceHandler, isSameOrigin } from '../src/host/route.js'

const usage = (uncachedInputTokens, outputTokens, cacheReadTokens) => ({
  totals: { uncachedInputTokens, outputTokens, cacheReadTokens, cacheWriteTokens: 0 },
})
const stats = (turns, steps) => ({ turns, steps, llmMs: 100, toolMs: 50 })

const snapshot = (id, extra = {}) => ({
  header: { id, createdAt: 1, ...extra },
  revision: `rev-${id}`,
  eventCount: 1,
  sizeBytes: 10,
})

/** A Host context double backed by plain maps. */
function makeCtx({ workspace, snapshots, archived = [], values = new Map(), live = new Set() }) {
  return {
    workspaceRegistry: {
      get: id => (workspace !== undefined && workspace.id === id ? workspace : undefined),
      archivedSessionIds: archived,
    },
    sessions: { get: id => (live.has(id) ? { id } : undefined) },
    sessionPersistence: { list: async () => snapshots },
    sessionProjections: { snapshot: session => ({ values: values.get(session.id) ?? {} }) },
    sessionProjectionCache: {
      cachedSnapshot: header => (values.has(header.id) ? { values: values.get(header.id) } : undefined),
    },
    logger: { warn() {} },
  }
}

const stubIndex = (counts = new Map()) => ({
  ensured: [],
  async ensure(snapshots) { this.ensured.push(...snapshots.map(s => s.header.id)) },
  lookup(id) { return counts.has(id) ? { toolCalls: counts.get(id), firstAt: 10, lastAt: 20 } : null },
})

test('collectWorkspaceReport attributes subagent sessions to their workspace session', async () => {
  const workspace = { id: 'w', title: 'ws', path: '/tmp/ws', sessionIds: ['main'] }
  const snapshots = [
    snapshot('main'),
    snapshot('child', { origin: 'subagent', parentSession: 'main' }),
    snapshot('grandchild', { origin: 'subagent', parentSession: 'child' }),
  ]
  const values = new Map([
    ['main', { tokenUsage: usage(100, 0, 0), sessionStats: stats(1, 2), title: 'Main' }],
    ['child', { tokenUsage: usage(10, 0, 0), sessionStats: stats(1, 1), title: 'explorer' }],
    ['grandchild', { tokenUsage: usage(5, 0, 0), sessionStats: stats(1, 1), title: 'reviewer' }],
  ])
  const index = stubIndex(new Map([['main', 3], ['child', 1], ['grandchild', 2]]))
  const report = await collectWorkspaceReport(makeCtx({ workspace, snapshots, values }), index, {
    workspaceId: 'w', generatedAt: 42,
  })
  assert.equal(report.main.sessions, 1)
  assert.equal(report.subagents.sessions, 2)
  assert.equal(report.total.tokens.totalTokens, 115)
  assert.equal(report.conversations[0].toolCalls, 3)
  assert.deepEqual(report.subagentConversations.map(row => row.parentSessionId), ['main', 'main'])
  assert.equal(report.pending, false)
})

test('a subagent whose parent chain leaves the workspace is not counted', async () => {
  const workspace = { id: 'w', title: 'ws', path: '/tmp/ws', sessionIds: ['main'] }
  const snapshots = [
    snapshot('main'),
    snapshot('foreign', { origin: 'subagent', parentSession: 'elsewhere' }),
  ]
  const values = new Map([['main', { tokenUsage: usage(1, 0, 0), sessionStats: stats(1, 1) }]])
  const report = await collectWorkspaceReport(makeCtx({ workspace, snapshots, values }), stubIndex(), { workspaceId: 'w' })
  assert.equal(report.subagentConversations.length, 0)
})

test('archived sessions are excluded unless requested', async () => {
  const workspace = { id: 'w', title: 'ws', path: '/tmp/ws', sessionIds: ['a', 'b'] }
  const snapshots = [snapshot('a'), snapshot('b')]
  const values = new Map([
    ['a', { tokenUsage: usage(10, 0, 0), sessionStats: stats(1, 1) }],
    ['b', { tokenUsage: usage(20, 0, 0), sessionStats: stats(1, 1) }],
  ])
  const ctx = makeCtx({ workspace, snapshots, values, archived: ['b'] })
  const hidden = await collectWorkspaceReport(ctx, stubIndex(), { workspaceId: 'w' })
  assert.equal(hidden.main.sessions, 1)
  assert.equal(hidden.total.tokens.totalTokens, 10)
  const shown = await collectWorkspaceReport(ctx, stubIndex(), { workspaceId: 'w', includeArchived: true })
  assert.equal(shown.main.sessions, 2)
  assert.equal(shown.total.tokens.totalTokens, 30)
  assert.equal(shown.includeArchived, true)
})

test('a session without projections becomes an inactive row plus a warning', async () => {
  const workspace = { id: 'w', title: 'ws', path: '/tmp/ws', sessionIds: ['broken'] }
  const report = await collectWorkspaceReport(
    makeCtx({ workspace, snapshots: [snapshot('broken')] }), stubIndex(), { workspaceId: 'w' },
  )
  assert.equal(report.main.sessions, 0)
  assert.equal(report.conversations[0].active, false)
  assert.ok(report.warnings.some(text => text.includes('projection missing')))
})

test('an attached session without a stored log is still reported', async () => {
  const workspace = { id: 'w', title: 'ws', path: '/tmp/ws', sessionIds: ['live'] }
  const values = new Map([['live', { tokenUsage: usage(2, 0, 0), sessionStats: stats(1, 1), title: 'Live' }]])
  const report = await collectWorkspaceReport(
    makeCtx({ workspace, snapshots: [], values, live: new Set(['live']) }), stubIndex(), { workspaceId: 'w' },
  )
  assert.equal(report.main.sessions, 1)
  assert.equal(report.conversations[0].title, 'Live')
  assert.equal(report.conversations[0].toolCalls, 0)
})

test('an unknown workspace raises WorkspaceNotFoundError', async () => {
  await assert.rejects(
    collectWorkspaceReport(makeCtx({ workspace: undefined, snapshots: [] }), stubIndex(), { workspaceId: 'nope' }),
    WorkspaceNotFoundError,
  )
})

test('isSameOrigin allows loopback tools and refuses cross-site browsers', () => {
  const request = (headers) => new Request('http://127.0.0.1:3080/token-atlas/api/workspace', { headers })
  assert.equal(isSameOrigin(request({})), true)
  assert.equal(isSameOrigin(request({ 'sec-fetch-site': 'same-origin' })), true)
  assert.equal(isSameOrigin(request({ 'sec-fetch-site': 'none' })), true)
  assert.equal(isSameOrigin(request({ 'sec-fetch-site': 'cross-site' })), false)
  assert.equal(isSameOrigin(request({ origin: 'http://evil.example' })), false)
  assert.equal(isSameOrigin(request({ origin: 'http://127.0.0.1:3080' })), true)
})

test('the route answers every branch with JSON', async () => {
  const workspace = { id: 'w', title: 'ws', path: '/tmp/ws', sessionIds: ['a'] }
  const values = new Map([['a', { tokenUsage: usage(1, 0, 0), sessionStats: stats(1, 1) }]])
  const ctx = makeCtx({ workspace, snapshots: [snapshot('a')], values })
  const handler = createWorkspaceHandler({ ctx, index: stubIndex(), scanBudgetMs: 0 })

  assert.equal((await handler(new Request('http://127.0.0.1:3080/token-atlas/api/workspace', { method: 'POST' }))).status, 405)
  assert.equal((await handler(new Request('http://127.0.0.1:3080/token-atlas/api/workspace', {
    headers: { 'sec-fetch-site': 'cross-site' },
  }))).status, 403)
  assert.equal((await handler(new Request('http://127.0.0.1:3080/token-atlas/api/workspace'))).status, 400)
  assert.equal((await handler(new Request('http://127.0.0.1:3080/token-atlas/api/workspace?workspaceId=missing'))).status, 404)

  const ok = await handler(new Request('http://127.0.0.1:3080/token-atlas/api/workspace?workspaceId=w'))
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.equal(ok.headers.get('cache-control'), 'no-store')
  const body = await ok.json()
  assert.equal(body.workspace.id, 'w')
  assert.equal(body.main.tokens.totalTokens, 1)
})
