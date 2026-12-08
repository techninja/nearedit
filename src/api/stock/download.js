/**
 * Fetching the file of a picked picture: the first of a provider's
 * renditions that is a picture of a size that can be used — at most 40 MB,
 * told as a picture by its first bytes.
 * Contract: docs/app-spec/STOCK.md § Server.
 * @module api/stock/download
 */

import { StockError } from './errors.js';
import { pictureKind } from './picture.js';

/** Largest file that is copied: 40 MB. */
export const MAX_BYTES = 40 * 1024 * 1024;
const FILE_TIMEOUT = 60_000;

/**
 * Fetch the first rendition that is a picture of a size that can be used.
 * @param {import('./providers/common.js').Picked['files']} files
 * @param {import('./outbound.js').Outbound} outbound
 * @returns {Promise<{ bytes: Buffer, kind: string }>}
 */
export async function download(files, outbound) {
  /** @type {StockError|null} */
  let first = null;
  for (const file of files) {
    try {
      if (file.bytes > MAX_BYTES) throw new StockError(413, 'The picture is larger than 40 MB.');
      const options = {
        maxBytes: MAX_BYTES,
        timeout: FILE_TIMEOUT,
        headers: { Accept: 'image/*' },
      };
      const answer = await outbound.request(file.url, options);
      const from = new URL(answer.url).host;
      if (answer.status !== 200)
        throw new StockError(502, `${from} did not give the picture (${answer.status}).`);
      const kind = pictureKind(answer.body);
      if (kind) return { bytes: answer.body, kind };
      const said = String(answer.headers['content-type'] || 'no type').split(';')[0];
      throw new StockError(422, `What ${from} sent is not a picture NearEdit can use (${said}).`);
    } catch (err) {
      // A refused address is never tried around; a rendition that is no use may have a sibling.
      if (!(err instanceof StockError) || err.status === 403) throw err;
      first ||= err;
    }
  }
  throw first || new StockError(502, 'The provider gave no file for this picture.');
}
