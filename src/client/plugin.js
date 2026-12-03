/**
 * Client plugin composition.
 *
 * Wires the three surfaces — the workspace menu entry, the overlay dialog and
 * the conversation-row badge — onto one plugin instance, and binds the copy,
 * the stylesheet and the shared open state each surface needs.
 */

import { createSessionTokenBadge } from './badge.js'
import { createDialogSurface } from './dialog.js'
import { createIcons } from './icons.js'
import { EN, NS, ZH } from './locale.js'
import { createDialogStore } from './store.js'
import { STYLE } from './styles.js'

/**
 * Build the client plugin face.
 * @param {object} React - the shell's React namespace.
 * @param {{store?: object}} [options] - optional injected dialog store (tests).
 * @returns {{inject: string[], apply: Function}} the plugin definition.
 */
export function createClientPlugin(React, options = {}) {
  const h = React.createElement
  const store = options.store ?? createDialogStore()
  const { AtlasMark } = createIcons(h)
  const { TokenAtlasDialog } = createDialogSurface(React, store)
  const SessionTokenBadge = createSessionTokenBadge(h)

  /**
   * Register the plugin's surfaces on the client context.
   * @param {object} ctx - client plugin context.
   */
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
        run: () => store.open(workspaceId, displayTitle),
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
}
