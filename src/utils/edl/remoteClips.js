/**
 * Remote media helpers: clips whose sourceFile is a URL, and the operation
 * that marks them fetched. Isomorphic and pure.
 * Contract: docs/app-spec/STARTERS.md § Remote media clips.
 * @module utils/edl/remoteClips
 */

/** @typedef {import('./types.js').Edl} Edl */
/** @typedef {import('./types.js').Clip} Clip */

/**
 * Every clip in the document whose sourceFile is a URL (not yet fetched).
 * @param {Edl} edl
 * @returns {{ clip: Clip, trackId: string }[]}
 */
export function remoteClips(edl) {
  /** @type {{ clip: Clip, trackId: string }[]} */
  const out = [];
  for (const track of edl.tracks) {
    for (const clip of track.clips) {
      if (typeof clip.sourceFile === 'string' && clip.sourceFile.startsWith('http')) {
        out.push({ clip, trackId: track.trackId });
      }
    }
  }
  return out;
}

/**
 * Replace sourceFile with localPath and set remote.fetchedAt on every clip
 * whose sourceFile matches url.
 * @param {Edl} edl
 * @param {string} url
 * @param {string} localPath
 * @returns {Edl}
 */
export function setRemoteFetched(edl, url, localPath) {
  const now = new Date().toISOString();
  return {
    ...edl,
    tracks: edl.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) =>
        clip.sourceFile === url
          ? { ...clip, sourceFile: localPath, remote: { ...clip.remote, url, fetchedAt: now } }
          : clip,
      ),
    })),
  };
}
