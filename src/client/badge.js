/**
 * The cumulative token badge on one sidebar conversation row.
 *
 * It is deliberately non-interactive (the slot's contract) and reads only the
 * session list's summary projection, so it never causes a Host request.
 */

import { compact, exact, fill, sumBuckets } from './format.js'

/**
 * Build the badge component.
 * @param {Function} h - `React.createElement`.
 * @returns {Function} a component taking `{ sessionId, useSessions, t }`.
 */
export function createSessionTokenBadge(h) {
  /**
   * @param {object} props - slot props.
   * @param {string} props.sessionId - the row's Session id.
   * @param {Function} props.useSessions - session-list selector hook.
   * @param {Function} props.t - namespace translate.
   * @returns {object|null} the badge, or null below the display threshold.
   */
  return function SessionTokenBadge({ sessionId, useSessions, t }) {
    // The summary projection carries the flat four-bucket wire value.
    const usage = useSessions(state => state.projectionsBySession?.[sessionId]?.values?.tokenUsage)
    const total = sumBuckets(usage)
    if (total < 1000) return null
    const label = fill(t('badge.title'), { total: exact(total) })
    return h('span', { className: 'tka-badge', title: label, 'aria-label': label }, compact(total))
  }
}
