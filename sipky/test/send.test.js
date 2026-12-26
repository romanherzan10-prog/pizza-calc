import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createHash } from 'node:crypto'; import { stripTypeScriptTypes } from 'node:module';
import { cleanKey } from '../js/send.js';

/* Příjem záběrů (server/zabery.ts) spuštěný tady, jen úložiště je v paměti. */
const hash = (s) => createHash('sha256').update(s).digest('hex'), store = new Map(); let serve;
globalThis.Deno = { env: { get: () => null }, serve: (f) => { serve = f; } };
globalThis.zaberyBox = {
  list: async (_, { limit, offset }) => ({ data: [...store].slice(offset, offset + limit).map(([name, b]) => ({ id: name, name, metadata: { size: b.size ?? b.byteLength } })) }),
  upload: async (n, b) => (store.has(n) ? { error: { message: 'The resource already exists' } } : (store.set(n, b), {})),
  download: async (n) => (store.has(n) ? { data: new Blob([store.get(n)]) } : { error: { message: 'x' } }), remove: async ([n]) => { store.delete(n); return {}; },
};
const code = fs.readFileSync(new URL('../server/zabery.ts', import.meta.url), 'utf8').replace(/^import .*$/m, 'const createClient = () => ({ storage: { from: () => globalThis.zaberyBox } });').replace('__WRITE__', hash('pis')).replace('__READ__', hash('cti'));
await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(code, { mode: 'transform' })));
const ask = async (method, kod, jmeno, body) => { const r = await serve(new Request('http://x/', { method, headers: { ...(kod && { 'x-kod': kod }), ...(jmeno && { 'x-jmeno': jmeno }) }, body })); return [r.status, r]; };
const N = '20261226-abcdef123-7.json.gz';

test('úložiště pustí jen kód, píšící kód nečte a nemaže', async () => {
  assert.equal((await ask('POST', null, N, 'x'))[0], 401); assert.equal((await ask('GET', 'jiny'))[0], 401);
  assert.equal((await ask('POST', 'pis'))[0], 200); assert.equal((await ask('POST', 'pis', N, 'abc'))[0], 200); assert.equal((await ask('POST', 'pis', N, 'jine'))[0], 200, 'opakované odeslání nevadí');
  assert.equal((await ask('GET', 'pis'))[0], 405); assert.equal((await ask('GET', 'pis', N))[0], 405); assert.equal((await ask('DELETE', 'pis', N))[0], 405);
  assert.equal((await ask('POST', 'cti', N, 'x'))[0], 405); assert.equal(await (await ask('GET', 'cti', N))[1].text(), 'abc', 'první soubor zůstal');
  assert.deepEqual(await (await ask('GET', 'cti'))[1].json(), [{ name: N, size: 3 }]); assert.equal((await ask('DELETE', 'cti', N))[0], 200); assert.equal(store.size, 0);
});
test('úložiště odmítne cizí jména, velké soubory a hlídá strop', async () => {
  for (const n of ['../uploads/a.json', 'a.json', '20261226-abcdef123-7.html']) assert.equal((await ask('POST', 'pis', n, 'x'))[0], 400);
  assert.equal((await ask('POST', 'pis', N, new Uint8Array(9e6 + 1)))[0], 413); store.set('velky', { size: 299e6 });
  assert.equal((await ask('POST', 'pis'))[0], 507); assert.equal((await ask('POST', 'pis', N, new Uint8Array(2e6)))[0], 507); store.clear();
  const o = await ask('OPTIONS'); assert.equal(o[0], 204); assert.match(o[1].headers.get('access-control-allow-headers'), /x-kod/);
});
test('kód jde opsat s pomlčkami i velkými písmeny', () => assert.equal(cleanKey(' Abcd-efgh 2345 '), 'abcdefgh2345'));
