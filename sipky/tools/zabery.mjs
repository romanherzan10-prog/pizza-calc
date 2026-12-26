// Stáhne záběry, které telefony poslaly do úložiště: SIPKOMAT_KOD=čtecí-kód node tools/zabery.mjs složka [--smazat]
// Co už ve složce je, znovu nestahuje. Za proxy přidat NODE_USE_ENV_PROXY=1. --smazat uvolní v úložišti místo po souborech, které jsou stažené celé.
import fs from 'node:fs'; import path from 'node:path';
const PLACE = process.env.SIPKOMAT_URL || 'https://ntzalajouwqqdiqpnehx.supabase.co/functions/v1/sipkomat-zabery', [dir, opt] = process.argv.slice(2), kod = process.env.SIPKOMAT_KOD;
if (!dir || !kod) { console.error('SIPKOMAT_KOD=… node tools/zabery.mjs složka [--smazat]'); process.exit(1); }
const ask = async (method, name) => { const r = await fetch(PLACE, { method, headers: { 'x-kod': kod, ...(name && { 'x-jmeno': name }) } }); if (!r.ok) throw new Error(`${method} ${name || 'seznam'}: ${r.status}`); return r; };
fs.mkdirSync(dir, { recursive: true }); const list = await (await ask('GET')).json(); let fresh = 0;
for (const { name, size } of list) {
  if (!/^[a-z0-9.-]+$/.test(name)) continue; const f = path.join(dir, name);
  if (!fs.existsSync(f) || fs.statSync(f).size !== size) { fs.writeFileSync(f, Buffer.from(await (await ask('GET', name)).arrayBuffer())); fresh++; }
  if (opt === '--smazat' && fs.statSync(f).size === size) await ask('DELETE', name);
}
console.log(`v úložišti ${list.length} souborů, ${(list.reduce((a, f) => a + f.size, 0) / 1e6).toFixed(1)} MB, nově staženo ${fresh}`);
