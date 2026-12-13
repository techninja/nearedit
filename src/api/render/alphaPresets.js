/**
 * Alpha-channel render formats: codec and container arguments for the three
 * formats that carry a transparency channel through FFmpeg.
 *
 * | Format  | Codec       | Container | Pixel format    | Use case              |
 * |---------|-------------|-----------|-----------------|----------------------|
 * | webm    | libvpx-vp9  | WebM      | yuva420p        | Web delivery          |
 * | prores  | prores_ks   | MOV       | yuva444p10le    | NLE compositing       |
 * | ffv1    | ffv1        | MKV       | yuva420p        | Archive / internal    |
 *
 * @module api/render/alphaPresets
 */

/** @typedef {'webm'|'prores'|'ffv1'} AlphaFormat */

/**
 * @param {AlphaFormat} format
 * @param {{ fps: number, fpsText: string }} timing
 * @returns {string[]} Video encoder arguments
 */
export function alphaVideoArgs(format, timing) {
  const gop = String(Math.max(1, Math.round(timing.fps * 2)));
  if (format === 'webm') {
    return [
      '-c:v',
      'libvpx-vp9',
      '-pix_fmt',
      'yuva420p',
      '-crf',
      '20',
      '-b:v',
      '0',
      '-r',
      timing.fpsText,
      '-g',
      gop,
    ];
  }
  if (format === 'prores') {
    return [
      '-c:v',
      'prores_ks',
      '-profile:v',
      '4444',
      '-pix_fmt',
      'yuva444p10le',
      '-r',
      timing.fpsText,
    ];
  }
  // ffv1
  return ['-c:v', 'ffv1', '-pix_fmt', 'yuva420p', '-r', timing.fpsText];
}

/**
 * Container mux flags for an alpha format (no faststart — WebM/MKV don't use it).
 * @param {AlphaFormat} format
 * @param {string} outputPath
 * @returns {string[]}
 */
export function alphaContainerArgs(format, outputPath) {
  if (format === 'webm') return ['-map_metadata', '-1', '-f', 'webm', outputPath];
  if (format === 'prores') return ['-map_metadata', '-1', '-f', 'mov', outputPath];
  return ['-map_metadata', '-1', '-f', 'matroska', outputPath];
}

/**
 * File extension for an alpha format.
 * @param {AlphaFormat} format
 * @returns {string}
 */
export function alphaExtension(format) {
  if (format === 'webm') return '.webm';
  if (format === 'prores') return '.mov';
  return '.mkv';
}

/**
 * The pixel format FFmpeg reads from the canvas pipe for an alpha render.
 * The canvas draws RGBA; prores needs yuva444p10le (handled by vf chain).
 * @param {AlphaFormat} format
 * @returns {string}
 */
export function alphaPipeFmt(format) {
  return format === 'prores' ? 'rgba' : 'rgba';
}

/**
 * vf chain to convert the raw RGBA pipe to the encoder's pixel format.
 * @param {AlphaFormat} _format
 * @returns {string}
 */
export function alphaVfChain(_format) {
  return 'setsar=1';
}

/** @returns {import('./presets.js').RenderPreset[]} */
export function listAlphaPresets() {
  return [
    {
      id: 'alpha-webm',
      label: 'Transparent — Web (VP9)',
      description: 'Full resolution, VP9 alpha in WebM — for web overlays and social',
      scale: 1,
      chroma: '444',
      scaleFlags: 'bicubic+accurate_rnd',
      x264Preset: '',
      crf: 20,
      audioBitrate: '192k',
      alphaFormat: 'webm',
    },
    {
      id: 'alpha-prores',
      label: 'Transparent — ProRes 4444',
      description: 'Full resolution, ProRes 4444 alpha in MOV — for NLE compositing',
      scale: 1,
      chroma: '444',
      scaleFlags: 'bicubic+accurate_rnd',
      x264Preset: '',
      crf: 0,
      audioBitrate: '320k',
      alphaFormat: 'prores',
    },
    {
      id: 'alpha-ffv1',
      label: 'Transparent — FFV1 (lossless)',
      description: 'Full resolution, lossless FFV1 alpha in MKV — for archiving',
      scale: 1,
      chroma: '444',
      scaleFlags: 'bicubic+accurate_rnd',
      x264Preset: '',
      crf: 0,
      audioBitrate: '320k',
      alphaFormat: 'ffv1',
    },
  ];
}
