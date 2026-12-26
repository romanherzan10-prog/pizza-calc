// Záběry hodů z každé hry pro doladění na skutečném terči: kde šipka byla, co aplikace řekla a co opravdu padlo.
// Zůstávají v telefonu, ven jdou jen když je hráč sám pošle nebo když zapne posílání (send.js).
const W = 900, ROOM = 150e6, PART = 14e6; // kolik místa smí záběry zabrat a kolik se vejde do jednoho souboru (v JPEG)
let open = null;
const db = () => (open ||= new Promise((ok, no) => { const r = indexedDB.open('sipkomat', 1); r.onupgradeneeded = () => { r.result.createObjectStore('frames', { keyPath: 'id' }); r.result.createObjectStore('hits', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); navigator.storage?.persist?.().catch(() => {}); }));
const run = async (stores, mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(stores, mode), out = f(...[].concat(stores).map((s) => t.objectStore(s))); t.oncomplete = () => ok(out?.result ?? out); t.onerror = t.onabort = () => no(t.error); }); };
const hits = () => run('hits', 'readonly', (o) => o.getAll());

/** Zmenší záběr a uloží ho jako JPEG. Stejný záběr se ukládá jen jednou. */
const ids = new WeakMap();
function frame(cv) { if (!cv) return null; if (!ids.has(cv)) ids.set(cv, shrink(cv)); return ids.get(cv); }
async function shrink(cv) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const k = Math.min(1, W / Math.max(cv.width, cv.height)); let c = cv; if (k < 1) { c = document.createElement('canvas'); c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, c.width, c.height); }
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.84)), buf = await blob.arrayBuffer(); await run('frames', 'readwrite', (s) => { s.put({ id, buf, w: c.width, h: c.height }); }); return { id, size: buf.byteLength };
}
/** Hody se ukládají po jednom, aby se dva zápisy stejného hodu nepředběhly. */
let last = Promise.resolve();
export const keep = (hit) => (last = last.then(() => put(hit)).catch(() => {})); // bez úložiště se hraje dál
/**
 * Uloží hod: záběr před (prev) a po (snap), kde byl terč (view), co aplikace řekla (guess), co je zapsané (final)
 * a co hráč sám potvrdil nebo opravil (truth). how: fall = spadla, fill = kamera ji neviděla, lost = nepřečtená.
 */
async function put({ prev, snap, ...hit }) {
  const a = await frame(prev), b = await frame(snap); if (!b) return;
  await run('hits', 'readwrite', (s) => { s.put({ at: Date.now(), ...hit, a: a?.id, b: b.id, size: b.size }); }); await trim();
}
/** Je hod pro doladění cennější než ostatní? Opravené, nepřečtené a doplněné šipky ano. */
export const wrong = (x) => (x.final ?? x.truth ?? x.guess) !== x.guess || !!x.undone;
/** Co smazat, když dojde místo: nejdřív odeslané, pak správně přečtené, vždy od nejstarších. */
export function surplus(list, room = ROOM) {
  let sum = list.reduce((a, x) => a + (x.size || 150e3), 0); const out = [];
  for (const x of [...list].sort((p, q) => !!q.sent - !!p.sent || wrong(p) - wrong(q) || p.at - q.at)) { if (sum <= room) break; out.push(x); sum -= x.size || 150e3; } return out;
}
async function trim() {
  const h = await hits(), drop = surplus(h); if (!drop.length) return; const gone = new Set(drop), used = new Set(h.filter((x) => !gone.has(x)).flatMap((x) => [x.a, x.b]));
  const fr = await run('frames', 'readonly', (o) => o.getAllKeys()); await run(['hits', 'frames'], 'readwrite', (s, f) => { drop.forEach((x) => s.delete(x.id)); fr.forEach((k) => { if (!used.has(k)) f.delete(k); }); });
}
/** Kolik hodů je uložených a kolik z nich ještě nebylo odeslaných. */
export async function count() { try { await last; const h = await hits(); return { all: h.length, fresh: h.filter((x) => !x.sent).length }; } catch { return { all: 0, fresh: 0 }; } }
export async function wipe() { try { await run(['hits', 'frames'], 'readwrite', (a, b) => { a.clear(); b.clear(); }); } catch { /* nic tu není */ } }
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
/** Výběr do jednoho souboru: opravené a nepřečtené mají přednost, pak nejnovější, dokud je místo. */
export function choose(list, room = PART) {
  const out = [], have = new Set(); let sum = 0;
  for (const x of list.filter((h) => !h.sent).sort((p, q) => wrong(q) - wrong(p) || q.at - p.at)) { const add = (x.size || 150e3) * ((have.has(x.a) || !x.a ? 0 : 1) + (have.has(x.b) ? 0 : 1)); if (sum + add > room && out.length) break; out.push(x); have.add(x.a); have.add(x.b); sum += add; }
  return out.sort((p, q) => p.at - q.at);
}
/** Soubor se záběry, které ještě nebyly odeslané. Nejsou v něm jména. sent() se zavolá, až je soubor venku. */
export async function pack(extra = {}, room = PART) {
  await last; const all = await hits(), list = choose(all, room), frames = {};
  for (const id of new Set(list.flatMap((x) => [x.a, x.b]))) { const f = id && (await run('frames', 'readonly', (o) => o.get(id))); if (f) frames[id] = { w: f.w, h: f.h, jpg: b64(f.buf) }; }
  const file = new File([JSON.stringify({ sipkomat: 2, ua: navigator.userAgent, ...extra, hits: list, frames })], `sipkomat-zabery-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.txt`, { type: 'text/plain' });
  return { file, n: list.length, left: all.filter((x) => !x.sent).length - list.length, sent: () => run('hits', 'readwrite', (s) => { for (const x of list) s.get(x.id).onsuccess = (e) => { const now = e.target.result; if (now && now.b === x.b && now.final === x.final && now.truth === x.truth && !now.undone === !x.undone) s.put({ ...now, sent: true }); }; }) }; // co se mezitím opravilo, pošle se znovu
}
