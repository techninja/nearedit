// Calls the spike's own preview functions (no server): one frame and a filmstrip per file.
import { statSync, writeFileSync, copyFileSync } from 'node:fs';
const [, , root, out, ...files] = process.argv;
const { frameJpeg } = await import(`${root}/src/api/previews/frame.js`);
const { filmstrip } = await import(`${root}/src/api/previews/thumbnail.js`);
for (const spec of files) {
  const [tag, file, time] = spec.split('|');
  const st = statSync(file);
  let t0 = Date.now();
  writeFileSync(`${out}/${tag}_frame.jpg`, await frameJpeg(file, st, { time: Number(time), height: 1080 }));
  const frameMs = Date.now() - t0; t0 = Date.now();
  copyFileSync(await filmstrip(file, st, { cols: 4, height: 96 }), `${out}/${tag}_strip.jpg`);
  console.log(tag, 'frame', frameMs, 'ms; strip', Date.now() - t0, 'ms');
}
