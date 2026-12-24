import { COURT, DT, LEVELS, CHARACTERS, hoopX } from './data';
import type { GameState, Input, Player } from './types';
import { noInput } from './types';
import { BEST_RELEASE, TAP, dist, dunkRange, nearestFoe, openTeammate, rand } from './sim';

/** Chance of something that happens `rate` times a second happening this tick. */
const chance = (s: GameState, rate: number) => rand(s) < rate * DT;

function steer(p: Player, x: number, z: number, i: Input, stop = 0.25) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < stop) return d;
  const k = Math.min(1, d / 0.8);
  i.mx = (dx / d) * k;
  i.mz = (dz / d) * k;
  return d;
}

export function think(s: GameState, p: Player): Input {
  const i = noInput();
  // Teammates of a human always play at the middle level.
  const L = LEVELS[s.human[p.team] ? 1 : s.level];
  const b = s.ball;
  const hx = hoopX(p.team);
  const dir = Math.sign(hx);

  if (p.act === 'shoot') { i.a = p.actT < p.ai.rel; return i; }
  if (p.act !== 'run') return i;

  if ((p.ai.sideT -= DT) <= 0) {
    p.ai.side = rand(s) < 0.5 ? -1 : 1;
    p.ai.sideT = 0.7 + rand(s) * 1.2;
  }

  // Detour for a nearby power-up unless carrying the ball under pressure.
  const wantPickup = s.pickup && Math.hypot(s.pickup.x - p.x, s.pickup.z - p.z) < 3.5;

  if (b.mode === 'held' && b.holder === p.id) {
    const d = Math.hypot(hx - p.x, p.z);
    const foe = nearestFoe(s, p);
    const fd = foe ? dist(foe, p) : 99;
    const ahead = foe ? (foe.x - p.x) * dir > -0.3 && fd < 2.8 : false;
    steer(p, hx - dir * 0.4, 0, i);
    if (ahead && d > 2) {
      let side = p.ai.side;
      if (Math.abs(p.z) > COURT.hz - 1.6) side = -Math.sign(p.z);
      i.mx *= 0.75;
      i.mz = i.mz * 0.4 + side * 0.85;
    } else if (wantPickup && s.pickup && fd > 2.5) steer(p, s.pickup.x, s.pickup.z, i);
    i.t = p.turbo > 0.25 && (d < 7.5 || fd < 3 || p.turbo > 0.8);

    const c = CHARACTERS[p.char];
    const range = dunkRange(p, i.t);
    let shoot = false;
    if (d < range * 0.95) shoot = chance(s, fd < 1.1 ? 3 : 9);
    else if (d < 7.8 && d > 3 && fd > 1.4) shoot = chance(s, 0.7 + c.shot * 0.5);
    else if (d < 6) shoot = chance(s, 1);
    if (s.shotClock < 2.5 || s.clock < 1.2) shoot = shoot || chance(s, 8);
    if (shoot) {
      // Guarded closely, sometimes only pretend.
      const pretend = fd < 1.9 && s.shotClock > 3 && s.clock > 2 && rand(s) < L.fake;
      p.ai.rel = pretend ? TAP / 2 : Math.max(TAP + 0.04, BEST_RELEASE + (rand(s) + rand(s) - 1) * L.timing);
      i.a = true;
      return i;
    }
    if (s.size > 1 && chance(s, fd < 1.8 ? 1.7 : 0.25)) {
      const m = openTeammate(s, p, 0, 0);
      const mf = m && nearestFoe(s, m);
      if (m && (!mf || dist(mf, m) > fd)) { i.b = true; i.t = false; return i; }
    }
    if (fd < 1.9 && p.turbo > 0.35 && p.cool <= 0 && chance(s, L.dribble)) {
      // Push the stick for the move that suits the spot. Turbo keeps it from being a pass.
      const r = rand(s), ux = (hx - p.x) / d, uz = -p.z / d;
      const side = Math.abs(p.z) > COURT.hz - 1.8 ? -Math.sign(p.z) * dir : p.ai.side;
      const [f, l] = d > 3.5 && d < 8 && r < 0.3 ? [-1, 0] : r < 0.65 ? [0.1, side] : r < 0.8 ? [0, 0] : [1, 0];
      i.mx = ux * f - uz * l; i.mz = uz * f + ux * l;
      i.b = i.t = true;
    }
    return i;
  }

  if (b.mode === 'loose' || (b.mode === 'shot' && b.t > 0.35)) {
    const lead = b.mode === 'loose' ? 0.25 : 0;
    const tx = b.mode === 'shot' ? Math.sign(b.vx || 1) * 8.7 : b.x + b.vx * lead;
    const tz = b.mode === 'shot' ? p.ai.side * 1.1 : b.z + b.vz * lead;
    const mates = s.players.filter((q) => q.team === p.team).sort((m, n) => dist(m, b) - dist(n, b));
    if (mates.indexOf(p) < 2) {
      const d = steer(p, tx, tz, i, 0.1);
      i.t = d > 1.5 && p.turbo > 0.3;
      if (b.mode === 'loose' && d < 1 && b.y > 2.3 && b.vy < 0) i.a = chance(s, L.jump * 2);
      return i;
    }
  }

  const attacking = s.poss === p.team;
  if (attacking) {
    if (wantPickup && s.pickup) { steer(p, s.pickup.x, s.pickup.z, i); return i; }
    // Spread out: a wing on each side, whoever has the ball fills the middle.
    const holderSlot = b.holder >= 0 && s.players[b.holder].team === p.team ? s.players[b.holder].slot : 0;
    const wing = (p.slot - holderSlot + s.size) % s.size === 1 ? -1 : 1;
    const cut = p.ai.side > 0 && p.ai.sideT > 0.6;
    const d = steer(p, hx - dir * (cut ? 2.2 : 5.4), wing * (cut ? 1.6 : 4.1), i, 0.5);
    i.t = d > 5 && p.turbo > 0.5;
    return i;
  }

  // Defense: stay between your player and the hoop they attack.
  const man = s.players.find((q) => q.team !== p.team && q.slot === p.slot)!;
  const onBall = b.holder === man.id;
  if (!onBall && wantPickup && s.pickup) { steer(p, s.pickup.x, s.pickup.z, i); return i; }
  const gx = hoopX(man.team), dx = gx - man.x, dz = -man.z, dl = Math.hypot(dx, dz) || 1;
  const gap = Math.min(onBall ? 1.05 : 2.2, dl * 0.6);
  const lag = 1.2 - L.speed; // easier levels react to where you were
  const tx = man.x - man.vx * lag * 0.5 + (dx / dl) * gap;
  const tz = man.z - man.vz * lag * 0.5 + (dz / dl) * gap;
  const d = steer(p, tx, tz, i, 0.2);
  i.t = d > 2.2 && p.turbo > 0.3;
  const md = dist(man, p);
  if (onBall && s.clock < s.calm) {
    const maybe = man.act === 'fake' || (man.act === 'shoot' && man.actT < TAP);
    if (maybe && md < 2.1) i.a = chance(s, L.bite);
    else if ((man.act === 'shoot' || man.act === 'dunk') && md < 2.1 && man.actT > 0.08) i.a = chance(s, L.jump);
    else if (md < 1.35 && p.cool <= 0 && man.act === 'run') {
      if (chance(s, L.shove) && p.turbo > 0.4) { i.b = true; i.t = true; }
      else if (chance(s, L.steal)) { i.b = true; i.t = false; }
    }
  }
  return i;
}
