/**
 * Clipboard access for the dialog's copy actions.
 *
 * The async Clipboard API is the happy path, but it is unavailable on plain
 * HTTP origins and can reject when the document is not focused, so a hidden
 * textarea plus `execCommand('copy')` stays as the fallback. The result is a
 * boolean because the dialog only needs to show success or failure.
 */

/**
 * Copy through the deprecated selection API.
 * @param {string} text - text to place on the clipboard.
 * @param {Document|undefined} doc - the surrounding document.
 * @returns {boolean} whether the browser reported success.
 */
function legacyCopy(text, doc) {
  if (doc === undefined || doc === null || typeof doc.createElement !== 'function') return false
  let area = null
  try {
    area = doc.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.setAttribute('aria-hidden', 'true')
    Object.assign(area.style, { position: 'fixed', top: '0', left: '-9999px', opacity: '0' })
    doc.body.appendChild(area)
    area.focus()
    area.select()
    if (typeof area.setSelectionRange === 'function') area.setSelectionRange(0, text.length)
    return typeof doc.execCommand === 'function' && doc.execCommand('copy') === true
  } catch {
    return false
  } finally {
    if (area !== null && typeof area.remove === 'function') {
      try {
        area.remove()
      } catch {
        // The node may already be detached; nothing left to clean up.
      }
    }
  }
}

/**
 * Copy text to the system clipboard, falling back when the async API is absent
 * or refuses. Never throws.
 * @param {string} text - text to copy.
 * @param {object} [env] - globals to use; defaults to the browser's.
 * @param {object} [env.navigator] - object carrying `clipboard.writeText`.
 * @param {Document} [env.document] - document used by the fallback.
 * @returns {Promise<boolean>} whether the copy succeeded.
 */
export async function copyText(text, env = globalThis) {
  const clipboard = env?.navigator?.clipboard
  if (clipboard !== undefined && clipboard !== null && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // Permission denied, insecure context, or a non-focused document: retry
      // with the selection fallback, which needs no permission prompt.
    }
  }
  return legacyCopy(text, env?.document)
}
