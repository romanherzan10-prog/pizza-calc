// Vlákno pro zpracování obrazu – aby hra i hlas běžely plynule.
import { findBoard, refineFrom } from './calibrate.js';
import { Tracker } from './tracker.js';
import { unpack } from './tipnet.js';
import { unpackBoard } from './boardnet.js';

const tracker = new Tracker();
const get = (f) => fetch(new URL(f, import.meta.url)).then((r) => r.json());
const loaded = Promise.all([get('./tipnet.json').then((j) => { tracker.net = unpack(j); }), get('./boardnet.json').then((j) => { tracker.eye = unpackBoard(j); })].map((p) => p.catch(() => {})));

onmessage = async ({ data: m }) => {
  const t0 = performance.now();
  let r = {};
  try {
    if (m.cmd === 'find') r = findBoard({ data: new Uint8ClampedArray(m.buf), width: m.w, height: m.h }) || { confidence: 0 };
    else if (m.cmd === 'refine') r = refineFrom({ data: new Uint8ClampedArray(m.buf), width: m.w, height: m.h }, m.H, m.rad);
    else if (m.cmd === 'view') { await loaded; const v = tracker.setView(m.view); r = { tilt: v.tilt }; }
    else if (m.cmd === 'accept') tracker.accept();
    else if (m.cmd === 'teach') tracker.teach(m.dart);
    else if (m.cmd === 'shift') tracker.shift(m.by);
    else if (m.cmd === 'rebase') tracker.rebase(m.list.map((b) => new Uint8ClampedArray(b)));
    else if (m.cmd === 'look') { r = tracker.look(m.list.map((b) => new Uint8ClampedArray(b))); }
  } catch (e) { r = { type: 'error', error: String(e?.stack || e) }; }
  postMessage({ id: m.id, ms: performance.now() - t0, r });
};
