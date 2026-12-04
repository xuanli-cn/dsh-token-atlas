/**
 * Markdown summary of a workspace report, built for the clipboard.
 *
 * The dialog's "copy summary" action hands the current report to
 * {@link buildSummary}. The result is plain Markdown on purpose: it reads well
 * in a text editor and renders as tables and headings wherever Markdown is
 * understood. Pure functions only, so the layout is covered by tests without
 * React or a clipboard.
 */

import { duration, exact, fill, percent, stamp } from './format.js'

/** Four token buckets in the dialog's order, with their locale keys. */
const BUCKETS = [
  { key: 'uncachedInputTokens', label: 'token.uncachedInput' },
  { key: 'outputTokens', label: 'token.output' },
  { key: 'cacheReadTokens', label: 'token.cacheRead' },
  { key: 'cacheWriteTokens', label: 'token.cacheWrite' },
]

/** Ranking sort keys mapped to the labels the dialog already shows. */
const SORT_LABELS = {
  tokens: 'ranking.sortTokens',
  steps: 'ranking.sortSteps',
  calls: 'ranking.sortCalls',
}

/** Comparators matching the dialog's ranking buttons. */
const SORT_ROWS = {
  tokens: (left, right) => right.tokens.totalTokens - left.tokens.totalTokens,
  steps: (left, right) => right.steps - left.steps,
  calls: (left, right) => (right.toolCalls ?? -1) - (left.toolCalls ?? -1),
}

/**
 * Make a value safe inside a Markdown table cell: one line, no unescaped pipe.
 * @param {unknown} value - any cell value.
 * @returns {string} the escaped cell, never empty.
 */
function cell(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()
  return text === '' ? '—' : text
}

/**
 * Render a Markdown table.
 * @param {readonly string[]} headers - column headers.
 * @param {readonly (readonly string[])[]} rows - escaped cells.
 * @returns {string} the table block.
 */
function table(headers, rows) {
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map(cells => `| ${cells.join(' | ')} |`),
  ].join('\n')
}

/**
 * A row's tool-call cell, accounting for the pending state.
 * @param {object} row - a report row.
 * @param {Function} t - locale translator.
 * @returns {string} the cell text.
 */
function callsCell(row, t) {
  return row.toolCalls === null || row.toolCalls === undefined ? t('ranking.pendingCalls') : exact(row.toolCalls)
}

/**
 * A row's last-activity cell.
 * @param {object} row - a report row.
 * @returns {string} the timestamp, or an em dash.
 */
function updatedCell(row) {
  return Number.isFinite(row.updatedAt) ? stamp(row.updatedAt) : '—'
}

/**
 * Build the copyable plain-text summary of one workspace report.
 * @param {object} report - the Host report the dialog renders.
 * @param {Function} t - locale translator bound to the plugin namespace.
 * @param {{sort?: 'tokens'|'steps'|'calls'}} [options] - ranking order to mirror the dialog.
 * @returns {string} a Markdown document ending in a newline.
 */
export function buildSummary(report, t, options = {}) {
  const sort = options?.sort in SORT_ROWS ? options.sort : 'tokens'
  const workspace = report?.workspace ?? {}
  const total = report?.total ?? {}
  const tokens = total.tokens ?? {}
  const tokenTotal = tokens.totalTokens ?? 0
  const conversations = (report?.conversations ?? [])
    .filter(row => row.active)
    .sort(SORT_ROWS[sort])
  const subagents = (report?.subagentConversations ?? [])
    .filter(row => row.active)
    .sort(SORT_ROWS.tokens)
  const titles = new Map((report?.conversations ?? []).map(row => [row.sessionId, row.title]))
  const lines = []

  const heading = workspace.title
    ? `# ${t('dialog.title')} · ${workspace.title}`
    : `# ${t('dialog.title')}`
  lines.push(heading, '')
  if (workspace.path) lines.push(`- ${t('summary.path')}: \`${workspace.path}\``)
  lines.push(`- ${fill(t('summary.generated'), { time: stamp(report?.generatedAt) })}`)
  if (report?.includeArchived) lines.push(`- ${t('dialog.includeArchived')}`)
  lines.push('')

  lines.push(`## ${t('summary.overview')}`, '')
  lines.push(table(
    [t('summary.metric'), t('summary.value')],
    [
      [t('summary.sessions'), exact(total.sessions ?? 0)],
      [t('summary.turns'), exact(total.turns ?? 0)],
      [t('summary.steps'), exact(total.steps ?? 0)],
      [t('summary.toolCalls'), report?.pending ? `${exact(total.toolCalls ?? 0)}+` : exact(total.toolCalls ?? 0)],
      [t('summary.llmTime'), duration(total.llmMs ?? 0)],
      [t('summary.toolTime'), duration(total.toolMs ?? 0)],
    ],
  ), '')

  lines.push(`## ${t('token.total')}`, '')
  lines.push(`**${exact(tokenTotal)}** · ${t('token.cacheHit')} ${percent(total.cacheHitRate)}`, '')
  lines.push(table(
    [t('summary.bucket'), t('summary.tokens'), t('summary.share')],
    BUCKETS.map(bucket => {
      const value = tokens[bucket.key] ?? 0
      return [t(bucket.label), exact(value), percent(tokenTotal > 0 ? value / tokenTotal : 0)]
    }),
  ), '')
  lines.push(`- ${t('average.label')}: ${fill(t('average.perSession'), { value: exact(total.avgTokensPerSession ?? 0) })} · ${fill(t('average.perTurn'), { value: exact(total.avgTokensPerTurn ?? 0) })} · ${fill(t('average.perStep'), { value: exact(total.avgTokensPerStep ?? 0) })}`)
  lines.push(`- ${t('total.conversations')}: ${exact(report?.main?.tokens?.totalTokens ?? 0)}`)
  const subagentSessions = report?.subagents?.sessions ?? 0
  const subagentTokens = report?.subagents?.tokens?.totalTokens ?? 0
  lines.push(`- ${t('subagent.label')}: ${subagentSessions === 0
    ? '—'
    : fill(t('subagent.share'), {
      sessions: exact(subagentSessions),
      tokens: exact(subagentTokens),
      share: percent(tokenTotal > 0 ? subagentTokens / tokenTotal : 0),
    })}`, '')

  lines.push(`## ${fill(t('summary.sortHeading'), { by: t(SORT_LABELS[sort]) })}`, '')
  if (conversations.length === 0) lines.push(t('ranking.empty'))
  else lines.push(table(
    ['#', t('summary.conversation'), t('summary.tokens'), t('summary.share'), t('summary.turns'), t('summary.steps'), t('summary.calls'), t('summary.lastActivity')],
    conversations.map((row, index) => [
      String(index + 1),
      cell(row.title ?? t('ranking.untitled')),
      exact(row.tokens?.totalTokens ?? 0),
      percent(row.share ?? 0),
      exact(row.turns ?? 0),
      exact(row.steps ?? 0),
      callsCell(row, t),
      updatedCell(row),
    ]),
  ))

  lines.push('', `## ${t('subagent.label')}`, '')
  if (subagents.length === 0) lines.push(t('subagent.empty'))
  else lines.push(table(
    ['#', t('summary.subagent'), t('summary.tokens'), t('summary.share'), t('summary.turns'), t('summary.steps'), t('summary.calls'), t('summary.source')],
    subagents.map((row, index) => [
      String(index + 1),
      cell(row.title ?? t('ranking.untitled')),
      exact(row.tokens?.totalTokens ?? 0),
      percent(row.share ?? 0),
      exact(row.turns ?? 0),
      exact(row.steps ?? 0),
      callsCell(row, t),
      cell(titles.get(row.parentSessionId) ?? '—'),
    ]),
  ))

  const notes = [...(report?.warnings ?? [])]
  if (report?.pending) notes.push(t('summary.pendingNote'))
  if (notes.length > 0) {
    lines.push('', `## ${t('warnings.title')}`, '')
    for (const note of notes) lines.push(`- ${cell(note)}`)
  }

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`
}
