/**
 * Templates of the inspector's Credit group (`<credit-inspector>`): one
 * part of a credit as a field — with the way to open what it links to —
 * and the plain lines under the form.
 * @module utils/stockUi/creditParts
 */

import { html } from 'hybrids';
import { CREDIT_LIMITS } from '#utils/stock/credit.js';
import * as on from './creditEvents.js';
import { LICENSE_CHOICES, shownLicense } from './creditForm.js';

/** @typedef {import('./creditSubject.js').CreditSubject} CreditSubject */
/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */

const LICENSE_LIST = 'credit-inspector-licenses';
/** @type {Record<string, number>} */
const LIMITS = { ...CREDIT_LIMITS, creatorUrl: CREDIT_LIMITS.url, licenseUrl: CREDIT_LIMITS.url };

/**
 * Where the button beside a field leads: the page the field itself names,
 * the creator's page beside their name, the licence's terms beside it.
 * @param {import('./creditForm.js').CreditRow} row
 * @param {CreditSubject} subject
 * @returns {{ href: string, label: string }|null}
 */
export function rowLink(row, subject) {
  const value = (/** @type {string} */ name) => subject.fields[name]?.value || '';
  if (row.link) return value(row.name) ? { href: value(row.name), label: `Open ${row.label}` } : null;
  if (row.name === 'creator' && value('creatorUrl'))
    return { href: value('creatorUrl'), label: 'Open the creator’s page' };
  const terms = value('licenseUrl') || subject.mark?.url;
  return row.name === 'license' && terms ? { href: terms, label: 'Read the licence' } : null;
}

/**
 * One part of the credit as a field.
 * @param {import('./creditForm.js').CreditRow} row
 * @param {CreditSubject} subject
 * @param {boolean} locked
 * @returns {Template}
 */
export function creditField(row, subject, locked) {
  const field = subject.fields[row.name];
  const shown = row.name === 'license' ? shownLicense(field.value) : field.value;
  const link = rowLink(row, subject);
  return html`<label class="field-row">
    <span class="field-label">${row.label}</span>
    <span class="credit-inspector-field">
      <input
        class="field-input"
        type="${row.link ? 'url' : 'text'}"
        list="${row.name === 'license' ? LICENSE_LIST : ''}"
        data-credit="${row.name}"
        data-was="${shown}"
        aria-label="${row.label}"
        maxlength="${LIMITS[row.name] || 300}"
        placeholder="${field.mixed ? 'Mixed' : row.hint}"
        autocomplete="off"
        spellcheck="false"
        value="${shown}"
        disabled="${locked}"
        onchange="${on.handleChange}"
        onkeydown="${on.handleKeys}"
      />
      ${link
        ? html`<a
            class="icon-btn"
            href="${link.href}"
            target="_blank"
            rel="noopener noreferrer"
            title="${link.label}"
            aria-label="${link.label}"
          >
            <app-icon name="open" size="sm"></app-icon>
          </a>`
        : html``}
    </span>
  </label>`.key(row.name);
}

/** @returns {Template} The licences offered while typing in the Licence field */
export const licenseList = () =>
  html`<datalist id="${LICENSE_LIST}">
    ${LICENSE_CHOICES.map((name) => html`<option value="${name}"></option>`)}
  </datalist>`;

/**
 * Whether the credit is a must, and what else its licence asks for.
 * @param {CreditSubject} subject
 * @returns {Template}
 */
export function standingLines(subject) {
  return html`<p class="credit-inspector-line" data-standing="${subject.standing}" role="status">
      ${subject.line}
    </p>
    ${subject.asks.map((ask) => html`<p class="credit-inspector-line" data-standing="ask">${ask}</p>`)}`;
}
