import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SFX, sfxMoment } from '#utils/music/sfx/index.js';
import { pitchClass } from '#utils/music/theory/names.js';
import { LEVELS, motionSounds } from './sound.js';
import { tuned } from './soundParts.js';

const FPS = 30;
/** Four scenes of three seconds: a fade in, two wipes, a cut into the last. */
const CUES = [
  { what: 'transition', scene: 0, frame: 0, frames: 18, style: 'fade' },
  { what: 'title', scene: 0, frame: 11, style: 'slide-up', kind: 'scene' },
  { what: 'transition', scene: 1, frame: 90, frames: 18, style: 'wipe' },
  { what: 'title', scene: 1, frame: 101, style: 'slide-up', kind: 'scene' },
  { what: 'transition', scene: 2, frame: 180, frames: 18, style: 'wipe' },
  { what: 'title', scene: 2, frame: 191, style: 'slide-up', kind: 'scene' },
  { what: 'transition', scene: 3, frame: 270, frames: 12, style: 'fade' },
  { what: 'title', scene: 3, frame: 277, style: 'slide-up', kind: 'scene' },
];
const OPTS = { fps: FPS, seed: 1, key: 'D', scale: 'minor', frames: 360 };
const of = (sounds, effect) => sounds.filter((sound) => sound.effect === effect);

test('every transition between scenes gets a whoosh that starts with it and lasts as long', () => {
  const sounds = motionSounds(CUES, OPTS);
  const whooshes = of(sounds, 'whoosh');
  assert.deepEqual(
    whooshes.map((sound) => [sound.frame, sound.settings.length, sound.row]),
    [
      [90, 0.6, 'effects'],
      [180, 0.6, 'effects'],
      [270, 0.4, 'effects'],
    ],
    'not the fade the piece opens with',
  );
  // Its moment — where it is loudest — is the middle of the transition.
  for (const sound of whooshes) {
    const cue = CUES.find((one) => one.what === 'transition' && one.scene === sound.scene);
    const moment = sound.frame + sfxMoment('whoosh', sound.settings) * FPS;
    assert.ok(Math.abs(moment - (cue.frame + cue.frames / 2)) < 1e-9, `scene ${sound.scene}`);
  }
  const [wipe, , fade] = whooshes;
  assert.ok(wipe.settings.brightness > fade.settings.brightness, 'a fade is softer than a wipe');
  assert.notEqual(whooshes[0].settings.pitch, whooshes[1].settings.pitch, 'neighbours differ');
  assert.ok(whooshes.every((sound) => sound.volume === LEVELS.whoosh));
});

test('a cut gets no whoosh; a transition shorter than a whoosh can be is still centred', () => {
  const cut = CUES.map((cue) =>
    cue.what === 'transition' && cue.scene === 2 ? { ...cue, frames: 0, style: 'cut' } : cue,
  );
  assert.deepEqual(
    of(motionSounds(cut, OPTS), 'whoosh').map((sound) => sound.scene),
    [1, 3],
  );
  const quick = CUES.map((cue) => (cue.scene === 1 && cue.frames ? { ...cue, frames: 4 } : cue));
  const [first] = of(motionSounds(quick, OPTS), 'whoosh');
  assert.equal(first.settings.length, 0.2);
  assert.equal(first.frame, 89, 'three frames a side of the two-frame middle: 90 + 2 − 3');
});

test('a title is heard as it starts to arrive: an accent chosen by how it arrives', () => {
  const by = (style) =>
    motionSounds(
      CUES.map((cue) => (cue.what === 'title' ? { ...cue, style } : cue)),
      OPTS,
    ).filter((sound) => sound.row === 'accents');
  const expected = { 'slide-left': 'slide', scale: 'pop', typewriter: 'tick', fade: 'chime' };
  for (const [style, effect] of Object.entries({ ...expected, blur: 'chime', none: 'thud' })) {
    const accents = by(style);
    assert.deepEqual(
      accents.map((sound) => [sound.frame, sound.effect]),
      [
        [11, effect],
        [101, effect],
        [191, effect],
        [277, 'shimmer'],
      ],
      `${style}: on the frame the title starts, the closing scene with a shimmer`,
    );
    assert.ok(accents.every((sound) => sound.volume === LEVELS.accent && sound.label));
  }
  const ids = SFX.map((effect) => effect.id);
  assert.ok(motionSounds(CUES, OPTS).every((sound) => ids.includes(sound.effect)));
});

test('the opening card of a brand kit gets the sting, in the key', () => {
  const branded = CUES.map((cue) => (cue.scene === 0 ? { ...cue, kind: 'intro' } : cue));
  const [sting] = of(motionSounds(branded, OPTS), 'sting');
  assert.deepEqual([sting.frame, sting.volume, sting.label], [11, LEVELS.sting, 'Sting']);
  assert.deepEqual([sting.settings.key, sting.settings.scale], ['D', 'minor']);
});

test('accents stay in the key: scene after scene they walk its pentatonic scale', () => {
  const minor = [0, 3, 5, 7, 10];
  const major = [0, 2, 4, 7, 9];
  for (const [key, scale, five] of [
    ['D', 'minor', minor],
    ['G', 'major', major],
    ['Bb', 'dorian', minor],
  ]) {
    const root = pitchClass(key);
    const classes = new Set();
    for (let step = 0; step < 10; step++) {
      // A chime plays the key note at pitch 0, a slide its fifth, a pop a G.
      const chime = ((tuned('chime', step, { key, scale }) % 12) + 12) % 12;
      const slide = (((7 + tuned('slide', step, { key, scale })) % 12) + 12) % 12;
      const pop = (((7 + tuned('pop', step, { key, scale }) - root) % 12) + 12) % 12;
      assert.deepEqual([slide, pop], [chime, chime], `${key} ${scale}, step ${step}`);
      assert.ok(five.includes(chime), `${key} ${scale}: ${chime}`);
      assert.ok(Math.abs(tuned('pop', step, { key, scale })) <= 6);
      classes.add(chime);
    }
    assert.equal(classes.size, 5, 'all five notes take their turn');
  }
  const pitches = of(motionSounds(CUES, OPTS), 'slide').map((sound) => sound.settings.pitch);
  assert.equal(new Set(pitches).size, pitches.length, 'no two neighbours on the same note');
});

test('a riser grows into the closing scene and is cut where its whoosh takes over', () => {
  const [riser] = of(motionSounds(CUES, OPTS), 'riser');
  // The scene before lasts 90 frames; its whoosh rings until frame 180 + 18 + 10.5.
  assert.equal(riser.settings.length, 1.8, 'six tenths of the scene before');
  assert.equal(riser.frame + riser.settings.length * FPS, 270, 'its moment: the closing scene');
  assert.equal(riser.endFrame, 270);
  assert.deepEqual([riser.settings.key, riser.row], ['D', 'effects']);
  // Before a cut there is no whoosh to take over: it rings out.
  const cut = CUES.map((cue) =>
    cue.what === 'transition' && cue.scene === 3 ? { ...cue, frames: 0, style: 'cut' } : cue,
  );
  const [free] = of(motionSounds(cut, OPTS), 'riser');
  assert.equal(free.endFrame, undefined);
  assert.equal(free.frame + free.settings.length * FPS, 270, 'into the cut itself');
});

test('no riser where there is no room, and none for a piece of one scene', () => {
  const short = CUES.map((cue) => (cue.scene === 3 ? { ...cue, frame: cue.frame - 60 } : cue));
  // The scene before the last is one second: after its whoosh under 0.6 s is left.
  assert.deepEqual(of(motionSounds(short, OPTS), 'riser'), []);
  const one = motionSounds(
    CUES.filter((cue) => cue.scene === 0),
    OPTS,
  );
  assert.deepEqual(
    one.map((sound) => sound.effect),
    ['slide'],
    'one title, one accent',
  );
  assert.deepEqual(motionSounds([], OPTS), []);
});

test('the same cues give the same sounds; another seed, other pitches', () => {
  assert.deepEqual(motionSounds(CUES, OPTS), motionSounds(structuredClone(CUES), { ...OPTS }));
  const other = motionSounds(CUES, { ...OPTS, seed: 2 });
  assert.notDeepEqual(other, motionSounds(CUES, OPTS));
  assert.deepEqual(
    other.map((sound) => [sound.frame, sound.effect]),
    motionSounds(CUES, OPTS).map((sound) => [sound.frame, sound.effect]),
    'where and what is the rule; the seed turns the pitches',
  );
});
