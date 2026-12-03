/**
 * Gather one workspace's token report from the running Harness.
 *
 * Everything here is read-only: workspace membership and archive state come
 * from the workspace registry, per-session figures from the session
 * projections (live registry for attached sessions, persisted projection
 * cache for cold ones), and tool-call counts from the log index.
 */

import { buildReport, buildRow } from './aggregate.js'

/** Projection keys the report needs; every one of them is a client-visible unit. */
export const PROJECTION_KEYS = Object.freeze(['tokenUsage', 'sessionStats', 'title'])

/** Maximum parent hops walked when attributing a subagent session. */
const MAX_ANCESTOR_DEPTH = 16

/** Raised when the requested workspace no longer exists. */
export class WorkspaceNotFoundError extends Error {
  /**
   * @param {string} workspaceId - the id that was requested.
   */
  constructor(workspaceId) {
    super(`workspace '${workspaceId}' does not exist`)
    this.name = 'WorkspaceNotFoundError'
    this.code = 'workspace-not-found'
  }
}

/**
 * Read the projection values the report needs for one session.
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context.
 * @param {string} sessionId - session to read.
 * @param {object|undefined} snapshot - its persistence snapshot, when stored.
 * @returns {object|undefined} projection values, or undefined when unreadable.
 */
function readValues(ctx, sessionId, snapshot) {
  const live = ctx.sessions.get(sessionId)
  if (live !== undefined) {
    try {
      return ctx.sessionProjections.snapshot(live, PROJECTION_KEYS).values
    } catch {
      // Fall through to the persisted cache; a unit may be missing here.
    }
  }
  if (snapshot === undefined) return undefined
  try {
    return ctx.sessionProjectionCache.cachedSnapshot(snapshot.header, PROJECTION_KEYS)?.values
  } catch {
    return undefined
  }
}

/**
 * Walk a subagent session's parent chain up to a session of this workspace.
 * @param {object} header - the subagent session header.
 * @param {ReadonlyMap<string, object>} byId - persistence snapshots by session id.
 * @param {ReadonlySet<string>} workspaceIds - the workspace's own session ids.
 * @returns {string|null} the owning workspace session id, or null when the chain leaves the workspace.
 */
function resolveOwner(header, byId, workspaceIds) {
  let cursor = header.parentSession
  for (let depth = 0; cursor !== undefined && depth < MAX_ANCESTOR_DEPTH; depth += 1) {
    if (workspaceIds.has(cursor)) return cursor
    cursor = byId.get(cursor)?.header.parentSession
  }
  return null
}

/**
 * Build the complete report for one workspace.
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context.
 * @param {{lookup:Function, ensure:Function}} index - the tool-call index.
 * @param {object} options - request options.
 * @param {string} options.workspaceId - workspace to report on.
 * @param {boolean} [options.includeArchived] - include archived sessions.
 * @param {number} [options.scanBudgetMs] - longest wait for tool-call scans.
 * @param {number} [options.generatedAt] - report instant.
 * @returns {Promise<object>} the report.
 * @throws {WorkspaceNotFoundError} when the workspace is gone.
 */
export async function collectWorkspaceReport(ctx, index, {
  workspaceId, includeArchived = false, scanBudgetMs = 1200, generatedAt = Date.now(),
}) {
  const workspace = ctx.workspaceRegistry.get(workspaceId)
  if (workspace === undefined) throw new WorkspaceNotFoundError(workspaceId)

  const snapshots = await ctx.sessionPersistence.list()
  const byId = new Map(snapshots.map(snapshot => [snapshot.header.id, snapshot]))
  const archived = new Set(ctx.workspaceRegistry.archivedSessionIds)
  const workspaceIds = new Set(workspace.sessionIds)
  const included = id => includeArchived || !archived.has(id)
  const warnings = []

  const mainSnapshots = []
  const mainIds = []
  for (const id of workspace.sessionIds) {
    if (!included(id)) continue
    const snapshot = byId.get(id)
    if (snapshot === undefined && ctx.sessions.get(id) === undefined) continue
    mainIds.push(id)
    if (snapshot !== undefined) mainSnapshots.push(snapshot)
  }

  const subagentSnapshots = []
  const owners = new Map()
  for (const snapshot of snapshots) {
    const header = snapshot.header
    if (header.origin !== 'subagent') continue
    const owner = resolveOwner(header, byId, workspaceIds)
    if (owner === null || !included(owner)) continue
    subagentSnapshots.push(snapshot)
    owners.set(header.id, owner)
  }

  const scannable = [...mainSnapshots, ...subagentSnapshots]
  await index.ensure(scannable, scanBudgetMs)

  const toRow = (snapshot, isSubagent, parentSessionId) => {
    const id = snapshot === undefined ? null : snapshot.header.id
    const values = id === null ? undefined : readValues(ctx, id, snapshot)
    if (id !== null && values === undefined) warnings.push(`projection missing for session ${id}`)
    const counted = id === null ? null : index.lookup(id, snapshot)
    return buildRow({
      sessionId: id ?? '',
      title: values?.title,
      isSubagent,
      parentSessionId,
      usage: values?.tokenUsage,
      stats: values?.sessionStats,
      toolCalls: counted?.toolCalls ?? null,
      firstAt: counted?.firstAt ?? null,
      lastAt: counted?.lastAt ?? null,
    })
  }

  const mainRows = []
  for (const id of mainIds) {
    const snapshot = byId.get(id)
    if (snapshot === undefined) {
      const live = ctx.sessions.get(id)
      const values = live === undefined ? undefined : readValues(ctx, id, undefined)
      mainRows.push(buildRow({
        sessionId: id,
        title: values?.title,
        isSubagent: false,
        parentSessionId: null,
        usage: values?.tokenUsage,
        stats: values?.sessionStats,
        toolCalls: 0,
        firstAt: null,
        lastAt: null,
      }))
      continue
    }
    mainRows.push(toRow(snapshot, false, null))
  }

  const subagentRows = subagentSnapshots.map(snapshot => toRow(
    snapshot, true, owners.get(snapshot.header.id) ?? null,
  ))

  return buildReport({
    workspace: { id: workspace.id, title: workspace.title, path: workspace.path },
    mainRows,
    subagentRows,
    includeArchived,
    generatedAt,
    warnings,
  })
}
