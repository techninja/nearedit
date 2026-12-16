/**
 * What the test project is made of besides its narrated clip: the
 * sentences that are spoken, and the FFmpeg arguments for each other file.
 * @module scripts/lib/testProjectParts
 */

/** What the narrator says. */
export const SENTENCES = [
  'Welcome to the park. Today we are testing a brand new video editor.',
  'It runs in the browser, and it cuts on the beat.',
  'First we look at the trees, then we walk down to the river.',
  'The kids found a dog, and the dog found a stick.',
  'That is the whole story. Thanks for watching.',
];

/** The silence after each sentence, seconds. */
export const PAUSES = [0.6, 1.4, 0.5, 2.0, 0.4];

/** @param {string} source - A lavfi source @returns {string[]} */
const made = (source) => ['-f', 'lavfi', '-i', source];
const H264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p'];
const HD = 's=1920x1080:r=30:d=4';
const SMALL = 's=1280x720:r=30';

// A kick on every beat of 120 BPM under a held chord.
const BEAT =
  "aevalsrc='0.8*sin(2*PI*(55+90*exp(-30*mod(t,0.5)))*t)*exp(-12*mod(t,0.5))" +
  ' + 0.12*sin(2*PI*220*t) + 0.1*sin(2*PI*277.18*t) + 0.1*sin(2*PI*329.63*t)' +
  "':s=44100:d=32";

// Four scenes of three seconds with hard cuts between them.
const PARK =
  '[1:v]trim=duration=3,setpts=PTS-STARTPTS[m];' +
  '[3:v]trim=duration=3,setpts=PTS-STARTPTS,format=yuv420p[l];' +
  '[0:v][m][2:v][l]concat=n=4:v=1:a=0[v]';
const LIFE = `life=${SMALL}:mold=10:ratio=0.1:death_color=#C83232:life_color=#00ff00`;
const LOGO = "drawtext=text='NE':fontsize=420:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2";
const SUNSET = 'gradients=s=2400x1600:c0=0xff8a00:c1=0x5b0eeb:x0=0:y0=0:x1=2400:y1=1600';

/**
 * @typedef {{ file: string, args: string[] }} Piece - A file of the
 *   project and the FFmpeg arguments that make it (the output path is added)
 */

/** @type {Piece[]} */
export const PIECES = [
  {
    file: 'broll_park.mp4',
    args: [
      ...made(`color=c=0x2e7d32:${SMALL}:d=3`),
      ...made(`mandelbrot=${SMALL}`),
      ...made(`color=c=0x1565c0:${SMALL}:d=3`),
      ...made(LIFE),
      ...made('anoisesrc=d=12:c=pink:a=0.04'),
      ...['-filter_complex', PARK, '-map', '[v]', '-map', '4:a', '-t', '12'],
      ...H264,
      ...['-c:a', 'aac'],
    ],
  },
  {
    file: 'broll_city.mp4',
    args: [
      ...made(`smptehdbars=${HD}`),
      ...made(`rgbtestsrc=${HD}`),
      ...made(`yuvtestsrc=${HD}`),
      ...['-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]', '-map', '[v]'],
      ...H264,
    ],
  },
  {
    file: 'phone_vertical.mp4',
    args: [
      ...made('testsrc=s=720x1280:r=30:d=6'),
      ...made('sine=f=330:d=6'),
      ...H264,
      ...['-c:a', 'aac', '-shortest'],
    ],
  },
  { file: 'music_120bpm.mp3', args: [...made(BEAT), '-ac', '2', '-b:a', '160k'] },
  { file: 'photo_sunset.jpg', args: [...made(SUNSET), '-frames:v', '1'] },
  {
    file: 'logo.png',
    args: [...made('color=c=0x111827:s=800x800'), '-vf', LOGO, '-frames:v', '1'],
  },
];
