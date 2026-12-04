/**
 * Display formatting shared by the dialog and the row badge.
 *
 * Pure functions only: no React, no locale registry, no DOM.
 */

/**
 * Interpolate `{name}` placeholders the way the locale service does.
 * @param {string} template - dictionary string.
 * @param {Record<string, unknown>} [params] - values by placeholder name.
 * @returns {string} the filled string.
 */
export function fill(template, params) {
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in params ? String(params[key]) : match))
}

/**
 * Sum the four provider token buckets.
 * @param {{uncachedInputTokens?:number, outputTokens?:number, cacheReadTokens?:number, cacheWriteTokens?:number}|null|undefined} usage - wire value.
 * @returns {number} the cumulative total.
 */
export function sumBuckets(usage) {
  if (usage === null || typeof usage !== 'object') return 0
  const value = (usage.uncachedInputTokens ?? 0) + (usage.outputTokens ?? 0)
    + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Compact token figure: 940, 12.3K, 4.56M, 1.2B.
 * @param {number} value - token count.
 * @returns {string} the compact form.
 */
export function compact(value) {
  if (!Number.isFinite(value) || value <= 0) return '0'
  const trim = number => {
    if (number >= 100) return number.toFixed(0)
    if (number >= 10) return number.toFixed(1).replace(/\.0$/, '')
    return number.toFixed(2).replace(/\.?0+$/, '')
  }
  if (value < 1000) return String(Math.round(value))
  if (value < 1e6) return `${trim(value / 1e3)}K`
  if (value < 1e9) return `${trim(value / 1e6)}M`
  return `${trim(value / 1e9)}B`
}

/**
 * Exact grouped figure.
 * @param {number} value - token count.
 * @returns {string} the grouped form.
 */
export function exact(value) {
  return Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '0'
}

/**
 * Percentage with one decimal, or an em dash for an absent rate.
 * @param {number|null|undefined} rate - a rate in `[0, 1]`.
 * @returns {string} the percentage or an em dash.
 */
export function percent(rate) {
  return typeof rate === 'number' && Number.isFinite(rate) ? `${(rate * 100).toFixed(1)}%` : '—'
}

/**
 * Wall time: 45s, 12m 3s, 1h 40m.
 * @param {number} ms - duration in milliseconds.
 * @returns {string} the compact duration.
 */
export function duration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`
}

/**
 * Full local timestamp for copied text: `2026-12-04 23:39`.
 *
 * Unlike {@link when}, this keeps the year and avoids locale-dependent
 * separators, so a pasted summary still reads unambiguously months later.
 * @param {number} ts - epoch milliseconds.
 * @returns {string} the `YYYY-MM-DD HH:mm` form.
 */
export function stamp(ts) {
  if (!Number.isFinite(ts)) return '—'
  const date = new Date(ts)
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Short local timestamp for the header and row meta.
 * @param {number} ts - epoch milliseconds.
 * @returns {string} a `MM-DD HH:mm` form in the browser locale.
 */
export function when(ts) {
  if (!Number.isFinite(ts)) return '—'
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date(ts))
  } catch {
    return new Date(ts).toLocaleString()
  }
}
