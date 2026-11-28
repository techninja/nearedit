/**
 * Theme import molecule — bringing a theme in from a file, inside the
 * theme menu. First a file is given: dropped, picked, or its text pasted
 * (a Base16 scheme as YAML or JSON, or a Design Tokens file). Then the
 * whole page shows the theme it would be, and this says what the server
 * found — which colours were moved to stay readable, what is missing —
 * and asks for a name; Keep stores it in the library and uses it, Cancel
 * puts the page back. State: `#utils/themeUi/importState.js`.
 * @module components/molecules/theme-import
 */

import { html, define } from 'hybrids';
import * as on from '#utils/themeUi/importEvents.js';
import { lookView } from '#utils/themeUi/importLook.js';
import { pickView } from '#utils/themeUi/importParts.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { watch } from '#utils/ui/observable.js';

/** @typedef {import('#utils/themeUi/importEvents.js').ThemeImportHost} ThemeImportHost */

/**
 * @param {ThemeImportHost} host
 * @returns {() => void} disconnect
 */
function connectImport(host) {
  on.focusStart(host);
  return () => {};
}

/** @type {import('hybrids').Component<ThemeImportHost>} */
export default define({
  tag: 'theme-import',
  state: watch(themeImport),
  menu: watch(themeMenu),
  step: { value: ({ state }) => state.step, observe: on.handleStep },
  entered: { value: true, connect: connectImport },
  render: {
    value: (host) =>
      host.state.step === 'try' && host.state.answer ? lookView(host) : pickView(host),
    shadow: false,
  },
});
