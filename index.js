/**
 * Host half of the workspace token atlas.
 *
 * Owns the aggregation route the browser dialog reads. The Client half
 * (`./client`) renders the right-click Properties dialog and the per-session
 * token badge; this half only reads session projections and event logs, and
 * never writes session data.
 */
export const name = 'token-atlas'

/** The projections, the workspace registry and durable logs are all required. */
export const inject = ['workspaceRegistry', 'sessionPersistence', 'sessionProjections', 'sessionProjectionCache']

export function apply() {}
