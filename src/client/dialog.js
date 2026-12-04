/**
 * The workspace Properties dialog.
 *
 * `createDialogSurface` binds React and the shared open-state store once, then
 * returns the overlay component plus the body pieces the tests render
 * directly. Data comes from the Host report route; the dialog polls while it
 * is open and the page is visible.
 */

import { copyText } from './clipboard.js'
import { compact, duration, exact, fill, percent, when } from './format.js'
import { createIcons } from './icons.js'
import { buildSummary } from './summary.js'

/** Host route serving one workspace's report. */
const ROUTE = '/token-atlas/api/workspace'

/** Poll cadence while the dialog is open. */
const REFRESH_MS = 3000

/** Buckets in rendering order, with their legend labels and bar colors. */
const BUCKETS = [
  { key: 'uncachedInputTokens', label: 'token.uncachedInput', color: 'var(--dsw-alias-brand-primary)' },
  { key: 'outputTokens', label: 'token.output', color: 'var(--dsw-alias-state-success-primary)' },
  { key: 'cacheReadTokens', label: 'token.cacheRead', color: 'var(--dsw-alias-state-business-primary)' },
  { key: 'cacheWriteTokens', label: 'token.cacheWrite', color: 'var(--dsw-alias-state-warn-primary)' },
]

/**
 * Bind React and the dialog store, and build the surface.
 * @param {object} React - the shell's React namespace.
 * @param {{subscribe:Function, get:Function, close:Function}} store - shared open state.
 * @returns {{TokenAtlasDialog:Function, ReportBody:Function, ConversationRow:Function}} the components.
 */
export function createDialogSurface(React, store) {
  const h = React.createElement
  const { useEffect, useRef, useState, useSyncExternalStore } = React
  const { AtlasMark, CopyGlyph, RefreshGlyph, CloseGlyph } = createIcons(h)

  /** One tabular cell. */
  function Cell({ value, label, title }) {
    return h('div', { className: 'tka-cell', title }, h('b', null, value), h('span', null, label))
  }

  /** The four-bucket composition bar and its legend. */
  function BucketBar({ tokens, t }) {
    const total = tokens?.totalTokens ?? 0
    if (total <= 0) return h('div', { className: 'tka-sub' }, t('token.none'))
    return h(React.Fragment, null,
      h('div', { className: 'tka-bar', role: 'img', 'aria-label': t('token.total') },
        BUCKETS.map(bucket => {
          const width = (tokens[bucket.key] ?? 0) / total * 100
          if (!(width > 0)) return null
          return h('i', { key: bucket.key, style: { width: `${width.toFixed(2)}%`, background: bucket.color } })
        })),
      h('div', { className: 'tka-legend' },
        BUCKETS.map(bucket => h('span', { key: bucket.key },
          h('i', { style: { background: bucket.color } }),
          t(bucket.label),
          h('em', null, exact(tokens[bucket.key] ?? 0))))))
  }

  /** One conversation row in the ranking. */
  function ConversationRow({ row, rank, t }) {
    const title = row.title ?? t('ranking.untitled')
    const calls = row.toolCalls === null ? t('ranking.pendingCalls') : String(row.toolCalls)
    const meta = fill(t('ranking.meta'), { turns: row.turns, steps: row.steps, calls })
    const updated = row.updatedAt === null ? null : fill(t('ranking.updated'), { time: when(row.updatedAt) })
    return h('div', { className: 'tka-row' },
      h('span', { className: 'tka-rank' }, String(rank)),
      h('div', { className: 'tka-row-main' },
        h('div', { className: 'tka-row-title', title }, title),
        h('div', { className: 'tka-row-meta' }, meta, updated === null ? null : ` · ${updated}`)),
      h('div', { className: 'tka-row-num', title: exact(row.tokens.totalTokens) },
        h('b', null, compact(row.tokens.totalTokens)),
        h('span', null, percent(row.share))),
      h('div', { className: 'tka-row-bar' },
        h('i', { style: { width: `${Math.max(0, Math.min(1, row.share ?? 0)) * 100}%` } })))
  }

  /** Workspace summary grid plus token composition, averages and subagent line. */
  function ReportBody({ report, sort, setSort, t }) {
    const total = report.total
    const conversations = (report.conversations ?? [])
      .filter(row => row.active)
      .sort((left, right) => {
        if (sort === 'steps') return right.steps - left.steps
        if (sort === 'calls') return (right.toolCalls ?? -1) - (left.toolCalls ?? -1)
        return right.tokens.totalTokens - left.tokens.totalTokens
      })
    const titles = new Map((report.conversations ?? []).map(row => [row.sessionId, row.title]))
    const subagents = (report.subagentConversations ?? [])
      .filter(row => row.active)
      .sort((left, right) => right.tokens.totalTokens - left.tokens.totalTokens)
    const subagentShare = total.tokens.totalTokens > 0
      ? report.subagents.tokens.totalTokens / total.tokens.totalTokens
      : 0
    return h(React.Fragment, null,
      h('div', { className: 'tka-grid' },
        h(Cell, { label: t('summary.sessions'), value: exact(total.sessions) }),
        h(Cell, { label: t('summary.turns'), value: exact(total.turns) }),
        h(Cell, { label: t('summary.steps'), value: exact(total.steps) }),
        h(Cell, {
          label: t('summary.toolCalls'),
          value: report.pending ? `${exact(total.toolCalls)}+` : exact(total.toolCalls),
          title: report.pending ? t('dialog.pending') : undefined,
        }),
        h(Cell, { label: t('summary.llmTime'), value: duration(total.llmMs) }),
        h(Cell, { label: t('summary.toolTime'), value: duration(total.toolMs) })),

      h('div', { className: 'tka-block' },
        h('div', { className: 'tka-block-head' },
          h('h3', null, t('token.total')),
          h('span', { className: 'tka-sub' },
            report.pending ? h('span', { className: 'tka-pending' }, t('dialog.pending')) : null,
            report.pending ? ' ' : null,
            `${t('token.cacheHit')} ${percent(total.cacheHitRate)}`)),
        h('div', { className: 'tka-big', title: exact(total.tokens.totalTokens) },
          compact(total.tokens.totalTokens)),
        h(BucketBar, { tokens: total.tokens, t }),
        h('div', { className: 'tka-averages', style: { marginTop: '10px' } },
          h('span', null, `${t('average.label')}:`),
          h('span', null, fill(t('average.perSession'), { value: compact(total.avgTokensPerSession ?? 0) })),
          h('span', null, fill(t('average.perTurn'), { value: compact(total.avgTokensPerTurn ?? 0) })),
          h('span', null, fill(t('average.perStep'), { value: compact(total.avgTokensPerStep ?? 0) }))),
        h('div', { className: 'tka-averages', style: { marginTop: '4px' } },
          h('span', null, `${t('total.conversations')} ${compact(report.main.tokens.totalTokens)}`),
          h('span', null, report.subagents.sessions === 0
            ? `${t('subagent.label')} —`
            : fill(t('subagent.share'), {
              sessions: exact(report.subagents.sessions),
              tokens: compact(report.subagents.tokens.totalTokens),
              share: percent(subagentShare),
            })))),

      h('div', { className: 'tka-section' },
        h('div', { className: 'tka-section-head' },
          h('h3', null, t('ranking.title')),
          h('div', { className: 'tka-sort', role: 'group' },
            h('button', {
              type: 'button', 'aria-pressed': sort === 'tokens', onClick: () => setSort('tokens'),
            }, t('ranking.sortTokens')),
            h('button', {
              type: 'button', 'aria-pressed': sort === 'steps', onClick: () => setSort('steps'),
            }, t('ranking.sortSteps')),
            h('button', {
              type: 'button', 'aria-pressed': sort === 'calls', onClick: () => setSort('calls'),
            }, t('ranking.sortCalls')))),
        conversations.length === 0
          ? h('div', { className: 'tka-empty' }, t('ranking.empty'))
          : conversations.map((row, index) => h(ConversationRow, {
            key: row.sessionId, row, rank: index + 1, t,
          }))),

      h('div', { className: 'tka-section' },
        h('div', { className: 'tka-section-head' }, h('h3', null, t('subagent.label'))),
        h('div', { className: 'tka-sub', style: { marginBottom: '6px' } }, t('subagent.note')),
        subagents.length === 0
          ? h('div', { className: 'tka-empty' }, t('subagent.empty'))
          : subagents.map((row, index) => h('div', { className: 'tka-subagent', key: row.sessionId },
            h('span', { className: 'tka-tag' }, String(index + 1)),
            h('div', { className: 'tka-row-main' },
              h('div', { className: 'tka-row-title', title: row.title ?? t('ranking.untitled') },
                row.title ?? t('ranking.untitled')),
              h('div', { className: 'tka-row-meta' },
                fill(t('ranking.meta'), {
                  turns: row.turns,
                  steps: row.steps,
                  calls: row.toolCalls === null ? t('ranking.pendingCalls') : row.toolCalls,
                }))),
            h('div', { className: 'tka-row-num', title: exact(row.tokens.totalTokens) },
              h('b', null, compact(row.tokens.totalTokens)),
              h('span', null, percent(row.share))),
            h('span', { className: 'tka-sub' },
              titles.get(row.parentSessionId) ?? '')))),

      (report.warnings?.length ?? 0) === 0 ? null : h('div', { className: 'tka-warnings' },
        h('b', null, t('warnings.title')),
        report.warnings.map((warning, index) => h('div', { key: index }, warning))))
  }

  /** The Properties dialog: fetches the Host report and polls while open. */
  function TokenAtlasDialog({ t }) {
    const state = useSyncExternalStore(store.subscribe, store.get, store.get)
    const [includeArchived, setIncludeArchived] = useState(false)
    const [sort, setSort] = useState('tokens')
    const [report, setReport] = useState(null)
    const [error, setError] = useState(null)
    const [loading, setLoading] = useState(false)
    const [nonce, setNonce] = useState(0)
    const [notice, setNotice] = useState(null)
    const panelRef = useRef(null)
    const copyTimer = useRef(null)

    useEffect(() => {
      if (!state.open) return undefined
      let cancelled = false
      let controller = null
      const load = async (silent) => {
        if (controller !== null) controller.abort()
        controller = new AbortController()
        if (!silent) setLoading(true)
        try {
          const query = `workspaceId=${encodeURIComponent(state.workspaceId)}&includeArchived=${includeArchived ? '1' : '0'}`
          const response = await fetch(`${ROUTE}?${query}`, {
            signal: controller.signal, headers: { accept: 'application/json' },
          })
          if (!response.ok) {
            const body = await response.json().catch(() => null)
            throw new Error(body?.error ?? `HTTP ${response.status}`)
          }
          const next = await response.json()
          if (!cancelled) {
            setReport(next)
            setError(null)
          }
        } catch (reason) {
          if (cancelled || reason?.name === 'AbortError') return
          if (!silent) setError(reason)
        } finally {
          if (!cancelled) setLoading(false)
        }
      }
      setReport(current => (current !== null && current.workspace?.id === state.workspaceId ? current : null))
      void load(false)
      const timer = setInterval(() => {
        if (document.visibilityState === 'visible') void load(true)
      }, REFRESH_MS)
      return () => {
        cancelled = true
        clearInterval(timer)
        if (controller !== null) controller.abort()
      }
    }, [state.open, state.workspaceId, includeArchived, nonce])

    useEffect(() => {
      if (!state.open) return undefined
      const previous = document.activeElement
      panelRef.current?.focus()
      return () => {
        if (previous !== null && typeof previous.focus === 'function') previous.focus()
      }
    }, [state.open])

    useEffect(() => () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current)
    }, [])

    if (!state.open) return null

    const close = () => store.close()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== 'Tab') return
      const node = panelRef.current
      if (node === null) return
      const focusable = Array.from(node.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )).filter(element => !element.disabled && element.getAttribute('aria-hidden') !== 'true')
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    const announce = (target, ok) => {
      setNotice({ target, ok })
      if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setNotice(null), 1800)
    }
    const copyPath = () => {
      const path = report?.workspace?.path
      if (typeof path !== 'string' || path === '') return
      void copyText(path).then(ok => announce('path', ok))
    }
    const copySummary = () => {
      if (report === null) return
      void copyText(buildSummary(report, t, { sort })).then(ok => announce('summary', ok))
    }
    const pathNotice = notice?.target === 'path' ? notice : null
    const summaryNotice = notice?.target === 'summary' ? notice : null

    const workspace = report?.workspace
    const title = state.title || workspace?.title || t('dialog.title')
    return h('div', {
      className: 'tka-backdrop',
      onMouseDown: (event) => { if (event.target === event.currentTarget) close() },
      onKeyDown,
    }, h('div', {
      className: 'tka-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tka-title',
      tabIndex: -1, ref: panelRef,
    },
    h('div', { className: 'tka-head' },
      h(AtlasMark, { size: 18 }),
      h('div', { className: 'tka-heading' },
        h('h2', { className: 'tka-title', id: 'tka-title' },
          title,
          h('small', null, t('dialog.title'))),
        h('div', { className: 'tka-path', title: workspace?.path },
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, workspace?.path ?? ''),
          h('button', {
            type: 'button', className: 'tka-copy', onClick: copyPath, disabled: workspace === undefined,
          }, pathNotice === null
            ? t('dialog.copyPath')
            : pathNotice.ok ? t('dialog.copied') : t('dialog.copyFailed')))),
      h('div', { className: 'tka-tools' },
        h('button', {
          type: 'button', className: 'tka-copy tka-copy-summary', onClick: copySummary,
          disabled: report === null, title: t('dialog.copySummaryHint'),
        }, h(CopyGlyph, { size: 13 }), summaryNotice === null
          ? t('dialog.copySummary')
          : summaryNotice.ok ? t('dialog.summaryCopied') : t('dialog.copyFailed')),
        h('label', { className: 'tka-switch' },
          h('input', {
            type: 'checkbox', checked: includeArchived,
            onChange: event => setIncludeArchived(event.target.checked),
          }),
          t('dialog.includeArchived')),
        h('button', {
          type: 'button', className: 'tka-iconbtn', title: t('dialog.refresh'),
          'aria-label': t('dialog.refresh'), onClick: () => setNonce(value => value + 1),
        }, h(RefreshGlyph)),
        h('button', {
          type: 'button', className: 'tka-iconbtn', title: t('dialog.close'),
          'aria-label': t('dialog.close'), onClick: close,
        }, h(CloseGlyph)))),
    h('div', { className: 'tka-body' },
      error !== null
        ? h('div', { className: 'tka-error', role: 'alert' },
          error.message === 'workspace-not-found' ? t('error.workspace-missing') : t('dialog.error'),
          h('button', { type: 'button', onClick: () => setNonce(value => value + 1) }, t('dialog.retry')))
        : report === null
          ? h('div', { className: 'tka-loading', role: 'status' }, loading ? t('dialog.loading') : '—')
          : h(ReportBody, { report, sort, setSort, t })),
    report === null ? null : h('div', {
      className: 'tka-sub', style: { padding: '0 18px 12px' },
    }, fill(t('dialog.generated'), { time: when(report.generatedAt) }))))
  }

  return { TokenAtlasDialog, ReportBody, ConversationRow }
}
