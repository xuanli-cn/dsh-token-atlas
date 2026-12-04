import test from 'node:test'
import assert from 'node:assert/strict'
import { copyText } from '../src/client/clipboard.js'

/** A document double recording the textarea the fallback creates. */
function makeDocument(execResult = true) {
  const created = []
  const appended = []
  const removed = []
  const document = {
    created,
    appended,
    removed,
    execCommand(command) {
      this.lastCommand = command
      return execResult
    },
    body: {
      appendChild(node) { appended.push(node) },
    },
    createElement(tag) {
      const node = {
        tag,
        attributes: {},
        style: {},
        value: '',
        setAttribute(name, value) { this.attributes[name] = value },
        setSelectionRange(start, end) { this.selection = [start, end] },
        focus() {},
        select() { this.selected = true },
        remove() { removed.push(this) },
      }
      created.push(node)
      return node
    },
  }
  return document
}

test('the async Clipboard API is used when it is available', async () => {
  const written = []
  const ok = await copyText('hello', {
    navigator: { clipboard: { writeText: async text => { written.push(text) } } },
    document: null,
  })
  assert.equal(ok, true)
  assert.deepEqual(written, ['hello'])
})

test('a rejected async write falls back to the selection copy', async () => {
  const document = makeDocument(true)
  const ok = await copyText('fallback', {
    navigator: { clipboard: { writeText: async () => { throw new Error('denied') } } },
    document,
  })
  assert.equal(ok, true)
  assert.equal(document.created.length, 1)
  const [area] = document.created
  assert.equal(area.tag, 'textarea')
  assert.equal(area.value, 'fallback')
  assert.equal(area.attributes.readonly, '')
  assert.equal(area.selected, true)
  assert.equal(document.lastCommand, 'copy')
  assert.deepEqual(document.removed, [area])
})

test('without a Clipboard API the fallback still runs', async () => {
  const document = makeDocument(true)
  const ok = await copyText('plain', { navigator: {}, document })
  assert.equal(ok, true)
  assert.deepEqual(document.appended, document.created)
})

test('a failing fallback reports false instead of throwing', async () => {
  const denied = makeDocument(false)
  assert.equal(await copyText('x', { navigator: {}, document: denied }), false)

  const broken = {
    createElement() { throw new Error('nope') },
  }
  assert.equal(await copyText('x', { navigator: {}, document: broken }), false)

  assert.equal(await copyText('x', { navigator: {}, document: null }), false)
})
