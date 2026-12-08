/**
 * Theme trial molecule — a theme from a file, on trial: the whole page
 * shows it, and nothing is kept yet. This says what the file would be —
 * its colours, its kind, which colours were moved to stay readable (each
 * from what to what), what else is worth knowing, and what is missing when
 * it cannot be kept — and asks for the name it is kept under, saying the
 * file that becomes and whether a theme of the library would be replaced.
 * Keep stores it in the library and uses it; Cancel puts the page back.
 * It follows `<theme-import>` in the theme menu; state:
 * `#utils/themeUi/importState.js`.
 * @module components/molecules/theme-trial
 */

import { define, html } from 'hybrids';
import { connectStep } from '#utils/themeUi/importEvents.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { trialView } from '#utils/themeUi/trialParts.js';
import { watch } from '#utils/ui/observable.js';

/** @typedef {import('#utils/themeUi/importEvents.js').ThemeImportHost} ThemeImportHost */

/** @type {import('hybrids').Component<ThemeImportHost>} */
export default define({
  tag: 'theme-trial',
  state: watch(themeImport),
  menu: watch(themeMenu),
  entered: { value: true, connect: connectStep },
  render: {
    value: (host) => (host.state.answer ? trialView(host) : html``),
    shadow: false,
  },
});
