import '@fontsource/saira-condensed/latin-800.css';
import '@fontsource/unbounded/latin-800.css';
import '@fontsource/rubik/latin-500.css';
import '@fontsource/rubik/latin-600.css';
import './style.css';
import qrcode from 'qrcode-generator';
import { CHARACTERS, DT, LEVELS, MOVES, POWERS, hoopX, type PowerId } from './sim/data';
import { dunkRange, newMatch, step, timeScale } from './sim/sim';
import { noInput, type GameEvent, type GameState, type Input, type Move } from './sim/types';
import { View } from './view/view';
import { TEAM_COLORS } from './view/theme';
import { Controls } from './input';
import { Guest, Host } from './net/room';
import { cleanProfile, loadProfile, recordResult, saveProfile, type Profile } from './profile';
import * as audio from './audio';
import { updateIfOld } from './update';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Screen = 'home' | 'lobby' | 'game' | 'paused' | 'over';
type Mode = 'none' | 'solo' | 'host' | 'guest';

// The court has painted lettering, so the font has to arrive first.
await document.fonts.load('800 20px Unbounded').catch(() => {});
let view: View;
try { view = new View($<HTMLCanvasElement>('view')); }
catch (e) { document.body.textContent = 'Heat Check needs 3D graphics (WebGL), which this browser has turned off.'; throw e; }
const controls = new Controls($('zone'), $('btna'), $('btnb'), $('pad'));

let screen: Screen = 'home';
let mode: Mode = 'none';
let profile = loadProfile();
let rival: Profile = cleanProfile({});
const saved = (k: string, max: number, def: number) => { const v = parseInt(localStorage.getItem(k) ?? '', 10); return v >= 0 && v <= max ? v : def; };
let char = saved('hc-char', CHARACTERS.length - 1, 0);
let level = saved('hc-level', LEVELS.length - 1, 0);

let cur: GameState | null = null;
let prev: GameState | null = null;
let acc = 0;
let host: Host | null = null;
let guest: Guest | null = null;
let guestChar = 0;
let guestInput: Input = noInput();
let heardAt = 0;
let pending: GameEvent[] = [];
let sendTick = 0;
let snaps: { at: number; s: GameState; ev: GameEvent[]; done: boolean }[] = [];
let offset: number | null = null;
let finished = false;
let lastA = false;
let rel: number | undefined;
const me = () => (mode === 'guest' ? 1 : 0);

function show(s: Screen) {
  screen = s;
  document.body.dataset.screen = s;
  if (s !== 'game') controls.reset();
  audio.setCrowd(s === 'game');
}

// ---------- Home ----------
function drawHome() {
  const c = CHARACTERS[char];
  $('cname').textContent = c.name;
  $('ctag').textContent = c.tag;
  $('stats').innerHTML = ([['Speed', c.speed], ['Shot', c.shot], ['Dunk', c.dunk], ['Guard', c.guard]] as const)
    .map(([k, v]) => `<dt>${k}</dt><dd style="--v:${v}" aria-label="${v} of 5"></dd>`).join('');
  const p = profile;
  $('record').textContent = p.wins + p.losses ? `${p.wins} won, ${p.losses} lost. Best streak ${p.best}.` : '';
  document.querySelectorAll('#levels button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === level)));
}
LEVELS.forEach((l, i) => {
  const b = document.createElement('button');
  b.textContent = l.name;
  b.onclick = () => { level = i; localStorage.setItem('hc-level', String(i)); audio.click(); drawHome(); };
  $('levels').append(b);
});
const pick = (d: number) => { char = (char + d + CHARACTERS.length) % CHARACTERS.length; localStorage.setItem('hc-char', String(char)); audio.click(); drawHome(); };
$('prev').onclick = () => pick(-1);
$('next').onclick = () => pick(1);
const nick = $<HTMLInputElement>('nick');
nick.value = profile.name === 'Player' ? '' : profile.name;
nick.onchange = () => { profile = cleanProfile({ ...profile, name: nick.value }); nick.value = profile.name === 'Player' ? '' : profile.name; saveProfile(profile); };
nick.onkeydown = (e) => { if (e.key === 'Enter') nick.blur(); };

const update = () => void updateIfOld(() => screen === 'home' && document.activeElement !== nick);
document.addEventListener('visibilitychange', () => { if (!document.hidden && screen === 'home') update(); });

function goHome() {
  host?.close(); guest?.close();
  host = guest = null;
  mode = 'none';
  cur = prev = null;
  snaps = [];
  view.setMatch(null);
  drawHome();
  show('home');
  update();
}

// ---------- Starting a match ----------
function begin(m: Mode) {
  mode = m;
  finished = false;
  acc = 0;
  pending = [];
  guestInput = noInput();
  lastA = false;
  rel = undefined;
  if (m !== 'guest') {
    let foe = guestChar;
    if (m === 'solo') { do foe = Math.floor(Math.random() * CHARACTERS.length); while (foe === char); rival = { ...cleanProfile({}), name: CHARACTERS[foe].name }; }
    cur = newMatch({ size: 1, level, human: [true, m === 'host'], chars: [char, foe], seed: (Math.random() * 2 ** 31) | 0 });
    prev = structuredClone(cur);
    view.setMatch(cur);
  } else { cur = prev = null; snaps = []; offset = null; }
  $('n0').textContent = m === 'guest' ? rival.name : profile.name;
  $('n1').textContent = m === 'guest' ? profile.name : rival.name;
  $('hint').textContent = '';
  show('game');
  if (profile.wins + profile.losses === 0 || !localStorage.getItem('hc-moves')) teach();
  void (navigator as Navigator & { wakeLock?: { request(k: string): Promise<unknown> } }).wakeLock?.request('screen').catch(() => {});
}
let lessons = 0;
function teach() {
  clearInterval(lessons);
  const fresh = profile.wins + profile.losses === 0;
  localStorage.setItem('hc-moves', '1');
  const touch = matchMedia('(pointer: coarse)').matches;
  const tips = touch
    ? ['Drag on the left to move. Drag further for turbo.', 'Hold the big button to shoot. Let go at the top.', 'Shoot on the run with turbo to dunk.', 'With the ball, swipe your right thumb to dribble. Each way is a different move.']
    : ['Arrow keys to move, Shift for turbo.', 'Hold Space to shoot. Let go at the top.', 'J steals. Shoot on the run with Shift to dunk.', 'With the ball, J does a dribble move. The arrows pick which.'];
  if (!fresh) tips.splice(0, tips.length - 1); // has played before dribble moves existed
  const next = () => { $('hint').textContent = tips.shift() ?? ''; if (!$('hint').textContent) clearInterval(lessons); };
  next();
  lessons = window.setInterval(next, 6000);
}

// ---------- Playing a friend ----------
function lobby(title: string, text: string, part: 'invite' | 'codeform' | null) {
  $('lobbytitle').textContent = title;
  $('lobbytext').textContent = text;
  $('invite').hidden = part !== 'invite';
  $('codeform').hidden = part !== 'codeform';
  show('lobby');
}
let link = '';
function openRoom() {
  audio.unlockAudio();
  lobby('Play a friend', 'Setting up your game…', null);
  host = new Host({
    message: (m) => {
      heardAt = performance.now();
      if (m.t === 'hi') { guestChar = m.char; rival = m.who; host?.send({ t: 'start', who: profile }); begin('host'); }
      else if (m.t === 'in') guestInput = m.i;
      else if (m.t === 'again' && finished) rematch();
    },
    closed: () => { if (mode === 'host') { goHome(); lobby('Game over', `${rival.name} left the game.`, null); } },
    failed: (why) => { goHome(); lobby('No connection', why, null); },
  }, (code) => {
    link = `${location.origin}${location.pathname}#join=${code}`;
    $('code').textContent = code;
    const q = qrcode(0, 'M');
    q.addData(link);
    q.make();
    $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
    lobby('Play a friend', 'Send the link, or let them scan this. The game starts when they join.', 'invite');
  });
}
$('share').onclick = async () => {
  const b = $('share');
  try {
    if (navigator.share) await navigator.share({ title: 'Heat Check', text: `${profile.name} wants a 1v1. Tap to play:`, url: link });
    else { await navigator.clipboard.writeText(link); b.textContent = 'Link copied'; setTimeout(() => (b.textContent = 'Send link'), 1800); }
  } catch { /* the person closed the share sheet */ }
};
function joinRoom(code: string) {
  audio.unlockAudio();
  lobby('Joining', 'Finding your friend…', null);
  guest = new Guest(code, {
    open: () => guest?.send({ t: 'hi', char, who: profile }),
    waiting: () => { $('lobbytext').textContent = 'Your friend\'s game isn\'t open right now. Ask them to switch back to it. Still trying…'; },
    message: (m) => {
      heardAt = performance.now();
      if (m.t === 'start') { rival = cleanProfile(m.who); history.replaceState(null, '', location.pathname); begin('guest'); }
      else if (m.t === 's' && mode === 'guest') {
        const o = heardAt - m.at;
        // Follow the fastest delivery seen, drifting up slowly in case the clocks wander.
        offset = offset === null ? o : Math.min(o, offset + 0.05);
        snaps.push({ at: m.at, s: m.s, ev: m.ev, done: false });
        if (snaps.length > 90) snaps.shift();
      } else if (m.t === 'full') { goHome(); lobby('Game is full', 'Two people are already playing. Ask for a new link.', null); }
      else if (m.t === 'bye') { goHome(); lobby('Game over', `${rival.name} left the game.`, null); }
    },
    closed: () => { goHome(); lobby('Connection lost', 'The game ended because the phones lost each other.', null); },
    failed: (why) => { goHome(); lobby('No connection', why, null); },
  });
}
const codeFromUrl = () => /^#join=([A-Za-z]{4})$/.exec(location.hash)?.[1].toUpperCase() ?? '';
function checkInvite() {
  const c = codeFromUrl();
  $('join').hidden = !c;
  $('friend').hidden = !!c;
}
addEventListener('hashchange', checkInvite);

$('friend').onclick = openRoom;
$('join').onclick = () => joinRoom(codeFromUrl());
$('solo').onclick = () => { audio.unlockAudio(); begin('solo'); };
$('codebtn').onclick = () => lobby('Join a friend', 'Type the four letters on their screen.', 'codeform');
$<HTMLFormElement>('codeform').onsubmit = (e) => {
  e.preventDefault();
  const v = $<HTMLInputElement>('codein').value.trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(v)) { $<HTMLInputElement>('codein').blur(); joinRoom(v); } else $('lobbytext').textContent = 'The code is four letters.';
};
$('lobbyback').onclick = () => { goHome(); checkInvite(); };

// ---------- Pause and game over ----------
$('pause').onclick = () => {
  $('pausetitle').textContent = mode === 'solo' ? 'Paused' : 'Still playing';
  $('mute').textContent = audio.isMuted() ? 'Turn sound on' : 'Turn sound off';
  show('paused');
};
$('resume').onclick = () => show('game');
$('quit').onclick = goHome;
$('home2').onclick = goHome;
$('mute').onclick = () => { audio.setMuted(!audio.isMuted()); $('mute').textContent = audio.isMuted() ? 'Turn sound on' : 'Turn sound off'; };
$('again').onclick = () => {
  if (mode === 'solo') begin('solo');
  else if (mode === 'host') rematch();
  else { guest?.send({ t: 'again' }); $('overnote').textContent = `Asking ${rival.name} for a rematch…`; }
};
function rematch() { host?.send({ t: 'start', who: profile }); begin('host'); }
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo' && screen === 'game' && !finished) $('pause').click(); });

function gameOver(s: GameState) {
  finished = true;
  const m = me(), won = s.score[m] > s.score[1 - m];
  profile = recordResult(profile, won);
  saveProfile(profile);
  $('overtitle').textContent = won ? 'You win!' : `${rival.name} wins`;
  $('overscore').textContent = `${s.score[m]} – ${s.score[1 - m]}`;
  const box = $('box');
  box.textContent = '';
  const row = (tag: 'td' | 'th', cells: (string | number)[]) => {
    const r = document.createElement('tr');
    for (const c of cells) { const d = document.createElement(tag); d.textContent = String(c); r.append(d); }
    box.append(r);
  };
  row('th', ['', 'Dunks', 'Blocks', 'Steals']);
  for (const p of [s.players[m], s.players[1 - m]]) row('td', [p.team === m ? profile.name : rival.name, p.dunks, p.blocks, p.steals]);
  $('overnote').textContent = won && profile.streak > 1 ? `${profile.streak} wins in a row.` : '';
  setTimeout(() => { if (finished && mode !== 'none') show('over'); }, 1500);
}

// ---------- Callouts ----------
const LINES = {
  dunk: ['Rim rocker!', 'Get up!', 'Posterized!', 'Goodnight!', 'Too easy!'],
  three: ['From downtown!', 'Splash!', 'Way out!'],
  two: ['Bucket!', 'Money!', 'Butter!'],
  block: ['Denied!', 'Not today!', 'Sent back!'],
  steal: ['Pickpocket!', 'Mine now!'],
  shove: ['Flattened!', 'Move!'],
};
let quietUntil = 0;
let moved = '', movedUntil = 0;
function call(text: string, sub = '', color = '#ffffff', weight = 1) {
  const now = performance.now();
  if (weight < 2 && now < quietUntil) return;
  quietUntil = now + (weight > 1 ? 1300 : 700);
  const c = $('call');
  c.textContent = text;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; c.append(s); }
  c.style.color = color;
  c.style.setProperty('--glow', color === '#ffffff' ? '#5b78ff' : color);
  c.classList.remove('go');
  void c.offsetWidth;
  c.classList.add('go');
}
const any = (a: string[]) => a[Math.floor(Math.random() * a.length)];
const nameOf = (id: number) => (id === me() ? profile.name : rival.name);

function onEvent(e: GameEvent, s: GameState) {
  view.event(e, s);
  audio.playEvent(e);
  const mine = e.p === me(), hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
  switch (e.k) {
    case 'go': call('Tip off!'); break;
    case 'score': call(any(LINES[e.s as 'dunk' | 'three' | 'two']), `+${e.n} ${nameOf(e.p!)}`, hex(TEAM_COLORS[e.p!])); if (e.s === 'dunk') navigator.vibrate?.(60); break;
    case 'block': call(any(LINES.block)); navigator.vibrate?.(30); break;
    case 'steal': call(any(LINES.steal)); break;
    case 'move': if (mine) { moved = MOVES[e.s as Move].name; movedUntil = performance.now() + 650; } break; // the button names it
    case 'ankles': call('Ankles!', mine ? '' : `${nameOf(e.p!)} shook you`); navigator.vibrate?.(30); break;
    case 'shove': call(any(LINES.shove)); navigator.vibrate?.(40); break;
    case 'power': { const p = POWERS[e.s as PowerId]; call(p.name, mine ? p.blurb : `${nameOf(e.p!)} got it`, hex(p.color), 2); break; }
    case 'warm': setTimeout(() => call('Heating up', `${nameOf(e.p!)}: one more to catch fire`, '#ffa04a', 2), 900); break;
    case 'fire': setTimeout(() => call('Heat check!', `${nameOf(e.p!)} is on fire`, '#ffa04a', 2), 900); break;
    case 'shotclock': call('Too slow!', 'Shot clock ran out'); break;
    case 'overtime': call('Overtime!', '30 more seconds', '#ffa04a', 2); break;
    case 'buzzer': call('Time!', '', '#ffffff', 2); break;
  }
}

// ---------- HUD ----------
const text = (id: string, v: string) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
function hud(s: GameState) {
  text('s0', String(s.score[0])); text('s1', String(s.score[1]));
  const c = Math.ceil(s.clock);
  text('clock', s.clock < 10 && s.clock > 0 ? s.clock.toFixed(1) : `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`);
  text('shotclock', s.phase === 'live' && s.shotClock < 6 ? `Shoot! ${Math.ceil(s.shotClock)}` : s.ot ? 'Overtime' : '');
  document.querySelector('.t0')!.classList.toggle('lit', s.players[0].fire > 0);
  document.querySelector('.t1')!.classList.toggle('lit', s.players[1].fire > 0);
  const p = s.players[me()], has = s.ball.mode === 'held' && s.ball.holder === p.id;
  const d = Math.hypot(hoopX(p.team) - p.x, p.z), dunk = has && d < dunkRange(p, true);
  text('btna', has ? (dunk ? 'Dunk' : 'Shoot') : 'Jump');
  text('blabel', !has ? 'Steal' : performance.now() < movedUntil ? moved : 'Dribble');
  $('btnb').classList.toggle('dribble', has);
  controls.dribbling = has;
  $('btna').classList.toggle('dunk', dunk);
  const pw = $('power');
  pw.hidden = !p.power;
  if (p.power) {
    const w = POWERS[p.power];
    pw.style.setProperty('--c', '#' + w.color.toString(16).padStart(6, '0'));
    pw.querySelector('path')!.setAttribute('d', w.icon);
    pw.querySelector('span')!.textContent = w.name;
    pw.querySelector('i')!.style.transform = `scaleX(${p.powerT / w.seconds})`;
  }
  const at = view.project(p.x, p.y + (p.power === 'giant' ? 3.5 : 2.45), p.z);
  $('me').style.transform = `translate(${at.x}px, ${at.y - 26}px)`;
  $('me').hidden = p.act === 'dunk' || p.act === 'hang';
  $('turbo').style.setProperty('--v', String(p.turbo));
  const shooting = has && p.act === 'shoot';
  $('meter').style.visibility = shooting ? 'visible' : 'hidden';
  if (shooting) $('meter').style.setProperty('--v', String(Math.min(1, p.actT / 0.66)));
}

// ---------- Main loop ----------
function localInput(): Input { return screen === 'game' ? controls.read() : noInput(); }

function runHost(dt: number) {
  if (!cur || !prev) return;
  if (mode === 'solo' && screen === 'paused') return;
  acc += Math.min(dt, 0.1) * timeScale(cur);
  const mine = localInput();
  while (acc >= DT) {
    acc -= DT;
    prev = structuredClone(cur);
    step(cur, [mine, mode === 'host' ? guestInput : null]);
    for (const e of cur.events) onEvent(e, cur);
    if (mode === 'host') {
      pending.push(...cur.events);
      if (++sendTick % 2 === 0 && host?.clear) { host.send({ t: 's', at: performance.now(), s: { ...cur, events: [] }, ev: pending }); pending = []; }
    }
    if (cur.phase === 'over' && !finished) gameOver(cur);
  }
  view.frame(prev, cur, acc / DT, dt, me());
  hud(cur);
}

const BUFFER = 70; // ms of delay that hides uneven delivery
function runGuest(dt: number) {
  const i = localInput();
  if (cur) {
    const p = cur.players[1];
    if (lastA && !i.a && p.act === 'shoot' && !p.used) rel = p.actT;
    if (i.a) rel = undefined;
  }
  if (rel !== undefined) i.rel = rel;
  if (++sendTick % 2 === 0 || i.a !== lastA) guest?.send({ t: 'in', i });
  lastA = i.a;
  if (offset === null || snaps.length < 2) return;
  const at = performance.now() - offset - BUFFER;
  while (snaps.length > 2 && snaps[1].at <= at) snaps.shift();
  const [a, b] = snaps;
  if (!cur) view.setMatch(b.s);
  prev = a.s;
  cur = b.s;
  for (const n of [a, b]) if (!n.done && (n.at <= at || n === a)) { n.done = true; for (const e of n.ev) onEvent(e, n.s); }
  const k = Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at || 1)));
  view.frame(a.s, b.s, k, dt, me());
  hud(b.s);
  if (b.s.phase === 'over' && !finished) gameOver(b.s);
}

let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'none') view.menu(char, dt);
  else {
    if (mode === 'guest') runGuest(dt); else runHost(dt);
    if (mode !== 'solo') {
      const quiet = now - heardAt;
      $('lag').hidden = quiet < 1500;
      if (quiet > 12_000) { if (mode === 'host') host?.kick(); else { goHome(); lobby('Connection lost', 'The other phone stopped answering.', null); } }
    } else $('lag').hidden = true;
  }
  requestAnimationFrame(loop);
}
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

checkInvite();
drawHome();
update();
if (import.meta.env.DEV) Object.assign(window, { hc: { state: () => cur, view } });
requestAnimationFrame(loop);
