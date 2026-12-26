// Posílání záběrů do soukromého úložiště po každé hře. Zapne ho jen kód od majitele, bez něj nejde ven nic.
import { count, pack } from './shots.js';
const PLACE = globalThis.sipkomatZabery || 'https://ntzalajouwqqdiqpnehx.supabase.co/functions/v1/sipkomat-zabery', PART = 5e6; // kolik JPEG na jedno odeslání
export const cleanKey = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Vrátí ok, kod (kód neplatí), plno (úložiště je plné) nebo sit (nešlo to, zkusí se to příště). */
async function post(code, name, body) {
  try {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), name ? 120000 : 20000);
    try { const r = await fetch(PLACE, { method: 'POST', headers: { 'x-kod': code, ...(name && { 'x-jmeno': name }) }, body, cache: 'no-store', signal: stop.signal }); return r.ok ? 'ok' : { 401: 'kod', 507: 'plno' }[r.status] || 'sit'; } finally { clearTimeout(t); }
  } catch { return 'sit'; }
}
export const verify = (code) => post(code);

async function squeeze(file) {
  if (!globalThis.CompressionStream) return ['', file];
  return ['.gz', await new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()];
}
let busy = null;
/** Pošle všechno, co ještě neodešlo, po částech. go() říká, jestli se smí začít další část (během hry ne). */
export const flush = (code, extra, go = () => true) => (busy ||= (async () => {
  const can = await post(code); if (can !== 'ok') return can;
  while (go() && (await count()).fresh) {
    const p = await pack(extra(), PART), [end, body] = await squeeze(p.file), day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const r = await post(code, `${day}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7).padEnd(5, '0')}-${Math.min(p.n, 9999)}.json${end}`, body); if (r !== 'ok') return r; await p.sent();
  }
  return 'ok';
})().catch(() => 'sit').finally(() => { busy = null; }));
export const sending = () => !!busy;
