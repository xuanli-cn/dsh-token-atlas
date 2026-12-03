/**
 * Host half of the workspace token atlas.
 *
 * Registers one same-origin JSON route that reports a workspace's token,
 * step, tool-call and wall-time totals. The Client half (`./client`) renders
 * the right-click Properties dialog and the per-session token badge. Nothing
 * here writes session data.
 */

import { createWorkspaceHandler, ROUTE_PATH } from './src/host/route.js'
import { ToolCallIndex } from './src/host/toolcalls.js'

/** Cordis plugin name; the bundle patch inserts a row under this id. */
export const name = 'token-atlas'

/** The registry, logs and projections are all required for a report. */
export const inject = ['workspaceRegistry', 'sessions', 'sessionPersistence', 'sessionProjections', 'sessionProjectionCache']

/** Default tunables; the bundle patch may override them through the row config. */
export const DEFAULTS = Object.freeze({
  scanConcurrency: 3,
  scanBudgetMs: 1200,
  toolCallTimeoutMs: 8000,
})

/**
 * Read one bounded integer from the plugin config.
 * @param {unknown} value - configured value.
 * @param {number} min - lower bound.
 * @param {number} max - upper bound.
 * @param {number} fallback - value used for anything unusable.
 * @returns {number} the accepted value.
 */
function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback
}

/**
 * Normalize the row config without requiring a schema dependency.
 * @param {unknown} config - raw row config.
 * @returns {{scanConcurrency:number, scanBudgetMs:number, toolCallTimeoutMs:number}} effective tunables.
 */
export function readConfig(config) {
  const source = config !== null && typeof config === 'object' ? config : {}
  return {
    scanConcurrency: bounded(source.scanConcurrency, 1, 8, DEFAULTS.scanConcurrency),
    scanBudgetMs: bounded(source.scanBudgetMs, 0, 10_000, DEFAULTS.scanBudgetMs),
    toolCallTimeoutMs: bounded(source.toolCallTimeoutMs, 500, 60_000, DEFAULTS.toolCallTimeoutMs),
  }
}

/**
 * Activate the Host half.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {unknown} config - row config.
 */
export function apply(ctx, config) {
  const options = readConfig(config)
  const index = new ToolCallIndex({
    ctx,
    concurrency: options.scanConcurrency,
    timeoutMs: options.toolCallTimeoutMs,
    logger: ctx.logger,
  })
  ctx.effect(() => {
    void index.load().catch(() => {})
    return () => { void index.dispose() }
  }, 'token-atlas: tool-call index')

  ctx.inject(['webServer'], (webCtx) => {
    const handler = createWorkspaceHandler({ ctx, index, scanBudgetMs: options.scanBudgetMs })
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      resource: handler,
    }), 'token-atlas: workspace report route')
  })
}
