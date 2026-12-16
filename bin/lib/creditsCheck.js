/**
 * What `validate` and `credits` say about the credits of a document: a
 * clip that plays a file whose licence asks for a credit and carries none,
 * a credit that names nobody under a licence that wants a name, a work
 * that may not be changed. All warnings — nothing here stops a render.
 * Reference: docs/app-spec/STOCK.md § The command line.
 * @module bin/lib/creditsCheck
 */

import { cleanSource, licenseFacts } from '#utils/stock/index.js';

/** @typedef {import('./repairs.js').Finding} Finding */

/**
 * @param {any} edl - A loaded document, media paths absolute
 * @param {(file: string) => any} readSource - The `source` beside a media
 *   file (its sidecar), or null — only asked for files the document names
 * @returns {Finding[]}
 */
export function creditFindings(edl, readSource) {
  /** @type {Finding[]} */
  const findings = [];
  /** @type {Map<string, any>} */
  const sources = new Map();
  const sourceOf = (/** @type {string} */ file) => {
    if (!sources.has(file)) sources.set(file, cleanSource(readSource(file)));
    return sources.get(file);
  };
  edl.tracks.forEach((/** @type {any} */ track, /** @type {number} */ t) => {
    track.clips.forEach((/** @type {any} */ clip, /** @type {number} */ c) => {
      const path = `tracks[${t}].clips[${c}].credit`;
      const warn = (/** @type {string} */ message) =>
        void findings.push({ path, level: 'warning', message });
      const { credit } = clip;
      if (!credit) {
        const source = clip.sourceFile ? sourceOf(clip.sourceFile) : null;
        const facts = source && licenseFacts(source.license);
        if (!facts?.attribution) return;
        const what = source.title ? `“${source.title}”` : 'this file';
        const terms = facts.known ? facts.name : source.license || 'a licence that is not named';
        warn(`${what} is under ${terms}, which asks for a credit, and the clip carries none`);
        return;
      }
      const facts = licenseFacts(credit.license);
      if (!facts.known) return;
      if (facts.attribution && !credit.creator && !credit.title)
        warn(`the credit names neither a title nor a creator, and ${facts.name} asks for them`);
      if (facts.noDerivatives)
        warn(
          `${facts.name} does not allow changing the work: cropping or moving over it is a change`,
        );
    });
  });
  return findings;
}
