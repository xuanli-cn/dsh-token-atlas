import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

/** A React stub: the bundle is only loaded and inspected, never rendered. */
const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) { return { type, props: { ...(props ?? {}), children } } },
  useEffect() {},
  useRef(value) { return { current: value } },
  useState(value) { return [value, () => {}] },
  useSyncExternalStore() { return { open: false } },
}

test('the built artifact registers the plugin and its inject list', async () => {
  let source
  try {
    source = await readFile(new URL('../dist/client.js', import.meta.url), 'utf8')
  } catch {
    assert.fail('dist/client.js is missing; run `npm run build` first')
  }
  let captured = null
  const sandbox = {
    window: { __ModuleLoader__: { load(definition) { captured = definition } } },
    document: { createElement() { return { setAttribute() {}, remove() {} } }, head: { appendChild() {} } },
    console,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(source, sandbox, { filename: 'dist/client.js' })
  assert.ok(captured !== null, 'the artifact registers with the module loader')
  assert.equal(captured.id, 'dsh-token-atlas')
  assert.equal(typeof captured.factory, 'function')

  const plugin = captured.factory(specifier => {
    assert.equal(specifier, 'react')
    return React
  })
  assert.deepEqual([...plugin.inject], ['slots', 'contextMenus', 'locale'])
  assert.equal(typeof plugin.apply, 'function')
})

test('the artifact carries the stylesheet and the report route', async () => {
  const source = await readFile(new URL('../dist/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('.tka-panel'), 'stylesheet is bundled')
  assert.ok(source.includes('.tka-copy-summary'), 'copy summary control is bundled')
  assert.ok(source.includes('writeText'), 'clipboard access is bundled')
  assert.ok(source.includes('/token-atlas/api/workspace'), 'report route is bundled')
  assert.ok(!source.includes('__tkaTest'), 'no test hooks in the artifact')
})
