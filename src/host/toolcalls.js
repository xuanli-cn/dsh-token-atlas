/**
 * Tool-call counting from committed session logs.
 *
 * DSH exposes no projection for the number of tool calls a session made, so
 * the atlas counts committed `tool/call` events itself. Counting is version
 * agnostic as long as the `tool/call` event name survives, because reads go
 * through the persistence service instead of touching the physical log format.
 *
 * The index keeps three layers:
 * - an in-memory map validated against the session's persistence revision;
 * - a disk cache keyed by (logical event count, artifact byte size), which
 *   survives restarts where revisions are not comparable;
 * - a background scan for sessions neither layer covers.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** The committed event naming one tool invocation. */
export const TOOL_CALL_EVENT = 'tool/call'

/** Events requested per read page. */
const PAGE_SIZE = 500

/** A failed scan is retried after this cooldown instead of on every request. */
const FAILURE_COOLDOWN_MS = 30_000

/** Delay between the first dirty result and its durable write. */
const FLUSH_DELAY_MS = 400

/**
 * Resolve the plugin's cache file under the DSH data root.
 * @param {NodeJS.ProcessEnv} [env] - environment to read `DSH_HOME` from.
 * @returns {string} the absolute cache file path.
 */
export function resolveCacheFile(env = process.env) {
  const home = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() !== ''
    ? env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
  return join(home, 'token-atlas', 'toolcalls.json')
}

/**
 * Fold one page of committed events into a running scan.
 * @param {{toolCalls:number, firstAt:number|null, lastAt:number|null}} state - accumulator.
 * @param {readonly {type?:string, time?:number}[]} events - committed events in order.
 * @returns {{toolCalls:number, firstAt:number|null, lastAt:number|null}} the next accumulator.
 */
export function foldToolCalls(state, events) {
  let { toolCalls, firstAt, lastAt } = state
  for (const event of events) {
    const time = event?.time
    if (typeof time === 'number' && Number.isFinite(time)) {
      if (firstAt === null || time < firstAt) firstAt = time
      if (lastAt === null || time > lastAt) lastAt = time
    }
    if (event?.type === TOOL_CALL_EVENT) toolCalls += 1
  }
  return { toolCalls, firstAt, lastAt }
}

const clamp = (value, min, max, fallback) => (Number.isFinite(value)
  ? Math.min(max, Math.max(min, Math.floor(value)))
  : fallback)

/** One counted session, keyed by revision in memory and by watermark on disk. */
export class ToolCallIndex {
  /**
   * @param {object} options - index options.
   * @param {import('@deepseek-ai/cordis').Context} options.ctx - host context carrying `sessionPersistence`.
   * @param {string} [options.cacheFile] - durable cache path; defaults under `$DSH_HOME`.
   * @param {number} [options.concurrency] - simultaneous log reads.
   * @param {number} [options.timeoutMs] - per-session scan deadline.
   * @param {{warn:(message:string)=>void}} [options.logger] - diagnostic sink.
   */
  constructor({ ctx, cacheFile = resolveCacheFile(), concurrency = 3, timeoutMs = 8000, logger } = {}) {
    this.ctx = ctx
    this.cacheFile = cacheFile
    this.concurrency = clamp(concurrency, 1, 8, 3)
    this.timeoutMs = clamp(timeoutMs, 500, 60_000, 8000)
    this.logger = logger
    /** @type {Map<string, {revision:string, toolCalls:number, firstAt:number|null, lastAt:number|null, eventCount:number|null, sizeBytes:number|null}>} */
    this.entries = new Map()
    /** @type {Map<string, object>} */
    this.persisted = new Map()
    /** @type {Map<string, Promise<void>>} */
    this.inflight = new Map()
    /** @type {Map<string, number>} */
    this.failedAt = new Map()
    this.dirty = false
    this.flushTimer = null
    this.flushChain = Promise.resolve()
    this.disposed = false
    this.active = 0
    this.queue = []
  }

  /**
   * Load the durable cache. Best effort: a missing or malformed file starts empty.
   * @returns {Promise<void>} resolution once loading finished.
   */
  async load() {
    try {
      const raw = await readFile(this.cacheFile, 'utf8')
      const parsed = JSON.parse(raw)
      const sessions = parsed?.sessions
      if (sessions !== null && typeof sessions === 'object') {
        for (const [id, record] of Object.entries(sessions)) {
          if (record !== null && typeof record === 'object' && Number.isFinite(record.toolCalls)) {
            // A scan that finished while the file was loading is newer than the
            // record on disk; keep it instead of resurrecting stale counts.
            if (!this.persisted.has(id)) this.persisted.set(id, record)
          }
        }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') this.warn(`cache read failed: ${describe(error)}`)
    }
  }

  /**
   * Counted facts for one session when either layer can vouch for the revision.
   * @param {string} sessionId - session to look up.
   * @param {{revision:unknown, eventCount?:number, sizeBytes?:number}|undefined} snapshot - persistence snapshot.
   * @returns {{toolCalls:number, firstAt:number|null, lastAt:number|null}|null} facts, or null when a scan is needed.
   */
  lookup(sessionId, snapshot) {
    const revision = snapshot === undefined ? undefined : String(snapshot.revision)
    const entry = this.entries.get(sessionId)
    if (entry !== undefined && revision !== undefined && entry.revision === revision) {
      return { toolCalls: entry.toolCalls, firstAt: entry.firstAt, lastAt: entry.lastAt }
    }
    if (snapshot === undefined) return null
    const record = this.persisted.get(sessionId)
    if (record === undefined) return null
    if (snapshot.eventCount === undefined || record.eventCount !== snapshot.eventCount) return null
    if (snapshot.sizeBytes === undefined || record.sizeBytes !== snapshot.sizeBytes) return null
    this.entries.set(sessionId, {
      revision: revision ?? '',
      toolCalls: record.toolCalls,
      firstAt: record.firstAt ?? null,
      lastAt: record.lastAt ?? null,
      eventCount: record.eventCount ?? null,
      sizeBytes: record.sizeBytes ?? null,
    })
    return { toolCalls: record.toolCalls, firstAt: record.firstAt ?? null, lastAt: record.lastAt ?? null }
  }

  /**
   * Start scans for sessions neither layer covers and wait up to a budget for them.
   * Scans that outlive the budget keep running in the background.
   * @param {readonly {header:{id:string}, revision:unknown, eventCount?:number, sizeBytes?:number}[]} snapshots - sessions to cover.
   * @param {number} [budgetMs] - longest time to wait for the scans.
   * @returns {Promise<void>} resolution after the budget or all scans, whichever is first.
   */
  async ensure(snapshots, budgetMs = 1200) {
    if (this.disposed) return
    const started = []
    for (const snapshot of snapshots) {
      const id = snapshot.header.id
      if (this.lookup(id, snapshot) !== null) continue
      if (this.inflight.has(id)) continue
      const failedAt = this.failedAt.get(id)
      if (failedAt !== undefined && Date.now() - failedAt < FAILURE_COOLDOWN_MS) continue
      started.push(this.startScan(id, snapshot))
    }
    if (started.length === 0 || budgetMs <= 0) return
    let timer
    try {
      await Promise.race([
        Promise.allSettled(started),
        new Promise(resolve => { timer = setTimeout(resolve, budgetMs) }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Enqueue one session scan behind the concurrency limit.
   * @param {string} sessionId - session to scan.
   * @param {object} snapshot - its persistence snapshot.
   * @returns {Promise<void>} resolution when the scan settled.
   */
  startScan(sessionId, snapshot) {
    const task = new Promise((resolve) => {
      this.queue.push({ sessionId, snapshot, resolve })
      this.pump()
    })
    this.inflight.set(sessionId, task)
    return task.finally(() => { this.inflight.delete(sessionId) })
  }

  /** Start queued scans while capacity is available. */
  pump() {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()
      this.active += 1
      this.scan(job.sessionId, job.snapshot)
        .catch((error) => {
          this.failedAt.set(job.sessionId, Date.now())
          this.warn(`scan failed for ${job.sessionId}: ${describe(error)}`)
        })
        .finally(() => {
          this.active -= 1
          job.resolve()
          this.pump()
        })
    }
  }

  /**
   * Read one session's committed events and record its tool-call count.
   * @param {string} sessionId - session to scan.
   * @param {object} snapshot - its persistence snapshot.
   * @returns {Promise<void>} resolution after the result is recorded.
   */
  async scan(sessionId, snapshot) {
    if (this.disposed) return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    let handle
    try {
      handle = await this.ctx.sessionPersistence.open(sessionId, 'read', { signal: controller.signal })
      let offset = 0
      let state = { toolCalls: 0, firstAt: null, lastAt: null }
      let eventCount = 0
      for (;;) {
        const { events } = await handle.read(offset, PAGE_SIZE, { signal: controller.signal })
        if (events.length === 0) break
        state = foldToolCalls(state, events)
        eventCount += events.length
        const last = events[events.length - 1]
        const next = typeof last?.seq === 'number' ? last.seq + 1 : offset + events.length
        if (next <= offset) break
        offset = next
      }
      const entry = {
        revision: String(snapshot.revision),
        toolCalls: state.toolCalls,
        firstAt: state.firstAt,
        lastAt: state.lastAt,
        eventCount,
        sizeBytes: snapshot.sizeBytes ?? null,
      }
      this.entries.set(sessionId, entry)
      this.persisted.set(sessionId, {
        eventCount: entry.eventCount,
        sizeBytes: entry.sizeBytes,
        toolCalls: entry.toolCalls,
        firstAt: entry.firstAt,
        lastAt: entry.lastAt,
      })
      this.dirty = true
      this.scheduleFlush()
    } finally {
      clearTimeout(timer)
      if (handle !== undefined) await handle.close().catch(() => {})
    }
  }

  /** Schedule the debounced durable write. */
  scheduleFlush() {
    if (this.disposed || this.flushTimer !== null) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      void this.flush()
    }, FLUSH_DELAY_MS)
    this.flushTimer.unref?.()
  }

  /**
   * Write the durable cache atomically, serialized behind any earlier write.
   * @returns {Promise<void>} resolution after the write, best effort.
   */
  flush() {
    this.flushChain = this.flushChain.then(() => this.flushOnce(), () => this.flushOnce())
    return this.flushChain
  }

  /**
   * One write pass; callers go through {@link flush}.
   * @returns {Promise<void>} resolution after the write, best effort.
   */
  async flushOnce() {
    if (!this.dirty) return
    this.dirty = false
    const sessions = {}
    for (const [id, record] of this.persisted) sessions[id] = record
    const body = JSON.stringify({ version: 1, sessions })
    try {
      await mkdir(dirname(this.cacheFile), { recursive: true })
      const temporary = `${this.cacheFile}.${process.pid}.tmp`
      await writeFile(temporary, body, 'utf8')
      await rename(temporary, this.cacheFile)
    } catch (error) {
      this.dirty = true
      this.warn(`cache write failed: ${describe(error)}`)
    }
  }

  /**
   * Stop timers and flush pending results.
   * @returns {Promise<void>} resolution after the last durable write.
   */
  async dispose() {
    this.disposed = true
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this.queue.splice(0).forEach(job => job.resolve())
    await this.flush()
  }

  /**
   * Report one diagnostic through the injected logger, falling back to silence.
   * @param {string} message - the diagnostic.
   */
  warn(message) {
    this.logger?.warn(`[token-atlas] ${message}`)
  }
}

/**
 * Render an unknown thrown value as one line.
 * @param {unknown} error - the value.
 * @returns {string} its message.
 */
function describe(error) {
  return error instanceof Error ? error.message : String(error)
}
