// Obrazovky a řízení hry.
import { BOARDS, dart, hitAt, label, value } from './board.js';
import { LEVELS, throwAt } from './bot.js';
import { Camera, closeup } from './camera.js';
import { addDart, avg3, editDart, first9, mpr, newMatch, next, outPct, reading, replay, undo } from './engine.js';
import { GAMES, GAME_ORDER } from './games.js';
import { apply, fromPoints } from './homography.js';
import { rotateH } from './calibrate.js';
import { complete, open as isOpen, openRoom } from './online.js';
import { cleanCode, newCode, showCode, validCode } from './relay.js';
import { Room } from './room.js';
import { fullView } from './tracker.js';
import { dartFor, fitShift, forget, remember } from './learn.js';
import * as shots from './shots.js';
import { cleanKey, flush, sending, verify } from './send.js';
import { COLORS, addPerson, db, optionsOf, person, record, save, totals, unrecord } from './store.js';
import { boardSVG, esc, fit, icon, num, plural } from './ui.js';
import { Caller, dartKey, script } from './voice.js';

const root = document.getElementById('app'), $ = (q, r = document) => r.querySelector(q);
const caller = new Caller(db.voice);
let screen = 'home', sheet = null, M = null, S = null, bot = 0, auto = 0, mult = 1, snaps = new Map(), note = null, notice = 0, room = null;

/* ---------- obecné ---------- */
const color = (i) => COLORS[i % COLORS.length][0];
const fill = (p) => `style="--f:${color(p.color ?? 0)}"`;
function go(name) { screen = name; sheet = null; render(); window.scrollTo(0, 0); if (name !== history.state?.s) history.pushState({ s: name }, ''); }
function render() {
  const y = $('.scroll')?.scrollTop || 0;
  root.className = 's-' + screen; root.innerHTML = SCREENS[screen]() + (sheet ? `<div class="veil" data-a="sheet-close"></div><section class="sheet" role="dialog" aria-modal="true" tabindex="-1">${sheet()}</section>` : '') + (note ? `<div class="toast" role="status">${esc(note)}</div>` : '');
  if ($('.scroll')) $('.scroll').scrollTop = y;
  if (screen !== 'camera') { cam.video.style.cssText = ''; document.getElementById('hold').append(cam.video); } // video mimo stránku by prohlížeč zastavil
  after[screen]?.(); fit(root);
}
const after = {};
function openSheet(f) { sheet = f; render(); $('.sheet')?.focus({ preventScroll: true }); }
function closeSheet() { sheet = null; render(); }
function toast(t, ms = 2600) { note = t; clearTimeout(notice); notice = setTimeout(() => { note = null; $('.toast')?.remove(); }, ms); $('.toast')?.remove(); root.insertAdjacentHTML('beforeend', `<div class="toast" role="status">${esc(t)}</div>`); }
const seg = (name, list, cur, cls = '') => `<div class="seg ${cls}" role="group">${list.map(([v, t]) => `<button data-a="${name}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${esc(t)}</button>`).join('')}</div>`;
let lockW = null;
async function awake(on) { try { if (on) lockW = await navigator.wakeLock?.request('screen'); else { await lockW?.release(); lockW = null; } } catch { /* nejde to */ } }

/* ---------- nová hra ---------- */
let more = false;
const setup = () => db.setup;
const roster = () => setup().players.map((p) => (p.bot !== undefined ? { id: null, bot: p.bot, name: LEVELS[p.bot].name, color: 6 } : person(p.id))).filter(Boolean);
const gameTitle = (game, o) => (game === 'x01' ? String(o.start) : GAMES[game].name);

function home() {
  const s = setup(), G = GAMES[s.game], o = optionsOf(s.game), pl = roster(), net = !!s.net, need = net ? 1 : G.min || 1;
  const main = s.game === 'x01' ? ['out'] : G.options.slice(0, 2).map((x) => x.id), rest = G.options.filter((x) => !main.includes(x.id) && x.id !== 'start');
  const opt = (x) => `<div class="opt"><span class="lab">${esc(x.name)}</span>${seg('opt:' + x.id, x.values, o[x.id])}</div>`;
  const canStart = net ? s.game !== 'free' : pl.length >= need, wait = db.net && !db.net.m;
  return `<header class="top"><h1>Šipkomat</h1><button class="ib" data-a="stats" aria-label="Statistiky">${icon('stats')}</button><button class="ib" data-a="settings" aria-label="Nastavení">${icon('gear')}</button></header>
  <main class="scroll home">
    ${wait ? `<button class="resume" data-a="lobby"><b>Online zápas čeká na kamaráda</b><span>Kód ${showCode(db.net.code)}</span></button>` : ''}
    ${db.live ? `<button class="resume" data-a="resume"><b>${db.live.online ? 'Zpět do online zápasu' : 'Pokračovat v rozehrané hře'}</b><span>${esc(gameTitle(db.live.cfg.game, db.live.cfg.o))}, ${esc(db.live.cfg.players.map((p) => p.name).join(' a '))}</span></button>` : ''}
    <section><h2>Hra</h2>
      <div class="starts" role="group" aria-label="X01">${GAMES.x01.options[0].values.map(([v]) => `<button data-a="x01" data-v="${v}" aria-pressed="${s.game === 'x01' && o.start === v}">${v}</button>`).join('')}</div>
      <div class="games" role="group" aria-label="Další hry">${GAME_ORDER.filter((g) => g !== 'x01').map((g) => `<button data-a="game" data-v="${g}" aria-pressed="${s.game === g}"><b>${esc(GAMES[g].name)}</b><span>${esc(GAMES[g].tag)}</span></button>`).join('')}</div>
      <p class="about">${esc(G.about)}</p>
      ${G.options.filter((x) => main.includes(x.id)).map(opt).join('')}
      ${rest.length || G.legs ? `<button class="link" data-a="more" aria-expanded="${more}">${more ? 'Skrýt další pravidla' : 'Další pravidla (nepovinné)'}</button>` : ''}
      ${more ? rest.map(opt).join('') + (G.legs ? `<div class="opt"><span class="lab">Hraje se na vítězné legy</span>${seg('legs', [1, 2, 3, 4, 5].map((v) => [v, v]), s.legs)}</div>` : '') + (G.sets ? `<div class="opt"><span class="lab">Sety</span>${seg('sets', [1, 2, 3].map((v) => [v, v]), s.sets)}</div>` : '') : ''}
    </section>
    <section><h2>Hráči</h2>${seg('net', [['0', 'U jednoho terče'], ['1', 'Online']], net ? '1' : '0', 'wide')}
      ${net ? `${nickField()}<p class="about">Kamarádovi pošleš odkaz. Každý hází na svůj terč a skóre vidíte oba.</p><button class="link" data-a="join">Mám kód od kamaráda</button>` : `<ul class="players">${pl.map((p, i) => `<li ${fill(p)}><button class="pname" data-a="player" data-v="${i}"><b>${esc(p.name)}</b><span>${p.bot != null ? 'počítač' : i === 0 && pl.length > 1 ? 'začíná' : ''}</span></button>${pl.length > 1 ? `<button class="ib" data-a="drop" data-v="${i}" aria-label="Odebrat ${esc(p.name)}">${icon('close')}</button>` : ''}</li>`).join('')}</ul>
      ${pl.length < 8 ? `<div class="row"><button class="soft" data-a="add">${icon('plus')}Přidat hráče</button><button class="soft" data-a="add-bot">${icon('plus')}Přidat počítač</button></div>` : ''}`}
    </section>
    <section><h2>Kdo počítá</h2>${seg('cam', [['1', 'Kamera telefonu'], ['0', 'Zadám ručně']], s.cam ? '1' : '0', 'wide')}
      <p class="about">${s.cam ? 'Telefon opřeš tak, aby viděl na terč. Každou šipku pozná a ohlásí sám.' : 'Zásahy naťukáš na klávesnici. Hlasatel je ohlásí stejně.'}</p>
      ${s.cam ? `<button class="soft wide" data-a="learn">${icon('cam')}${learned() ? `Naučit další šipky (zná jich ${learned()})` : 'Naučit aplikaci moje šipky'}</button>` : ''}</section>
  </main>
  <footer class="bar"><button class="go" data-a="${net ? 'invite' : 'start'}" ${canStart ? '' : 'disabled'}>${canStart ? `${net ? `Pozvat kamaráda na ${esc(inviteTitle({ game: s.game, o }))}` : `Začít ${esc(gameTitle(s.game, o))}`}` : net ? 'Volný trénink online nejde' : `${esc(G.name)} je pro ${need} a víc hráčů`}</button></footer>`;
}

function playerSheet(i) {
  const p = roster()[i], isBot = p.bot != null;
  if (isBot) return () => `<h2>Síla počítače</h2><div class="levels">${LEVELS.map((l, k) => `<button data-a="level" data-i="${i}" data-v="${k}" aria-pressed="${setup().players[i].bot === k}"><b>${l.name}</b><span>průměr asi ${[35, 43, 52, 66, 84, 104, 121][k]}</span></button>`).join('')}</div><button class="go" data-a="sheet-close">Hotovo</button>`;
  const others = db.people.filter((q) => !q.plain && !setup().players.some((x) => x.id === q.id));
  return () => `<h2>Hráč</h2><label class="field">Jméno<input id="nm" value="${p.plain ? '' : esc(p.name)}" placeholder="${esc(p.name)}" maxlength="16" autocomplete="off" autocapitalize="words" enterkeyhint="done"></label>
    ${others.length ? `<p class="lab">Už tu hráli</p><div class="chips">${others.map((q) => `<button data-a="swap" data-i="${i}" data-v="${q.id}" style="--f:${color(q.color)}">${esc(q.name)}</button>`).join('')}</div>` : ''}
    <p class="lab">Barva letek</p><div class="flights" role="group" aria-label="Barva letek">${COLORS.map(([c, n], k) => `<button data-a="flight" data-i="${i}" data-v="${k}" style="--f:${c}" aria-label="${n}" aria-pressed="${p.color === k}"></button>`).join('')}</div>
    <button class="go" data-a="name" data-i="${i}">Uložit hráče</button>`;
}

/* ---------- online zápas ---------- */
let joinErr = '', slow = 0;
const nick = () => setup().nick ?? (roster().find((p) => p.id && !p.plain)?.name || '');
const nickField = () => `<label class="field nick">Tvoje jméno (nepovinné)<input id="nick" value="${esc(nick())}" placeholder="Jak ti má hlasatel říkat" maxlength="16" autocomplete="off" autocapitalize="words" enterkeyhint="done"></label>`;
/** Hráč, za kterého se na tomhle telefonu hraje online; statistiky se mu počítají dál. */
function myself() {
  const n = nick().trim(); let p = n ? db.people.find((q) => !q.plain && q.name.toLowerCase() === n.toLowerCase()) || addPerson(n) : db.people.find((q) => q.plain);
  if (!p) { p = addPerson('Hráč 1'); p.plain = true; } save(); return p;
}
const card = (p) => ({ name: p.name, color: p.color, ...(p.plain ? { plain: true } : {}) });
const link = () => `${location.origin}${location.pathname}#zapas=${room.N.code}`;
const inviteTitle = (o) => (o.game === 'x01' ? String(o.o.start) : GAMES[o.game].name.replace(/ka$/, 'ku'));
const rules = (o) => [...GAMES[o.game].options.filter((x) => x.id !== 'start' && o.o[x.id] !== x.def || x.id === 'out').map((x) => `${x.name}: ${x.values.find(([v]) => v === o.o[x.id])?.[1] || ''}`), ...(o.legs > 1 ? [`na ${plural(o.legs, 'vítězný leg', 'vítězné legy', 'vítězných legů')}`] : []), ...(o.sets > 1 ? [`na ${plural(o.sets, 'set', 'sety', 'setů')}`] : [])].join(', ');
const peerName = () => M?.online && room ? M.cfg.players.find((p) => p.side !== room.role).name : room?.N.peer && !room.N.peer.plain ? room.N.peer.name : 'Kamarád';
const remote = (i) => !!M?.online && S.players[i].side !== db.net?.role;
const away = (i) => isBot(i) || remote(i);
const myLast = () => (M.online ? M.log.findLast((e) => e.t === 'd')?.s === db.net?.role : !!M.log.length);

function openNet(N, keep) { closeNet(); if (keep) db.net = N; room = new Room(N, onNet, () => { if (db.net === N) save(true); }); slow = setTimeout(() => { if (room?.N === N && (screen === 'online' || screen === 'join')) render(); }, 12000); return room; }
function closeNet(bye = false) { clearTimeout(slow); room?.close(bye); room = null; }
/** Konec online zápasu na tomhle telefonu. */
function leaveNet() { if (!db.net && !room) return; closeNet(true); db.net = null; if (db.live?.online) db.live = null; save(true); }
/** Hledání cizího zápasu skončilo: vrátí se spojení, které tu bylo předtím. */
function backNet() { joinErr = ''; dropHash(); if (room?.N !== db.net) { closeNet(); if (db.net) openNet(db.net, true); } }
/** Vezme platný stav zápasu ze spojení do hry. */
function pull() {
  const v = room?.ses.view(); if (!v) return false; const N = room.N;
  M = { ...v, cfg: { ...v.cfg, players: v.cfg.players.map((p) => ({ ...p, id: p.side === N.role ? N.mine : null })) }, online: true, cam: M?.online && M.at === v.at ? M.cam : false }; return true;
}
function play(op) { if (!room?.act(op)) return false; if (op.t !== 'again') pull(); return true; }
function invite() {
  caller.unlock(); const s = setup(), G = GAMES[s.game], p = myself(); leaveNet();
  const N = openRoom('h', newCode(), card(p), { game: s.game, o: optionsOf(s.game), legs: G.legs ? s.legs : 1, sets: G.sets ? s.sets : 1 }); N.mine = p.id;
  openNet(N, true); save(true); awake(true); go('online');
}
function online() {
  const N = room.N, late = Date.now() - room.since > 11000;
  return `<header class="top"><button class="ib" data-a="back" aria-label="Zpět">${icon('back')}</button><h1>Pozvánka na ${esc(inviteTitle(N.offer))}</h1></header>
  <main class="scroll pad invite"><p class="big">Pošli kamarádovi odkaz. Zápas začne sám, jakmile se připojí.</p>
    <p class="code" role="img" aria-label="Kód zápasu ${[...N.code].join(' ')}"><span>${N.code.slice(0, 4)}</span><span>${N.code.slice(4)}</span></p>
    <p class="about">Místo odkazu mu můžeš nadiktovat kód. V Šipkomatu zvolí Online a Mám kód od kamaráda.</p>
    <p class="wait${!room.link && late ? ' off' : ''}" role="status">${room.link ? 'Čekám na kamaráda. Nech Šipkomat otevřený.' : late ? 'Nejde se připojit. Zkontroluj internet, zkouším to dál.' : 'Připojuji se'}</p>
    <button class="link" data-a="cancel-net">Zrušit pozvánku</button></main>
  <footer class="bar">${navigator.share ? `<button class="soft" data-a="copy">Zkopírovat</button><button class="go" data-a="share">Poslat odkaz</button>` : `<button class="go" data-a="copy">Zkopírovat odkaz</button>`}</footer>`;
}
function join() {
  const N = room?.N, top = `<header class="top"><button class="ib" data-a="join-back" aria-label="Zpět">${icon('back')}</button><h1>Online zápas</h1></header>`;
  if (!N) return `${top}<main class="scroll pad"><p class="big">Opiš kód, který vidí kamarád na svém telefonu.</p><label class="field">Kód zápasu<input id="code" class="codein" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-describedby="cerr"></label><p class="err" id="cerr" role="alert">${esc(joinErr)}</p></main><footer class="bar"><button class="go" data-a="find">Najít zápas</button></footer>`;
  const o = N.offer, late = Date.now() - room.since > 11000;
  if (joinErr || !o) return `${top}<main class="scroll pad"><p class="big" role="status">${esc(joinErr || (!room.link ? (late ? 'Nejde se připojit. Zkontroluj internet, zkouším to dál.' : 'Připojuji se') : `Hledám zápas ${showCode(N.code)}.${late ? ' Zatím se nikdo neozval. Kamarád musí mít Šipkomat otevřený.' : ''}`))}</p><button class="link" data-a="other-code">Zadat jiný kód</button></main>`;
  if (N.joined) return `${top}<main class="scroll pad"><p class="big" role="status">Připojuji tě do zápasu. ${late && !room.ses.alive ? 'Kamarád teď není ve spojení, čekám na něj.' : ''}</p></main>`;
  return `${top}<main class="scroll pad"><p class="invited"><span>${esc(peerName())} tě zve na</span><b>${esc(inviteTitle(o))}</b><span>${esc(rules(o))}</span></p>${nickField()}
    <div class="opt"><span class="lab">Kdo počítá tvoje šipky</span>${seg('cam', [['1', 'Kamera telefonu'], ['0', 'Zadám ručně']], setup().cam ? '1' : '0', 'wide')}</div></main>
    <footer class="bar"><button class="go" data-a="join-go">Přidat se a hrát</button></footer>`;
}
function lookFor(code) {
  if (db.net?.code === code) return db.net.m ? resume() : go(db.net.role === 'h' ? 'online' : 'join');
  joinErr = ''; openNet(openRoom('g', code, null), false); go('join');
}
function onNet(k) {
  if (k === 'start') return netStart();
  if (k === 'change') return netChange();
  if (k === 'bye') return netBye();
  if (k === 'busy') { if (room.N.m) { closeNet(); db.net = null; db.live = null; save(true); toast('V zápase už hraje někdo jiný.', 5000); if (screen === 'match') go('home'); return; } joinErr = 'V tomhle zápase už hraje někdo jiný. Řekni kamarádovi o novou pozvánku.'; closeNet(); room = null; if (db.net?.joined && !db.net.m) { db.net = null; save(true); } }
  if (screen === 'online' || (screen === 'join' && !document.activeElement?.matches?.('input'))) render(); else netChip();
}
function netStart() {
  const run = () => { pull(); M.cam = cam.live && !!setup().cam; snaps = new Map(); seen.clear(); enter(true); };
  sheet = null; navigator.vibrate?.(120); clearTimeout(auto);
  if (M?.online && (screen === 'match' || screen === 'result')) return run(); // odveta: kamera jede dál
  if (cam.live && cam.cal && setup().cam) { cam.rebase().then(run); return; }
  pull(); S = replay(M); S.game = M.cfg.game; db.live = M; save(true); toast(`${peerName()} je ve spojení, jde se hrát`, 3500);
  if (setup().cam) camOpen(run); else run();
}
function netChange() {
  const was = M?.online ? M.log : []; if (!pull()) return; const log = M.log, key = (e) => (e ? `${e.i} ${e.d?.n} ${e.d?.m}` : ''), kept = was.every((e, i) => key(e) === key(log[i]));
  if (kept && was.length === log.length) return;
  if (screen !== 'match' && screen !== 'result') { S = replay(M); S.game = M.cfg.game; db.live = S.over ? null : M; save(); if (screen === 'home') render(); return; }
  update(false);
  if (kept) for (let k = was.length + 1; k <= log.length; k++) { const T = replay({ ...M, log: log.slice(0, k) }); T.game = M.cfg.game; T.me = S.me; caller.say(script(T, T.says, db.voice, canName())); }
  else { caller.say([log.length < was.length ? 'undo' : 'fixed'], { cut: true }); toast(log.length < was.length ? 'Soupeř vrátil šipku' : 'Soupeř opravil šipku'); }
  if (screen === 'result' && !S.over) return go('match');
  if (!sheet) render();
}
function netBye() {
  const over = S?.over; closeNet(); db.net = null; db.live = null; save(true); clearTimeout(auto);
  if (screen === 'match' && over) return go('result');
  if (screen === 'result') return render();
  if (screen === 'match' || screen === 'camera') { cam.stop(); caller.stop(); go('home'); } else render();
  toast('Soupeř zápas ukončil', 5000);
}
function netChip() { const c = $('.netchip'); if (!c || !room) return; const t = room.trouble(peerName()); if (c.textContent === t) return; c.textContent = t; c.hidden = !t; fit(root); }

/* ---------- kamera ---------- */
let cal = null, calKey = 0, hand = null, nextAfterCam = null, camErr = null, misses = 0, still = 0, zoom = null;
const cam = new Camera(onCam);

function camera() {
  const q = cal ? quality(cal) : { ok: false, t: camErr || (misses > 5 ? 'Terč pořád nevidím. Musí být v obraze celý, i s čísly.' : 'Hledám terč. Namiř na něj zadní kameru.') };
  if (camErr) return `<header class="top flat"><button class="ib" data-a="cam-back" aria-label="Zpět">${icon('back')}</button><h1>Kamera</h1></header><main class="scroll pad"><p class="big">${esc(camErr)}</p><button class="go" data-a="cam-retry">Zkusit znovu</button><button class="soft wide" data-a="cam-skip">Hrát bez kamery</button></main>`;
  return `<div class="stage"><div class="view"></div><svg class="over" aria-hidden="true"></svg></div>
  <header class="top glass"><button class="ib" data-a="cam-back" aria-label="Zpět">${icon('back')}</button><h1>${hand ? 'Posun bodů' : 'Zaměření terče'}</h1></header>
  <section class="aim"><p class="state ${cal ? (q.ok ? 'good' : 'warn') : ''}" role="status">${esc(hand ? 'Přetáhni čtyři body na vnější okraj doublů u čísel 20, 6, 3 a 11.' : q.t)}</p>
    ${hand ? `<div class="row"><button class="soft" data-a="hand-off">Zrušit</button><button class="go" data-a="hand-ok">Použít body</button></div>`
    : `<div class="row tools"><button class="soft" data-a="turn" data-v="-1" ${cal ? '' : 'disabled'}>${icon('left')}Otočit vlevo</button><button class="soft" data-a="turn" data-v="1" ${cal ? '' : 'disabled'}>${icon('right')}Otočit vpravo</button><button class="soft" data-a="hand-on">Zadat body</button></div>
    <button class="go" data-a="cam-ok" ${cal ? '' : 'disabled'}>${cal ? 'Mřížka sedí, terč je prázdný' : 'Čekám na terč'}</button>`}
    ${cal || hand ? '' : `<button class="link" data-a="cam-skip">Hrát bez kamery</button>`}</section>`;
}
after.camera = () => { const v = $('.view'); if (v) { v.append(cam.video); cam.video.play?.().catch(() => {}); drawGrid(); } };

function quality(c) {
  const v = fullView(c.H, c.rad, BOARDS[db.board].mm, c.W, c.Hh), px = v.pxmm * v.mm * 2; let clip = false;
  for (let a = 0; a < 6.28; a += 0.3) { const [x, y] = apply(c.H, Math.cos(a) * 1.1, Math.sin(a) * 1.1); if (x < 0 || y < 0 || x > c.W || y > c.Hh) clip = true; }
  if (c.light !== undefined && c.light < 34) return { ok: false, t: 'Je málo světla. Rozsviť lampu nad terčem.' };
  if (px < 420) return { ok: false, t: 'Terč je v obraze malý. Dej telefon blíž.' };
  if (clip) return { ok: false, t: 'Terč je uříznutý. Posuň telefon, ať kolem něj zbude místo.' };
  if (v.tilt < 24) return { ok: false, t: `Telefon je moc zepředu (${Math.round(v.tilt)}°) a šipka by zakryla svůj hrot. Posuň ho víc na stranu, nejlíp mezi 25° a 45°.` }; // měřeno na simulaci: mimo 25–45° roste počet omylů
  if (v.tilt > 47) return { ok: false, t: `Telefon je moc z boku (${Math.round(v.tilt)}°). Posuň ho víc před terč, nejlíp mezi 25° a 45°.` };
  return { ok: true, t: `Terč mám, úhel ${Math.round(v.tilt)}° je dobrý. Zkontroluj, že 20 sedí nahoře.` };
}
/** Převod souřadnic videa na plochu náhledu. Nalezený terč se přiblíží, ať jde mřížka zkontrolovat. */
function viewMap() {
  const b = $('.view').getBoundingClientRect(), [W, H] = cam.size, c = hand ? null : still > 1 && cal; let k = Math.min(b.width / W, b.height / H), cx = W / 2, cy = H / 2;
  if (hand && zoom) ({ k, cx, cy } = zoom);
  else if (c) { let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let a = 0; a < 6.3; a += 0.3) { const [x, y] = apply(c.H, Math.cos(a) * 1.22, Math.sin(a) * 1.22); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } k = Math.max(k, Math.min(b.width / (x1 - x0), (b.height - 60) / (y1 - y0), 4 * k)); cx = (x0 + x1) / 2; cy = (y0 + y1) / 2 - 24 / k; }
  zoom = { k, cx, cy }; const v = cam.video.style, ox = b.width / 2 - cx * k, oy = b.height / 2 - cy * k; v.width = W * k + 'px'; v.height = H * k + 'px'; v.left = ox + 'px'; v.top = oy + 'px';
  return { k, ox, oy, w: b.width, h: b.height };
}
function drawGrid() {
  const g = $('.over'); if (!g || !cam.size[0]) return; const m = viewMap(); g.setAttribute('viewBox', `0 0 ${m.w} ${m.h}`);
  const H = hand ? hand.H : cal?.H, rad = cal?.rad || BOARDS[db.board]; let s = '';
  if (H) {
    const at = (x, y) => { const [u, v] = apply(H, x, y); return [u * m.k + m.ox, v * m.k + m.oy]; }, path = (l) => 'M' + l.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L');
    const ring = (r) => { const l = []; for (let a = 0; a <= 360; a += 4) l.push(at(Math.sin(a / 57.2958) * r, Math.cos(a / 57.2958) * r)); return path(l); };
    s += `<path class="g20" d="${path([[-9, rad.bo], [-9, 1], [0, 1], [9, 1], [9, rad.bo]].map(([a, r]) => at(Math.sin(a / 57.2958) * r, Math.cos(a / 57.2958) * r)))}Z"/>`;
    for (const r of [rad.bi, rad.bo, rad.ti, rad.to, rad.di, 1]) s += `<path d="${ring(r)}"/>`;
    for (let i = 0; i < 20; i++) { const a = (i * 18 + 9) / 57.2958; s += `<path d="${path([at(Math.sin(a) * rad.bo, Math.cos(a) * rad.bo), at(Math.sin(a), Math.cos(a))])}"/>`; }
    const [tx, ty] = at(0, 1.13); s += `<text x="${tx}" y="${ty + 6}">20</text>`;
  }
  if (hand) hand.p.forEach(([x, y], i) => { s += `<g class="pt" data-p="${i}" transform="translate(${x * m.k + m.ox} ${y * m.k + m.oy})"><circle r="26" class="hit"/><circle r="13"/><path d="M-6 0H6M0-6V6"/><text y="-20">${[20, 6, 3, 11][i]}</text></g>`; });
  g.innerHTML = s;
}
async function camOpen(then) {
  nextAfterCam = then; camErr = null; cal = null; hand = null; misses = 0; go('camera');
  try { await cam.start(); } catch (e) {
    camErr = e.name === 'NotAllowedError' ? 'Kamera je zakázaná. Povol ji pro tuhle stránku v nastavení prohlížeče a zkus to znovu.' : e.name === 'NotFoundError' ? 'Tohle zařízení nemá kameru.' : e.name === 'NoCamera' ? e.message : 'Kameru teď používá jiná aplikace. Zavři ji a zkus to znovu.'; if (screen === 'camera') render(); return;
  }
  awake(true); if (screen !== 'camera') return; render(); await cam.lock(false); search();
}
async function search() {
  const key = ++calKey;
  while (calKey === key && screen === 'camera') {
    if (!hand && !(cal?.fixed) && cam.live) {
      const c = await cam.find(); if (calKey !== key || screen !== 'camera') return;
      if (hand || cal?.fixed) continue;
      const was = cal ? quality(cal).t : misses > 5, had = !!cal;
      if (c.confidence > 0.5) { misses = 0; still = cal && moved(cal, c) < 0.02 ? still + 1 : 0; if (cal?.turn) { c.H = rotateH(c.H, cal.turn); c.turn = cal.turn; } cal = c; } else if (++misses > 2) cal = null;
      if (had !== !!cal || (cal ? quality(cal).t : misses > 5) !== was) render(); else drawGrid();
    }
    await new Promise((r) => setTimeout(r, still > 3 ? 900 : 350));
  }
}
const moved = (a, b) => { let m = 0; for (const [x, y] of [[0, 0.9], [0.9, 0], [0, -0.9], [-0.9, 0]]) { const p = apply(a.H, x, y), q = apply(b.H, x, y); m = Math.max(m, Math.hypot(p[0] - q[0], p[1] - q[1]) / a.W); } return m; };
const QUAD = [[0, 1], [1, 0], [0, -1], [-1, 0]];
function handOn() {
  const [W, H] = cam.size, r = Math.min(W, H) * 0.36, p = cal ? QUAD.map(([x, y]) => apply(cal.H, x, y)) : QUAD.map(([x, y]) => [W / 2 + x * r, H / 2 - y * r]);
  hand = { p, H: null }; hand.H = fromPoints(QUAD, p); render();
}
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest?.('.pt'); if (!g || !hand) return; e.preventDefault(); const i = +g.dataset.p, m = viewMap(), b = $('.view').getBoundingClientRect(), [px, py] = hand.p[i], sx = e.clientX, sy = e.clientY;
  const mv = (q) => { hand.p[i] = [px + (q.clientX - sx) / m.k, py + (q.clientY - sy) / m.k]; hand.H = fromPoints(QUAD, hand.p); drawGrid(); void b; };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
async function handOk() {
  const [W, H] = cam.size, r = await cam.refine(hand.H, cal?.rad || BOARDS[db.board]); // dotáhne body na skutečné hrany
  cal = r?.confidence > 0.4 ? { ...r, W, Hh: H, fixed: true } : { H: hand.H, rad: { ...BOARDS[db.board] }, W, Hh: H, confidence: 0.5, fixed: true }; hand = null; render();
}
async function camOk() {
  calKey++; const c = cal; toast('Zapamatuju si prázdný terč…', 4000);
  await cam.arm(c, BOARDS[db.board].mm); aim(c); note = null; caller.say(['ready']); const f = nextAfterCam; nextAfterCam = null;
  if (!db.taught && f && !f.learn) return learnOpen(f); f?.(); // napoprvé nejdřív učení, jde přeskočit
}

/* ---------- učení před hrou ---------- */
// Tři kola po třech šipkách. Aplikace řekne, co vidí, hráč čísla potvrdí nebo opraví, a ona si z toho
// spočítá délku a sklon jeho šipek. Špatně přečtené hody se uloží i se záběrem.
const ROUNDS = 3, learned = () => Object.values(db.learn).flat().length, human = () => roster().filter((p) => p.bot == null);
let T = null;
function learnOpen(then) { caller.unlock(); const h = setup().net ? [myself()] : human(); T = { then, who: h[0]?.id ?? null, list: [], round: 1, good: 0, all: 0, out: false }; teach(T.who); awake(true); go('learn'); }
const teach = (id) => cam.teach(dartFor(db.learn, id));
function learn() {
  const n = T.list.length, h = setup().net ? [] : human(), done = T.round > ROUNDS;
  const big = done ? (T.good === T.all ? 'Hotovo, všechna čísla jsem přečetl správně.' : `Hotovo. Napoprvé jsem správně přečetl ${T.good} z ${T.all}.`) : T.out ? 'Vyndej šipky z terče.' : n ? (n < 3 ? 'Házej dál, nebo zkontroluj čísla.' : 'Zkontroluj čísla.') : T.round === 1 ? 'Hoď tři šipky, každou do jiného čísla.' : `Hoď další tři. Kolo ${T.round} ze ${ROUNDS}.`;
  return `<header class="top"><button class="ib" data-a="learn-end" aria-label="Zpět">${icon('back')}</button><h1>Učení na tvých šipkách</h1></header>
  <main class="scroll pad learn"><p class="big" role="status">${big}</p>
    ${done ? `<p class="about">Šipky už znám. Učím se dál i při hře, pokaždé když opravíš nebo potvrdíš číslo.${T.good < T.all ? ' Když to při hře nesedí, pošli záběry z Nastavení. Podle nich se dá rozpoznávání doladit na tvůj terč.' : ''}</p>`
    : `${h.length > 1 && !n && !T.out ? `<div class="chips">${h.map((p) => `<button data-a="learn-who" data-v="${p.id}" aria-pressed="${p.id === T.who}" ${fill(p)}>${esc(p.name)}</button>`).join('')}</div>` : ''}
    ${n ? `<ul class="seen">${T.list.map((e, k) => `<li>${e.img ? `<img src="${e.img}" alt="Záběr ${k + 1}. šipky">` : '<span class="noimg">Bez záběru</span>'}<button class="read" data-a="learn-fix" data-v="${k}" aria-label="${k + 1}. šipka ${say2(label(e.d))}, opravit"><b>${say2(label(e.d))}</b><i>Opravit</i></button>${e.alt && !e.ok ? `<button class="or" data-a="learn-alt" data-v="${k}">Spíš ${say2(label(e.alt))}</button>` : ''}</li>`).join('')}</ul>` : `<p class="about">${T.round === 1 ? 'Aplikace řekne, co vidí, a ty jen zkontroluješ čísla. Zabere to dvě minuty.' : 'Zkus i jiná místa terče a těsné zásahy u drátku.'}</p>`}
    ${n < 3 && !T.out ? (T.missed ? `<button class="soft wide ask1" data-a="learn-lost">Tuhle šipku jsem nepřečetl. Zadej, co padlo</button>` : `<button class="link" data-a="learn-lost">Hodil jsem šipku a nic se nestalo</button>`) : ''}`}
    <p class="camchip${cam.live ? '' : ' off'}">${icon('cam')}<span>${learnChip()}</span></p></main>
  <footer class="bar">${done ? `<button class="soft" data-a="learn-more">Ještě kolo</button><button class="go" data-a="learn-end">${T.then ? 'Začít hrát' : 'Hotovo'}</button>` : `<button class="soft" data-a="learn-end">${T.round > 1 ? 'Stačí' : 'Přeskočit'}</button><button class="go" data-a="learn-ok" ${n && !T.out ? '' : 'disabled'}>Čísla sedí</button>`}</footer>`;
}
const learnChip = () => (!cam.live ? 'Kamera je vypnutá' : cam.state === 'moved' ? 'Telefon se pohnul' : cam.state === 'hand' ? 'Něco je před terčem' : 'Kamera sleduje terč');
/** Uloží hod k učení. d = co opravdu padlo, sure = hráč to potvrdil. */
function lesson(e, d, who, sure) {
  if (!e || !who) return; const same = (a) => a.n === d.n && a.m === d.m, c = e.cands?.find((x) => x.s && same(x.d)); if (e.kept) { forget(db.learn, e.kept); e.kept = null; }
  if (c && (sure || e.p > 0.93)) remember(db.learn, who, (e.kept = c.s)); save();
  if (e.base && screen !== 'home') { const s = [+e.base[0].toFixed(4), +e.base[1].toFixed(4), d.n, d.m, sure ? 1 : 0]; if (e.spot) e.spot.splice(0, 5, ...s); else { e.spot = s; db.aim ||= { at: null, list: [] }; db.aim.list.push(s); if (db.aim.list.length > 120) db.aim.list.shift(); } }
  shoot(e, d, sure);
}
/** Posun čtení platí, jen dokud telefon stojí zhruba na stejném místě. */
function aim(c) {
  const at = [[0, 1], [1, 0], [0, -1], [-1, 0]].flatMap(([x, y]) => apply(c.H, x, y).map((v) => +(v / c.W).toFixed(3)));
  if (!db.aim?.at || db.aim.board !== db.board || db.aim.at.some((v, i) => Math.abs(v - at[i]) > 0.05)) db.aim = { at, board: db.board, list: [] }; tune();
}
const tune = () => { if (cam.cal && db.aim) cam.nudge(fitShift(db.aim.list, cam.cal.rad || BOARDS[db.board])); };
/** Uloží záběr hodu. d = co je zapsané, sure = hráč to sám potvrdil nebo opravil. */
function shoot(e, d, sure) {
  parcel = null; e.id ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 5); const r = e.roi;
  shots.keep({ id: e.id, prev: e.prev, snap: e.snap, view: r && { H: r.H, rad: cam.cal?.rad, mm: cam.mm, w: r.ow, h: r.oh, cx: r.cx, cy: r.cy, f: r.f }, guess: e.hit ? label(e.hit) : e.how === 'fall' ? '0' : null, truth: sure ? label(d) : null, final: label(d), how: e.how, undone: e.undone, board: db.board, game: screen === 'learn' ? 'uceni' : M?.at, p: e.p, tip: e.tip, end: e.end, at3: e.board, alt: e.alt?.slice(0, 3).map((a) => [label(a.d), +a.p.toFixed(2)]), why: e.why, fall: e.fall, tilt: cam.tilt && +cam.tilt.toFixed(1) });
}
let parcel = null; // soubor se záběry připravený k odeslání
function learnDart(e) {
  if (!T || T.round > ROUNDS) return; if (T.list.length >= 3 || T.out) { toast('Nejdřív potvrď čísla a vyndej šipky.'); return; }
  let img = null; try { img = closeup(e); } catch { /* jen náhled */ }
  T.list.push({ e, d: e.hit, alt: e.p < 0.93 ? e.alt[1]?.d : null, img }); caller.say([e.p < 0.93 && !e.hit.n ? 'confirm' : dartKey(e.hit)], { cut: true }); navigator.vibrate?.(18); if (!sheet) render();
}
function learnOk() {
  for (const x of T.list) { T.all++; if (x.e.hit && x.e.hit.n === x.d.n && x.e.hit.m === x.d.m) T.good++; lesson(x.e, x.d, T.who, true); }
  teach(T.who); tune(); T.list = []; T.missed = false; T.round++; db.taught = true; save(); T.out = cam.live && cam.onBoard > 0 && T.round <= ROUNDS; render();
}
function learnEnd() { const f = T?.then; T = null; mult = 1; db.taught = true; save(); if (f) { cam.onBoard ? cam.rebase().then(f) : f(); } else { cam.stop(); awake(false); go('home'); } }
const learnSheet = (k) => () => `<h2>${k === null ? 'Kam šipka padla?' : `${k + 1}. šipka: co opravdu padlo?`}</h2>${keypad()}<details class="tap"><summary>Ukázat na terči</summary>${boardSVG({ cls: 'pick' })}</details>`;

/** Události z kamery během hry. */
function onCam(e) {
  if (e.type === 'lost' && screen === 'match') { toast('Kamera se vypnula. Zadávej ručně, nebo ji zapni v nabídce.', 6000); render(); return; }
  if (screen === 'learn' && T) {
    if (e.type === 'dart') learnDart(e); else if (e.type === 'empty') { T.out = false; if (!sheet) render(); }
    else if (e.type === 'lost') render(); else if (e.type === 'unread') { caller.say(['confirm'], { cut: true }); T.missed = true; if (!sheet) render(); } else if (e.type === 'nosee') toast('Nevidím terč. Zkontroluj telefon.', 6000);
    const c = $('.camchip'); if (c) { c.lastElementChild.textContent = learnChip(); c.classList.toggle('off', !cam.live || cam.state === 'moved'); } return;
  }
  if (screen !== 'match' || !S) return;
  if (e.type === 'state') { camChip(); return; }
  if (e.type === 'nosee') { toast('Nevidím terč. Zkontroluj telefon.', 6000); if (Date.now() - (cam.told || 0) > 25000) { cam.told = Date.now(); caller.say(['lost']); } camChip(); return; }
  if (e.type === 'recovered') { toast('Telefon se pohnul, terč jsem našel znovu.'); return; }
  if (e.type === 'dart') {
    if (!S.over && !S.legWin && remote(S.cur)) { if (Date.now() - early > 8000) { early = Date.now(); toast('Ještě hází soupeř, tahle šipka se nepočítá.', 5000); caller.say(['wait'], { cut: true }); } return; }
    if (S.waiting) return instead(e); if (away(S.cur)) return;
    pulled = false; throwDart(e.hit, { x: +e.board[0].toFixed(4), y: +e.board[1].toFixed(4), auto: 1, p: +e.p.toFixed(2), alt: e.p < 0.88 ? e.alt.slice(1, 3).filter((a, k) => (!k || a.p > 0.08) && !(M.cfg.o.bull === 'fat' && a.d.n === 25 && e.hit.n === 25)).map((a) => label(a.d)) : [] });
    watch(e);
    try { snaps.set(M.log.length - 1, closeup(e)); if (snaps.size > 12) snaps.delete(snaps.keys().next().value); } catch { /* jen náhled */ }
  }
  if (e.type === 'fall' && !S.over && !S.waiting && !away(S.cur)) { pulled = false; throwDart(dart(0, 0), { auto: 1, how: 'fall' }); watch(Object.assign(e, { how: 'fall' })); return; } // odrazila se nebo spadla: hod mimo
  if (e.type === 'unread' && !S.over && !S.waiting && !away(S.cur)) { unread.push({ ...(cam.lost || {}) }); gone = false; caller.say(['confirm'], { cut: true }); if (!sheet) render(); return; }
  if (e.type === 'empty' && S.over && unsure()) { pulled = true; return; }
  if (e.type === 'empty' && !away(S.cur) && (S.turn.darts.length || unread.length || S.legWin)) { fillTurn(e); return nextPlayer(); }
  if ((e.type === 'visit' || e.type === 'dropped') && !S.over && !away(S.cur)) { // u terče někdo byl a nic v něm není
    if (S.waiting) return nextPlayer(); if (!S.turn.darts.length && Date.now() - turnAt < 8000) return; gone = true; if (!sheet) render();
  }
}
/** Zapsaný hod si pamatuje svůj záběr, dokud jde ještě opravit. */
function watch(e, i = M.log.length - 1) { seen.set(i, Object.assign(e, { who: S.turns.concat(S.turn).findLast((t) => t.darts.some((x) => x.log === i))?.player })); if (seen.size > 9) { const k = seen.keys().next().value; keepShot(k); seen.delete(k); } }
/** Čtvrtá šipka v kole nemůže být: domnělý pád byl omyl a místo něj platí tahle. */
function instead(e) {
  const f = S.turn.darts.length === 3 && !S.turn.bust && !S.legWin && !remote(S.cur) && S.turn.darts.findLast((x) => x.how === 'fall'); if (!f) return;
  seen.delete(f.log); edit(f.log, e.hit); watch(e, f.log); update(false); caller.say(['fixed', dartKey(e.hit)], { cut: true }); render();
}
/** Šipky jsou venku a zapsané nejsou všechny tři. Zbytek kola se doplní jako mimo: buď ho kamera neviděla (fill), nebo viděla, ale nepřečetla (lost). */
function fillTurn(e) {
  const from = M.log.length; for (let ok = true; ok && !S.waiting && !S.over;) {
    const l = unread.shift(), x = l ? { how: 'lost', hand: 1 } : { how: 'fill', auto: 1 }; if (M.online) ok = play({ t: 'd', d: { n: 0, m: 0 }, x }); else addDart(M, dart(0, 0), x);
    if (ok) { S = replay(M); watch(l ? { ...l, how: 'lost' } : { prev: seen.get(turnFrom())?.prev || e.prev, snap: e.prev, roi: e.roi, how: 'fill' }); }
  }
  if (M.log.length > from) update();
}
const turnFrom = () => S.turn.darts[0]?.log;
/** Nejstarší nejistá šipka z tohoto a předchozího kola, na kterou se má aplikace zeptat. */
let pulled = false, early = 0, unread = [], gone = false, turnAt = 0; // unread = šipky, které kamera viděla, ale nepřečetla; gone = u terče někdo byl a nic v něm není
function unsure() {
  for (const T of [S.turns.filter((t) => t !== S.turn).at(-1), S.turn]) if (T && !remote(T.player)) { const k = T.darts.findIndex(isOpen); if (k >= 0) return { e: T.darts[k], k, T }; }
  return null;
}
const say2 = (l) => (l === '0' ? 'Mimo' : l === 'BULL' ? 'Bull' : l), worth = (l) => { const d = parseLabel(l); return d.m > 1 && d.n !== 25 ? value(d) : ''; };
function ask() {
  const q = unsure(); if (!q && unread.length && !S.waiting && !S.over && !away(S.cur)) return strange(); if (!q) return (gone || (M.online && pulled)) && !S.waiting && !S.over && !away(S.cur) ? missing() : filled(); const { e, k, T } = q, now = label(e.d), whose = T !== S.turn && S.players.length > 1 ? `${esc(S.players[T.player].name)}, ` : '';
  if (e.how === 'lost') return `<section class="ask lost" aria-label="Nepřečtená šipka"><p>${whose}${k + 1}. šipku jsem nepřečetl. Co padlo?</p>
    <button class="pick2 word" data-a="pick" data-v="0" data-i="${e.log}"><b>Mimo</b></button><button class="pick2 word" data-a="edit" data-v="${e.log}" data-k="${k}"><b>Zadat</b></button></section>`;
  return `<section class="ask" aria-label="Nejistá šipka"><p>${whose}${k + 1}. šipka: co padlo?</p><button class="link" data-a="edit" data-v="${e.log}" data-k="${k}">Něco jiného</button>
    ${[now, e.alt[0]].map((l) => `<button class="pick2" data-a="pick" data-v="${l}" data-i="${e.log}"><b>${say2(l)}</b>${worth(l) ? `<i>${worth(l)}</i>` : ''}</button>`).join('')}</section>`;
}
const strange = () => `<section class="ask" aria-label="Nepřečtená šipka"><p>Tuhle šipku jsem nepřečetl. Co padlo?</p><button class="link" data-a="nodart">Nic, šipka to nebyla</button>
    <button class="pick2 word" data-a="unread-miss"><b>Mimo</b></button><button class="pick2 word" data-a="pad"><b>Zadat</b></button></section>`;
/** Doplněné „mimo“ z minulého kola jde jedním klepnutím opravit, dokud nepadne další šipka. */
function filled() {
  const T = S.turns.filter((t) => t !== S.turn).at(-1); if (!T || remote(T.player) || S.turn.darts.length || S.waiting) return ''; const l = T.darts.map((e, k) => [e, k]).filter(([e]) => e.how === 'fill'); if (!l.length) return '';
  return `<section class="ask filled" aria-label="Doplněné šipky"><p>${S.players.length > 1 ? `${esc(S.players[T.player].name)}: ` : ''}${l.length > 1 ? `${['dvě', 'tři'][l.length - 2]} šipky` : `${l[0][1] + 1}. šipka`} mimo, neviděl jsem ${l.length > 1 ? 'je' : 'ji'}.</p><div>${l.map(([e, k]) => `<button class="soft" data-a="edit" data-v="${e.log}" data-k="${k}">Opravit${l.length > 1 ? ` ${k + 1}.` : ''}</button>`).join('')}</div></section>`;
}
/** U terče někdo byl nebo jsou šipky venku, ale zapsané nejsou všechny tři. */
function missing() {
  const n = 3 - S.turn.darts.length;
  return `<section class="ask" aria-label="Chybějící šipky"><p>${n === 1 ? 'Kam padla třetí šipka?' : n === 2 ? 'Kam padly další dvě šipky?' : 'Zatím není zapsaná žádná šipka.'}</p><button class="link" data-a="still">Ještě házím</button>
    <button class="pick2 word" data-a="missed"><b>${n === 1 ? 'Mimo' : n === 2 ? 'Obě mimo' : 'Vše mimo'}</b></button><button class="pick2 word" data-a="fill"><b>Zadat</b></button></section>`;
}
const theirState = () => (S.waiting ? (complete(S) ? 'Soupeř vyndavá šipky' : 'Soupeř potvrzuje skóre') : 'Počkej, hází soupeř');
/** Klepnutí na jedno ze dvou čísel: první potvrdí, co už je zapsané, druhé šipku opraví. */
function pick(l, i) {
  const d = parseLabel(l), was = M.log[i]; if (!was || was.t !== 'd') return; const same = was.d.n === d.n && was.d.m === d.m;
  change(i, d); update(false); if (!same) caller.say(['fixed', dartKey(d)], { cut: true }); navigator.vibrate?.(18);
  settled();
}
/** Šipky mohly být venku dřív, než přišla odpověď na závěrečnou šipku; hra pak hned pokračuje. */
function settled() { if (pulled && !(S.over && unsure())) { pulled = false; if (!S.over) return nextPlayer(); } render(); }
/** Hráč vrátil šipku, kterou zapsala kamera: buď tam žádná nebyla, nebo je špatně. */
function ghost() { const i = M.log.findLastIndex((e) => e.t === 'd'), e = seen.get(i); if (e && M.log[i].auto && !remote(e.who)) shoot(Object.assign(e, { undone: true }), M.log[i].d, false); seen.delete(i); }
const readNow = () => reading(M.log, M.online ? db.net?.role : undefined), percent = (r) => `${Math.round((100 * r.ok) / r.n)} %`;
const seen = new Map(); // události kamery k šipkám, které jdou ještě opravit
const change = (i, d) => { taughtBy(i, d, true); return edit(i, d); };
/** Potvrzená nebo opravená šipka naučí aplikaci něco nového. */
function taughtBy(i, d, sure) { const e = seen.get(i); if (e && S.players[e.who] && !remote(e.who)) { lesson(e, d, S.players[e.who].id, sure); e.done = true; } }
const keepShot = (i) => { const e = seen.get(i); if (e && !e.done && M.log[i]?.t === 'd') taughtBy(i, M.log[i].d, false); };
/** Uloží záběry všech šipek, které na opravu ještě čekaly. */
const keepShots = () => { for (const i of seen.keys()) keepShot(i); };
const edit = (i, d) => (M.online ? play({ t: 'e', r: M.log[i].i, d: { n: d.n, m: d.m } }) : editDart(M, i, d));
const camOn = () => cam.live && cam.state !== 'off';
function camText() {
  if (!M?.cam) return ''; if (!cam.live) return 'Kamera je vypnutá';
  if (cam.state === 'moved') return 'Telefon se pohnul'; if (!S.over && !S.legWin && remote(S.cur)) return 'Kamera začne počítat, až budeš na řadě'; if (S.waiting && !S.over) return M.online && !complete(S) ? 'Nejdřív potvrď skóre' : 'Vyndej šipky'; if (cam.state === 'hand') return 'Někdo je před terčem'; return 'Kamera sleduje terč';
}
function camChip() { const c = $('.camchip'); if (c) { c.lastElementChild.textContent = camText(); c.classList.toggle('off', !cam.live || cam.state === 'moved'); } }

/* ---------- hra ---------- */
const isBot = (i) => S.players[i].bot != null;
function start() {
  caller.unlock(); leaveNet(); const s = setup(), G = GAMES[s.game];
  const cfg = { game: s.game, o: optionsOf(s.game), players: roster().map((p) => ({ id: p.id, name: p.name, color: p.color, plain: p.plain, ...(p.bot != null ? { bot: p.bot } : {}) })), legs: G.legs ? s.legs : 1, sets: G.sets ? s.sets : 1, seed: 1 + (Date.now() % 1e6) };
  const run = () => { M = newMatch(cfg); M.cam = cam.live && !!setup().cam; snaps = new Map(); seen.clear(); enter(true); };
  if (s.cam && !(cam.live && cam.cal)) camOpen(run); else if (s.cam) { cam.rebase().then(run); } else run();
}
function resume() { caller.unlock(); M = db.live; if (M.online && room?.N !== db.net) openNet(db.net, true); if (M.online && !pull()) { db.live = null; save(); return render(); } const run = () => { M.cam = cam.live; enter(false); }; if (M.cam && !cam.live) camOpen(run); else run(); }
function enter(fresh) {
  pulled = gone = false; unread = []; turnAt = Date.now(); awake(true); update(false); if (fresh) speak([{ k: 'turn', p: S.cur }], ['start']); go('match');
}
const canName = () => !!caller.voice();
let doubt = false; // kamera si u šipky mimo není jistá: po „mimo“ si řekne o potvrzení
function speak(says, pre = [], cut = false) { caller.say([...pre, ...script(S, says, db.voice, canName()).flatMap((k) => (doubt && k === 'miss' ? ['miss', 'confirm'] : [k]))], { cut }); }
function update(talk = true) {
  S = replay(M); S.game = M.cfg.game; db.live = S.over ? null : M; save(); if (M.online) S.me = S.players.findIndex((p) => p.side === db.net?.role);
  if (M.cam && !remote(S.cur)) teach(S.players[S.cur].id);
  if (talk) speak(S.says); clearTimeout(bot); clearTimeout(auto);
  if (S.over) { record(M, S, readNow()); if (!unsure()) auto = setTimeout(() => { if (S?.over && screen === 'match') go('result'); }, 1900); return; }
  if (db.history.at(-1)?.at === M.at) unrecord(M);
  if (isBot(S.cur) && !S.legWin) bot = setTimeout(botStep, S.waiting ? 1500 : S.turn.darts.length ? 1150 : 1700);
  else if (S.waiting && !remote(S.cur) && (!camOn() || (!cam.onBoard && S.turn.darts.every((e) => e.how === 'fall')))) auto = setTimeout(nextPlayer, S.legWin ? 6000 : camOn() ? 4000 : 2400); // z terče není co vyndat
}
function botStep() {
  if (screen !== 'match' || S.over) { bot = setTimeout(botStep, 800); return; } if (S.waiting) return nextPlayer();
  const t = throwAt(S.target || dart(20, 3), S.players[S.cur].bot); addDart(M, t.d, { x: +t.x.toFixed(4), y: +t.y.toFixed(4) }); update(); render();
}
function throwDart(d, extra = {}) { if (S.waiting || S.over) return; const lost = !extra.auto && camOn() && !remote(S.cur) ? unread.shift() || cam.lost : null; gone = false; if (!extra.auto && M.cam && camOn()) extra = { ...extra, hand: 1 }; if (M.online) { if (!play({ t: 'd', d: { n: d.n, m: d.m }, x: extra })) return; } else addDart(M, d, extra); mult = 1; doubt = !!extra.alt?.length && !d.n; update(); doubt = false; if (lost?.snap) { watch({ ...lost, how: 'hand' }); taughtBy(M.log.length - 1, d, true); if (lost === cam.lost) cam.lost = null; } if (M.online && pulled && S.waiting && camOn()) { clearTimeout(auto); auto = setTimeout(nextPlayer, 1300); } render(); navigator.vibrate?.(18); }
function nextPlayer() { if (!S) return; unread = []; keepShots(); tune(); if (S.over) { clearTimeout(auto); return go('result'); } if (M.online) {
    if (!remote(S.cur) && !complete(S)) { if (!pulled) caller.say(['confirm']); pulled = true; clearTimeout(auto); return render(); } // skóre ještě není celé, soupeř počká
    if (!play({ t: 'n' })) return;
  } else next(M);
  pulled = gone = false; turnAt = Date.now(); update(); render();
}

const marks = (n) => `<svg class="mk" viewBox="0 0 24 24" aria-label="${n} ze 3">${n > 0 ? '<path d="M6 18L18 6"/>' : ''}${n > 1 ? '<path d="M6 6l12 12"/>' : ''}${n > 2 ? '<circle cx="12" cy="12" r="10"/>' : ''}</svg>`;
function cricket() {
  const nums = GAMES.cricket.nums;
  return `<table class="cricket"><thead><tr><th></th>${nums.map((n) => `<th class="${S.players.every((_, i) => S.L.p[i].m[n] === 3) ? 'dead' : ''}">${n === 25 ? 'B' : n}</th>`).join('')}<th>Body</th></tr></thead><tbody>${S.players.map((p, i) => `<tr class="${i === S.cur ? 'on' : ''}" ${fill(p)}><th>${esc(p.name)}</th>${nums.map((n) => `<td>${marks(S.L.p[i].m[n])}</td>`).join('')}<td class="pt">${S.view[i].main}</td></tr>`).join('')}</tbody></table>`;
}
const legsText = (p) => (M.cfg.sets > 1 ? `sety ${p.sets}, legy ${p.legs}` : M.cfg.legs > 1 ? `legy ${p.legs}` : '');
function titleOf() { const o = M.cfg.o; return M.cfg.game === 'x01' ? `${o.start}, ${{ any: 'volné zavření', double: 'zavření doublem', master: 'master zavření' }[o.out]}` : GAMES[M.cfg.game].name; }

function match() {
  const i = S.legWin && S.legWin.length === 1 ? S.legWin[0] : S.cur, p = S.players[i], T = S.turn, st = p.stat, x01 = M.cfg.game === 'x01', isC = M.cfg.game === 'cricket', manual = !M.cam, V = S.view[i];
  const slots = [0, 1, 2].map((k) => {
    const e = T.darts[k]; if (!e) return `<button class="slot empty${k === T.darts.length && !S.waiting ? ' now' : ''}" data-a="pad" ${S.waiting || remote(S.cur) ? 'disabled' : ''} aria-label="Zadat ${k + 1}. šipku"></button>`;
    return `<button class="slot${isOpen(e) && !remote(T.player) ? ' maybe' : ''}" ${remote(T.player) ? 'disabled' : ''} data-a="edit" data-v="${e.log}" data-k="${k}" aria-label="${k + 1}. šipka ${e.how === 'lost' ? 'nepřečtená' : say2(label(e.d))}, opravit">${e.how === 'lost' ? '<b>?</b>' : e.d.n ? `<b>${label(e.d)}</b>` : '<b class="word">Mimo</b>'}${e.alt?.length && !remote(T.player) ? `<i>nebo ${e.alt[0] === '0' ? 'mimo' : e.alt[0]}?</i>` : e.d.m > 1 && e.d.n && e.d.n !== 25 ? `<i>${value(e.d)}</i>` : ''}</button>`;
  }).join('');
  const g = M.cfg.game, sum = T.bust ? 0 : ['x01', 'countup', 'free', 'gotcha', 'finish'].includes(g) ? T.darts.reduce((s, e) => s + value(e.d), 0) : ['killer', 'clock'].includes(g) ? null : T.pts, others = S.players.map((q, k) => [q, k]).filter(([, k]) => k !== i);
  const line = S.over ? 'Konec zápasu' : S.legWin ? (remote(i) ? `Leg má ${p.name}` : 'Leg je tvůj') : T.bust ? 'Přehoz' : S.route ? S.route.map(label).join('  ') : g === 'killer' ? `${V.sub}${S.L.p[i].killer || !S.target ? '' : `  Tref ${label(S.target)}`}` : V.sub;
  const mine = M.online && !remote(i), title = !M.online || S.over || S.legWin ? p.name : mine ? 'Házíš ty' : `Hází ${p.name}`, lastSum = (k) => { const t = M.online && S.turns.findLast((x) => x.player === k); return t ? `poslední kolo ${t.sum}` : ''; };
  const head = S.route && !S.legWin ? '<span class="hint">Zavřeš</span>' : '';
  return `<div class="flood" ${fill(p)}>
    <header class="top"><button class="ib" data-a="menu" aria-label="Nabídka">${icon('more')}</button><span class="ttl">${esc(titleOf())}</span><span class="rnd">${plural(S.round, 'kolo', 'kolo', 'kolo').replace(/^(\d+) kolo$/, '$1. kolo')}</span></header>
    <section class="now ${isC ? 'withtable' : ''}">
      <div class="who"><h1>${esc(title)}</h1><span>${[legsText(p), st.darts ? (isC ? `značky na kolo ${num(mpr(st), 2)}` : x01 || ['countup', 'free'].includes(M.cfg.game) ? `průměr ${num(avg3(st))}` : '') : ''].filter(Boolean).join(', ')}</span></div>
      ${isC ? cricket() : `<div class="score" data-fit><span>${esc(V.main)}</span></div>`}
      <p class="line${T.bust ? ' bust' : ''}">${head}${esc(line)}</p>
      <div class="slots">${slots}<div class="sum" aria-label="Součet kola"><b>${sum ?? ''}</b></div></div>
    </section></div>
    <aside class="side">
      ${others.length && !isC ? `<ul class="others n${others.length}">${others.map(([q, k]) => `<li ${fill(q)} class="${S.L.p[k].lives === 0 || S.L.p[k].out ? 'dead' : ''}"><span class="nm">${esc(q.name)}<small>${esc([lastSum(k), legsText(q), S.view[k].sub].filter(Boolean).join(', '))}</small></span><b>${esc(S.view[k].main)}</b></li>`).join('')}</ul>` : ''}
      ${ask()}
      ${manual && !away(S.cur) && !S.waiting && !(M.online && pulled) ? keypad() : ''}
      ${M.cam ? `<p class="camchip${cam.live ? '' : ' off'}">${icon('cam')}<span>${camText()}</span></p>` : ''}
      ${M.online ? '<p class="netchip" role="status" hidden></p>' : ''}
      <nav class="acts"><button class="soft" data-a="undo" ${myLast() ? '' : 'disabled'}>${icon('undo')}Zpět</button>${manual || (!S.over && !S.legWin && remote(S.cur)) ? '' : `<button class="soft" data-a="pad" ${S.waiting || away(S.cur) ? 'disabled' : ''}>Zadat</button>`}<button class="go" data-a="next" ${!S.over && (remote(S.cur) ? !(S.legWin && complete(S)) : (isBot(S.cur) && !S.legWin) || (M.online && pulled && !complete(S))) ? 'disabled' : ''}>${S.over ? 'Výsledky' : remote(S.cur) && !(S.legWin && complete(S)) ? theirState() : S.legWin ? 'Další leg' : S.players.length > 1 ? 'Další hráč' : 'Další kolo'}</button></nav>
    </aside>`;
}
const keypad = () => `<div class="pad"><div class="keys">${Array.from({ length: 20 }, (_, k) => k + 1).map((n) => `<button data-a="key" data-v="${n}" aria-label="${mult === 3 ? 'triple ' : mult === 2 ? 'double ' : ''}${n}">${mult === 3 ? 'T' : mult === 2 ? 'D' : ''}${n}</button>`).join('')}<button data-a="key" data-v="25">${mult === 2 ? 'Bull' : '25'}</button></div>
  <div class="mods"><button data-a="mult" data-v="2" aria-pressed="${mult === 2}">Double</button><button data-a="mult" data-v="3" aria-pressed="${mult === 3}">Triple</button><button data-a="key" data-v="50">Bull</button><button data-a="key" data-v="0">Mimo</button></div></div>`;

function padSheet(index = null, k = null) {
  return () => {
    const e = index !== null && [...S.turn.darts, ...S.turns.flatMap((t) => t.darts)].find((x) => x.log === index), im = snaps.get(index);
    return `<h2>${index === null ? 'Kam šipka padla?' : `${k + 1}. šipka: co opravdu padlo?`}</h2>
      ${e?.alt?.length ? `<div class="chips alts">${[label(e.d), ...e.alt].map((l) => `<button data-a="fix" data-v="${l}" data-i="${index}">${l}</button>`).join('')}</div>` : ''}
      ${im ? `<div class="shot"><img src="${im}" alt="Záběr zásahu"><p>Kroužek ukazuje, kam podle kamery dopadl hrot.</p></div>` : ''}
      ${keypad()}<details class="tap"><summary>Ukázat na terči</summary>${boardSVG({ cls: 'pick' })}</details>`;
  };
}
let editing = null;
function entered(d) { mult = 1; if (screen === 'learn') { sheet = null; T.missed = false; if (editing === null) T.list.push({ e: { ...(cam.lost || {}) }, d, img: null, ok: true }); else Object.assign(T.list[editing], { d, ok: true }); editing = null; render(); return; } if (editing !== null) { const i = editing; editing = null; change(i, d); sheet = null; update(false); settled(); caller.say(['fixed'], { cut: true }); toast('Opraveno'); } else { sheet = null; throwDart(d); if (S.over) render(); } }

const menu = () => `<h2>Nabídka</h2><div class="list">
  <button data-a="mute">${icon(db.voice.on ? 'sound' : 'mute')}${db.voice.on ? 'Vypnout hlasatele' : 'Zapnout hlasatele'}</button>
  <button data-a="recam">${icon('cam')}${M.cam && cam.live ? 'Zaměřit terč znovu' : 'Zapnout kameru'}</button>
  ${M.cam ? `<button data-a="uncam">${icon('hand')}Zadávat ručně bez kamery</button>` : ''}
  ${M.online && myTurn() ? `<button data-a="lastturn">${icon('undo')}Opravit moje poslední kolo</button>` : ''}
  <button data-a="settings">${icon('gear')}Nastavení hlasu a terče</button>
  ${M.cfg.game === 'free' ? `<button data-a="finish">${icon('stats')}Ukončit a zobrazit výsledky</button>` : ''}
  <button data-a="quit">${icon('back')}Odejít ze hry</button>${M.online ? `<button data-a="end-net">${icon('close')}Ukončit online zápas</button>` : ''}</div><p class="about">${M.online ? 'Když jen odejdeš, zápas na tebe počká. Ukončením skončí oběma.' : 'Rozehraná hra zůstane uložená, můžeš se k ní vrátit.'}</p>`;
/** Moje poslední kolo v online zápase, ať jde opravit i potom, co už hází soupeř. */
const myTurn = () => S.turns.findLast((t) => !remote(t.player) && t.darts.length);
const lastTurn = () => `<h2>Moje poslední kolo</h2><p class="about">Klepni na šipku, která nesedí.</p><div class="chips alts">${myTurn().darts.map((e, k) => `<button data-a="edit" data-v="${e.log}" data-k="${k}">${label(e.d)}</button>`).join('')}</div>`;

/* ---------- výsledek ---------- */
function result() {
  const w = S.over?.win || [], P = S.players, x01 = M.cfg.game === 'x01', isC = M.cfg.game === 'cricket', one = w.length === 1 ? P[w[0]] : null, solo = P.length === 1;
  const rows = [['Výsledek', (p, i) => (M.cfg.legs > 1 || M.cfg.sets > 1 ? (M.cfg.sets > 1 ? `${p.sets} setů` : plural(p.legs, 'leg', 'legy', 'legů')) : S.view[i].main)], ['Průměr na 3 šipky', (p) => num(avg3(p.stat))],
    ...(x01 ? [['Prvních 9 šipek', (p) => num(first9(p.stat))], ['Nejlepší leg', (p) => (p.stat.bestLeg ? plural(p.stat.bestLeg, 'šipka', 'šipky', 'šipek') : '–')], ['Nejvyšší zavření', (p) => p.stat.best || '–'], ['Úspěšnost zavírání', (p) => (p.stat.tries ? `${Math.round(outPct(p.stat))} %` : '–')], ['100+ / 140+ / 180', (p) => `${p.stat.t100} / ${p.stat.t140} / ${p.stat.t180}`]] : []),
    ...(isC ? [['Značky na kolo', (p) => num(mpr(p.stat), 2)]] : []), ['Nejlepší kolo', (p) => p.stat.high], ['Hozené šipky', (p) => p.stat.darts]];
  return `<div class="flood win" ${fill(one || P[0])}><header class="top"><button class="ib" data-a="home" aria-label="Domů">${icon('close')}</button><span class="ttl">${esc(titleOf())}</span></header>
    <div class="who"><span>${solo ? 'Hotovo' : one ? 'Vítěz' : w.length ? 'Remíza' : 'Bez vítěze'}</span><h1 class="score" data-fit><span>${esc(solo ? S.view[0].main || P[0].name : one ? one.name : w.map((i) => P[i].name).join(' a ') || 'Nikdo')}</span></h1></div></div>
    <main class="scroll pad">${readBox()}<div class="tablewrap"><table class="stats"><thead><tr><th></th>${P.map((p) => `<th ${fill(p)}><i></i>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${rows.map(([n, f]) => `<tr><th>${n}</th>${P.map((p, i) => `<td>${esc(f(p, i))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${P.some((p) => p.stat.xy.length > 2) ? `<div class="maps">${P.filter((p) => p.stat.xy.length > 2).map((p) => `<figure>${boardSVG({ dots: p.stat.xy.map(([x, y]) => [x, y, color(p.color)]) })}<figcaption>${esc(p.name)}, ${plural(p.stat.xy.length, 'zásah', 'zásahy', 'zásahů')}</figcaption></figure>`).join('')}</div>` : ''}
    ${!M.online || (room && myLast()) ? '<button class="link" data-a="reopen">Poslední šipka nesedí, vrátit se do hry</button>' : ''}${M.online && !room ? '<p class="about">Soupeř už ze zápasu odešel.</p>' : ''}</main>
    <footer class="bar"><button class="soft" data-a="home">Jiná hra</button><button class="go" data-a="again" ${M.online && !room ? 'disabled' : ''}>${solo ? 'Hrát znovu' : 'Odveta'}</button></footer>`;
}
/** Jak si v zápase vedla kamera a jedno klepnutí na odeslání záběrů, podle kterých se čtení doladí. */
function readBox() {
  const r = readNow(); if (r.n < 3) return '';
  return `<section class="readbox"><p><b>${percent(r)}</b><span>šipek přečetla kamera správně, ${r.ok} z ${r.n}${r.ok < r.n ? `. ${plural(r.n - r.ok, 'opravenou', 'opravené', 'opravených')} jsem si zapamatoval i s fotkou` : ''}.</span></p><button class="soft wide" data-a="samples">Poslat záběry z terče</button></section>`;
}
/** Doplní na tlačítko, kolik hodů čeká na odeslání. */
const showShots = () => shots.count().then((n) => document.querySelectorAll('[data-a="samples"]').forEach((b) => { b.textContent = sending() ? `Posílám záběry${n.fresh ? ` (${n.fresh})` : ''}…` : n.fresh ? `Poslat záběry z terče (${n.fresh})` : n.all ? 'Záběry jsou odeslané' : 'Poslat záběry z terče'; b.disabled = sending(); }));
/** Co se posílá spolu se záběry: naučené šipky a úspěšnost her, žádná jména. */
const extras = () => ({ board: db.board, learn: Object.values(db.learn).flat(), read: db.history.filter((h) => h.read).slice(-40).map((h) => [h.at, h.read.n, h.read.ok]) });
/** Když je posílání zapnuté, pošle neodeslané záběry. Nikdy během hry, ať nebrzdí kameru. */
const SENT = { ok: 'Záběry jsou odeslané', sit: 'Odeslat to teď nejde. Zkusím to sám po další hře.', plno: 'Úložiště záběrů je plné. Záběry zůstávají v telefonu.', kod: 'Kód pro posílání už neplatí. Záběry zůstávají v telefonu.' };
async function sendShots(loud = false) {
  if (!db.send || sending() || (db.send.state === 'kod' && !loud) || !(await shots.count()).fresh || sending()) return; const f = flush(db.send.code, extras, () => db.send && ['home', 'result', 'stats', 'settings'].includes(screen)); showShots();
  const r = await f, was = db.send?.state; if (db.send) { db.send.state = r; save(); } parcel = null; showShots(); if (loud || (r !== was && (r === 'plno' || r === 'kod'))) toast(SENT[r], 4500);
}
let sendCode = '';
const sendSheet = () => `<h2>Posílat záběry po každé hře</h2><p class="about">Po každé hře se samy odešlou fotky terče a tvoje opravy do soukromého úložiště majitele aplikace. Podle nich se doladí čtení šipek. Jména v nich nejsou. Jedna hra má zhruba 10 MB a vypnout to jde kdykoli v Nastavení.</p>
  <label class="field">Kód<input id="scode" value="${esc(sendCode)}" maxlength="24" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done"></label><button class="go" data-a="send-on">Zapnout posílání</button><button class="soft wide" data-a="sheet-close">Teď ne</button>`;
function finishFree() { keepShots(); S.over = { win: [] }; record(M, S, readNow()); db.live = null; save(); go('result'); }

/* ---------- statistiky a nastavení ---------- */
let who = null;
function stats() {
  const ppl = db.people.filter((p) => db.history.some((h) => h.players.some((q) => q.id === p.id && q.bot === null)));
  const cur = ppl.find((p) => p.id === who) || ppl[0], t = cur && totals(cur.id);
  const cell = (n, v) => `<div><dt>${n}</dt><dd>${v}</dd></div>`;
  const spark = (a) => { if (a.length < 2) return ''; const l = a.slice(-30), hi = Math.max(...l) + 5, lo = Math.max(0, Math.min(...l) - 5), pt = l.map((v, i) => [6 + (i / (l.length - 1)) * 288, 74 - ((v - lo) / (hi - lo)) * 64]); return `<figure class="trend"><svg viewBox="0 0 300 84" role="img" aria-label="Vývoj průměru"><path d="M${pt.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}"/><circle cx="${pt.at(-1)[0]}" cy="${pt.at(-1)[1]}" r="4.5"/></svg><figcaption>Průměr v posledních ${l.length} hrách X01: od ${num(Math.min(...l))} do ${num(Math.max(...l))}, naposledy ${num(l.at(-1))}</figcaption></figure>`; };
  return `<header class="top"><button class="ib" data-a="back" aria-label="Zpět">${icon('back')}</button><h1>Statistiky</h1></header><main class="scroll pad">
  ${!cur ? '<p class="big">Zatím tu nic není. Dohraj první hru a uvidíš průměry, nejlepší legy i mapu zásahů.</p><button class="go" data-a="home">Začít hrát</button>' : `
  <div class="chips">${ppl.map((p) => `<button data-a="who" data-v="${p.id}" aria-pressed="${p.id === cur.id}" style="--f:${color(p.color)}">${esc(p.name)}</button>`).join('')}</div>
  <dl class="kpi">${cell('Průměr', num(t.avg))}${cell('Prvních 9', num(t.f9))}${cell('Hry', t.games)}${cell('Výhry', t.wins)}${cell('Nejlepší leg', t.bestLeg ? t.bestLeg + ' š.' : '–')}${cell('Zavření', t.best || '–')}${cell('Zavírání', t.tries ? Math.round(t.out) + ' %' : '–')}${cell('180', t.t180)}${cell('140+', t.t140)}</dl>
  ${spark(t.trend)}
  ${t.xy.length > 2 ? `<figure class="maps one">${boardSVG({ dots: t.xy.map(([x, y]) => [x, y, color(cur.color)]) })}<figcaption>Posledních ${plural(t.xy.length, 'zásah', 'zásahy', 'zásahů')} zapsaných kamerou</figcaption></figure>` : ''}
  <h2>Poslední hry</h2><ul class="hist">${db.history.slice(-25).reverse().map((h) => `<li><b>${esc(gameTitle(h.game, h.o))}</b><span>${h.players.map((p) => `${esc(p.name)} ${esc(p.main)}${p.win && h.players.length > 1 ? ' (výhra)' : ''}`).join(', ')}</span><time>${new Date(h.at).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })}</time></li>`).join('')}</ul>`}</main>`;
}
/** Úspěšnost čtení v posledních hrách. */
function readings() {
  const l = db.history.filter((h) => h.read?.n > 5).slice(-8); if (!l.length) return ''; const all = l.reduce((a, h) => ({ n: a.n + h.read.n, ok: a.ok + h.read.ok }), { n: 0, ok: 0 });
  return `<div class="readbox"><p><b>${percent(all)}</b><span>šipek přečetla kamera správně${l.length > 1 ? `. Poslední hry: ${l.map((h) => percent(h.read)).join(', ')}` : ` v poslední hře, ${all.ok} z ${all.n}`}.</span></p></div>`;
}
function settings() {
  const v = db.voice, sw = (k, t, d) => `<label class="switch"><span><b>${t}</b><small>${d}</small></span><input type="checkbox" data-c="${k}" ${v[k] ? 'checked' : ''}></label>`;
  return `<header class="top"><button class="ib" data-a="back" aria-label="Zpět">${icon('back')}</button><h1>Nastavení</h1></header><main class="scroll pad">
  <section><h2>Hlasatel</h2>${sw('on', 'Hlásit nahlas', 'Český hlasatel, nahraný předem. Funguje i bez internetu.')}
    <div class="opt"><span class="lab">Co hlásit</span>${seg('darts', [['each', 'Každou šipku i součet'], ['sum', 'Jen součet kola']], v.darts, 'wide')}</div>
    ${sw('left', 'Zbývající body', 'Než hráč hází, řekne, kolik mu chybí (od 170 níž).')}${sw('names', 'Jména hráčů', canName() ? 'Jména čte hlas telefonu.' : 'Telefon nemá český hlas, místo jména řekne „Hráč jedna“.')}${sw('cheer', 'Pochválit stovku a víc', 'Paráda od 100, fantazie od 140.')}
    <label class="field">Hlasitost<input type="range" min="0.2" max="1" step="0.1" value="${v.volume}" data-c="volume"></label><button class="soft wide" data-a="test">${icon('sound')}Vyzkoušet hlas</button></section>
  <section><h2>Terč</h2><div class="levels">${Object.entries(BOARDS).map(([k, b]) => `<button data-a="board" data-v="${k}" aria-pressed="${db.board === k}"><b>${b.name}</b></button>`).join('')}</div></section>
  <section><h2>Rozpoznávání šipek</h2><p class="about">${learned() ? `Aplikace zná ${plural(learned(), 'tvůj hod', 'tvoje hody', 'tvých hodů')} a podle nich pozná délku a sklon šipek.` : 'Aplikace se zatím tvoje šipky neučila. Udělá to při prvním zaměření terče.'}</p>${readings()}
    <button class="soft wide" data-a="samples">Poslat záběry z terče</button><p class="about">Každá hra uloží fotku každé šipky a to, jestli jsi ji opravil. Podle poslaných záběrů se čtení doladí na tvůj terč. Posílá se jen výřez terče a čísla, žádná jména.</p>${db.send ? '<p class="about"><b>Posílání po každé hře je zapnuté.</b></p><button class="link" data-a="send-off">Vypnout posílání</button>' : '<button class="link" data-a="send-open">Posílat automaticky po každé hře</button>'}${learned() ? '<button class="link" data-a="relearn">Zapomenout naučené šipky</button>' : ''}</section>
  <section><h2>Kam s telefonem</h2><ol class="how"><li>Postav telefon na stativ nebo polici 0,7 až 1,2 m od terče, stranou od letu šipek.</li><li>Zadní kamera míří na terč šikmo, asi 25 až 50° od přímého pohledu. Zepředu šipka zakryje místo, kam dopadla.</li><li>V obraze musí být celý terč i s čísly.</li><li>Rozsviť na terč co nejrovnoměrněji. Nejlíp se poznají světlé nebo barevné hroty.</li><li>Po třetí šipce vyndej všechny šipky, hra sama přejde na dalšího hráče. Šipku, která v terči nezůstala, zapíše jako mimo.</li></ol></section>
  <section><h2>Data</h2><p class="about">Obraz z kamery se zpracuje v telefonu. Záběry terče z her v něm zůstávají, zaberou nejvýš 150 MB a odešlou se, jen když je sám pošleš nebo když zapneš posílání po každé hře. Hráči a výsledky zůstávají jen v tomhle zařízení. Při online zápase se soupeři posílají jména a hody, zašifrovaně přes veřejné servery.</p><button class="soft wide" data-a="wipe">Smazat historii her</button></section></main>`;
}
const SCREENS = { home, learn, camera, match, result, stats, settings, online, join };
after.match = netChip; after.settings = showShots; after.result = () => { showShots(); setTimeout(sendShots, 1200); };

/* ---------- ovládání ---------- */
const leaveCam = () => { calKey++; hand = null; cal = null; };
const A = {
  x01: (v) => { setup().game = 'x01'; setup().o.x01 = { ...setup().o.x01, start: +v }; save(); render(); },
  game: (v) => { setup().game = v; save(); render(); }, more: () => { more = !more; render(); },
  legs: (v) => { setup().legs = +v; save(); render(); }, sets: (v) => { setup().sets = +v; save(); render(); }, cam: (v) => { setup().cam = v === '1'; save(); render(); },
  start, resume, stats: () => go('stats'), settings: () => go('settings'), back: () => history.back(), home: () => { clearTimeout(bot); clearTimeout(auto); if (M?.online && S?.over) leaveNet(); go('home'); },
  net: (v) => { setup().net = v === '1'; save(); render(); }, invite, lobby: () => { caller.unlock(); awake(true); go(db.net.role === 'h' ? 'online' : 'join'); }, 'cancel-net': () => { leaveNet(); awake(false); go('home'); }, 'end-net': () => { leaveNet(); caller.stop(); cam.stop(); awake(false); go('home'); },
  share: () => navigator.share({ title: 'Šipkomat', text: `Pojď si dát šipky na ${inviteTitle(room.N.offer)}, každý u svého terče.`, url: link() }).catch(() => {}),
  copy: async () => { try { await navigator.clipboard.writeText(link()); toast('Odkaz je zkopírovaný'); } catch { openSheet(() => `<h2>Odkaz na zápas</h2><label class="field">Podrž a zkopíruj<input readonly value="${esc(link())}"></label><button class="go" data-a="sheet-close">Hotovo</button>`); } },
  join: () => { joinErr = ''; closeNet(); go('join'); $('#code')?.focus(); }, 'join-back': () => { backNet(); go('home'); }, 'other-code': () => { closeNet(); joinErr = ''; dropHash(); render(); $('#code')?.focus(); },
  find: () => { const c = cleanCode($('#code').value); if (!validCode(c)) { joinErr = 'Kód má osm písmen a číslic. Zkontroluj ho a zkus to znovu.'; const v = $('#code').value; render(); $('#code').value = v; $('#code').focus(); return; } caller.unlock(); lookFor(c); },
  'join-go': () => { caller.unlock(); const p = myself(), N = room.N; N.mine = p.id; db.net = N; if (db.live?.online) db.live = null; dropHash(); room.ses.join(card(p)); save(true); awake(true); render(); }, lastturn: () => openSheet(lastTurn),
  add: () => { const p = db.people.find((q) => q.plain && !setup().players.some((x) => x.id === q.id)) || Object.assign(addPerson(`Hráč ${setup().players.length + 1}`), { plain: true }); p.name = p.plain ? `Hráč ${setup().players.length + 1}` : p.name; setup().players.push({ id: p.id }); save(); openSheet(playerSheet(setup().players.length - 1)); },
  'add-bot': () => { setup().players.push({ bot: 2 }); save(); openSheet(playerSheet(setup().players.length - 1)); },
  player: (v) => openSheet(playerSheet(+v)), drop: (v) => { setup().players.splice(+v, 1); save(); render(); },
  level: (v, b) => { setup().players[+b.dataset.i].bot = +v; save(); openSheet(playerSheet(+b.dataset.i)); },
  swap: (v, b) => { setup().players[+b.dataset.i] = { id: +v }; save(); closeSheet(); },
  flight: (v, b) => { const p = person(setup().players[+b.dataset.i].id), n = $('#nm')?.value; p.color = +v; save(); openSheet(playerSheet(+b.dataset.i)); if (n) $('#nm').value = n; },
  name: (_, b) => { const s = setup().players[+b.dataset.i], p = person(s.id), n = $('#nm').value.trim(); if (n && n !== p.name) { const same = db.people.find((q) => q.id !== p.id && q.name.toLowerCase() === n.toLowerCase() && !setup().players.some((x) => x.id === q.id)); if (same) s.id = same.id; else if (p.plain || !db.history.some((h) => h.players.some((q) => q.id === p.id))) { p.name = n; delete p.plain; } else { p.name = n; } } save(); closeSheet(); },
  'sheet-close': () => { editing = null; mult = 1; closeSheet(); },
  'cam-back': () => { leaveCam(); cam.stop(); history.back(); }, 'cam-retry': () => camOpen(nextAfterCam), 'cam-skip': () => { leaveCam(); cam.stop(); setup().cam = false; save(); const f = nextAfterCam; nextAfterCam = null; f?.(); },
  'cam-ok': camOk, 'hand-on': handOn, 'hand-off': () => { hand = null; render(); }, 'hand-ok': handOk,
  turn: (v) => { if (!cal) return; cal = { ...cal, H: rotateH(cal.H, +v), turn: (cal.turn || 0) + +v }; drawGrid(); },
  learn: () => { caller.unlock(); const f = () => learnOpen(null); f.learn = true; if (cam.live && cam.cal) cam.rebase().then(f); else camOpen(f); },
  'learn-who': (v) => { T.who = +v; teach(T.who); render(); }, 'learn-ok': learnOk, 'learn-end': learnEnd, 'learn-more': () => { T.round = ROUNDS; T.out = cam.onBoard > 0; render(); },
  'learn-fix': (v) => { editing = +v; mult = 1; openSheet(learnSheet(+v)); }, 'learn-lost': () => { editing = null; mult = 1; openSheet(learnSheet(null)); },
  'learn-alt': (v) => { const x = T.list[+v]; x.d = x.alt; x.ok = true; navigator.vibrate?.(18); render(); },
  'send-open': () => openSheet(sendSheet),
  'send-on': async (_, b) => {
    const code = cleanKey($('#scode').value); if (code.length < 8) { toast('Opiš celý kód'); return; } b.disabled = true; b.textContent = 'Ověřuji kód…'; const r = await verify(code);
    if (r !== 'ok' && r !== 'plno') { b.disabled = false; b.textContent = 'Zapnout posílání'; toast(r === 'kod' ? 'Tenhle kód neplatí. Zkontroluj ho a zkus to znovu.' : 'Úložiště teď neodpovídá. Zkontroluj připojení a zkus to znovu.', 4500); return; }
    db.send = { code, state: r }; sendCode = ''; save(true); closeSheet(); toast('Posílání po každé hře je zapnuté', 3500); sendShots();
  },
  'send-off': () => { db.send = null; save(true); render(); toast('Posílání je vypnuté. Záběry zůstávají v telefonu.', 3500); },
  samples: async (_, b) => {
    if (db.send && db.send.state !== 'plno' && db.send.state !== 'kod' && (await shots.count()).fresh) return sendShots(true);
    const n = await shots.count(); if (!n.fresh) { toast(n.all ? 'Všechny záběry už jsou odeslané. Další přibudou v příští hře.' : 'Zatím nejsou žádné záběry. Uloží se při učení a při hře s kamerou.', 4500); return; }
    if (!parcel) { const was = b.textContent; b.textContent = 'Připravuji soubor…'; b.disabled = true; try { parcel = await shots.pack(extras()); } finally { b.disabled = false; b.textContent = was; } }
    const { file: f, left, sent } = parcel, done = async () => { parcel = null; await sent(); showShots(); if (left) toast(`Zbývá ještě ${plural(left, 'hod', 'hody', 'hodů')}. Klepni znovu a pošli další soubor.`, 6000); };
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: 'Šipkomat, záběry z terče' }); return done(); } catch (e) { if (e.name === 'AbortError') return; if (e.name === 'NotAllowedError') { b.textContent = 'Soubor je připravený, pošli ho'; return; } } } // iPhone pustí sdílení jen hned po klepnutí
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Soubor je uložený ve stažených'); await done();
  },
  relearn: () => openSheet(() => `<h2>Zapomenout šipky?</h2><p class="about">Smaže naučené šipky i uložené záběry. Při dalším zaměření terče se aplikace učí znovu.</p><button class="go" data-a="relearn-yes">Zapomenout</button><button class="soft wide" data-a="sheet-close">Nechat</button>`),
  'relearn-yes': () => { db.learn = {}; if (db.aim) db.aim.list = []; tune(); db.taught = false; save(); shots.wipe(); closeSheet(); toast('Šipky jsem zapomněl'); },
  menu: () => openSheet(menu), mute: () => { db.voice.on = !db.voice.on; if (!db.voice.on) caller.stop(); save(); closeSheet(); toast(db.voice.on ? 'Hlasatel zapnutý' : 'Hlasatel vypnutý'); },
  recam: () => { sheet = null; cam.stop(); camOpen(() => { M.cam = true; update(false); go('match'); }); }, uncam: () => { cam.stop(); M.cam = false; sheet = null; update(false); render(); },
  quit: () => { keepShots(); clearTimeout(bot); clearTimeout(auto); caller.stop(); cam.stop(); awake(false); go('home'); }, finish: finishFree,
  undo: () => { pulled = gone = false; ghost(); if (M.online) { if (!play({ t: 'u', r: M.log.findLast((e) => e.t === 'd')?.i })) return; } else undo(M); caller.stop(); update(false); caller.say(['undo'], { cut: true }); render(); }, next: () => nextPlayer(),
  pad: () => { editing = null; mult = 1; if (M.cam) openSheet(padSheet()); }, edit: (v, b) => { editing = +v; mult = 1; openSheet(padSheet(+v, +b.dataset.k)); },
  nodart: () => { unread.shift(); cam.lost = null; render(); }, 'unread-miss': () => throwDart(dart(0, 0)),
  still: () => { pulled = gone = false; render(); }, fill: () => { if (M.cam) A.pad(); else A.still(); },
  missed: () => { for (let ok = true; ok && !S.waiting && !S.over;) { if (M.online) ok = play({ t: 'd', d: { n: 0, m: 0 }, x: { hand: 1 } }); else addDart(M, dart(0, 0), { hand: 1 }); S = replay(M); } update(); nextPlayer(); },
  pick: (v, b) => pick(v, +b.dataset.i), fix: (v, b) => { editing = +b.dataset.i; entered(parseLabel(v)); }, mult: (v) => { mult = mult === +v ? 1 : +v; render(); },
  key: (v) => { const n = +v; entered(n === 0 ? dart(0, 0) : n === 50 ? dart(25, 2) : n === 25 ? dart(25, mult === 2 ? 2 : 1) : dart(n, mult)); },
  again: () => { if (M.online) { caller.unlock(); if (play({ t: 'again' }) && !room.ses.alive) toast('Odveta začne, jakmile ji soupeřův telefon potvrdí'); return; } const c = M.cfg; M = newMatch({ ...c, players: c.players.length > 1 ? [...c.players.slice(1), c.players[0]] : c.players, seed: 1 + (Date.now() % 1e6) }); M.cam = cam.live && setup().cam; snaps = new Map(); seen.clear(); enter(true); },
  reopen: () => { if (M.online) { if (!play({ t: 'u', r: M.log.findLast((e) => e.t === 'd')?.i })) return; } else undo(M); unrecord(M); update(false); go('match'); },
  who: (v) => { who = +v; render(); }, darts: (v) => { db.voice.darts = v; save(); render(); }, board: (v) => { db.board = v; save(); render(); },
  test: () => { caller.unlock(); caller.stop(); caller.say(['t20', 'n20', 'd20', 'n100', 'nice', ...(canName() ? [{ text: roster()[0]?.name || 'Hráč 1' }] : ['p1']), 'left', 'n40']); },
  wipe: () => openSheet(() => `<h2>Smazat historii?</h2><p class="about">Zmizí ${plural(db.history.length, 'hra', 'hry', 'her')} i statistiky všech hráčů. Nejde to vrátit.</p><button class="go" data-a="wipe-yes">Smazat historii</button><button class="soft wide" data-a="sheet-close">Nechat</button>`),
  'wipe-yes': () => { db.history = []; save(); closeSheet(); toast('Historie je smazaná'); },
};
const dropHash = () => { if (location.hash) history.replaceState(history.state, '', location.pathname + location.search); };
const parseLabel = (s) => (s === 'BULL' ? dart(25, 2) : s === '25' ? dart(25, 1) : s === '0' ? dart(0, 0) : s[0] === 'T' ? dart(+s.slice(1), 3) : s[0] === 'D' ? dart(+s.slice(1), 2) : dart(+s, 1));

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (b) { if (b.disabled) return; const [a, x] = b.dataset.a.split(':'); if (a === 'opt') { const G = GAMES[setup().game], o = G.options.find((q) => q.id === x), v = o.values.find((q) => String(q[0]) === b.dataset.v)[0]; setup().o[setup().game] = { ...setup().o[setup().game], [x]: v }; save(); render(); } else A[a]?.(b.dataset.v, b); return; }
  const s = e.target.closest('svg.pick'); if (s) { const r = s.getBoundingClientRect(), k = 248 / r.width, x = ((e.clientX - r.left) * k - 124) / 100, y = -((e.clientY - r.top) * k - 124) / 100; entered(hitAt(x, y, BOARDS.soft155)); }
});
document.addEventListener('change', (e) => { const k = e.target.dataset?.c; if (!k) return; db.voice[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; if (k === 'on' && !db.voice.on) caller.stop(); save(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) A['sheet-close'](); if (e.key === 'Enter' && e.target.id === 'nm') $('[data-a="name"]')?.click(); if (e.key === 'Enter' && e.target.id === 'code') A.find(); if (e.key === 'Enter' && e.target.id === 'scode') $('[data-a="send-on"]')?.click(); if (e.key === 'Enter' && e.target.id === 'nick') e.target.blur(); });
document.addEventListener('input', (e) => { if (e.target.id === 'nick') { setup().nick = e.target.value; save(); } if (e.target.id === 'scode') sendCode = e.target.value; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (['match', 'camera', 'learn'].includes(screen)) awake(true); caller.ctx?.resume?.(); } else save(true); });
let rz = 0; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { fit(root); if (screen === 'camera') drawGrid(); }); });
addEventListener('popstate', () => {
  if (!history.state && location.hash) return; // nový odkaz na zápas, převezme ho hashchange
  const to = history.state?.s || 'home'; if (sheet) { sheet = null; history.pushState({ s: screen }, ''); render(); return; }
  if (screen === 'match' && to !== 'settings') { clearTimeout(bot); clearTimeout(auto); caller.stop(); }
  if (screen === 'camera') { leaveCam(); if (to !== 'match') cam.stop(); }
  if (screen === 'learn') { T = null; if (to !== 'match') cam.stop(); }
  if (screen === 'join') backNet();
  screen = to === 'camera' || to === 'learn' || (to === 'online' && !(room && !room.N.m && room.role === 'h')) || to === 'join' || (to === 'match' && (!M || !S || S.over)) || (to === 'result' && !S?.over) ? 'home' : to; if (screen === 'match') update(false); render();
});
window.speechSynthesis?.addEventListener?.('voiceschanged', () => {});
history.replaceState({ s: 'home' }, '');
if (db.net) openNet(db.net, true); else if (db.live?.online) db.live = null;
render(); document.fonts?.ready.then(() => fit(root));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
const fromHash = () => {
  const k = /^#zabery=([\w-]+)$/.exec(location.hash)?.[1]; if (k) { dropHash(); if (db.send) toast('Posílání po každé hře už je zapnuté', 3500); else if (!sheet && !['match', 'camera', 'learn'].includes(screen)) { sendCode = k; openSheet(sendSheet); } return; }
  const c = cleanCode(/^#zapas=([\w-]+)$/.exec(location.hash)?.[1]); if (validCode(c)) lookFor(c); };
addEventListener('hashchange', fromHash); fromHash();
for (const e of ['online', 'pageshow']) addEventListener(e, () => setTimeout(sendShots, 3000));
window.sipkomat = { cam, caller, get room() { return room; }, get state() { return S; }, get match() { return M; } }; // pro testy
