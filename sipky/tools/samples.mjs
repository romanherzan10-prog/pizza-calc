// Přehraje ukázky poslané z telefonu (Nastavení → Poslat ukázky z terče) a porovná, co aplikace řekne teď a co opravdu padlo.
// node tools/samples.mjs soubor.txt [--png složka]     potřebuje ffmpeg na rozbalení JPEG
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { label } from '../js/board.js';
import { unpackBoard } from '../js/boardnet.js';
import { average } from '../js/detect.js';
import { unpack } from '../js/tipnet.js';
import { Tracker } from '../js/tracker.js';
import { fitDart } from '../js/learn.js';

const [file, opt, dir] = process.argv.slice(2), here = (f) => JSON.parse(fs.readFileSync(new URL(`../js/${f}`, import.meta.url))), pack = JSON.parse(fs.readFileSync(file, 'utf8'));
const net = unpack(here('tipnet.json')), eye = fs.existsSync(new URL('../js/boardnet.json', import.meta.url)) ? unpackBoard(here('boardnet.json')) : null;
/** JPEG → RGBA ve velikosti, pro kterou platí uložená kalibrace. */
const pixels = (id, w, h) => new Uint8ClampedArray(execFileSync('ffmpeg', ['-v', 'error', '-f', 'mjpeg', '-i', '-', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: Buffer.from(pack.frames[id].jpg, 'base64'), maxBuffer: 1 << 28 }));
if (opt === '--png') { fs.mkdirSync(dir, { recursive: true }); for (const [id, f] of Object.entries(pack.frames)) fs.writeFileSync(path.join(dir, id + '.jpg'), Buffer.from(f.jpg, 'base64')); }

const dart = pack.learn?.length ? fitDart(pack.learn) : null; let ok = 0, was = 0, n = 0;
for (const x of pack.hits) {
  if (!x.a || !x.b || !x.view) continue; const { w, h } = x.view, t = new Tracker(net); t.eye = eye; t.teach(dart); t.setView(x.view);
  t.see(average([pixels(x.a, w, h)], w, h)); t.n = 1; const e = t.see(average([pixels(x.b, w, h)], w, h)), now = e.type === 'dart' ? label(e.hit) : e.type;
  if (x.truth) { n++; if (now === x.truth) ok++; if (x.guess === x.truth) was++; }
  console.log(`${x.id}  pravda ${String(x.truth ?? '?').padEnd(4)} tehdy ${String(x.guess ?? 'nic').padEnd(4)} teď ${now.padEnd(5)} ${e.p ? `jistota ${e.p.toFixed(2)}` : ''}  záběry ${x.a} ${x.b}`);
}
console.log(`Potvrzených hodů ${n}, správně tehdy ${was}, teď ${ok}.`);
