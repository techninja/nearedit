/**
 * Daylight — the light theme the editor opens in when the system is light:
 * white panels on warm-neutral greys, and a darker timeline well so clips
 * keep their weight.
 * @module utils/theme/builtin/daylight
 */

/** @type {import('#utils/theme/model.js').Theme} */
export default {
  id: 'daylight',
  name: 'Daylight',
  description: 'Warm-neutral light: white panels, a darker timeline well',
  scheme: 'light',
  extends: '',
  roles: {
    bg: '#f4f3f1',
    surface: '#ffffff',
    surface2: '#efedea',
    surface3: '#e3e0dc',
    border: '#d3cfca',
    text: '#1c1b19',
    muted: '#66615b',
    accent: '#2563eb',
    onAccent: '#ffffff',
    focus: '#2563eb',
    stage: '#f3f3f3',
    timeline: '#dedbd6',
    ruler: '#efedea',
    lane: '#e9e6e2',
    laneAlt: '#e3e0db',
    grid: '#cfcbc5',
    playhead: '#e23c3c',
    marker: '#c2410c',
    clipVideo: '#2f6fdb',
    clipAudio: '#0b8562',
    clipImage: '#a16207',
    clipTitle: '#9333ea',
    clipGenerator: '#be185d',
    clipWeb: '#0b7b98',
    clipMusic: '#4f46e5',
    clipElement: '#4a7c77',
    clipPlaceholder: '#666666',
    clipComposition: '#4f46e5',
    clipText: '#ffffff',
  },
};
