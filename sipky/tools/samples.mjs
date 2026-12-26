// Přehraje záběry poslané z telefonu (Nastavení → Poslat záběry z terče) a porovná, co aplikace řekne teď a co opravdu padlo.
// node tools/samples.mjs soubor.txt [--png složka]     potřebuje ffmpeg na rozbalení JPEG
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { label } from '../js/board.js';
import { unpackBoard } from '../js/boardnet.js';
import { average } from '../js/detect.js';
import { unpack } from '../js/tipnet.js';
import { Tracker } from '../js/tracker.js';
import { fitDart, fitShift } from '../js/learn.js';

const [file, opt, dir] = process.argv.slice(2), here = (f) => JSON.parse(fs.readFileSync(new URL(`../js/${f}`, import.meta.url))), pack = JSON.parse(fs.readFileSync(file, 'utf8'));
const net = unpack(here('tipnet.json')), eye = fs.existsSync(new URL('../js/boardnet.json', import.meta.url)) ? unpackBoard(here('boardnet.json')) : null;
/** JPEG → RGBA ve velikosti, pro kterou platí uložená kalibrace. */
const pixels = (id, w, h) => new Uint8ClampedArray(execFileSync('ffmpeg', ['-v', 'error', '-f', 'mjpeg', '-i', '-', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: Buffer.from(pack.frames[id].jpg, 'base64'), maxBuffer: 1 << 28 }));
if (opt === '--png') { fs.mkdirSync(dir, { recursive: true }); for (const [id, f] of Object.entries(pack.frames)) fs.writeFileSync(path.join(dir, id + '.jpg'), Buffer.from(f.jpg, 'base64')); }

// how: hand = zadal hráč (kamera nic nepoznala), lost = viděla, ale nepřečetla, fill = neviděla vůbec, fall = spadla
const dart = pack.learn?.length ? fitDart(pack.learn) : null, sum = { všechny: [0, 0, 0], opravené: [0, 0, 0] }, kinds = {}, spots = []; let rad = null;
for (const x of pack.hits) {
  const want = x.truth ?? x.final ?? x.guess, kind = x.undone ? 'vrácené' : x.how || 'kamera', fixed = want !== x.guess; const k = (kinds[kind] ||= [0, 0]); k[0]++; if (fixed) k[1]++;
  if (!x.a || !x.b || !x.view || x.undone || x.how === 'fall' || x.how === 'fill') { console.log(`${x.id}  ${kind.padEnd(7)} tehdy ${String(x.guess ?? 'nic').padEnd(4)} zapsáno ${want}  záběry ${x.a} ${x.b}`); continue; }
  const { w, h } = x.view, t = new Tracker(net); t.eye = eye; t.teach(dart); t.setView(x.view); rad = x.view.rad;
  t.see(average([pixels(x.a, w, h)], w, h)); t.n = 1; const e = t.see(average([pixels(x.b, w, h)], w, h)), now = e.type === 'dart' ? label(e.hit) : e.type;
  for (const g of fixed ? ['všechny', 'opravené'] : ['všechny']) { sum[g][0]++; if (!fixed) sum[g][1]++; if (now === want) sum[g][2]++; }
  if (e.base) { const m = /^([TD]?)(\d+)$/.exec(want === 'BULL' ? 'D25' : want); spots.push([...e.base, +m[2], +m[2] ? { T: 3, D: 2 }[m[1]] || 1 : 0, x.truth ? 1 : 0]); }
  console.log(`${x.id}  ${kind.padEnd(7)} tehdy ${String(x.guess ?? 'nic').padEnd(4)} zapsáno ${String(want).padEnd(4)}${x.truth ? '!' : ' '} teď ${now.padEnd(5)} ${e.p ? `jistota ${e.p.toFixed(2)}` : ''} ${x.tilt ? `úhel ${x.tilt}` : ''}  záběry ${x.a} ${x.b}`);
}
for (const [g, [n, was, ok]] of Object.entries(sum)) console.log(`${g}: ${n} hodů, správně tehdy ${was}, teď ${ok}`);
console.log('druhy', JSON.stringify(kinds), 'úspěšnost her', (pack.read || []).map(([, n, ok]) => `${ok}/${n}`).join(' '));
if (rad) console.log('stálý posun čtení (mm)', fitShift(spots, rad).map((v) => (v * (pack.hits.find((x) => x.view)?.view.mm || 197)).toFixed(1)).join(', '));
