// Příjem záběrů ze Šipkomatu (Supabase Edge Function). Umí jen jeden soukromý bucket a pustí jen toho, kdo zná kód.
// Při nasazení se WRITE a READ nahradí otisky SHA-256 dvou náhodných kódů: první smí jen přidávat, druhý číst a mazat.
import { createClient } from 'npm:@supabase/supabase-js@2';

const WRITE = '__WRITE__', READ = '__READ__', BUCKET = 'sipkomat', ROOM = 300e6, ONE = 9e6;
const NAME = /^[0-9]{8}-[a-z0-9]{6,20}-[0-9]{1,4}\.json(\.gz)?$/;
const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const box = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } }).storage.from(BUCKET);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, DELETE', 'Access-Control-Allow-Headers': 'x-kod, x-jmeno, content-type', 'Access-Control-Max-Age': '86400' };
const say = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
const print = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function files() {
  const out: { name: string; size: number }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await box.list('', { limit: 1000, offset }); if (error) throw error;
    out.push(...data.filter((f) => f.id).map((f) => ({ name: f.name, size: f.metadata?.size ?? 0 }))); if (data.length < 1000) return out;
  }
}

Deno.serve(async (q) => {
  if (q.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  try {
    const who = await print(q.headers.get('x-kod') || ''), name = q.headers.get('x-jmeno') || '';
    if (who !== WRITE && who !== READ) return say(401, { error: 'kod' });
    if (name && !NAME.test(name)) return say(400, { error: 'jmeno' });
    if (q.method === 'POST' && who === WRITE) {
      const used = (await files()).reduce((a, f) => a + f.size, 0); if (!name) return used + 6e6 > ROOM ? say(507, { error: 'plno' }) : say(200, { ok: true }); // dotaz před odesláním: platí kód a je místo?
      if (+(q.headers.get('content-length') || 0) > ONE) return say(413, { error: 'velikost' });
      const body = await q.arrayBuffer(); if (!body.byteLength || body.byteLength > ONE) return say(413, { error: 'velikost' });
      if (used + body.byteLength > ROOM) return say(507, { error: 'plno' });
      const { error } = await box.upload(name, body, { contentType: name.endsWith('.gz') ? 'application/gzip' : 'application/json', upsert: false });
      if (error && !/exists|duplicate/i.test(error.message)) throw error; // stejný soubor podruhé: odpověď se minule ztratila
      return say(200, { ok: true });
    }
    if (q.method === 'GET' && who === READ) {
      if (!name) return say(200, await files());
      const { data, error } = await box.download(name); if (error) return say(404, { error: 'neni' });
      return new Response(data, { headers: { ...cors, 'Content-Type': 'application/octet-stream' } });
    }
    if (q.method === 'DELETE' && who === READ && name) { const { error } = await box.remove([name]); if (error) throw error; return say(200, { ok: true }); }
    return say(405, { error: 'metoda' });
  } catch (e) { console.error(e); return say(500, { error: 'server' }); }
});
