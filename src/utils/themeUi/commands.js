/**
 * Command catalog — the theme: open the theme menu from the keyboard.
 * Joins the View group of the registry, so the shortcuts list and both
 * keymaps find it like any other command.
 * @module utils/themeUi/commands
 */

import { commandsFor } from '#utils/commands/catalogKit.js';
import { openThemeMenu } from './menu.js';

/** @typedef {import('#utils/commands/registry.js').Command} Command */

const look = commandsFor('View');

/** @type {Command[]} */
export const THEME_COMMANDS = [
  look('theme.switch', 'Switch theme…', ['Alt+Shift+T'], () => openThemeMenu(), {
    icon: 'palette',
  }),
];
