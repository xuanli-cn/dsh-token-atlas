/**
 * Browser half of the workspace token atlas.
 *
 * Registers three surfaces and nothing else:
 * - a `workspace` context-menu entry that opens the Properties dialog;
 * - the dialog itself in `shell.overlay`, reading the Host report route;
 * - a non-interactive token badge in `sidebar.session.row.trailing`, computed
 *   from the session list's summary projection with no Host request.
 *
 * This file is the browser artifact the Client loader serves. It speaks the
 * shell's module-loader protocol and takes React from the shared module table.
 */
window.__ModuleLoader__.load({
  id: 'dsh-token-atlas',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState, useSyncExternalStore } = React

    const NS = 'token-atlas'
    const ROUTE = '/token-atlas/api/workspace'
    const REFRESH_MS = 3000

    /** Buckets in rendering order, with their legend labels and bar colors. */
    const BUCKETS = [
      { key: 'uncachedInputTokens', label: 'token.uncachedInput', color: 'var(--dsw-alias-brand-primary)' },
      { key: 'outputTokens', label: 'token.output', color: 'var(--dsw-alias-state-success-primary)' },
      { key: 'cacheReadTokens', label: 'token.cacheRead', color: 'var(--dsw-alias-state-business-primary)' },
      { key: 'cacheWriteTokens', label: 'token.cacheWrite', color: 'var(--dsw-alias-state-warn-primary)' },
    ]

    const EN = {
      'menu.open': 'Token stats…',
      'dialog.title': 'Workspace token usage',
      'dialog.close': 'Close',
      'dialog.refresh': 'Refresh',
      'dialog.copyPath': 'Copy path',
      'dialog.copied': 'Copied',
      'dialog.includeArchived': 'Include archived',
      'dialog.loading': 'Loading workspace…',
      'dialog.error': 'Could not load this workspace.',
      'dialog.retry': 'Retry',
      'dialog.pending': 'Counting tool calls…',
      'dialog.generated': 'data as of {time}',
      'summary.sessions': 'Sessions',
      'summary.turns': 'Turns',
      'summary.steps': 'Steps',
      'summary.toolCalls': 'Tool calls',
      'summary.llmTime': 'Model time',
      'summary.toolTime': 'Tool time',
      'token.total': 'Total tokens',
      'token.cacheHit': 'Cache hit',
      'token.none': 'No token usage recorded yet.',
      'token.uncachedInput': 'Uncached input',
      'token.output': 'Output',
      'token.cacheRead': 'Cache read',
      'token.cacheWrite': 'Cache write',
      'average.label': 'Average',
      'average.perSession': '{value} per conversation',
      'average.perTurn': '{value} per turn',
      'average.perStep': '{value} per step',
      'subagent.label': 'Subagents',
      'subagent.note': 'Counted separately, on top of the conversation tally.',
      'subagent.empty': 'No subagent usage in this workspace.',
      'subagent.share': '{sessions} sessions · {tokens} · {share} of all usage',
      'ranking.title': 'Conversations',
      'ranking.empty': 'No conversation in this workspace has used tokens yet.',
      'ranking.sortTokens': 'Tokens',
      'ranking.sortSteps': 'Steps',
      'ranking.sortCalls': 'Calls',
      'ranking.meta': '{turns} turns · {steps} steps · {calls} calls',
      'ranking.pendingCalls': 'counting…',
      'ranking.updated': 'updated {time}',
      'ranking.untitled': 'Untitled session',
      'ranking.from': 'from {name}',
      'total.label': 'Total',
      'total.conversations': 'Conversations',
      'warnings.title': 'Notes',
      'badge.title': '{total} tokens in this conversation',
      'error.workspace-missing': 'This workspace no longer exists.',
    }

    const ZH = {
      'menu.open': 'Token 统计…',
      'dialog.title': '工作区 Token 统计',
      'dialog.close': '关闭',
      'dialog.refresh': '刷新',
      'dialog.copyPath': '复制路径',
      'dialog.copied': '已复制',
      'dialog.includeArchived': '含已归档',
      'dialog.loading': '正在读取工作区…',
      'dialog.error': '无法加载这个工作区。',
      'dialog.retry': '重试',
      'dialog.pending': '正在统计工具调用…',
      'dialog.generated': '数据截至 {time}',
      'summary.sessions': '会话',
      'summary.turns': '轮次',
      'summary.steps': '步数',
      'summary.toolCalls': '工具调用',
      'summary.llmTime': '模型耗时',
      'summary.toolTime': '工具耗时',
      'token.total': '累计 Token',
      'token.cacheHit': '缓存命中',
      'token.none': '还没有记录到 Token 消耗。',
      'token.uncachedInput': '未命中输入',
      'token.output': '输出',
      'token.cacheRead': '缓存读',
      'token.cacheWrite': '缓存写',
      'average.label': '平均',
      'average.perSession': '每对话 {value}',
      'average.perTurn': '每轮 {value}',
      'average.perStep': '每步 {value}',
      'subagent.label': '子代理',
      'subagent.note': '单独统计，不与主对话混排；合计已包含。',
      'subagent.empty': '这个工作区没有子代理消耗。',
      'subagent.share': '{sessions} 个子代理 · {tokens} · 占全部 {share}',
      'ranking.title': '对话排行',
      'ranking.empty': '这个工作区还没有对话产生 Token 消耗。',
      'ranking.sortTokens': 'Token',
      'ranking.sortSteps': '步数',
      'ranking.sortCalls': '调用',
      'ranking.meta': '{turns} 轮 · {steps} 步 · {calls} 次调用',
      'ranking.pendingCalls': '统计中…',
      'ranking.updated': '更新于 {time}',
      'ranking.untitled': '无标题会话',
      'ranking.from': '来自「{name}」',
      'total.label': '合计',
      'total.conversations': '主对话',
      'warnings.title': '说明',
      'badge.title': '本对话累计 {total} Token',
      'error.workspace-missing': '这个工作区已经不存在了。',
    }

    const STYLE = `
.tka-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.42);
  pointer-events: auto;
}
.tka-panel {
  display: flex;
  flex-direction: column;
  width: min(780px, 94vw);
  max-height: 86vh;
  overflow: hidden;
  color: var(--dsw-alias-label-primary, #f2f2f2);
  background: var(--dsw-alias-bg-layer-2, #232326);
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
  outline: none;
}
.tka-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 18px 10px;
}
.tka-heading { flex: 1; min-width: 0; }
.tka-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}
.tka-title small {
  margin-left: 8px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  font-weight: 400;
}
.tka-path {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tka-copy {
  flex: none;
  padding: 2px 6px;
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font: inherit;
  cursor: pointer;
}
.tka-copy:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06)); }
.tka-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.tka-switch {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 11px;
  cursor: pointer;
  user-select: none;
}
.tka-iconbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  cursor: pointer;
}
.tka-iconbtn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06));
  color: var(--dsw-alias-label-primary, #f2f2f2);
}
.tka-body {
  padding: 0 18px 18px;
  overflow-y: auto;
  scrollbar-width: thin;
}
.tka-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(104px, 1fr));
  gap: 8px;
  padding: 4px 0 14px;
}
.tka-cell {
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l1, #333338);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1, #26262a);
}
.tka-cell b {
  display: block;
  font-size: 17px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
}
.tka-cell span {
  display: block;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  white-space: nowrap;
}
.tka-block {
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l1, #333338);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #26262a);
  margin-bottom: 12px;
}
.tka-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.tka-block-head h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
}
.tka-big {
  font-size: 24px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.tka-sub {
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
}
.tka-bar {
  display: flex;
  width: 100%;
  height: 8px;
  margin: 10px 0 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--dsw-alias-bg-skeleton, rgba(255,255,255,0.06));
}
.tka-bar i { display: block; height: 100%; }
.tka-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 11px;
}
.tka-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-variant-numeric: tabular-nums;
}
.tka-legend i {
  width: 7px;
  height: 7px;
  border-radius: 2px;
}
.tka-legend em {
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-style: normal;
}
.tka-averages {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.tka-section { margin-top: 4px; }
.tka-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 14px 0 6px;
}
.tka-section-head h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
}
.tka-sort {
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 7px;
}
.tka-sort button {
  padding: 2px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  cursor: pointer;
}
.tka-sort button[aria-pressed="true"] {
  background: var(--dsw-alias-interactive-bg-active, rgba(255,255,255,0.1));
  color: var(--dsw-alias-label-primary, #f2f2f2);
}
.tka-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px 9px;
  border-radius: 8px;
  overflow: hidden;
}
.tka-row:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.05)); }
.tka-rank {
  flex: none;
  width: 18px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.tka-row-main { flex: 1; min-width: 0; }
.tka-row-title {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.45;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tka-row-meta {
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 10px;
  line-height: 1.5;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tka-row-num {
  flex: none;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.tka-row-num b { display: block; font-size: 12px; font-weight: 600; }
.tka-row-num span { display: block; color: var(--dsw-alias-label-tertiary, #9a9aa2); font-size: 10px; }
.tka-row-bar {
  position: absolute;
  left: 36px;
  right: 8px;
  bottom: 2px;
  height: 2px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-skeleton, rgba(255,255,255,0.05));
}
.tka-row-bar i { display: block; height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); }
.tka-empty {
  padding: 10px 8px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
}
.tka-subagent {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 8px;
}
.tka-subagent:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.05)); }
.tka-tag {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-active, rgba(255,255,255,0.1));
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 10px;
}
.tka-error, .tka-loading {
  padding: 26px 6px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 12px;
  text-align: center;
}
.tka-error button {
  margin-left: 10px;
  padding: 3px 10px;
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.tka-warnings {
  margin-top: 12px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 10px;
  line-height: 1.6;
}
.tka-warnings b {
  display: block;
  margin-bottom: 2px;
  color: var(--dsw-alias-state-warn-primary, #d9a441);
  font-weight: 600;
}
.tka-badge {
  flex: none;
  margin-left: 4px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
  white-space: nowrap;
}
.tka-pending {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--dsw-alias-state-warn-primary, #d9a441);
  font-size: 10px;
}
`

    /** Interpolate `{name}` placeholders the way the locale service does. */
    function fill(template, params) {
      if (params === undefined) return template
      return template.replace(/\{(\w+)\}/g, (match, key) => (key in params ? String(params[key]) : match))
    }

    /** Sum the four provider buckets. */
    function sumBuckets(totals) {
      if (totals === null || typeof totals !== 'object') return 0
      const value = (totals.uncachedInputTokens ?? 0) + (totals.outputTokens ?? 0)
        + (totals.cacheReadTokens ?? 0) + (totals.cacheWriteTokens ?? 0)
      return Number.isFinite(value) && value > 0 ? value : 0
    }

    /** Compact token figure: 940, 12.3K, 4.56M, 1.2B. */
    function compact(value) {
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

    /** Exact grouped figure. */
    function exact(value) {
      return Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '0'
    }

    /** Percentage with one decimal, or an em dash for an absent rate. */
    function percent(rate) {
      return typeof rate === 'number' && Number.isFinite(rate) ? `${(rate * 100).toFixed(1)}%` : '—'
    }

    /** Wall time: 45s, 12m 3s, 1h 40m. */
    function duration(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return '—'
      const seconds = Math.round(ms / 1000)
      if (seconds < 60) return `${seconds}s`
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) return seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`
      const hours = Math.floor(minutes / 60)
      return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`
    }

    /** Short local timestamp for the header and row meta. */
    function when(ts) {
      if (!Number.isFinite(ts)) return '—'
      try {
        return new Intl.DateTimeFormat(undefined, {
          month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
        }).format(new Date(ts))
      } catch {
        return new Date(ts).toLocaleString()
      }
    }

    /** The dialog's open state, shared by the menu action and the overlay. */
    function createDialogStore() {
      let state = { open: false, workspaceId: null, title: '' }
      const listeners = new Set()
      const emit = () => { for (const listener of listeners) listener() }
      return {
        get: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        open(workspaceId, title) {
          state = { open: true, workspaceId, title: title ?? '' }
          emit()
        },
        close() {
          state = { open: false, workspaceId: null, title: '' }
          emit()
        },
      }
    }

    const dialog = createDialogStore()

    /** A tiny bar-chart mark reused by the menu icon and the dialog header. */
    function AtlasMark({ size = 16 }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', 'aria-hidden': true,
      },
      h('path', { d: 'M4.5 19.5h15' }),
      h('path', { d: 'M7.5 19.5v-5' }),
      h('path', { d: 'M12 19.5V10' }),
      h('path', { d: 'M16.5 19.5V4.5' }),
      h('circle', { cx: 19, cy: 6.5, r: 1.6, fill: 'currentColor', stroke: 'none' }))
    }

    /**
     * Non-interactive cumulative token badge for one sidebar conversation row.
     * Uses the session list's summary projection, so it costs no Host request.
     */
    function SessionTokenBadge({ sessionId, useSessions, t }) {
      // The summary projection carries the flat four-bucket wire value.
      const usage = useSessions(state => state.projectionsBySession?.[sessionId]?.values?.tokenUsage)
      const total = sumBuckets(usage)
      if (total < 1000) return null
      const label = fill(t('badge.title'), { total: exact(total) })
      return h('span', { className: 'tka-badge', title: label, 'aria-label': label }, compact(total))
    }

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
    function ConversationRow({ row, rank, t, parentName }) {
      const title = row.title ?? t('ranking.untitled')
      const calls = row.toolCalls === null ? t('ranking.pendingCalls') : String(row.toolCalls)
      const meta = fill(t('ranking.meta'), { turns: row.turns, steps: row.steps, calls })
      const updated = row.updatedAt === null ? null : fill(t('ranking.updated'), { time: when(row.updatedAt) })
      const from = parentName === undefined ? null : fill(t('ranking.from'), { name: parentName })
      return h('div', { className: 'tka-row' },
        h('span', { className: 'tka-rank' }, String(rank)),
        h('div', { className: 'tka-row-main' },
          h('div', { className: 'tka-row-title', title }, title),
          h('div', { className: 'tka-row-meta' }, from === null ? meta : `${from} · ${meta}`,
            updated === null ? null : ` · ${updated}`)),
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
      const state = useSyncExternalStore(dialog.subscribe, dialog.get, dialog.get)
      const [includeArchived, setIncludeArchived] = useState(false)
      const [sort, setSort] = useState('tokens')
      const [report, setReport] = useState(null)
      const [error, setError] = useState(null)
      const [loading, setLoading] = useState(false)
      const [nonce, setNonce] = useState(0)
      const [copied, setCopied] = useState(false)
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

      const close = () => dialog.close()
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
      const copyPath = () => {
        const path = report?.workspace?.path
        if (typeof path !== 'string' || path === '') return
        navigator.clipboard?.writeText(path)?.then(() => {
          setCopied(true)
          if (copyTimer.current !== null) clearTimeout(copyTimer.current)
          copyTimer.current = setTimeout(() => setCopied(false), 1500)
        }).catch(() => {})
      }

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
            }, copied ? t('dialog.copied') : t('dialog.copyPath')))),
        h('div', { className: 'tka-tools' },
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

    /** Refresh arrow. */
    function RefreshGlyph() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('path', { d: 'M20 11a8 8 0 1 0-2.34 5.66' }), h('path', { d: 'M20 5v6h-6' }))
    }

    /** Close cross. */
    function CloseGlyph() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': true,
      }, h('path', { d: 'M6 6l12 12' }), h('path', { d: 'M18 6L6 18' }))
    }

    /** Client plugin body. */
    function apply(ctx) {
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-token-atlas', '')
        style.textContent = STYLE
        document.head.appendChild(style)
        return () => { style.remove() }
      }, 'token-atlas: styles')

      ctx.effect(() => ctx.locale.register(NS, 'en', EN), 'token-atlas: en dictionary')
      ctx.effect(() => ctx.locale.register(NS, 'zh', ZH), 'token-atlas: zh dictionary')
      const t = ctx.locale.bind(NS)

      ctx.effect(() => ctx.contextMenus.register({
        id: 'workspace.token-atlas',
        target: 'workspace',
        order: 250,
        resolve: ({ workspaceId, displayTitle }) => [{
          id: 'open',
          label: t('menu.open'),
          icon: { key: 'token-atlas' },
          run: () => dialog.open(workspaceId, displayTitle),
        }],
      }), 'token-atlas: workspace menu entry')

      ctx.slots.inject('contextMenu.icon', () => ctx.slots.register(
        { name: 'contextMenu.icon', key: 'token-atlas' },
        () => h(AtlasMark, { size: 16 }),
      ))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register(
        { name: 'shell.overlay', id: 'token-atlas.dialog', order: 60, locale: NS },
        TokenAtlasDialog,
      ))

      ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register(
        { name: 'sidebar.session.row.trailing', id: 'token-atlas.badge', order: 40, locale: NS },
        SessionTokenBadge,
      ))
    }

    return { inject: ['slots', 'contextMenus', 'locale'], apply }
  },
})
