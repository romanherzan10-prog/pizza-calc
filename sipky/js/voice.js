// Hlasatel: nahrané české hlášky (WebAudio) + hlas telefonu pro jména hráčů.

export class Caller {
  constructor(settings) { this.s = settings; this.index = null; this.blob = null; this.cache = new Map(); this.queue = []; this.busy = false; this.gen = 0; }
  async load() {
    if (this.loading) return this.loading;
    return (this.loading = (async () => {
      const [i, b] = await Promise.all([fetch('audio/caller-cs.json').then((r) => r.json()), fetch('audio/caller-cs.bin').then((r) => r.arrayBuffer())]);
      this.index = i; this.blob = b;
    })().catch((e) => { this.loading = null; console.warn('hlas', e); }));
  }
  /** Musí se zavolat z klepnutí – prohlížeč jinak zvuk nepustí. */
  unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* starší iOS */ }
    if (!this.ctx) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      this.ctx = new A(); this.gain = this.ctx.createGain();
      const c = this.ctx.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 6; this.gain.connect(c).connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') this.ctx.resume?.();
    this.load();
    if (window.speechSynthesis && !this.primed) { this.primed = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
  }
  async clip(k) {
    if (this.cache.has(k)) return this.cache.get(k);
    await this.load(); const e = this.index?.[k]; if (!e || !this.ctx) return null;
    const p = new Promise((ok) => this.ctx.decodeAudioData(this.blob.slice(e[0], e[0] + e[1]), ok, () => ok(null)));
    this.cache.set(k, p); return p;
  }
  /** parts: klíče nahrávek nebo { text }. cut = zahodit, co ještě nezaznělo. */
  say(parts, { cut = false } = {}) {
    if (!this.s.on || !parts.length) return;
    if (cut) this.queue = [];
    if (this.queue.length > 6) this.queue.splice(0, this.queue.length - 6);
    this.queue.push(...parts); parts.forEach((p) => typeof p === 'string' && this.ctx && this.clip(p));
    if (!this.busy) this.pump();
  }
  stop() { this.queue = []; this.gen++; try { this.node?.stop(); } catch { /* už dohrálo */ } window.speechSynthesis?.cancel(); this.busy = false; }
  async pump() {
    this.busy = true; const g = this.gen;
    while (this.queue.length && g === this.gen) { const p = this.queue.shift(); await (typeof p === 'string' ? this.play(p) : this.speak(p.text)); }
    if (g === this.gen) this.busy = false;
  }
  async play(k) {
    if (!this.ctx) return; if (this.ctx.state !== 'running') { try { await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 400))]); } catch { return; } }
    if (this.ctx.state !== 'running') return;
    const b = await this.clip(k); if (!b) return;
    this.log?.(k);
    await new Promise((ok) => {
      const n = (this.node = this.ctx.createBufferSource()); n.buffer = b; n.playbackRate.value = this.s.rate || 1; this.gain.gain.value = this.s.volume ?? 1;
      n.connect(this.gain); const t = setTimeout(ok, (b.duration / n.playbackRate.value) * 1000 + 600); n.onended = () => { clearTimeout(t); ok(); }; n.start();
    });
  }
  voice() {
    const l = window.speechSynthesis?.getVoices?.() || [];
    return l.find((v) => /^cs/i.test(v.lang)) || l.find((v) => /^sk/i.test(v.lang)) || null;
  }
  async speak(text) {
    this.log?.('„' + text + '“');
    const v = this.voice(); if (!v) return;
    await new Promise((ok) => {
      const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.volume = this.s.volume ?? 1; u.rate = 1.05;
      const t = setTimeout(ok, 3500); u.onend = u.onerror = () => { clearTimeout(t); ok(); }; speechSynthesis.speak(u);
    });
  }
}

export const dartKey = (d) => (!d.n ? 'miss' : d.n === 25 ? (d.m === 2 ? 'bull' : 'bull25') : (d.m === 3 ? 't' : d.m === 2 ? 'd' : 'n') + d.n);

const POINTS = ['x01', 'countup', 'gotcha', 'halve', 'shanghai', 'free'];

/** Přeloží události hry na hlášky. o = nastavení hlasatele, canName = telefon umí česky přečíst jméno. */
export function script(S, says, o, canName) {
  const out = [], game = S.game, name = (i) => (o.names && canName && !S.players[i].plain ? [{ text: S.players[i].name }] : ['p' + (i + 1)]);
  const isBot = (i) => S.players[i].bot !== undefined && S.players[i].bot !== null, many = S.players.length > 1;
  const left = (i) => { const l = game === 'x01' ? S.L.p[i].left : 0; return o.left && l > 1 && l <= 170 ? ['left', 'n' + l] : []; };
  for (const e of says) {
    if (e.k === 'dart') {
      if (o.darts === 'each' || !POINTS.includes(game)) out.push(dartKey(e.d));
      const n = e.note || {};
      if (n.killer) out.push('killer'); if (n.life !== undefined) out.push(n.out ? 'out' : 'life');
      if (n.shanghai) out.push('shanghai'); if (n.knocked !== undefined) out.push('knocked');
      if (n.closed) out.push('finished'); if (n.finished) out.push('closed');
    } else if (e.k === 'sum') {
      if (POINTS.includes(game) && e.n <= 180) { out.push('n' + e.n); if (o.cheer && e.n >= 100) out.push(e.n >= 140 ? 'great' : 'nice'); }
    } else if (e.k === 'bust') out.push('bust');
    else if (e.k === 'note') { if (e.note.halved) out.push('halved'); }
    else if (e.k === 'turn') {
      if (many && isBot(e.p)) out.push('bot');
      else if (S.me === e.p) out.push('yours', ...left(e.p)); // online: hráč u tohohle telefonu
      else { const l = left(e.p); if (many) out.push(...(l.length || !(o.names && canName) ? [] : ['onthrow']), ...name(e.p)); out.push(...l); }
    } else if (e.k === 'leg') out.push('leg');
    else if (e.k === 'match') out.push('match', ...(e.w?.length === 1 && many ? (isBot(e.w[0]) ? [] : ['winner', ...name(e.w[0])]) : ['win']));
  }
  return out;
}
