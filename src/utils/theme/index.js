/**
 * Colour themes for the editor — a theme is a small file of named roles;
 * everything the interface paints with is found from it. This is the
 * model: the roles and what is derived from them, validation with
 * contrast, the Design Tokens form a theme is stored in, the mapping of
 * Base16 schemes, the built-in themes, and which theme a preference shows.
 * Everything exported here is isomorphic and pure (what runs in the page
 * only is `page/kept.js`, and the app's side is `#utils/ui/theme.js`).
 * Contract: docs/app-spec/THEMES.md.
 * @module utils/theme
 */

export {
  ROLES,
  ROLE_GROUPS,
  REQUIRED_ROLES,
  completeRoles,
  groupOf,
  roleAt,
  roleOf,
} from './roles.js';
export { CLIP_ROLE_IDS } from './rolesTimeline.js';
export { DERIVED } from './derived.js';
export { THEME_TOKENS, themeRule, themeVariables } from './variables.js';
export {
  RESERVED_IDS,
  SCHEMES,
  THEME_ID,
  THEME_LIMITS,
  isScheme,
  isThemeId,
  normalizeTheme,
  themeIdFrom,
} from './model.js';
export { effectiveTheme } from './resolve.js';
export {
  CONTRAST_RULES,
  MARK_CONTRAST,
  TEXT_CONTRAST,
  contrastMessage,
  measure,
} from './contrast.js';
export { fieldProblems, idProblem, validateTheme } from './validate.js';
export {
  TOKENS_SUFFIX,
  TOKENS_TYPE,
  VENDOR,
  fromDesignTokens,
  toDesignTokens,
} from './designTokens.js';
export { printTokens } from './tokens/print.js';
export { BASE16_NAMES, parseBase16 } from './base16.js';
export { BASE16_ROLES, fromBase16 } from './base16Map.js';
export {
  BUILTIN_THEMES,
  SYSTEM_THEMES,
  THEME_TABLE,
  builtinTheme,
  isBuiltinTheme,
} from './builtin/index.js';
export { STORED, SYSTEM, paintTheme, pickTheme } from './preference.js';
