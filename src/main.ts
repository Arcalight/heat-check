import '@fontsource/saira-condensed/latin-800.css';
import '@fontsource/unbounded/latin-800.css';
import '@fontsource/rubik/latin-500.css';
import '@fontsource/rubik/latin-600.css';
import './style.css';
import qrcode from 'qrcode-generator';
import { BIG_BALL_SECONDS, CHARACTERS, DT, LEVELS, MOVES, POWERS, hoopX, type PowerId } from './sim/data';
import { BEST_RELEASE, canDunk, dunkRange, newMatch, step, timeScale } from './sim/sim';
import { noInput, type GameEvent, type GameState, type Input, type Move, type Player } from './sim/types';
import { View } from './view/view';
import { TEAM_COLORS } from './view/theme';
import { Controls } from './input';
import { Guest, Host } from './net/room';
import { cleanProfile, loadProfile, recordResult, saveProfile, type Profile } from './profile';
import { Designer } from './designer';
import * as audio from './audio';
import { updateIfOld } from './update';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Screen = 'home' | 'gear' | 'lobby' | 'game' | 'paused' | 'over';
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
let wantMine = false; // who has asked for a rematch
let wantTheirs = false;
let rivalInMenu = false;
const me = () => (mode === 'guest' ? 1 : 0);
const online = () => mode === 'host' || mode === 'guest';
/** Someone without a nickname goes by their character, so two new players aren't both "Player". */
const myName = () => (profile.name === 'Player' ? CHARACTERS[char].name : profile.name);
const myCard = (): Profile => ({ ...profile, name: myName() });
function meet(who: Profile) { rival = who.name === myName() ? { ...who, name: `${who.name.slice(0, 10)} 2` } : who; }
const tell = (m: { t: 'again' } | { t: 'menu'; on: boolean }) => { if (mode === 'host') host?.send(m); else if (mode === 'guest') guest?.send(m); };

function show(s: Screen) {
  screen = s;
  document.body.dataset.screen = s;
  if (s === 'home') placeFeet();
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
  placeFeet();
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

/** Where the character stands: on top of their card, a little right of its middle when sideways, clear of the title. */
let feet = { x: 0, y: 0 };
function placeFeet() {
  const r = document.querySelector('.card')!.getBoundingClientRect();
  if (r.width) feet = { x: r.left + r.width / 2 + (innerWidth > innerHeight ? 34 : 0), y: r.top - 12 };
}
new ResizeObserver(placeFeet).observe(document.querySelector('.card')!);
addEventListener('resize', placeFeet);

const designer = new Designer((gear) => { profile = { ...profile, gear }; saveProfile(profile); }, audio.click);
$('gearbtn').onclick = () => { audio.click(); designer.open(profile.gear, char, CHARACTERS[char].name); show('gear'); };
$('geardone').onclick = () => { audio.click(); show('home'); };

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
  wantMine = wantTheirs = rivalInMenu = false;
  const fresh = profile.wins + profile.losses === 0;
  if (m !== 'guest') {
    let foe = guestChar;
    if (m === 'solo') { do foe = Math.floor(Math.random() * CHARACTERS.length); while (foe === char); rival = { ...cleanProfile({}), name: CHARACTERS[foe].name }; }
    cur = newMatch({ size: 1, level, human: [true, m === 'host'], chars: [char, foe], seed: (Math.random() * 2 ** 31) | 0, gentle: m === 'solo' && fresh ? 20 : 0 });
    prev = structuredClone(cur);
    view.setMatch(cur, [profile.gear, rival.gear]);
  } else { cur = prev = null; snaps = []; offset = null; }
  $('n0').textContent = m === 'guest' ? rival.name : myName();
  $('n1').textContent = m === 'guest' ? myName() : rival.name;
  show('game');
  // Someone who played before there were dribble moves or pump fakes still gets those tips.
  lessons = makeLessons().filter((l) => fresh || (l.id === 'dribble' && !localStorage.getItem('hc-moves')) || (l.id === 'fake' && !localStorage.getItem('hc-fake')));
  text('hint', '');
  verdict = null;
  $('call').classList.remove('go');
  keepAwake();
}
function keepAwake() {
  void (navigator as Navigator & { wakeLock?: { request(k: string): Promise<unknown> } }).wakeLock?.request('screen').catch(() => {});
}

// ---------- First game: each tip waits for its moment and goes away once done ----------
interface Lesson { id: string; text: string; when: (s: GameState, p: Player, has: boolean) => boolean; seen?: number }
let lessons: Lesson[] = [];
let walked = 0;
let shownAt = 0; // when the tip on screen was last drawn
const TIP_MS = 8000; // enough to read it, then it stops nagging
function makeLessons(): Lesson[] {
  walked = 0;
  const touch = matchMedia('(pointer: coarse)').matches, hoop = mode === 'guest' ? 'blue' : 'pink';
  const dist = (p: Player) => Math.hypot(hoopX(p.team) - p.x, p.z);
  return [
    { id: 'move', text: touch ? 'Drag the Move stick. Push it further for turbo.' : 'Move with the arrow keys. Hold Shift for turbo.', when: () => true },
    { id: 'power', text: 'Run through the glowing circle to grab a power-up.', when: (s) => !!s.pickup },
    { id: 'dribble', text: touch ? 'Swipe your right thumb to dribble past them. Each way is a different move.' : 'Press J with an arrow key to dribble past them.', when: (s, p, has) => has && s.players.some((q) => q.team !== p.team && Math.hypot(q.x - p.x, q.z - p.z) < 3) },
    { id: 'shoot', text: `You score on the ${hoop} hoop. Hold ${touch ? 'Shoot' : 'Space'}, then let go in the green.`, when: (_, p, has) => has && dist(p) < 9 },
    { id: 'fake', text: `Tap ${touch ? 'Shoot' : 'Space'} to pump fake. Hold it to really shoot.`, when: (s, p, has) => has && s.players.some((q) => q.team !== p.team && Math.hypot(q.x - p.x, q.z - p.z) < 3) },
    { id: 'goal', text: `Take the ball to the ${hoop} hoop.`, when: (_, p, has) => has && dist(p) >= 9 },
    { id: 'dunk', text: `To dunk, run at the hoop with turbo and press ${touch ? 'Shoot' : 'Space'}.`, when: (_, __, has) => has },
    { id: 'steal', text: `Get close and tap ${touch ? 'Steal' : 'J'} to take the ball.`, when: (s, p, has) => !has && s.poss === 1 - p.team },
  ];
}
const learned = (id: string) => { lessons = lessons.filter((l) => l.id !== id); };
function learn(e: GameEvent) {
  if (!lessons.length || (e.p !== me() && e.k !== 'score')) return;
  if (e.k === 'power') learned('power');
  if (e.k === 'move') { learned('dribble'); localStorage.setItem('hc-moves', '1'); }
  if (e.k === 'fake') { learned('fake'); localStorage.setItem('hc-fake', '1'); }
  if (e.k === 'release' || e.k === 'takeoff') { learned('shoot'); learned('goal'); }
  if (e.k === 'takeoff') learned('dunk');
}
function teach(s: GameState, p: Player, i: Input, has: boolean) {
  if (!lessons.length) return text('hint', '');
  if (Math.hypot(i.mx, i.mz) > 0.3 && ++walked > 45) learned('move');
  if (i.b && !has) learned('steal');
  const tip = s.phase === 'live' || s.phase === 'tip' ? lessons.find((l) => l.when(s, p, has)) : undefined, now = performance.now();
  if (tip) tip.seen = (tip.seen ?? 0) + Math.min(100, now - shownAt);
  shownAt = now;
  text('hint', tip?.text ?? '');
  if (tip && tip.id !== 'move' && tip.seen! > TIP_MS) learned(tip.id);
}

// ---------- Playing a friend ----------
function lobby(title: string, text: string, part: 'invite' | 'codeform' | 'wait' | 'next' | null) {
  $('lobbytitle').textContent = title;
  $('lobbytext').textContent = text;
  $('invite').hidden = part !== 'invite';
  $('codeform').hidden = part !== 'codeform';
  $('spin').hidden = part !== 'wait';
  $('next2').hidden = part !== 'next';
  show('lobby');
}
let link = '';
function openRoom() {
  audio.unlockAudio();
  lobby('Play a friend', 'Setting up your game…', 'wait');
  host = new Host({
    message: (m) => {
      heardAt = performance.now();
      if (m.t === 'hi') { guestChar = m.char; meet(m.who); host?.send({ t: 'start', who: myCard() }); begin('host'); }
      else if (m.t === 'in') guestInput = m.i;
      else if (m.t === 'menu') rivalInMenu = m.on;
      else if (m.t === 'again' && finished) theyWantMore();
    },
    closed: () => { if (mode === 'host') { goHome(); lobby('Game over', `${rival.name} left the game.`, 'next'); } },
    failed: (why) => { goHome(); lobby('No connection', why, 'next'); },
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
    if (navigator.share) await navigator.share({ title: 'Heat Check', text: `${myName()} wants a 1v1. Tap to play:`, url: link });
    else { await navigator.clipboard.writeText(link); b.textContent = 'Link copied'; setTimeout(() => (b.textContent = 'Send link'), 1800); }
  } catch { /* the person closed the share sheet */ }
};
function joinRoom(code: string, typed = false) {
  audio.unlockAudio();
  guest?.close();
  const since = performance.now();
  lobby('Joining', `Looking for game ${code}…`, 'wait');
  guest = new Guest(code, {
    open: () => { lobby('Joining', 'Found it. Starting…', 'wait'); guest?.send({ t: 'hi', char, who: myCard() }); },
    waiting: () => {
      if (typed && performance.now() - since > 5000) {
        // Ask once, and leave whatever they are typing alone after that.
        if ($('codeform').hidden) lobby('Joining', `Can't find game ${code}. Check the letters and try again, or wait if your friend is just switching back.`, 'codeform');
        return;
      }
      $('lobbytext').textContent = 'Your friend\'s game isn\'t open right now. Ask them to switch back to it. Still trying…';
    },
    message: (m) => {
      heardAt = performance.now();
      if (m.t === 'start') { meet(cleanProfile(m.who)); history.replaceState(null, '', location.pathname); begin('guest'); }
      else if (m.t === 's' && mode === 'guest') {
        const o = heardAt - m.at;
        // Follow the fastest delivery seen, drifting up slowly in case the clocks wander.
        offset = offset === null ? o : Math.min(o, offset + 0.05);
        snaps.push({ at: m.at, s: m.s, ev: m.ev, done: false });
        if (snaps.length > 90) snaps.shift();
      } else if (m.t === 'menu') rivalInMenu = m.on;
      else if (m.t === 'again') { if (finished) theyWantMore(); }
      else if (m.t === 'full') { goHome(); lobby('Game is full', 'Two people are already playing. Ask for a new link.', 'next'); }
      else if (m.t === 'bye') { goHome(); lobby('Game over', `${rival.name} left the game.`, 'next'); }
    },
    closed: () => { goHome(); lobby('Connection lost', 'The game ended because the phones lost each other.', 'next'); },
    failed: (why) => { goHome(); lobby('No connection', why, 'next'); },
  });
}
const codeFromUrl = () => /^#join=([A-Za-z]{4})$/.exec(location.hash)?.[1].toUpperCase() ?? '';
function checkInvite() {
  const c = codeFromUrl();
  $('join').hidden = !c;
  $('friend').hidden = !!c;
}
addEventListener('hashchange', checkInvite);

$('friend').onclick = $('lobbyfriend').onclick = openRoom;
$('join').onclick = () => joinRoom(codeFromUrl());
$('solo').onclick = $('lobbysolo').onclick = () => { audio.unlockAudio(); begin('solo'); };
$('codebtn').onclick = () => lobby('Join a friend', 'Type the four letters on their screen.', 'codeform');
$<HTMLFormElement>('codeform').onsubmit = (e) => {
  e.preventDefault();
  const v = $<HTMLInputElement>('codein').value.trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(v)) { $<HTMLInputElement>('codein').blur(); joinRoom(v, true); } else $('lobbytext').textContent = 'The code is four letters.';
};
$('lobbyback').onclick = () => { goHome(); checkInvite(); };

// ---------- Pause and game over ----------
$('pause').onclick = () => {
  $('pausetitle').textContent = mode === 'solo' ? 'Paused' : 'The game is still running!';
  $('quit').textContent = 'Leave game';
  tell({ t: 'menu', on: true });
  show('paused');
};
$('resume').onclick = () => { tell({ t: 'menu', on: false }); show(finished ? 'over' : 'game'); };
$('quit').onclick = () => {
  const ask = `Tap again to leave. It ends the game for ${rival.name} too.`;
  if (online() && !finished && $('quit').textContent !== ask) $('quit').textContent = ask;
  else goHome();
};
$('home2').onclick = goHome;
const speakers = [$('sound'), $('mute')];
function drawSound() {
  for (const b of speakers) {
    b.classList.toggle('off', audio.isMuted());
    b.querySelector('span')!.textContent = audio.isMuted() ? 'Sound off' : 'Sound on';
    b.setAttribute('aria-pressed', String(!audio.isMuted()));
  }
}
for (const b of speakers) b.onclick = () => {
  audio.setMuted(!audio.isMuted());
  drawSound();
  if (audio.isMuted() || !/iPhone/.test(navigator.userAgent)) return;
  b.querySelector('span')!.textContent = 'On. Can\u2019t hear it? Turn off silent mode'; // silent mode mutes the game too
  setTimeout(drawSound, 5000);
};
drawSound();
$('again').onclick = () => {
  if (mode === 'solo') begin('solo');
  else if (!wantMine) {
    wantMine = true;
    tell({ t: 'again' });
    if (wantTheirs) rematch();
    else { $('overnote').textContent = `Waiting for ${rival.name} to say yes…`; $<HTMLButtonElement>('again').disabled = true; }
  }
};
function theyWantMore() {
  wantTheirs = true;
  if (wantMine) rematch();
  else { $('overnote').textContent = `${rival.name} wants a rematch!`; $('again').textContent = 'Rematch'; }
}
/** Both said yes. The host starts it and the guest waits to be told. */
function rematch() { if (mode === 'host') { host?.send({ t: 'start', who: myCard() }); begin('host'); } }
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo' && screen === 'game' && !finished) $('pause').click(); });

function gameOver(s: GameState) {
  finished = true;
  const m = me(), won = s.score[m] > s.score[1 - m];
  profile = recordResult(profile, won);
  saveProfile(profile);
  audio.finish(won);
  text('hint', '');
  $('again').textContent = 'Play again';
  $<HTMLButtonElement>('again').disabled = false;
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
  for (const p of [s.players[m], s.players[1 - m]]) row('td', [p.team === m ? myName() : rival.name, p.dunks, p.blocks, p.steals]);
  $('overnote').textContent = won && profile.streak > 1 ? `${profile.streak} wins in a row.` : '';
  if (wantTheirs) theyWantMore();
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
  c.classList.toggle('long', weight > 1);
  c.classList.remove('go');
  void c.offsetWidth;
  c.classList.add('go');
}
const any = (a: string[]) => a[Math.floor(Math.random() * a.length)];
const nameOf = (id: number) => (id === me() ? myName() : rival.name);

function onEvent(e: GameEvent, s: GameState, all: GameEvent[]) {
  view.event(e, s);
  learn(e);
  audio.playEvent(e);
  const mine = e.p === me(), hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
  switch (e.k) {
    case 'go': call('Tip off!'); break;
    case 'score': {
      // Say everything about a basket at once, so nothing is left to cover the next play.
      const who = nameOf(e.p!), has = (k: string) => all.some((x) => x.k === k);
      if (has('fire')) call('Heat check!', `+${e.n} ${who} is on fire`, '#ffa04a', 2);
      else call(any(LINES[e.s as 'dunk' | 'three' | 'two']), `+${e.n} ${who}${has('warm') ? ', heating up' : ''}`, hex(TEAM_COLORS[e.p!]));
      if (e.s === 'dunk') navigator.vibrate?.(60);
      break;
    }
    case 'block': call(any(LINES.block), `${nameOf(e.p!)} blocked it`); navigator.vibrate?.(30); break;
    case 'steal': call(mine ? any(LINES.steal) : 'Robbed!', `${nameOf(e.p!)} took the ball`); break;
    case 'shove': call(any(LINES.shove), `${nameOf(e.p!)} hit the floor`); navigator.vibrate?.(40); break;
    case 'move': if (mine) { moved = MOVES[e.s as Move].name; movedUntil = performance.now() + 650; } break; // the button names it
    case 'bit': call('Got \'em!', mine ? '' : `${nameOf(e.p!)} faked you out`); break;
    case 'shatter': call('Shattered!', `${nameOf(e.p!)} wins it with a dunk`, '#ffa04a', 2); navigator.vibrate?.([80, 40, 160]); break;
    case 'ankles': call('Ankles!', mine ? '' : `${nameOf(e.p!)} shook you`); navigator.vibrate?.(30); break;
    case 'power': { const p = POWERS[e.s as PowerId]; call(p.name, mine ? p.blurb : `${nameOf(e.p!)} got it`, hex(p.color), 2); break; }
    case 'release': {
      if (!mine) break;
      const off = e.n!, good = Math.abs(off) <= 0.05;
      verdict = { word: good ? 'Perfect!' : off < 0 ? 'Early' : 'Late', good, at: Math.min(1, (off + BEST_RELEASE) / 0.66), until: performance.now() + 650 };
      break;
    }
    case 'shotclock': call('Too slow!', 'Shot clock ran out'); break;
    case 'overtime': call('Overtime!', '30 more seconds', '#ffa04a', 2); break;
    case 'buzzer': call('Time!', '', '#ffffff', 2); break;
  }
}

// ---------- HUD ----------
function text(id: string, v: string) { const e = $(id); if (e.textContent !== v) e.textContent = v; }
let verdict: { word: string; good: boolean; at: number; until: number } | null = null;
let acting = false;
let lastTick = 99;
/** A labelled power-up with its time running down. */
function chip(id: string, kind: PowerId | null, left: number) {
  const e = $(id);
  e.hidden = !kind;
  if (!kind) return;
  const w = POWERS[kind];
  e.style.setProperty('--c', '#' + w.color.toString(16).padStart(6, '0'));
  e.querySelector('path')!.setAttribute('d', w.icon);
  e.querySelector('span')!.textContent = w.name;
  e.querySelector('i')!.style.transform = `scaleX(${left})`;
}
/** Points at something that is off the side of the screen. */
function edge(id: string, show: boolean, x: number, y: number, z: number, color: number, drop = 0) {
  const e = $(id), at = show ? view.project(x, y, z) : null;
  e.hidden = !at || (at.x > 0 && at.x < innerWidth);
  if (e.hidden) return;
  const left = at!.x <= 0;
  e.classList.toggle('left', left);
  e.style.setProperty('--c', '#' + color.toString(16).padStart(6, '0'));
  e.style.transform = `translate(${left ? 32 : innerWidth - 32}px, ${Math.max(150, Math.min(innerHeight * 0.5, at!.y)) + drop}px)`;
}
function hud(s: GameState) {
  text('s0', String(s.score[0])); text('s1', String(s.score[1]));
  const c = Math.ceil(s.clock);
  text('clock', s.clock < 10 && s.clock > 0 ? s.clock.toFixed(1) : `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`);
  // Count down the last seconds out loud.
  const left = s.phase === 'live' ? Math.ceil(Math.min(s.clock, s.ball.mode === 'held' ? s.shotClock : 99)) : 99;
  if (left !== lastTick && left <= 5 && left > 0) audio.tick(left === 1);
  lastTick = left;
  text('shotclock', s.phase === 'live' && s.shotClock < 6 ? `Shoot! ${Math.ceil(s.shotClock)}` : s.ot ? 'Overtime' : '');
  for (const q of s.players) {
    const side = document.querySelector<HTMLElement>(`.t${q.team}`)!;
    side.classList.toggle('lit', q.fire > 0);
    side.classList.toggle('has', !!q.power);
    side.style.setProperty('--f', String(q.fire / 20));
    if (q.power) {
      side.style.setProperty('--c', '#' + POWERS[q.power].color.toString(16).padStart(6, '0'));
      side.querySelector('path')!.setAttribute('d', POWERS[q.power].icon);
    }
  }
  const p = s.players[me()], has = s.ball.mode === 'held' && s.ball.holder === p.id;
  const d = Math.hypot(hoopX(p.team) - p.x, p.z), i = localInput();
  // Mid-move the labels stay as they were when the move began.
  if (p.act === 'run' || has !== acting) {
    const dunk = has && canDunk(p, i.t), near = has && !dunk && d < dunkRange(p, true);
    text('btna', has ? (dunk ? 'Dunk' : 'Shoot') : 'Jump');
    $('btna').classList.toggle('dunk', dunk);
    if (near) $('btna').dataset.tip = 'turbo to dunk'; else delete $('btna').dataset.tip;
  }
  acting = has;
  text('blabel', !has ? 'Steal' : performance.now() < movedUntil ? moved : 'Dribble');
  $('btnb').classList.toggle('dribble', has);
  controls.dribbling = has;
  chip('power', p.power, p.power ? p.powerT / POWERS[p.power].seconds : 0);
  chip('bigball', s.ball.big > 0 ? 'bigball' : null, s.ball.big / BIG_BALL_SECONDS);
  edge('tohoop', has && s.phase === 'live', hoopX(p.team), 3, 0, TEAM_COLORS[p.team]);
  if (s.pickup) $('topower').querySelector('path')!.setAttribute('d', POWERS[s.pickup.kind].icon);
  edge('topower', !!s.pickup, s.pickup?.x ?? 0, 1, s.pickup?.z ?? 0, s.pickup ? POWERS[s.pickup.kind].color : 0, $('tohoop').hidden ? 0 : 50);

  const shooting = has && p.act === 'shoot';
  if (shooting || (verdict && performance.now() > verdict.until)) verdict = null;
  const at = view.project(p.x, p.y + (p.power === 'giant' ? 3.3 : 2.25), p.z);
  $('me').style.transform = `translate(${Math.max(62, Math.min(innerWidth - 62, at.x))}px, ${Math.max(86, at.y)}px) translateY(-100%)`;
  $('me').hidden = p.act === 'dunk' || p.act === 'hang';
  $('turbo').style.setProperty('--v', String(p.turbo));
  $('meter').hidden = !shooting && !verdict;
  $('call').classList.toggle('aside', shooting || !!verdict); // the meter comes first
  $('meter').style.setProperty('--v', String(verdict ? verdict.at : Math.min(1, p.actT / 0.66)));
  text('verdict', verdict?.word ?? '');
  $('verdict').style.color = verdict?.good ? '#8dff7a' : '#fff';
  teach(s, p, i, has);
}

// ---------- Main loop ----------
function localInput(): Input { return screen === 'game' ? controls.read() : noInput(); }

function runHost(dt: number) {
  if (!cur || !prev) return;
  if (mode === 'solo' && screen === 'paused') return;
  // Hold the game while the other phone is away, say for a text message.
  if (mode === 'host' && performance.now() - heardAt > 1500 && !finished) { view.frame(prev, cur, 1, dt, me()); hud(cur); return; }
  acc += Math.min(dt, 0.1) * timeScale(cur);
  const mine = localInput();
  while (acc >= DT) {
    acc -= DT;
    prev = structuredClone(cur);
    step(cur, [mine, mode === 'host' ? guestInput : null]);
    for (const e of cur.events) onEvent(e, cur, cur.events);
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
  if (!cur) view.setMatch(b.s, [rival.gear, profile.gear]);
  prev = a.s;
  cur = b.s;
  for (const n of [a, b]) if (!n.done && (n.at <= at || n === a)) { n.done = true; for (const e of n.ev) onEvent(e, n.s, n.ev); }
  const k = Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at || 1)));
  view.frame(a.s, b.s, k, dt, me());
  hud(b.s);
  if (b.s.phase === 'over' && !finished) gameOver(b.s);
}

const AWAY = 30_000; // how long to wait for a silent phone
let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (screen === 'gear') { designer.tick(dt); view.design(designer.showing, designer.turn, designer.tilt, dt); }
  else if (mode === 'none') view.menu(char, profile.gear, feet, dt);
  else {
    if (mode === 'guest') runGuest(dt); else runHost(dt);
    if (mode !== 'solo') {
      const quiet = now - heardAt;
      $('lag').hidden = quiet < 1500 && !rivalInMenu;
      text('lag', quiet >= 1500 ? `Waiting for ${rival.name} to come back… ${Math.max(0, Math.ceil((AWAY - quiet) / 1000))}` : `${rival.name} is in the menu`);
      if (quiet > AWAY) { if (mode === 'host') host?.kick(); else { goHome(); lobby('Connection lost', 'The other phone stopped answering.', null); } }
    } else $('lag').hidden = true;
  }
  requestAnimationFrame(loop);
}
// Phones silence audio and drop the screen lock after a call or an app switch, so ask again.
// Only the end of a touch counts as permission, and in a game no click follows it.
for (const n of ['touchend', 'click', 'keydown']) document.addEventListener(n, () => audio.unlockAudio(), { capture: true });
// Every menu button makes a sound, except those that already have their own.
document.addEventListener('click', (e) => { if ((e.target as Element).closest?.('.big, .link, #pause')) audio.click(); }, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { audio.sleepAudio(); return; }
  audio.unlockAudio(); // works on its own on some phones, otherwise the next tap does it
  heardAt = performance.now(); // the other phone wasn't silent, this one was asleep
  if (mode !== 'none') keepAwake();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

checkInvite();
drawHome();
update();
if (import.meta.env.DEV) Object.assign(window, { hc: { state: () => cur, view } });
requestAnimationFrame(loop);
