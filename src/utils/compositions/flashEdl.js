/**
 * Synthetic flash/dip EDL builder for beat-swap transitions.
 * @module utils/compositions/flashEdl
 */

/**
 * Build a minimal one-clip EDL containing a solid generator at the given alpha.
 * @param {string} color @param {number} alpha @param {number} t @param {string} resolution
 * @returns {any}
 */
export function flashEdl(color, alpha, t, resolution) {
  return {
    version: 3,
    fps: 30,
    resolution: resolution || '1920x1080',
    background: 'transparent',
    tracks: [
      {
        trackId: '_flash',
        type: 'video',
        name: 'Flash',
        muted: false,
        solo: false,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        effects: [],
        clips: [
          {
            clipId: '_flash_clip',
            sourceFile: '',
            sourceIn: 0,
            sourceOut: 1,
            timelineStart: t - 0.001,
            timelineEnd: t + 0.001,
            fadeIn: 0,
            fadeOut: 0,
            opacity: alpha,
            generator: { type: 'solid', seed: 0, params: { color } },
            transform: {
              x: 0,
              y: 0,
              scaleX: 1,
              scaleY: 1,
              rotation: 0,
              anchorX: 0,
              anchorY: 0,
              opacity: alpha,
              fit: 'fill',
              crop: { top: 0, right: 0, bottom: 0, left: 0 },
            },
            text: {
              content: '',
              fontFamily: 'sans',
              fontSize: 48,
              color: '#ffffff',
              align: 'center',
              valign: 'middle',
              bold: false,
              italic: false,
              outline: 0,
              outlineColor: '#000000',
              shadow: false,
              shadowColor: '#000000',
              shadowBlur: 4,
              shadowX: 2,
              shadowY: 2,
              box: false,
              boxColor: '#000000',
              boxPadding: 8,
              animateIn: 'none',
              animateOut: 'none',
              animateDuration: 0.3,
            },
            effects: [],
            keyframes: [],
            blendMode: 'screen',
            label: '',
            color: '',
            fadeInCurve: 'linear',
            fadeOutCurve: 'linear',
          },
        ],
      },
    ],
  };
}
