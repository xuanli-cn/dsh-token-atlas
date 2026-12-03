import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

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

/** Load the browser artifact in a sandbox and return the captured factory. */
function loadClient() {
  let captured = null
  const styles = []
  const sandbox = {
    window: { __ModuleLoader__: { load(definition) { captured = definition } } },
    document: {
      activeElement: null,
      createElement() {
        return { attributes: {}, textContent: '', setAttribute(name, value) { this.attributes[name] = value }, remove() {} }
      },
      head: { appendChild(node) { styles.push(node) } },
    },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    navigator: {},
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(captured !== null, 'client registers its factory with the module loader')
  return { definition: captured, styles }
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

test('client registers the three surfaces and both dictionaries', async () => {
  const { definition } = loadClient()
  assert.equal(definition.id, 'dsh-token-atlas')
  const plugin = definition.factory(name => {
    assert.equal(name, 'react')
    return React
  })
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

test('the workspace menu action opens the dialog store', () => {
  const { definition } = loadClient()
  const plugin = definition.factory(() => React)
  const { ctx, menus } = makeContext()
  plugin.apply(ctx)
  const actions = menus[0].resolve({ workspaceId: 'ws-1', displayTitle: 'My project' })
  assert.equal(actions.length, 1)
  assert.equal(actions[0].label, 'Token stats…')
  assert.equal(actions[0].icon.key, 'token-atlas')
  assert.equal(typeof actions[0].run, 'function')
  assert.doesNotThrow(() => actions[0].run())
})

test('the row badge hides tiny totals and shows compact ones', () => {
  const { definition } = loadClient()
  const plugin = definition.factory(() => React)
  const { ctx, slots } = makeContext()
  plugin.apply(ctx)
  const badge = slots.find(entry => entry.options.name === 'sidebar.session.row.trailing').component
  const t = key => key

  const render = totals => badge({
    sessionId: 's1',
    t,
    useSessions: selector => selector({ projectionsBySession: { s1: { values: { tokenUsage: { totals } } } } }),
  })

  assert.equal(render({ uncachedInputTokens: 900, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }), null)
  const shown = render({ uncachedInputTokens: 1200, outputTokens: 800, cacheReadTokens: 3000, cacheWriteTokens: 0 })
  assert.equal(shown.type, 'span')
  assert.equal(shown.props.className, 'tka-badge')
  assert.equal(shown.props.children[0], '5K')
  assert.equal(shown.props.title, 'badge.title')
})

test('the badge tolerates a session without projections', () => {
  const { definition } = loadClient()
  const plugin = definition.factory(() => React)
  const { ctx, slots } = makeContext()
  plugin.apply(ctx)
  const badge = slots.find(entry => entry.options.name === 'sidebar.session.row.trailing').component
  assert.equal(badge({ sessionId: 'ghost', t: key => key, useSessions: selector => selector({}) }), null)
})

test('the style sheet is injected and removed by its effect', () => {
  const { definition, styles } = loadClient()
  const plugin = definition.factory(() => React)
  const { ctx } = makeContext()
  // Capture the disposer returned by the style effect.
  let dispose = null
  const originalEffect = ctx.effect
  ctx.effect = (install, label) => {
    const result = originalEffect(install, label)
    if (label === 'token-atlas: styles') dispose = result
    return result
  }
  plugin.apply(ctx)
  assert.equal(styles.length, 1)
  assert.equal(styles[0].attributes['data-token-atlas'], '')
  assert.ok(styles[0].textContent.includes('.tka-panel'))
  assert.equal(typeof dispose, 'function')
})
