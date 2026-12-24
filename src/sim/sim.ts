// The whole match as a pure, deterministic simulation. No DOM, no three.js.
// State is plain JSON so it can be sent to another phone as is.
import {
  BIG_BALL_SECONDS, CHARACTERS, COURT, DT, LEVELS, MATCH_SECONDS, MOVES, POWERS, POWER_IDS, RIM_Y, SHOT_CLOCK, THREE, hoopX, isMove,
} from './data';
import type { Act, Ball, GameEvent, GameState, Input, Move, Player } from './types';
import { think } from './ai';

export const BEST_RELEASE = 0.36;
/** Let go of the button before this and it was only a pump fake. The feet leave the floor here too. */
export const TAP = 0.16;
/** A dunk this late that leaves you ahead breaks the backboard and wins the game. */
export const FINISHER = 10;
const PERFECT = 0.05;
const GRAVITY = 14;
const BALL_R = 0.17;
const BALL_G = 13;
const REACH = 2.35;
const EARLY = 0.13; // how long a press waits for the player to be free to act

export function rand(s: GameState): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const emit = (s: GameState, e: GameEvent) => { s.events.push(e); };
export const playerScale = (p: Player) => (p.power === 'giant' ? 1.5 : 1);

export interface MatchOptions {
  size: 1 | 3;
  level: number;
  human: [boolean, boolean];
  /** Character index per player: all of team 0, then all of team 1. */
  chars: number[];
  seed: number;
  seconds?: number;
  /** Seconds at the start in which the computer does not steal or shove, for a first game. */
  gentle?: number;
}

export function newMatch(o: MatchOptions): GameState {
  const players: Player[] = [];
  for (let team = 0; team < 2; team++)
    for (let slot = 0; slot < o.size; slot++) {
      const id = team * o.size + slot;
      players.push({
        id, team, slot, char: o.chars[id], x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, face: 0,
        act: 'run', actT: 0, actDur: 0, ax: 0, az: 0, style: 0, used: false, hand: 1, edge: 0, turbo: 1, cool: 0, safe: 0, noCatch: 0,
        streak: 0, fire: 0, power: null, powerT: 0, pa: false, pb: false, bufA: 0, bufB: 0, ai: { side: 1, sideT: 0, rel: 0 },
        pts: 0, dunks: 0, blocks: 0, steals: 0,
      });
    }
  const s: GameState = {
    tick: 0, seed: o.seed | 0, size: o.size, level: o.level, calm: (o.seconds ?? MATCH_SECONDS) + 1 - (o.gentle ?? 0), human: o.human, ctl: [0, o.size],
    prev: [{ a: false, b: false }, { a: false, b: false }], phase: 'tip', phaseT: 0, rest: 0, next: 0, how: '', broken: -1,
    clock: o.seconds ?? MATCH_SECONDS, shotClock: SHOT_CLOCK, poss: -1, ot: 0, score: [0, 0], players,
    ball: { mode: 'loose', holder: -1, last: -1, target: -1, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, t: 0, dur: 0, made: false, pts: 0, gold: false, big: 0, tried: 0 },
    pickup: null, pickupT: 7, events: [],
  };
  tipOff(s);
  return s;
}

function tipOff(s: GameState) {
  s.phase = 'tip';
  s.phaseT = 0;
  s.poss = -1;
  s.shotClock = SHOT_CLOCK;
  for (const p of s.players) {
    const side = p.team === 0 ? -1 : 1;
    p.x = side * (p.slot === 0 ? 1.4 : 3.6);
    p.z = p.slot === 0 ? 0 : p.slot === 1 ? -3 : 3;
    p.y = p.vx = p.vy = p.vz = 0;
    p.face = -side * (Math.PI / 2);
    setAct(p, 'run');
  }
  Object.assign(s.ball, { mode: 'loose', holder: -1, last: -1, x: 0, y: 1.2, z: 0, vx: 0, vy: 0, vz: 0, t: 0 });
  s.ctl = [0, s.size];
}

function setAct(p: Player, act: Act, dur = 0) {
  p.act = act;
  p.actT = 0;
  p.actDur = dur;
  p.used = false;
}

/** Slow the clock down for the top of a big dunk. Applied by whoever drives the simulation. */
export function timeScale(s: GameState): number {
  if (s.broken >= 0 && s.phase === 'scored') return s.phaseT < 0.45 ? 0.3 : 1;
  for (const p of s.players)
    if (p.act === 'dunk' && p.actDur > 0.95) {
      const t = p.actT / p.actDur;
      if (t > 0.4 && t < 0.93) return 0.45;
    }
  return 1;
}

export function nearestFoe(s: GameState, p: Player): Player | null {
  let best: Player | null = null, bd = 1e9;
  for (const q of s.players) {
    if (q.team === p.team || q.act === 'down' || q.act === 'frozen' || q.act === 'stumble') continue;
    const d = dist(p, q);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/** Best pass: follows the stick if there is one, otherwise the most open teammate. */
export function openTeammate(s: GameState, p: Player, mx: number, mz: number): Player | null {
  let best: Player | null = null, bs = -1e9;
  const aim = Math.hypot(mx, mz) > 0.3;
  for (const q of s.players) {
    if (q.team !== p.team || q.id === p.id || q.act === 'down' || q.act === 'frozen') continue;
    const d = dist(p, q) || 1;
    const foe = nearestFoe(s, q);
    let v = Math.min(foe ? dist(foe, q) : 5, 5) * 0.5;
    if (aim) v += (((q.x - p.x) * mx + (q.z - p.z) * mz) / d) * 5;
    if (v > bs) { bs = v; best = q; }
  }
  return best;
}

export function dunkRange(p: Player, turbo: boolean): number {
  if (p.power === 'moon') return 10.5;
  const c = CHARACTERS[p.char];
  if (p.fire > 0) return 6 + c.dunk * 0.3;
  return turbo && p.turbo > 0.05 ? 3 + c.dunk * 0.5 : 1.5 + c.dunk * 0.12;
}

/** Whether pressing shoot right now is a dunk and not a jump shot. */
export function canDunk(p: Player, turbo: boolean): boolean {
  const hx = hoopX(p.team), d = Math.hypot(hx - p.x, p.z);
  const toward = (p.vx * (hx - p.x) - p.vz * p.z) / (d || 1);
  return d < 1.6 || (d < dunkRange(p, turbo) && toward > 1.5);
}

function nearestTo(s: GameState, team: number, at: { x: number; z: number }): number {
  let best = team * s.size, bd = 1e9;
  for (const p of s.players) {
    if (p.team !== team) continue;
    const d = dist(p, at) + (p.act === 'down' || p.act === 'frozen' ? 6 : 0);
    if (d < bd) { bd = d; best = p.id; }
  }
  return best;
}

function giveBall(s: GameState, p: Player) {
  const b = s.ball;
  // A jump or steal meant for the loose ball must not turn into a shot or spin.
  for (const q of s.players) q.bufA = q.bufB = 0;
  b.mode = 'held';
  b.holder = b.last = p.id;
  b.t = 0;
  b.vx = b.vy = b.vz = 0;
  s.ctl[p.team] = p.id;
  if (s.poss !== p.team) {
    s.poss = p.team;
    s.shotClock = SHOT_CLOCK;
    s.ctl[1 - p.team] = nearestTo(s, 1 - p.team, p);
  }
}

function dropBall(s: GameState, vx: number, vy: number, vz: number) {
  const b = s.ball;
  if (b.holder >= 0) {
    const h = s.players[b.holder];
    h.noCatch = 0.5;
    b.x = h.x; b.z = h.z;
    b.y = Math.max(b.y, h.y + 1);
  }
  b.mode = 'loose';
  b.holder = -1;
  b.t = 0;
  b.vx = vx; b.vy = vy; b.vz = vz;
}

function knockDown(s: GameState, p: Player, dx: number, dz: number, secs = 0.95) {
  if (s.ball.mode === 'held' && s.ball.holder === p.id) dropBall(s, dx * 3 + (rand(s) - 0.5) * 3, 4, dz * 3 + (rand(s) - 0.5) * 3);
  setAct(p, 'down', secs);
  p.vx = dx * 6;
  p.vz = dz * 6;
}

function endStreak(s: GameState, p: Player) {
  if (p.fire > 0) emit(s, { k: 'cold', p: p.id });
  p.streak = 0;
  p.fire = 0;
}

function addScore(s: GameState, p: Player, pts: number, how: string) {
  const b = s.ball;
  const total = b.gold ? pts * 2 : pts;
  s.score[p.team] += total;
  p.pts += total;
  if (b.gold) { if (p.power === 'gold') p.power = null; b.gold = false; }
  p.streak++;
  emit(s, { k: 'score', p: p.id, n: total, x: hoopX(p.team), z: 0, s: how, big: how === 'dunk' && p.actDur > 0.72 });
  s.how = how;
  if (how === 'dunk' && s.clock <= FINISHER && s.score[p.team] > s.score[1 - p.team]) {
    s.broken = p.team;
    emit(s, { k: 'shatter', p: p.id, x: hoopX(p.team), z: 0 });
  }
  if (p.streak === 2) emit(s, { k: 'warm', p: p.id });
  if (p.streak >= 3 && p.fire <= 0) { p.fire = 20; emit(s, { k: 'fire', p: p.id }); }
  s.phase = 'scored';
  s.phaseT = 0;
  s.rest = s.broken >= 0 ? 3.4 : how === 'dunk' ? 2 : 1.1; // only dunks get the full celebration
  s.next = 1 - p.team;
}

/** Chance that a jump shot released now goes in. */
export function shotChance(s: GameState, p: Player, release: number): number {
  const d = Math.hypot(hoopX(p.team) - p.x, p.z);
  if (p.power === 'gold' && d < 12) return 0.95;
  const c = CHARACTERS[p.char];
  let ch = d < 3 ? 0.74 : d < THREE ? 0.6 : d < 8.5 ? 0.46 : Math.max(0.04, 0.4 - (d - 8.5) * 0.06);
  ch += (c.shot - 3) * 0.05;
  const off = Math.abs(release - BEST_RELEASE);
  ch += off <= PERFECT ? 0.22 : 0.1 - off * 1.4;
  const foe = nearestFoe(s, p);
  if (foe) {
    const fd = dist(foe, p);
    if (fd < 2) ch -= (2 - fd) * (foe.y > 0.2 ? 0.26 : 0.13);
  }
  if (s.ball.big > 0) ch += 0.18;
  if (p.edge > 0) ch += 0.06;
  if (p.fire > 0) ch += 0.3;
  if (!s.human[p.team]) ch += LEVELS[s.level].aim;
  return clamp(ch, 0.03, 0.97);
}

function launch(b: Ball, tx: number, ty: number, tz: number, T: number) {
  b.vx = (tx - b.x) / T;
  b.vz = (tz - b.z) / T;
  b.vy = (ty - b.y + 0.5 * BALL_G * T * T) / T;
  b.dur = T;
  b.t = 0;
}

function releaseShot(s: GameState, p: Player, timing: number) {
  const b = s.ball;
  const hx = hoopX(p.team), d = Math.hypot(hx - p.x, p.z);
  const made = rand(s) < shotChance(s, p, timing);
  emit(s, { k: 'release', p: p.id, n: timing - BEST_RELEASE });
  if (Math.abs(timing - BEST_RELEASE) <= PERFECT) emit(s, { k: 'perfect', p: p.id });
  b.x = p.x; b.z = p.z; b.y = p.y + REACH;
  b.mode = 'shot';
  b.holder = -1;
  b.last = p.id;
  b.made = made;
  b.pts = d > THREE ? 3 : 2;
  b.gold = p.power === 'gold';
  b.tried = 0;
  const a = rand(s) * Math.PI * 2;
  const off = made ? 0 : 0.27;
  launch(b, hx + Math.cos(a) * off, RIM_Y + (made ? 0 : 0.12), Math.sin(a) * off, 0.72 + d * 0.055);
  p.used = true;
  p.noCatch = 0.6;
  emit(s, { k: 'shoot', p: p.id });
}

function startDunk(s: GameState, p: Player, d: number) {
  setAct(p, 'dunk', 0.5 + d * 0.085);
  p.ax = p.x;
  p.az = p.z;
  p.style = Math.floor(rand(s) * 5);
  p.vx = p.vz = 0;
  p.face = Math.atan2(hoopX(p.team) - p.x, -p.z);
  s.ball.tried = 0;
  emit(s, { k: 'takeoff', p: p.id, n: d });
}

/** The dribble move this direction gives: at the hoop, away from it, across, or not pushed. */
export function pickMove(p: Player, mx: number, mz: number): Move {
  const m = Math.hypot(mx, mz);
  if (m < 0.3) return 'hesi';
  const dx = hoopX(p.team) - p.x, to = (mx * dx - mz * p.z) / (m * (Math.hypot(dx, p.z) || 1));
  return to > 0.7 ? 'spin' : to < -0.5 ? 'stepback' : 'cross';
}

function startMove(s: GameState, p: Player, i: Input) {
  // A swipe of the right thumb decides, otherwise the stick does.
  const mx = i.dx ?? i.mx, mz = i.dz ?? i.mz;
  const k = pickMove(p, mx, mz), v = MOVES[k], m = Math.hypot(mx, mz) || 1;
  const dx = mx / m, dz = mz / m;
  setAct(p, k, v.secs);
  p.turbo = Math.max(0, p.turbo - v.turbo);
  p.safe = Math.max(p.safe, v.safe);
  p.cool = v.secs + 0.12;
  p.edge = v.secs + 0.5;
  // A crossover on the run keeps some of the run, so it cuts instead of stopping.
  const carry = k === 'cross' ? 0.5 : 0;
  p.vx = dx * v.speed + p.vx * carry;
  p.vz = dz * v.speed + p.vz * carry;
  if (k !== 'spin') {
    p.face = Math.atan2(hoopX(p.team) - p.x, -p.z);
    if (k !== 'stepback') p.hand = p.hand === 1 ? -1 : 1;
  }
  emit(s, { k: 'move', p: p.id, s: k });

  // Break the defender's ankles. Likely if caught reaching, or running the wrong way.
  const q = nearestFoe(s, p);
  if (!q || dist(p, q) > 2 || q.y > 0 || q.safe > 0 || q.power === 'giant' || !['run', 'steal', 'shove'].includes(q.act)) return;
  const wrong = k === 'hesi' ? Math.hypot(q.vx, q.vz) / 2 : -(q.vx * dx + q.vz * dz);
  if (rand(s) > (q.act !== 'run' ? 0.7 : 0.06 + clamp(wrong / 6, 0, 1) * 0.4)) return;
  setAct(q, 'stumble', 0.75);
  emit(s, { k: 'ankles', p: p.id, x: q.x, z: q.z });
}

function press(s: GameState, p: Player, i: Input, aDown: boolean, bDown: boolean) {
  const b = s.ball;
  const has = b.mode === 'held' && b.holder === p.id;
  if (aDown) {
    if (has) {
      const hx = hoopX(p.team), d = Math.hypot(hx - p.x, p.z);
      if (canDunk(p, i.t)) startDunk(s, p, d);
      else {
        setAct(p, 'shoot');
        p.vx *= 0.35; p.vz *= 0.35;
        p.face = Math.atan2(hx - p.x, -p.z);
      }
    } else {
      setAct(p, 'jump');
      p.vy = p.power === 'moon' ? 8.5 : 5.6 + CHARACTERS[p.char].guard * 0.12;
      emit(s, { k: 'jump', p: p.id });
    }
    return;
  }
  if (!bDown) return;
  if (has) {
    const mate = s.size > 1 && !i.t && i.dx === undefined ? openTeammate(s, p, i.mx, i.mz) : null;
    if (mate) {
      b.mode = 'pass';
      b.holder = -1;
      b.target = mate.id;
      b.t = 0;
      b.tried = 0;
      b.x = p.x; b.z = p.z; b.y = p.y + 1.4;
      p.noCatch = 0.3;
      p.face = Math.atan2(mate.x - p.x, mate.z - p.z);
      s.ctl[p.team] = mate.id;
      emit(s, { k: 'pass', p: p.id });
    } else if (p.turbo > 0.1 && p.cool <= 0) {
      startMove(s, p, i);
    }
    return;
  }
  // On defense, a tap far from the play jumps to a closer teammate instead.
  if (s.human[p.team] && s.size > 1 && b.holder >= 0) {
    const h = s.players[b.holder], n = nearestTo(s, p.team, h);
    if (h.team !== p.team && n !== p.id && dist(p, h) > 2.6) { s.ctl[p.team] = n; return; }
  }
  if (p.cool > 0) return;
  if (i.t && p.turbo > 0.2) {
    setAct(p, 'shove', 0.32);
    p.cool = 1.1;
    p.turbo = Math.max(0, p.turbo - 0.3);
  } else {
    setAct(p, 'steal', 0.28);
    p.cool = 0.55;
  }
}

function tryHands(s: GameState, p: Player) {
  // The contact part of a steal or shove, checked on every tick of the swing until it lands once.
  if (p.used || p.actT < 0.06) return;
  const reach = 1.35 * playerScale(p) + (p.power === 'magnet' ? 0.7 : 0);
  if (p.act === 'shove') {
    for (const q of s.players) {
      if (q.team === p.team || q.act === 'down' || q.act === 'dunk' || q.safe > 0 || q.power === 'giant') continue;
      if (dist(p, q) > reach) continue;
      p.used = true;
      const d = dist(p, q) || 1;
      emit(s, { k: 'shove', p: q.id, x: q.x, z: q.z });
      knockDown(s, q, (q.x - p.x) / d, (q.z - p.z) / d);
      return;
    }
    return;
  }
  const b = s.ball;
  if (b.mode !== 'held') return;
  const h = s.players[b.holder];
  if (h.team === p.team || h.safe > 0 || h.act === 'dunk' || h.y > 0.4 || dist(p, h) > reach) return;
  p.used = true;
  const c = CHARACTERS[p.char];
  const ch = h.act === 'frozen' ? 1 : p.power === 'magnet' ? 0.85 : 0.2 + c.guard * 0.055 + (b.big > 0 ? 0.3 : 0) - (h.fire > 0 ? 0.12 : 0);
  if (rand(s) < ch) {
    h.noCatch = 0.6;
    h.cool = Math.max(h.cool, 0.4);
    p.steals++;
    p.safe = 0.6;
    emit(s, { k: 'steal', p: p.id });
    giveBall(s, p);
  }
}

function tryBlock(s: GameState, p: Player) {
  const b = s.ball;
  if (p.y < 0.15) return;
  const bit = 1 << p.id, sc = playerScale(p), c = CHARACTERS[p.char];
  if (b.mode === 'shot') {
    const shooter = s.players[b.last];
    if (shooter.team === p.team || b.t > 0.4 || b.vy < 0 || b.tried & bit) return;
    if (dist(p, b) > 1.05 * sc || b.y > p.y + (REACH + 0.75) * sc) return;
    b.tried |= bit;
    if (rand(s) > 0.5 + c.guard * 0.08) return;
    endStreak(s, shooter);
  } else if (b.mode === 'held') {
    const h = s.players[b.holder];
    if (h.team === p.team || h.act !== 'dunk' || b.tried & bit) return;
    if (dist(p, h) > 1.15 * sc) return;
    b.tried |= bit;
    if (rand(s) > 0.16 + c.guard * 0.07 + (sc > 1 ? 0.3 : 0) - (h.fire > 0 ? 0.15 : 0)) return;
    endStreak(s, h);
    setAct(h, 'down', 0.8);
    h.vy = 0;
  } else return;
  p.blocks++;
  emit(s, { k: 'block', p: p.id, x: b.x, z: b.z });
  dropBall(s, -Math.sign(hoopX(1 - p.team)) * (5 + rand(s) * 3), 2, (rand(s) - 0.5) * 6);
  b.last = p.id;
}

function movePlayer(s: GameState, p: Player, i: Input) {
  p.actT += DT;
  p.cool = Math.max(0, p.cool - DT);
  p.safe = Math.max(0, p.safe - DT);
  p.noCatch = Math.max(0, p.noCatch - DT);
  p.edge = Math.max(0, p.edge - DT);
  if (p.fire > 0 && (p.fire -= DT) <= 0) endStreak(s, p);
  if (p.power && (p.powerT -= DT) <= 0) p.power = null;

  const has = s.ball.mode === 'held' && s.ball.holder === p.id;
  const c = CHARACTERS[p.char];
  let accel = 0, tx = 0, tz = 0;

  switch (p.act) {
    case 'run': case 'steal': case 'shove': {
      const m = Math.hypot(i.mx, i.mz);
      const boost = i.t && m > 0.2 && p.turbo > 0;
      const free = p.fire > 0 || p.power === 'bolt';
      let sp = 4.7 + c.speed * 0.26;
      if (boost) { sp *= 1.42; if (!free) p.turbo = Math.max(0, p.turbo - 0.34 * DT); }
      if (!boost) p.turbo = Math.min(1, p.turbo + 0.2 * DT);
      if (p.power === 'bolt') sp *= 1.35;
      if (p.power === 'giant') sp *= 0.95;
      if (has) sp *= p.edge > 0 ? 1.08 : 0.93;
      if (!s.human[p.team]) sp *= LEVELS[s.level].speed;
      const k = m > 1 ? 1 / m : 1;
      tx = i.mx * k * sp; tz = i.mz * k * sp;
      accel = 13;
      if (m > 0.15) p.face = turn(p.face, Math.atan2(i.mx, i.mz), 14 * DT);
      if (p.act !== 'run') {
        tryHands(s, p);
        if (p.actT >= p.actDur) setAct(p, 'run');
      }
      break;
    }
    case 'spin': case 'cross': case 'stepback': case 'hesi':
      tx = p.vx; tz = p.vz;
      if (p.actT >= p.actDur) setAct(p, 'run');
      break;
    case 'down': case 'frozen': case 'stumble':
      accel = p.act === 'frozen' ? 20 : 5;
      if (p.actT >= p.actDur) { p.safe = 0.8; setAct(p, 'run'); }
      break;
    case 'shoot':
      accel = 1.5;
      if (has && !i.a && p.y <= 0 && p.actT < TAP + 0.03) {
        setAct(p, 'fake', 0.3);
        emit(s, { k: 'fake', p: p.id });
        break;
      }
      if (has && !p.used && p.y <= 0 && p.vy <= 0 && p.actT >= TAP) {
        p.vy = 4.6;
        emit(s, { k: 'jump', p: p.id });
      }
      if (has && (!i.a || p.actT > 0.66)) {
        // Trust a remote phone's timing only within a plausible network delay.
        const seen = i.a || i.rel === undefined ? p.actT : clamp(i.rel, p.actT - 0.35, p.actT);
        releaseShot(s, p, seen);
      }
      break;
    case 'fake':
      accel = 6;
      if (p.actT < p.actDur) break;
      setAct(p, 'run');
      p.edge = 0.45;
      for (const q of s.players)
        if (has && q.team !== p.team && q.act === 'jump' && q.y > 0.1 && dist(p, q) < 2.6) {
          p.edge = 0.9;
          emit(s, { k: 'bit', p: p.id, x: q.x, z: q.z });
        }
      break;
    case 'jump': accel = 1.2; tx = p.vx; tz = p.vz; tryBlock(s, p); break;
    case 'dunk': return dunkStep(s, p);
    case 'hang':
      p.vx = p.vz = 0;
      if (p.actT < 0.35) return;
      setAct(p, 'jump');
      p.used = true;
      p.vy = 0;
      break;
  }
  const f = Math.min(1, accel * DT);
  p.vx += (tx - p.vx) * f;
  p.vz += (tz - p.vz) * f;
  p.x = clamp(p.x + p.vx * DT, -COURT.hx, COURT.hx);
  p.z = clamp(p.z + p.vz * DT, -COURT.hz, COURT.hz);
  if (p.y > 0 || p.vy > 0) {
    p.vy -= GRAVITY * DT;
    p.y += p.vy * DT;
    if (p.y <= 0) {
      p.y = p.vy = 0;
      if (p.act === 'jump' || p.act === 'shoot') setAct(p, 'run');
    }
  }
}

function turn(from: number, to: number, max: number) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + clamp(d, -max, max);
}

function dunkStep(s: GameState, p: Player) {
  const t = Math.min(1, p.actT / p.actDur);
  const hx = hoopX(p.team);
  const ex = hx - Math.sign(hx) * 0.5;
  const from = Math.hypot(hx - p.ax, p.az);
  p.x = p.ax + (ex - p.ax) * t;
  p.z = p.az * (1 - t);
  p.y = 1.0 * t + (0.45 + from * 0.17) * 4 * t * (1 - t);
  if (t < 1) return;
  const b = s.ball;
  p.dunks++;
  b.gold = p.power === 'gold';
  b.mode = 'loose';
  b.holder = -1;
  b.t = 0;
  b.x = hx; b.y = RIM_Y - 0.2; b.z = 0;
  b.vx = 0; b.vy = -9; b.vz = 0;
  addScore(s, p, from > THREE ? 3 : 2, 'dunk');
  setAct(p, 'hang');
}

function separate(s: GameState) {
  const ps = s.players;
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j];
      if (a.act === 'dunk' || b.act === 'dunk' || a.act === 'hang' || b.act === 'hang') continue;
      if ([a.act, b.act].some((k) => k === 'down' || k === 'stumble' || k === 'spin' || k === 'cross')) continue;
      const r = 0.42 * (playerScale(a) + playerScale(b));
      let dx = b.x - a.x, dz = b.z - a.z;
      let d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
      if (a.team !== b.team && (a.power === 'giant') !== (b.power === 'giant')) {
        const [g, v, k] = a.power === 'giant' ? [a, b, 1] : [b, a, -1];
        if (Math.hypot(g.vx, g.vz) > 3 && v.safe <= 0) {
          emit(s, { k: 'shove', p: v.id, x: v.x, z: v.z });
          knockDown(s, v, (dx / d) * k, (dz / d) * k);
          continue;
        }
      }
      const push = (r - d) / 2;
      a.x -= (dx / d) * push; a.z -= (dz / d) * push;
      b.x += (dx / d) * push; b.z += (dz / d) * push;
    }
}

function moveBall(s: GameState) {
  const b = s.ball;
  b.t += DT;
  b.big = Math.max(0, b.big - DT);
  const floor = b.big > 0 ? 0.45 : BALL_R;
  if (b.mode === 'held') {
    const p = s.players[b.holder], sc = playerScale(p);
    const rx = Math.cos(p.face), rz = -Math.sin(p.face);
    if (p.act === 'shoot' || p.act === 'fake' || p.act === 'dunk') { b.x = p.x; b.z = p.z; b.y = p.y + REACH * sc; return; }
    // A crossover or hesitation carries the ball low to the other hand.
    const swap = p.act === 'cross' || p.act === 'hesi';
    const k = swap ? Math.min(1, p.actT / p.actDur) : 1;
    const side = 0.38 * p.hand * (2 * k - 1), front = p.act === 'hesi' ? 0.05 : 0.3;
    b.x = p.x + (-rx * side + Math.sin(p.face) * front) * sc;
    b.z = p.z + (-rz * side + Math.cos(p.face) * front) * sc;
    if (swap) {
      b.y = floor + Math.abs(2 * k - 1) * 0.5 * sc;
      if (p.actT >= p.actDur / 2 && p.actT - DT < p.actDur / 2) emit(s, { k: 'bounce', x: b.x, z: b.z, n: 0.7 });
      return;
    }
    const rate = Math.hypot(p.vx, p.vz) > 1 ? 13 : 9;
    const was = Math.sin((b.t - DT) * rate), now = Math.sin(b.t * rate);
    b.y = floor + Math.abs(now) * 0.85 * sc;
    if (was * now < 0) emit(s, { k: 'bounce', x: b.x, z: b.z, n: 0.4 });
    return;
  }
  if (b.mode === 'pass') {
    const q = s.players[b.target];
    const dx = q.x - b.x, dy = q.y + 1.3 - b.y, dz = q.z - b.z, d = Math.hypot(dx, dy, dz);
    const sp = 15;
    b.vx = (dx / d) * sp; b.vy = (dy / d) * sp; b.vz = (dz / d) * sp;
    b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
    for (const p of s.players) {
      if (p.team === q.team || p.act === 'down' || p.act === 'frozen' || b.tried & (1 << p.id)) continue;
      if (dist(p, b) > (p.power === 'magnet' ? 2 : 0.6) * playerScale(p)) continue;
      b.tried |= 1 << p.id;
      if (p.power === 'magnet' || rand(s) < 0.2 + CHARACTERS[p.char].guard * 0.06) {
        p.steals++;
        emit(s, { k: 'steal', p: p.id });
        giveBall(s, p);
        return;
      }
    }
    if (q.act === 'down' || q.act === 'frozen' || b.t > 2) { b.mode = 'loose'; b.vx *= 0.3; b.vz *= 0.3; b.t = 0; }
    else if (d < 0.6) giveBall(s, q);
    return;
  }

  b.vy -= BALL_G * DT;
  b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;

  if (b.mode === 'shot') {
    if (b.t < b.dur) return;
    const shooter = s.players[b.last];
    if (b.made) {
      b.mode = 'loose';
      b.x = hoopX(shooter.team); b.z = 0;
      b.vx = b.vz = 0; b.vy = -4.5;
      b.t = 0;
      addScore(s, shooter, b.pts, b.pts === 3 ? 'three' : 'two');
    } else {
      endStreak(s, shooter);
      b.gold = false;
      const a = rand(s) * Math.PI * 2, v = 1.8 + rand(s) * 2.4;
      b.mode = 'loose';
      b.t = 0;
      b.vx = Math.cos(a) * v - Math.sign(b.x) * 1.6;
      b.vz = Math.sin(a) * v;
      b.vy = 3 + rand(s) * 2.2;
      emit(s, { k: 'rim', x: b.x, z: b.z });
      for (const t of [0, 1]) if (s.human[t as 0 | 1]) s.ctl[t] = nearestTo(s, t, b);
    }
    return;
  }

  // Loose ball: bounce on the floor and stay inside the cage.
  if (b.y < floor) {
    b.y = floor;
    if (b.vy < -1.2) emit(s, { k: 'bounce', x: b.x, z: b.z, n: Math.min(1, -b.vy / 8) });
    b.vy = b.vy < -1 ? -b.vy * 0.68 : 0;
    b.vx *= 0.86; b.vz *= 0.86;
  }
  if (Math.abs(b.x) > COURT.hx) { b.x = Math.sign(b.x) * COURT.hx; b.vx *= -0.6; }
  if (Math.abs(b.z) > COURT.hz) { b.z = Math.sign(b.z) * COURT.hz; b.vz *= -0.6; }
  if (s.phase !== 'live') return;

  let best: Player | null = null, bd = 1e9;
  for (const p of s.players) {
    if (p.act === 'down' || p.act === 'stumble' || p.act === 'frozen' || p.act === 'hang' || p.noCatch > 0) continue;
    const sc = playerScale(p), d = dist(p, b);
    if (p.power === 'magnet' && d < 4.5 && d > 0.3) {
      b.vx += ((p.x - b.x) / d) * 40 * DT;
      b.vz += ((p.z - b.z) / d) * 40 * DT;
    }
    if (d < 0.85 * sc && b.y < p.y + REACH * sc && d < bd) { bd = d; best = p; }
  }
  if (best) { best.safe = Math.max(best.safe, 0.35); giveBall(s, best); }
}

function pickups(s: GameState) {
  if (!s.pickup) {
    if ((s.pickupT -= DT) > 0) return;
    const kind = POWER_IDS[Math.floor(rand(s) * POWER_IDS.length)];
    s.pickup = { kind, x: (rand(s) - 0.5) * 13, z: (rand(s) - 0.5) * 9, t: 12 };
    emit(s, { k: 'spawn', x: s.pickup.x, z: s.pickup.z, s: kind });
    return;
  }
  const pk = s.pickup;
  pk.t -= DT;
  for (const p of s.players) {
    if (dist(p, pk) > 0.95 || p.y > 1.2 || p.act === 'down' || p.act === 'frozen') continue;
    emit(s, { k: 'power', p: p.id, s: pk.kind, x: pk.x, z: pk.z });
    if (pk.kind === 'freeze') {
      for (const q of s.players) if (q.team !== p.team && q.act !== 'dunk' && q.act !== 'hang') {
        if (s.ball.holder === q.id && (q.act === 'shoot' || q.act === 'fake')) dropBall(s, 0, 2, 0);
        setAct(q, 'frozen', 2.4);
      }
      emit(s, { k: 'freeze', p: p.id });
    } else if (pk.kind === 'bigball') s.ball.big = BIG_BALL_SECONDS;
    else {
      p.power = pk.kind;
      p.powerT = POWERS[pk.kind].seconds;
      if (pk.kind === 'bolt') p.turbo = 1;
    }
    pk.t = 0;
    break;
  }
  if (pk.t <= 0) { s.pickup = null; s.pickupT = 6 + rand(s) * 5; }
}

/** After a dunk the dunker gets a moment to show off, and after a winning one the rest of the game. */
const celebrating = (s: GameState, p: Player) => s.how === 'dunk' && p.id === s.ball.last && (s.phaseT < 1.5 || s.broken >= 0);

/** After a basket everyone jogs into place while the crowd goes wild. */
function resetInput(s: GameState, p: Player): Input {
  const back = p.team !== s.next;
  if (s.broken >= 0 || celebrating(s, p)) return { mx: 0, mz: 0, t: false, a: false, b: false };
  const side = -Math.sign(hoopX(s.next)); // the end where the basket was just made
  const tx = back ? side * (1.5 - p.slot) : p.slot === 0 ? side * 8.6 : side * 5;
  const tz = p.slot === 0 ? 0 : p.slot === 1 ? -3 : 3;
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  return d < 0.3 ? { mx: 0, mz: 0, t: false, a: false, b: false } : { mx: dx / d, mz: dz / d, t: back, a: false, b: false };
}

export function step(s: GameState, inputs: [Input | null, Input | null]) {
  s.events = [];
  s.tick++;
  s.phaseT += DT;
  if (s.phase === 'over') return;
  const b = s.ball;

  if (s.phase === 'tip') {
    if (s.phaseT < 1.6) return;
    s.phase = 'live';
    b.vy = 8.2;
    b.vz = (rand(s) - 0.5) * 1.2;
    b.vx = (rand(s) - 0.5) * 0.8;
    for (const p of s.players) p.noCatch = 0.55;
    emit(s, { k: 'go' });
  }

  for (const p of s.players) {
    let i: Input, aDown = false, bDown = false;
    const human = s.human[p.team] && s.ctl[p.team] === p.id;
    if (s.phase === 'scored') {
      i = resetInput(s, p);
      if (p.act === 'run' && celebrating(s, p)) p.face = turn(p.face, 0, 9 * DT); // to the camera
    }
    else if (human) {
      i = inputs[p.team] ?? { mx: 0, mz: 0, t: false, a: false, b: false };
      const pr = s.prev[p.team];
      aDown = i.a && !pr.a;
      bDown = i.b && !pr.b;
      // A swipe made a moment too early still counts once the last move is done.
      if (i.dx !== undefined && i.b && b.mode === 'held' && b.holder === p.id && p.cool <= 0) bDown = true;
      s.prev[p.team] = { a: i.a, b: i.b };
      p.bufA = aDown ? EARLY : Math.max(0, p.bufA - DT);
      p.bufB = bDown ? EARLY : Math.max(0, p.bufB - DT);
      aDown = p.bufA > 0;
      bDown = p.bufB > 0;
    } else {
      i = think(s, p);
      aDown = i.a && !p.pa;
      bDown = i.b && !p.pb;
    }
    p.pa = i.a;
    p.pb = i.b;
    if (p.act === 'run' && p.y <= 0 && (aDown || bDown)) { p.bufA = p.bufB = 0; press(s, p, i, aDown, bDown); }
    else if (p.act === 'fake' && b.holder === p.id && p.actT > 0.1 && (aDown || bDown)) { p.bufA = p.bufB = 0; press(s, p, i, aDown, bDown); }
    else if (isMove(p.act) && b.holder === p.id) {
      // Shooting out of a move: the press is remembered until the feet are set.
      p.used ||= aDown;
      if (p.used && p.actT >= p.actDur * 0.6) { p.bufA = p.bufB = 0; press(s, p, i, true, false); }
    }
    movePlayer(s, p, i);
  }
  separate(s);
  moveBall(s);
  if (s.phase === 'live') pickups(s);

  if (s.phase === 'scored') {
    if (s.phaseT > s.rest) {
      if (s.clock <= 0 || s.broken >= 0) return finish(s);
      s.phase = 'live';
      s.poss = -1;
      const p = s.players[nearestTo(s, s.next, { x: -hoopX(s.next), z: 0 })];
      if (p.act !== 'run') setAct(p, 'run');
      p.y = p.vy = 0;
      p.safe = 1.2;
      giveBall(s, p);
      emit(s, { k: 'whistle' });
    }
    return;
  }

  // A shot or dunk that left before the buzzer still counts.
  const inAir = b.mode === 'shot' || (b.mode === 'held' && ['dunk', 'shoot'].includes(s.players[b.holder].act));
  const was = s.clock;
  s.clock = Math.max(0, s.clock - DT);
  if (was > 0 && s.clock <= 0) emit(s, { k: 'buzzer' });
  if (s.clock <= 0 && !inAir) return finish(s);

  if (b.mode === 'held' && !inAir) {
    s.shotClock -= DT;
    if (s.shotClock <= 0) {
      emit(s, { k: 'shotclock' });
      const h = s.players[b.holder];
      const q = s.players[nearestTo(s, 1 - h.team, h)];
      if (q.act !== 'run') setAct(q, 'run');
      q.y = q.vy = 0;
      q.safe = 1.2;
      giveBall(s, q);
    }
  }
}

function finish(s: GameState) {
  if (s.score[0] === s.score[1]) {
    s.ot++;
    s.clock = 30;
    s.pickup = null;
    tipOff(s);
    emit(s, { k: 'overtime' });
  } else {
    s.phase = 'over';
    s.phaseT = 0;
  }
}

