// Kamera telefonu: obraz, hlídání pohybu a posílání ustálených snímků do vlákna detekce.
import { Flight, airFor } from './flight.js';
import { roiFor } from './tracker.js';
import { BOARDS } from './board.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class Camera {
  constructor(on) { this.on = on; this.video = Object.assign(document.createElement('video'), { playsInline: true, muted: true, autoplay: true }); this.video.setAttribute('playsinline', ''); this.calls = new Map(); this.id = 0; this.state = 'off'; this.mm = BOARDS.soft155.mm; }
  get live() { return !!this.stream && this.stream.active; }
  ask(cmd, data = {}, move = []) {
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data: m }) => { const f = this.calls.get(m.id); this.calls.delete(m.id); this.ms = m.ms; f?.(m.r); };
      this.worker.onerror = (e) => { console.error('vlákno', e.message); this.calls.forEach((f) => f({ type: 'error', error: e.message })); this.calls.clear(); };
    }
    return new Promise((ok) => { const id = ++this.id; this.calls.set(id, ok); this.worker.postMessage({ cmd, id, ...data }, move); });
  }
  async start() {
    if (this.live) return;
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('Prohlížeč nemá přístup ke kameře.'), { name: 'NoCamera' });
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
    this.track = this.stream.getVideoTracks()[0]; this.track.onended = () => { this.state = 'off'; this.on({ type: 'lost' }); };
    this.video.srcObject = this.stream; await this.video.play().catch(() => {});
    for (let i = 0; i < 60 && !this.video.videoWidth; i++) await wait(50);
    this.caps = this.track.getCapabilities?.() || {};
  }
  stop() { this.loop = 0; this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; this.state = 'off'; this.H = null; }
  /** Zamkne ostření, expozici a vyvážení bílé, pokud to telefon dovolí. */
  async lock(on = true) {
    const c = this.caps || {}, set = {};
    for (const k of ['focusMode', 'exposureMode', 'whiteBalanceMode']) if (c[k]?.includes?.(on ? 'manual' : 'continuous')) set[k] = on ? 'manual' : 'continuous';
    if (!Object.keys(set).length) return;
    const now = this.track.getSettings?.() || {}; if (on) { for (const k of ['focusDistance', 'exposureTime', 'colorTemperature', 'iso']) if (now[k] !== undefined && c[k]) set[k] = now[k]; }
    try { await this.track.applyConstraints({ advanced: [set] }); } catch { /* bez zámku to také jde */ }
  }
  grab(x, y, w, h, ow, oh, canvas = (this.cv ||= document.createElement('canvas'))) {
    if (canvas.width !== ow || canvas.height !== oh) { canvas.width = ow; canvas.height = oh; }
    const g = canvas.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(this.video, x, y, w, h, 0, 0, ow, oh); return g.getImageData(0, 0, ow, oh);
  }
  get size() { return [this.video.videoWidth, this.video.videoHeight]; }
  /** Najde terč v celém obraze. Vrací kalibraci v souřadnicích videa. */
  async find() {
    const [W, H] = this.size; if (!W) return { confidence: 0 };
    const im = this.grab(0, 0, W, H, W, H, (this.full ||= document.createElement('canvas'))); let s = 0; for (let i = 1; i < im.data.length; i += 4 * 997) s += im.data[i];
    const r = await this.ask('find', { buf: im.data.buffer, w: W, h: H }, [im.data.buffer]);
    return { ...r, W, Hh: H, light: s / (im.data.length / (4 * 997)) };
  }
  /** Ručně zadané body dotáhne na skutečné hrany terče. */
  async refine(H, rad) { const [W, Hh] = this.size, im = this.grab(0, 0, W, Hh, W, Hh, (this.full ||= document.createElement('canvas'))); return this.ask('refine', { buf: im.data.buffer, w: W, h: Hh, H, rad }, [im.data.buffer]); }
  /** Přijme kalibraci a začne hlídat terč. Terč musí být prázdný. */
  async arm(cal, mm) {
    this.cal = cal; this.onBoard = 0; this.blind = false; this.mm = mm; const [W, H] = this.size; this.vw = W; this.roi = roiFor(cal.H, cal.rad, mm, W, H); const r = this.roi;
    await this.lock(true); await wait(250);
    const v = await this.ask('view', { view: { H: r.H, rad: cal.rad, mm, w: r.ow, h: r.oh, cx: r.cx, cy: r.cy, f: r.f } }); this.tilt = v.tilt;
    this.air = airFor(cal.H, W, H); await this.rebase(); this.watch(); this.fly();
  }
  async frames(n = 4) { const r = this.roi, out = []; for (let i = 0; i < n; i++) { if (i) await this.nextFrame(); out.push(this.grab(r.x, r.y, r.w, r.h, r.ow, r.oh).data.buffer); } return out; }
  nextFrame() { return new Promise((ok) => { let done = 0; const f = () => { if (!done) { done = 1; ok(); } }; if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(f); setTimeout(f, 90); }); }
  /** Naučené šipky hráče na řadě. */
  teach(dart) { const k = JSON.stringify(dart); if (this.taught === k) return; this.taught = k; this.ask('teach', { dart }); }
  /** Posun čtení naučený z oprav. */
  nudge(by) { const k = JSON.stringify(by); if (this.moved === k) return; this.moved = k; this.ask('shift', { by }); }
  async rebase() { if (!this.roi) return; const l = await this.frames(5); this.before = this.snapshot(); this.lost = null; await this.ask('rebase', { list: l }, l); this.setState('watch'); }
  /** Hlídá pád odražené šipky v malém obraze, pokud možno v každém snímku kamery. */
  fly() {
    const key = this.loop, a = this.air, cv = document.createElement('canvas'), F = new Flight(a.ow, a.oh, a.H, this.mm), video = this.video; this.flight = F; this.fell = null; let cost = 0, skip = 0;
    const see = () => {
      if (this.loop !== key || !this.live) return;
      if (video.readyState >= 2 && !document.hidden && !(cost > 14 && ++skip % 2)) { // slabší telefon: každý druhý snímek
        const t0 = performance.now(), d = this.grab(a.x, a.y, a.w, a.h, a.ow, a.oh, cv).data, g = new Float32Array(a.ow * a.oh); for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.35 + d[i * 4 + 1] * 0.5 + d[i * 4 + 2] * 0.15;
        const f = F.push(t0 / 1000, g); if (f) this.fell = { ...f, at: t0 }; cost += (performance.now() - t0 - cost) * 0.1; this.airMs = cost; this.airNow = g;
      }
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(see); else setTimeout(see, 33);
    };
    see();
  }
  setState(s) { if (this.state !== s) { this.state = s; this.on({ type: 'state', state: s }); } }

  /** Malý náhled každých ~70 ms; teprve po ustálení se posílá plné rozlišení. */
  watch() {
    const key = (this.loop = Math.random()), r = this.roi, S = 150, sw = S, sh = Math.max(40, Math.round((S * r.h) / r.w)), cv = document.createElement('canvas');
    let prev = null, done = null, again = 0, calm = 0, dirty = false, busy = false, odd = 0, hand = false;
    const small = () => { const d = this.grab(r.x, r.y, r.w, r.h, sw, sh, cv).data, o = new Float32Array(sw * sh); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] * 0.35 + d[i * 4 + 1] * 0.5 + d[i * 4 + 2] * 0.15; return o; };
    const diff = (a, b) => { let m = 0, s = 0; for (let i = 0; i < a.length; i += 3) s += a[i] - b[i]; s /= a.length / 3; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i] - s) > 13) m++; return m; };
    const tick = async () => {
      if (this.loop !== key) return;
      if (!busy && this.video.videoWidth && this.video.videoWidth !== this.vw) { // telefon se otočil, obraz má jiný rozměr
        busy = true; this.setState('moved'); await this.recover(); busy = false; prev = null; setTimeout(tick, 1200); return;
      }
      if (!busy && this.video.readyState >= 2 && !document.hidden) {
        const f = small();
        if (prev) {
          const mv = diff(f, prev), big = sw * sh * 0.08; this.motion = mv; this.trace?.(mv);
          if (mv > 7) { calm = 0; dirty = true; if (mv > big) { hand = true; this.visited = true; this.handAt = performance.now(); this.setState('hand'); } } else calm++;
          if (this.blind && hand) { // po přenastavení neznáme prázdný terč: ruka pryč a klid = šipky jsou venku
            dirty = false;
            if (calm >= 20) { hand = false; this.blind = false; busy = true; await this.rebase(); this.onBoard = 0; busy = false; prev = null; this.on({ type: 'empty' }); }
          }
          if (hand && !this.blind && !this.onBoard && calm >= 20) { hand = false; this.on({ type: 'visit' }); } // někdo byl u terče a nic v něm není
          if (this.fell && !dirty && !again && calm >= 6 && performance.now() - this.fell.at > 500) { // spadla a na terči nic nepřibylo
            const d = this.fell; this.fell = null; if (d.at - (this.handAt || 0) > 900 && performance.now() - d.at < 4000) this.on({ type: 'fall', fall: d, snap: this.before, prev: this.before, roi: r });
          }
          if (!dirty && done && calm % 12 === 11 && diff(f, done) > 7) dirty = true; // pomalá změna bez pohybu
          if (!dirty && again && calm >= 24) dirty = true; // nepřečtená změna: zkusí to znovu z čerstvých snímků
          if (dirty && calm >= 3) {
            busy = true; dirty = false;
            const l = await this.frames(4), snap = this.snapshot(), after = small();
            if (diff(after, f) > 7) { dirty = true; calm = 0; busy = false; prev = after; setTimeout(tick, 60); return; } // ještě se to hýbe
            let e = await this.ask('look', { list: l }, l); if (e.type === 'empty' && e.n === 1 && !this.visited) e = { type: 'dropped' }; // u terče nikdo nebyl: jediná šipka vypadla sama, kolo pokračuje
            done = after; prev = after; calm = 0; busy = false;
            if (this.loop !== key) return;
            e.snap = snap; e.prev = this.before; e.roi = r;
            if (e.type === 'dart') { odd = 0; this.onBoard++; this.setState('watch'); }
            else if (e.type === 'moved') { odd++; this.setState('moved'); if (odd >= 2) { odd = 0; await this.recover(); } }
            else this.setState(e.type === 'hand' ? 'hand' : 'watch');
            if (e.type === 'hand') { if (++odd > 14) { odd = 0; await this.recover(); } } else if (e.type !== 'moved') odd = 0;
            if (this.airNow) this.flight.settle(this.airNow); if (!['none', 'hand'].includes(e.type) || e.big) this.fell = null; // pád patřil k tomu, co se právě přečetlo
            if (e.type === 'empty' || e.type === 'dropped') { this.onBoard = 0; hand = this.visited = false; } if (e.type === 'dart') this.visited = false;
            if (e.type === 'error') console.error(e.error);
            if (['dart', 'none', 'empty', 'dropped', 'out', 'ready'].includes(e.type)) { this.lost = e.type === 'none' ? { snap, prev: this.before, roi: r, none: true } : null; this.before = snap; } else if (e.type === 'hand') this.lost = { snap, prev: this.before, roi: r, why: e.why }; // záběr, ze kterého se šipka nepoznala
            again = e.type === 'hand' && !e.big ? again + 1 : 0;
            if (again > 3) { // ani po čtyřech pokusech to nejde přečíst: zeptá se hráče a další šipku čte samostatně
              again = 0; this.fell = null; await this.ask('accept'); this.before = snap; this.onBoard++; this.setState('watch'); this.on({ type: 'unread' });
            } else this.on(e);
          }
        }
        prev = f;
      }
      setTimeout(tick, 70);
    };
    tick();
  }
  /** Telefon se pohnul: najde terč znovu a pokračuje. */
  async recover() {
    const c = await this.find(), n = this.onBoard;
    if (c.confidence > 0.55) { this.loop = 0; await this.arm(c, this.mm); this.onBoard = n; this.blind = n > 0; this.on({ type: 'recovered' }); } else this.on({ type: 'nosee' });
  }
  snapshot() { const c = document.createElement('canvas'), r = this.roi; c.width = r.ow; c.height = r.oh; c.getContext('2d').drawImage(this.cv, 0, 0); return c; }
}

/** Detail kolem zásahu pro kontrolu (data URL). */
export function closeup(e, size = 260) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), k = 150, [x, y] = e.tip;
  g.drawImage(e.snap, x - k / 2, y - k / 2, k, k, 0, 0, size, size);
  g.lineWidth = 3; g.strokeStyle = '#fff'; g.beginPath(); g.arc(size / 2, size / 2, 13, 0, 7); g.stroke(); g.strokeStyle = '#143C45'; g.lineWidth = 1.5; g.beginPath(); g.arc(size / 2, size / 2, 15.5, 0, 7); g.stroke();
  return c.toDataURL('image/jpeg', 0.8);
}
