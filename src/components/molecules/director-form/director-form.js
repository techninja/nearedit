/**
 * `<param-form>` — renders an `ActionField[]` schema as a form: range,
 * select (with optional free-text chips), toggle, text and file fields.
 * Fields with a `when` condition are hidden when it is not met. Fields
 * sharing a `group` string are separated by a section heading.
 * Announces `fieldchange` with `detail: { key, value }`; holds no values.
 *
 * Also registered as `<director-form>` for backwards compatibility.
 * @module components/molecules/director-form
 */

import { html, define, dispatch } from 'hybrids';
import { isFieldShown } from '#utils/director/fields.js';
import { fieldBlocked } from '#utils/directorUi/availability.js';
import { fieldControl } from '#utils/directorUi/fieldControls.js';

/**
 * @typedef {import('#utils/director/fields.js').ActionField} ActionField
 * @typedef {Object} ParamFormHost
 * @property {ActionField[]} fields
 * @property {Record<string, any>} values
 * @property {Record<string, string>} problems - Field key → server error
 * @property {import('#utils/directorUi/availability.js').LlmStatus|null} llm
 * @property {{ filePath: string, relativePath: string }[]} files - Choices for `file` fields
 */

/** @param {ParamFormHost & HTMLElement} host @param {Event} event */
function handleInput(host, event) {
  event.stopPropagation();
  const input = /** @type {HTMLInputElement} */ (event.target);
  const field = host.fields.find((f) => f.key === input.name);
  if (!field) return;
  let value = /** @type {string|number|boolean} */ (input.value);
  if (field.type === 'toggle') value = input.checked;
  else if (field.type === 'range') value = Number(input.value);
  dispatch(host, 'fieldchange', { detail: { key: field.key, value }, bubbles: true });
}

/** @param {ParamFormHost & HTMLElement} host @param {MouseEvent} event */
function handleClick(host, event) {
  const chip = /** @type {HTMLElement} */ (event.target).closest('[data-field]');
  if (!chip) return;
  const { field: key, value } = /** @type {HTMLElement} */ (chip).dataset;
  dispatch(host, 'fieldchange', { detail: { key, value }, bubbles: true });
}

/** @param {ActionField} field @param {ParamFormHost} host @returns {any} */
function fieldTemplate(field, host) {
  const value = host.values[field.key] ?? field.default;
  const problem = host.problems[field.key];
  const blocked = fieldBlocked(field.key, host.llm && 'available' in host.llm ? host.llm : null);
  const help = blocked ? 'Needs the language model, which is not available.' : field.help;
  const notes = html`
    ${help ? html`<span class="director-form-help">${help}</span>` : html``}
    ${problem ? html`<span class="error-message" role="alert">${problem}</span>` : html``}
  `;
  if (field.type === 'toggle')
    return html`
      <div class="director-form-field">
        <label class="switch">
          <input
            type="checkbox"
            name="${field.key}"
            checked="${Boolean(value) && !blocked}"
            disabled="${blocked}"
          />
          <span>${field.label}</span>
        </label>
        ${notes}
      </div>
    `.key(field.key);
  return html`
    <label class="director-form-field">
      <span class="director-form-label">${field.label}</span>
      ${fieldControl(field, value, host.files)} ${notes}
    </label>
  `.key(field.key);
}

/**
 * Render fields with optional group headings between sections.
 * @param {ActionField[]} fields
 * @param {ParamFormHost} host
 * @returns {any[]}
 */
function fieldList(fields, host) {
  const visible = fields.filter((f) => isFieldShown(f, host.values));
  /** @type {any[]} */
  const out = [];
  let lastGroup = /** @type {string|undefined} */ (undefined);
  for (const field of visible) {
    if (field.group !== undefined && field.group !== lastGroup) {
      lastGroup = field.group;
      if (field.group)
        out.push(html`<p class="director-form-group">${field.group}</p>`.key(`g:${field.group}`));
    }
    out.push(fieldTemplate(field, host));
  }
  return out;
}

/** @type {import('hybrids').Component<ParamFormHost>} */
const definition = {
  tag: 'param-form',
  fields: { value: [] },
  values: { value: {} },
  problems: { value: {} },
  llm: { value: /** @type {any} */ ({}) },
  files: { value: [] },
  render: {
    value: (host) => html`
      <div
        class="director-form"
        oninput="${handleInput}"
        onchange="${handleInput}"
        onclick="${handleClick}"
      >
        ${fieldList(host.fields, host)}
      </div>
    `,
    shadow: false,
  },
};

export default define(definition);
