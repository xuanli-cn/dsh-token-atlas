/**
 * Pure aggregation for the workspace token atlas.
 *
 * The Host gathers projection values and tool-call counts per session; this
 * module turns them into rows, per-category tallies and the final report the
 * browser dialog renders. No I/O, no Cordis context: everything here is a
 * plain function, so every accounting rule stays testable without a running
 * Harness.
 */

/** Four provider token buckets, in the order the dialog renders them. */
export const TOKEN_BUCKETS = Object.freeze([
  'uncachedInputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
])

/** Human-readable bucket labels shared by tests and documentation. */
export const BUCKET_LABELS = Object.freeze({
  uncachedInputTokens: 'uncached input',
  outputTokens: 'output',
  cacheReadTokens: 'cache read',
  cacheWriteTokens: 'cache write',
})

const TOKEN = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)

const COUNT = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)

/**
 * Normalize one provider `tokenUsage.totals` value.
 * @param {unknown} totals - the projection's `totals` object, or anything else.
 * @returns {{uncachedInputTokens:number, outputTokens:number, cacheReadTokens:number, cacheWriteTokens:number, totalTokens:number}} buckets and their sum.
 */
export function normalizeTokens(totals) {
  const source = totals !== null && typeof totals === 'object' ? totals : {}
  const buckets = {
    uncachedInputTokens: TOKEN(source.uncachedInputTokens),
    outputTokens: TOKEN(source.outputTokens),
    cacheReadTokens: TOKEN(source.cacheReadTokens),
    cacheWriteTokens: TOKEN(source.cacheWriteTokens),
  }
  return { ...buckets, totalTokens: TOKEN(
    buckets.uncachedInputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens,
  ) }
}

/**
 * Normalize one `sessionStats` value.
 * @param {unknown} stats - the projection value, or anything else.
 * @returns {{turns:number, steps:number, llmMs:number, toolMs:number}} whole-log counts and wall times.
 */
export function normalizeStats(stats) {
  const source = stats !== null && typeof stats === 'object' ? stats : {}
  return {
    turns: COUNT(source.turns),
    steps: COUNT(source.steps),
    llmMs: COUNT(source.llmMs),
    toolMs: COUNT(source.toolMs),
  }
}

/**
 * One report row from the Host's per-session inputs.
 * @param {object} input - row inputs.
 * @param {string} input.sessionId - Session id.
 * @param {string|null} input.title - projected title.
 * @param {boolean} input.isSubagent - whether the Session is a subagent child.
 * @param {string|null} input.parentSessionId - for a subagent, the workspace Session it belongs to.
 * @param {unknown} input.usage - `tokenUsage` projection value.
 * @param {unknown} input.stats - `sessionStats` projection value.
 * @param {number|null} input.toolCalls - counted `tool/call` events, or null while unknown.
 * @param {number|null} input.firstAt - earliest committed event time, or null.
 * @param {number|null} input.lastAt - latest committed event time, or null.
 * @returns {object} a normalized row; `active` is false when the Session has no usage at all.
 */
export function buildRow(input) {
  // `tokenUsage` is exposed two ways: the stored state carries `{ totals, last }`
  // while the client-visible wire value is the flat four-bucket object.
  const tokens = normalizeTokens(input.usage?.totals ?? input.usage)
  const stats = normalizeStats(input.stats)
  const toolCalls = input.toolCalls === null || input.toolCalls === undefined ? null : COUNT(input.toolCalls)
  const active = tokens.totalTokens > 0 || stats.steps > 0 || (toolCalls ?? 0) > 0
  return {
    sessionId: input.sessionId,
    title: typeof input.title === 'string' && input.title !== '' ? input.title : null,
    isSubagent: input.isSubagent === true,
    parentSessionId: input.parentSessionId ?? null,
    tokens,
    ...stats,
    toolCalls,
    firstAt: input.firstAt ?? null,
    lastAt: input.lastAt ?? null,
    updatedAt: input.lastAt ?? null,
    active,
  }
}

/**
 * Empty tally accumulator.
 * @returns {object} a fresh tally.
 */
export function createTally() {
  return {
    sessions: 0,
    turns: 0,
    steps: 0,
    toolCalls: 0,
    pendingToolCalls: 0,
    tokens: normalizeTokens(undefined),
    llmMs: 0,
    toolMs: 0,
    firstActivityAt: null,
    lastActivityAt: null,
  }
}

/**
 * Fold rows into one category tally. Only active rows count as sessions and
 * contribute to the token, step and wall-time sums; an inactive row would
 * otherwise inflate the averages with a blank conversation.
 * @param {readonly object[]} rows - normalized rows.
 * @returns {object} the raw tally.
 */
export function summarize(rows) {
  const tally = createTally()
  for (const row of rows) {
    if (!row.active) continue
    tally.sessions += 1
    tally.turns += row.turns
    tally.steps += row.steps
    tally.llmMs += row.llmMs
    tally.toolMs += row.toolMs
    if (row.toolCalls === null) tally.pendingToolCalls += 1
    else tally.toolCalls += row.toolCalls
    for (const bucket of TOKEN_BUCKETS) tally.tokens[bucket] += row.tokens[bucket]
    tally.tokens.totalTokens += row.tokens.totalTokens
    if (row.firstAt !== null && (tally.firstActivityAt === null || row.firstAt < tally.firstActivityAt)) {
      tally.firstActivityAt = row.firstAt
    }
    if (row.lastAt !== null && (tally.lastActivityAt === null || row.lastAt > tally.lastActivityAt)) {
      tally.lastActivityAt = row.lastAt
    }
  }
  return tally
}

/**
 * Derive the display figures of one tally.
 * @param {object} tally - a raw tally from {@link summarize} or {@link combineTallies}.
 * @returns {object} the tally plus cache hit rate, averages, and pending state.
 */
export function finalize(tally) {
  const billedInput = tally.tokens.uncachedInputTokens + tally.tokens.cacheReadTokens + tally.tokens.cacheWriteTokens
  const divide = (value, by) => (by > 0 ? value / by : null)
  return {
    ...tally,
    tokens: { ...tally.tokens },
    cacheHitRate: billedInput > 0 ? tally.tokens.cacheReadTokens / billedInput : null,
    avgTokensPerSession: divide(tally.tokens.totalTokens, tally.sessions),
    avgTokensPerTurn: divide(tally.tokens.totalTokens, tally.turns),
    avgTokensPerStep: divide(tally.tokens.totalTokens, tally.steps),
    pending: tally.pendingToolCalls > 0,
  }
}

/**
 * Add two raw tallies into a third, without mutating either.
 * @param {object} left - first tally.
 * @param {object} right - second tally.
 * @returns {object} the combined tally.
 */
export function combineTallies(left, right) {
  const tokens = normalizeTokens(undefined)
  for (const bucket of TOKEN_BUCKETS) tokens[bucket] = left.tokens[bucket] + right.tokens[bucket]
  tokens.totalTokens = left.tokens.totalTokens + right.tokens.totalTokens
  const earliest = (a, b) => (a === null ? b : b === null ? a : Math.min(a, b))
  const latest = (a, b) => (a === null ? b : b === null ? a : Math.max(a, b))
  return {
    sessions: left.sessions + right.sessions,
    turns: left.turns + right.turns,
    steps: left.steps + right.steps,
    toolCalls: left.toolCalls + right.toolCalls,
    pendingToolCalls: left.pendingToolCalls + right.pendingToolCalls,
    tokens,
    llmMs: left.llmMs + right.llmMs,
    toolMs: left.toolMs + right.toolMs,
    firstActivityAt: earliest(left.firstActivityAt, right.firstActivityAt),
    lastActivityAt: latest(left.lastActivityAt, right.lastActivityAt),
  }
}

/**
 * Give every row its share of the category's token total.
 * @param {readonly object[]} rows - normalized rows.
 * @param {number} totalTokens - the category's total tokens.
 * @returns {object[]} copies carrying `share` in `[0, 1]` (0 when the total is 0).
 */
export function withShares(rows, totalTokens) {
  return rows.map(row => ({
    ...row,
    share: totalTokens > 0 ? row.tokens.totalTokens / totalTokens : 0,
  }))
}

/**
 * Build the complete report the dialog consumes.
 * @param {object} input - report inputs.
 * @param {{id:string,title:string,path:string}} input.workspace - the workspace.
 * @param {readonly object[]} input.mainRows - rows of the workspace's own sessions.
 * @param {readonly object[]} input.subagentRows - rows of its subagent children.
 * @param {readonly string[]} [input.warnings] - non-fatal problems to surface.
 * @param {boolean} [input.includeArchived] - whether archived sessions were included.
 * @param {number} [input.generatedAt] - report instant in epoch milliseconds.
 * @returns {object} the report.
 */
export function buildReport(input) {
  const main = summarize(input.mainRows)
  const subagents = summarize(input.subagentRows)
  const total = combineTallies(main, subagents)
  return {
    workspace: input.workspace,
    generatedAt: input.generatedAt ?? Date.now(),
    includeArchived: input.includeArchived === true,
    pending: main.pendingToolCalls + subagents.pendingToolCalls > 0,
    main: finalize(main),
    subagents: finalize(subagents),
    total: finalize(total),
    conversations: withShares(input.mainRows, main.tokens.totalTokens),
    subagentConversations: withShares(input.subagentRows, subagents.tokens.totalTokens),
    warnings: [...(input.warnings ?? [])],
  }
}
