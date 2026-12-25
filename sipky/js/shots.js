// Záběry hodů pro doladění na skutečném terči. Zůstávají v telefonu, ven jdou jen když je hráč sám pošle.
const MAX = 60, W = 900;
let open = null;
const db = () => (open ||= new Promise((ok, no) => { const r = indexedDB.open('sipkomat', 1); r.onupgradeneeded = () => { r.result.createObjectStore('frames', { keyPath: 'id' }); r.result.createObjectStore('hits', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const run = async (stores, mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(stores, mode), out = f(...[].concat(stores).map((s) => t.objectStore(s))); t.oncomplete = () => ok(out?.result ?? out); t.onerror = t.onabort = () => no(t.error); }); };
const all = (s) => run(s, 'readonly', (o) => o.getAll());

/** Zmenší záběr a uloží ho jako JPEG. Stejný záběr se ukládá jen jednou. */
const ids = new WeakMap();
async function frame(cv) {
  if (!cv) return null; if (ids.has(cv)) return ids.get(cv);
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); ids.set(cv, id);
  const k = Math.min(1, W / Math.max(cv.width, cv.height)); let c = cv; if (k < 1) { c = document.createElement('canvas'); c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, c.width, c.height); }
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88)), buf = await blob.arrayBuffer(); await run('frames', 'readwrite', (s) => { s.put({ id, buf, w: c.width, h: c.height }); }); return id;
}
/** Uloží hod: záběr před, záběr po, kde byl terč, co aplikace řekla (guess) a co opravdu padlo (truth). */
export async function keep({ id, prev, snap, view, guess, truth, p, tip }) {
  try {
    const a = await frame(prev), b = await frame(snap); if (!b) return;
    await run('hits', 'readwrite', (s) => { s.put({ id, at: Date.now(), a, b, view, guess, truth, p, tip }); }); await trim();
  } catch { /* bez úložiště se hraje dál */ }
}
async function trim() {
  const h = (await all('hits')).sort((x, y) => x.at - y.at); if (h.length <= MAX) return;
  const bad = (x) => x.guess !== x.truth, drop = [...h.filter((x) => !bad(x)), ...h.filter(bad)].slice(0, h.length - MAX), left = h.filter((x) => !drop.includes(x)), used = new Set(left.flatMap((x) => [x.a, x.b]));
  const fr = await run('frames', 'readonly', (o) => o.getAllKeys()); await run(['hits', 'frames'], 'readwrite', (s, f) => { drop.forEach((x) => s.delete(x.id)); fr.forEach((k) => { if (!used.has(k)) f.delete(k); }); });
}
export async function count() { try { return (await all('hits')).length; } catch { return 0; } }
export async function wipe() { try { await run(['hits', 'frames'], 'readwrite', (a, b) => { a.clear(); b.clear(); }); } catch { /* nic tu není */ } }
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
/** Jeden soubor se všemi záběry. Nejsou v něm jména ani výsledky her. */
export async function pack(extra = {}) {
  const hits = (await all('hits')).sort((x, y) => x.at - y.at), used = new Set(hits.flatMap((x) => [x.a, x.b])), frames = {}; for (const f of await all('frames')) if (used.has(f.id)) frames[f.id] = { w: f.w, h: f.h, jpg: b64(f.buf) };
  return new File([JSON.stringify({ sipkomat: 1, ua: navigator.userAgent, ...extra, hits, frames })], `sipkomat-zabery-${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' });
}
