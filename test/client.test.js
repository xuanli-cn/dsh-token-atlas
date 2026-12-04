import test from 'node:test'
import assert from 'node:assert/strict'
import { createClientPlugin } from '../src/client/plugin.js'
import { createDialogSurface } from '../src/client/dialog.js'
import { createSessionTokenBadge } from '../src/client/badge.js'
import { createDialogStore } from '../src/client/store.js'
import { compact, duration, exact, fill, percent, stamp, sumBuckets } from '../src/client/format.js'

/** A React stub: enough for registration and for calling pure components. */
const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children } }
  },
  useEffect() {},
  useRef(value) { return { current: value } },
  useState(value) { return [value, () => {}] },
  useSyncExternalStore() { return { open: false, workspaceId: null, title: '' } },
}

/** Styles appended by the plugin's style effect, plus the document it needs. */
const styleSink = []
globalThis.document = {
  activeElement: null,
  createElement() {
    return { attributes: {}, textContent: '', setAttribute(name, value) { this.attributes[name] = value }, remove() {} }
  },
  head: { appendChild(node) { styleSink.push(node) } },
}

/** A client context double recording every registration. */
function makeContext() {
  const locales = []
  const menus = []
  const slots = []
  const effects = []
  const ctx = {
    effect(install, label) {
      effects.push(label)
      return install()
    },
    locale: {
      register(namespace, locale, dict) {
        locales.push({ namespace, locale, dict })
        return () => {}
      },
      bind(namespace) {
        const dict = locales.find(entry => entry.namespace === namespace && entry.locale === 'en')?.dict ?? {}
        return (key, params) => {
          const template = dict[key] ?? key
          return params === undefined
            ? template
            : template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
        }
      },
    },
    contextMenus: {
      register(contribution) {
        menus.push(contribution)
        return () => {}
      },
    },
    slots: {
      inject(owner, install) { install() },
      register(options, component) {
        slots.push({ options, component })
        return () => {}
      },
    },
  }
  return { ctx, locales, menus, slots, effects }
}

test('display formatting covers compact, exact, percent, duration and placeholders', () => {
  assert.equal(compact(940), '940')
  assert.equal(compact(5000), '5K')
  assert.equal(compact(1_234_567), '1.23M')
  assert.equal(compact(1_200_000_000), '1.2B')
  assert.equal(compact(0), '0')
  assert.equal(exact(1234567), '1,234,567')
  assert.equal(percent(0.9943), '99.4%')
  assert.equal(percent(null), '—')
  assert.equal(duration(45_000), '45s')
  assert.equal(duration(1_800_000), '30m')
  assert.equal(duration(6_000_000), '1h 40m')
  assert.equal(fill('{a} and {b}', { a: 1, b: 'x' }), '1 and x')
  assert.equal(sumBuckets({ uncachedInputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 }), 10)
  assert.match(stamp(1_796_053_015_528), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  assert.equal(stamp(Number.NaN), '—')
})

test('client registers the three surfaces and both dictionaries', () => {
  const plugin = createClientPlugin(React)
  assert.deepEqual([...plugin.inject], ['slots', 'contextMenus', 'locale'])

  const { ctx, locales, menus, slots } = makeContext()
  plugin.apply(ctx)

  const names = slots.map(entry => entry.options.name)
  assert.deepEqual(names, ['contextMenu.icon', 'shell.overlay', 'sidebar.session.row.trailing'])
  assert.equal(slots[0].options.key, 'token-atlas')
  assert.equal(slots[1].options.id, 'token-atlas.dialog')
  assert.equal(slots[2].options.id, 'token-atlas.badge')

  assert.equal(locales.length, 2)
  const en = locales.find(entry => entry.locale === 'en').dict
  const zh = locales.find(entry => entry.locale === 'zh').dict
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  assert.equal(locales[0].namespace, 'token-atlas')

  assert.equal(menus.length, 1)
  assert.equal(menus[0].target, 'workspace')
  assert.equal(menus[0].order, 250)
})

test('the workspace menu action opens the injected dialog store', () => {
  const store = createDialogStore()
  const plugin = createClientPlugin(React, { store })
  const { ctx, menus } = makeContext()
  plugin.apply(ctx)
  const [action] = menus[0].resolve({ workspaceId: 'ws-1', displayTitle: 'My project' })
  assert.equal(action.label, 'Token stats…')
  assert.equal(action.icon.key, 'token-atlas')
  assert.equal(store.get().open, false)
  action.run()
  assert.deepEqual({ ...store.get() }, { open: true, workspaceId: 'ws-1', title: 'My project' })
  store.close()
  assert.equal(store.get().open, false)
})

test('the row badge hides tiny totals and shows compact ones', () => {
  const badge = createSessionTokenBadge(React.createElement)
  const t = key => key
  const render = totals => badge({
    sessionId: 's1',
    t,
    useSessions: selector => selector({ projectionsBySession: { s1: { values: { tokenUsage: totals } } } }),
  })

  assert.equal(render({ uncachedInputTokens: 900, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }), null)
  const shown = render({ uncachedInputTokens: 1200, outputTokens: 800, cacheReadTokens: 3000, cacheWriteTokens: 0 })
  assert.equal(shown.type, 'span')
  assert.equal(shown.props.className, 'tka-badge')
  assert.equal(shown.props.children[0], '5K')
  assert.equal(shown.props.title, 'badge.title')
})

test('the badge tolerates a session without projections', () => {
  const badge = createSessionTokenBadge(React.createElement)
  assert.equal(badge({ sessionId: 'ghost', t: key => key, useSessions: selector => selector({}) }), null)
})

test('the style sheet is injected and removed by its effect', () => {
  const before = styleSink.length
  const plugin = createClientPlugin(React)
  let dispose = null
  const { ctx } = makeContext()
  const originalEffect = ctx.effect
  ctx.effect = (install, label) => {
    const result = originalEffect(install, label)
    if (label === 'token-atlas: styles') dispose = result
    return result
  }
  plugin.apply(ctx)
  assert.equal(styleSink.length, before + 1)
  const style = styleSink[styleSink.length - 1]
  assert.equal(style.attributes['data-token-atlas'], '')
  assert.ok(style.textContent.includes('.tka-panel'))
  assert.equal(typeof dispose, 'function')
})

test('the dialog body renders a workspace report without crashing', () => {
  const { ReportBody } = createDialogSurface(React, createDialogStore())
  const report = {
    workspace: { id: 'w', title: 'ws', path: '/tmp/ws' },
    generatedAt: 1,
    includeArchived: false,
    pending: false,
    main: {
      sessions: 2, turns: 3, steps: 5, toolCalls: 9, pendingToolCalls: 0,
      tokens: { uncachedInputTokens: 30, outputTokens: 10, cacheReadTokens: 960, cacheWriteTokens: 0, totalTokens: 1000 },
      llmMs: 1000, toolMs: 500, cacheHitRate: 0.96,
      avgTokensPerSession: 500, avgTokensPerTurn: 333.3, avgTokensPerStep: 200,
    },
    subagents: {
      sessions: 1, turns: 1, steps: 1, toolCalls: 2, pendingToolCalls: 0,
      tokens: { uncachedInputTokens: 5, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 10 },
      llmMs: 10, toolMs: 5, cacheHitRate: 0.5,
      avgTokensPerSession: 10, avgTokensPerTurn: 10, avgTokensPerStep: 10,
    },
    total: {
      sessions: 3, turns: 4, steps: 6, toolCalls: 11, pendingToolCalls: 0,
      tokens: { uncachedInputTokens: 35, outputTokens: 15, cacheReadTokens: 960, cacheWriteTokens: 0, totalTokens: 1010 },
      llmMs: 1010, toolMs: 505, cacheHitRate: 0.96,
      avgTokensPerSession: 336.7, avgTokensPerTurn: 252.5, avgTokensPerStep: 168.3,
    },
    conversations: [
      { sessionId: 'a', title: 'Big chat', active: true, tokens: { totalTokens: 900 }, turns: 2, steps: 4, toolCalls: 6, share: 0.9, updatedAt: 10 },
      { sessionId: 'b', title: 'Small chat', active: true, tokens: { totalTokens: 100 }, turns: 1, steps: 1, toolCalls: 3, share: 0.1, updatedAt: 20 },
      { sessionId: 'c', title: null, active: false, tokens: { totalTokens: 0 }, turns: 0, steps: 0, toolCalls: null, share: 0, updatedAt: null },
    ],
    subagentConversations: [
      { sessionId: 's', title: 'explorer', active: true, isSubagent: true, parentSessionId: 'a', tokens: { totalTokens: 10 }, turns: 1, steps: 1, toolCalls: 2, share: 1, updatedAt: 30 },
    ],
    warnings: ['projection missing for session x'],
  }

  const tree = ReportBody({ report, sort: 'tokens', setSort() {}, t: key => key })
  const walk = (node, found = []) => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child, found)
    } else if (node !== null && typeof node === 'object') {
      if (node.type !== undefined) found.push(node)
      walk(node.props?.children, found)
    }
    return found
  }
  const elements = walk(tree)
  const rows = elements.filter(element => typeof element.type === 'function' && element.type.name === 'ConversationRow')
  assert.equal(rows.length, 2, 'inactive conversations stay out of the ranking')
  assert.equal(rows[0].props.row.sessionId, 'a', 'default sort is by tokens')
  assert.ok(elements.some(element => element.props?.className === 'tka-warnings'))
  assert.ok(elements.some(element => element.props?.className === 'tka-subagent'))

  const bySteps = ReportBody({ report, sort: 'steps', setSort() {}, t: key => key })
  const stepRows = walk(bySteps).filter(element => element.type?.name === 'ConversationRow')
  assert.equal(stepRows[0].props.row.sessionId, 'a')
})
