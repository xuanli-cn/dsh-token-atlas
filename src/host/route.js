/**
 * The Host HTTP face of the atlas: one same-origin JSON route the browser
 * dialog reads. Route handlers keep full response ownership, so this module
 * answers every branch itself.
 */

import { collectWorkspaceReport, WorkspaceNotFoundError } from './report.js'

/** Exact path the browser dialog fetches. */
export const ROUTE_PATH = '/token-atlas/api/workspace'

/**
 * Answer one request with a JSON body.
 * @param {unknown} body - serializable payload.
 * @param {number} [status] - HTTP status.
 * @returns {Response} the response.
 */
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

/**
 * Whether a request looks like the local page talking to its own Host.
 *
 * A browser sends `Sec-Fetch-Site`; curl and other loopback tools do not, and
 * are allowed. Cross-site browser requests are refused, and an `Origin`, when
 * present, must match the request host.
 * @param {Request} request - the incoming request.
 * @returns {boolean} true when the request may read workspace figures.
 */
export function isSameOrigin(request) {
  const site = request.headers.get('sec-fetch-site')
  if (site !== null && site !== 'same-origin' && site !== 'none') return false
  const origin = request.headers.get('origin')
  if (origin !== null) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) return false
    } catch {
      return false
    }
  }
  return true
}

/**
 * Build the resource handler for the workspace report route.
 * @param {object} options - handler options.
 * @param {import('@deepseek-ai/cordis').Context} options.ctx - host context.
 * @param {{ensure:Function, lookup:Function}} options.index - tool-call index.
 * @param {number} options.scanBudgetMs - longest wait for tool-call scans.
 * @returns {(request: Request) => Promise<Response>} the handler.
 */
export function createWorkspaceHandler({ ctx, index, scanBudgetMs }) {
  return async function handleWorkspaceReport(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json({ error: 'method-not-allowed' }, 405)
    }
    if (!isSameOrigin(request)) return json({ error: 'forbidden' }, 403)
    const url = new URL(request.url)
    const workspaceId = url.searchParams.get('workspaceId')
    if (workspaceId === null || workspaceId === '') {
      return json({ error: 'missing-workspace' }, 400)
    }
    const includeArchived = url.searchParams.get('includeArchived') === '1'
    try {
      const report = await collectWorkspaceReport(ctx, index, {
        workspaceId,
        includeArchived,
        scanBudgetMs,
      })
      return json(report)
    } catch (error) {
      if (error instanceof WorkspaceNotFoundError) return json({ error: error.code }, 404)
      ctx.logger?.warn?.(`[token-atlas] report failed: ${error instanceof Error ? error.message : String(error)}`)
      return json({ error: 'internal' }, 500)
    }
  }
}
