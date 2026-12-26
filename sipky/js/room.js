// Živý online zápas v aplikaci: spojuje kanál (relay.js) s pravidly synchronizace (online.js).
import { Relay } from './relay.js';
import { Session } from './online.js';

export class Room {
  /** on(co): link, peer, offer, start, change, busy, bye. saved() uloží stav do telefonu. */
  constructor(N, on, saved = () => {}) {
    this.N = N; this.saved = saved; this.link = false; this.since = Date.now(); this.off = new AbortController();
    this.ses = new Session(N, (m) => this.relay.send(m), (k) => { if (this.dead) return; saved(); on(k); });
    this.relay = new Relay(N.code, N.role, { message: (m) => this.ses.recv(m), state: (l) => { this.link = l; if (l) this.again(); on('link'); } });
    this.timer = setInterval(() => this.ses.tick(), 500);
    const wake = () => { if (document.visibilityState === 'visible') { this.relay.kick(); this.again(); } };
    for (const [o, e] of [[document, 'visibilitychange'], [window, 'online'], [window, 'pageshow']]) o.addEventListener(e, wake, { signal: this.off.signal });
  }
  /** Po navázání spojení se hned zeptá druhé strany, nečeká na další tep. */
  again() { const s = this.ses; s.t = {}; if (this.N.role === 'g' && this.N.m) s.gap = true; s.tick(); }
  get role() { return this.N.role; }
  act(op) { const ok = this.ses.act(op); this.saved(); return ok; }
  /** Text o potížích se spojením, prázdný když je vše v pořádku. */
  trouble(name) {
    if (this.link && this.ses.alive) return '';
    if (Date.now() - this.since < 9000 && !this.ses.seen) return 'Navazuji spojení';
    return this.link ? `${name} teď není ve spojení. Zápas počká.` : 'Spojení vypadlo. Hody se odešlou, až naskočí.';
  }
  close(bye = false) {
    if (bye) { this.ses.bye(); setTimeout(() => this.ses.bye(), 400); }
    this.dead = true; clearInterval(this.timer); this.off.abort(); setTimeout(() => this.relay.close(), bye ? 1200 : 0);
  }
}
