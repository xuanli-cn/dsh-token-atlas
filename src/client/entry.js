/**
 * Browser entry: the single artifact the Client module loader serves.
 *
 * It only speaks the loader protocol and hands the shell's React to the
 * plugin composition. Everything else lives in the sibling modules, which the
 * build step bundles into `dist/client.js`.
 */
import { createClientPlugin } from './plugin.js'

window.__ModuleLoader__.load({
  id: 'dsh-token-atlas',
  factory(require) {
    return createClientPlugin(require('react'))
  },
})
