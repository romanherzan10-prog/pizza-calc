// Spojení dvou telefonů bez vlastního serveru a bez účtu. Zprávy jdou přes několik veřejných
// MQTT serverů najednou (stačí, když běží jeden) a jsou zašifrované klíčem odvozeným z kódu zápasu.
// Doručení se nezaručuje a pořadí taky ne – s tím počítá online.js.

export const RELAYS = globalThis.sipkomatRelays || ['wss://mqtt.eclipseprojects.io/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];

/* ---------- kód zápasu ---------- */
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // bez 0, 1, I a O, ať se kód dá přečíst do telefonu
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((v) => ABC[v & 31]).join('');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^2-9A-HJ-NP-Z]/g, '');
export const validCode = (s) => s.length === 8 && [...s].every((c) => ABC.includes(c));
export const showCode = (s) => s.slice(0, 4) + ' ' + s.slice(4);

/** Z kódu vznikne jméno kanálu i klíč. Kdo kód nezná, kanál nenajde a zprávy nepřečte. */
export async function derive(code) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('zapas-v1'), iterations: 200000 }, raw, 384));
  return { topic: hex(bits.subarray(0, 16)), key: await crypto.subtle.importKey('raw', bits.subarray(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
const hex = (b) => [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
export async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)))), out = new Uint8Array(12 + c.length);
  out.set(iv); out.set(c, 12); return out;
}
export async function unseal(key, b) { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)))); }

/* ---------- MQTT 3.1.1, jen to, co je potřeba ---------- */
const str = (s) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
export function packet(type, head, body = null) {
  let n = head.length + (body ? body.length : 0); const len = [], total = n;
  do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n);
  const out = new Uint8Array(1 + len.length + total); out[0] = type; out.set(len, 1); out.set(head, 1 + len.length); if (body) out.set(body, 1 + len.length + head.length); return out;
}
/** Skládá pakety z libovolně rozdělených kusů. */
export class Parser {
  constructor(on) { this.on = on; this.buf = new Uint8Array(0); }
  push(chunk) {
    const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); let p = 0;
    for (;;) {
      let q = p + 1, len = 0, mul = 1, d = 128; while (q < b.length && q < p + 5 && d & 128) { d = b[q++]; len += (d & 127) * mul; mul *= 128; }
      if (d & 128) { if (q >= p + 5) throw new Error('špatná délka paketu'); break; }
      if (q + len > b.length) break;
      const type = b[p] >> 4, qos = (b[p] >> 1) & 3, body = b.slice(q, q + len); p = q + len;
      this.on(type, type === 3 ? body.subarray(2 + ((body[0] << 8) | body[1]) + (qos ? 2 : 0)) : body);
    }
    this.buf = b.slice(p);
  }
}

class Link {
  constructor(url, topicIn, on, WS) { this.url = url; this.topic = topicIn; this.on = on; this.WS = WS; this.up = false; this.fails = 0; this.open(); }
  open() {
    clearTimeout(this.retry); const was = this.up; this.close(); if (this.dead) return; if (was) this.on.state(); let ws;
    try { ws = this.ws = new this.WS(this.url, 'mqtt'); } catch { return this.again(); }
    ws.binaryType = 'arraybuffer'; this.heard = Date.now();
    const parser = new Parser((type, body) => {
      if (type === 2) { if (body[1]) ws.close(); else ws.send(packet(0x82, [0, 1, ...str(this.topic), 0])); }
      else if (type === 9) { if (body[2] === 128) return ws.close(); this.up = true; this.fails = 0; this.on.state(); }
      else if (type === 3) this.on.data(body);
    });
    ws.onopen = () => { if (this.ws === ws) ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 40, ...str(hex(crypto.getRandomValues(new Uint8Array(10))))])); };
    ws.onmessage = (e) => { if (this.ws !== ws) return; this.heard = Date.now(); try { parser.push(new Uint8Array(e.data)); } catch { ws.close(); } };
    ws.onclose = () => { if (this.ws !== ws) return; this.ws = null; const was = this.up; this.up = false; if (was) this.on.state(); this.again(); };
    ws.onerror = () => {};
    this.beat = setInterval(() => { if (Date.now() - this.heard > (this.up ? 40000 : 12000)) { const w = this.ws; w?.close(); w?.onclose?.(); } else if (this.up) ws.send(packet(0xc0, [])); }, 6000);
  }
  again() { clearInterval(this.beat); if (this.dead) return; clearTimeout(this.retry); this.retry = setTimeout(() => this.open(), Math.min(30000, 1000 * 2 ** this.fails++) * (0.8 + Math.random() * 0.4)); }
  close() { clearInterval(this.beat); const w = this.ws; this.ws = null; this.up = false; try { w?.close(); } catch { /* už je zavřené */ } }
  send(p) { if (!this.up || this.ws.readyState !== 1) return false; this.ws.send(p); return true; }
}

/** Kanál zápasu. role: 'h' zakládá, 'g' se připojuje. on.message(obj), on.state(spojeno). */
export class Relay {
  constructor(code, role, on, { urls = RELAYS, WS = globalThis.WebSocket } = {}) {
    this.on = on; this.links = []; this.seen = new Set(); this.live = false; this.order = Promise.resolve();
    this.ready = derive(code).then(({ topic, key }) => {
      if (this.dead) return; this.key = key; this.out = str(`${topic}/${role}`);
      const h = { state: () => { const l = this.links.some((x) => x.up); if (l !== this.live) { this.live = l; on.state(l); } }, data: (b) => this.data(b) };
      this.links = urls.map((u) => new Link(u, `${topic}/${role === 'h' ? 'g' : 'h'}`, h, WS));
    });
  }
  data(b) {
    if (b.length < 29) return; const id = hex(b.subarray(0, 12)); if (this.seen.has(id)) return;
    this.seen.add(id); if (this.seen.size > 600) this.seen.delete(this.seen.values().next().value);
    this.order = this.order.then(async () => { let m; try { m = await unseal(this.key, b); } catch { return; } if (!this.dead) this.on.message(m); }).catch((e) => console.warn('online', e));
  }
  async send(obj) { await this.ready; if (this.dead || !this.live) return; const p = packet(0x30, this.out, await seal(this.key, obj)); for (const l of this.links) l.send(p); }
  /** Po návratu do aplikace nebo na síť zkusí spojení hned. */
  kick() { for (const l of this.links) if (!l.up || Date.now() - l.heard > 12000) { l.fails = 0; l.open(); } }
  close() { this.dead = true; for (const l of this.links) { l.dead = true; clearTimeout(l.retry); l.close(); } }
}
