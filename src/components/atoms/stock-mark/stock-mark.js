/**
 * A licence at a glance — `CC BY`, `CC0`, `Public domain`, `NASA` — in the
 * tone that says how much it asks for: nothing, a credit, or more than a
 * credit. Hovering it shows the plain sentence of what the licence asks
 * for; screen readers are read the licence's full name.
 * @module components/atoms/stock-mark
 */

import { define, html } from 'hybrids';
import { licenseMark } from '#utils/stockUi/licenseMarks.js';

/**
 * @typedef {Object} StockMarkHost
 * @property {string} license - A licence id, or words of one's own
 */

/** @type {import('hybrids').Component<StockMarkHost>} */
export default define({
  tag: 'stock-mark',
  license: '',
  render: {
    value: ({ license }) => {
      const mark = licenseMark(license);
      return html`<span
        class="chip stock-mark"
        data-tone="${mark.tone}"
        title="${mark.sentence}"
        aria-label="${`Licence: ${mark.name || mark.text}`}"
        >${mark.text}</span
      >`;
    },
    shadow: false,
  },
});
