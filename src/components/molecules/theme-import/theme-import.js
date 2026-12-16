/**
 * Theme import molecule — bringing a theme in from a file, first step:
 * the file is dropped (here, or anywhere on the page behind the menu),
 * picked, or its text pasted — a Base16 scheme as YAML or JSON, or a
 * Design Tokens file. A text the server cannot read as a theme is refused
 * in plain words. When it can, `<theme-trial>` takes over: the page shows
 * the theme before anything is kept. State:
 * `#utils/themeUi/importState.js`.
 * @module components/molecules/theme-import
 */

import { define } from 'hybrids';
import { connectStep } from '#utils/themeUi/importEvents.js';
import { pickView } from '#utils/themeUi/importParts.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { watch } from '#utils/ui/observable.js';

/** @typedef {import('#utils/themeUi/importEvents.js').ThemeImportHost} ThemeImportHost */

/** @type {import('hybrids').Component<ThemeImportHost>} */
export default define({
  tag: 'theme-import',
  state: watch(themeImport),
  menu: watch(themeMenu),
  entered: { value: true, connect: connectStep },
  render: { value: pickView, shadow: false },
});
