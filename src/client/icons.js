/**
 * Inline glyphs for the menu entry and the dialog header.
 *
 * They are plain React elements built with the caller's `h`, so this module
 * needs no React import and stays usable in the direct-module tests.
 */

/**
 * Build the plugin's glyph components.
 * @param {Function} h - `React.createElement`.
 * @returns {{AtlasMark:Function, RefreshGlyph:Function, CloseGlyph:Function, CopyGlyph:Function}} the glyphs.
 */
export function createIcons(h) {
  /**
   * A three-bar chart mark with a token dot; the plugin's visual signature.
   * @param {{size?: number}} props - glyph size in pixels.
   * @returns {object} the SVG element.
   */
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

  /** Two overlapping sheets; marks the copy actions. */
  function CopyGlyph({ size = 14 }) {
    return h('svg', {
      viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    },
    h('rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }),
    h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }))
  }

  return { AtlasMark, RefreshGlyph, CloseGlyph, CopyGlyph }
}
