import { describe, expect, it } from 'vitest';
import { newMatch, step, shotChance, BEST_RELEASE } from '../src/sim/sim';
import { COURT } from '../src/sim/data';
import { noInput, type GameState, type Input } from '../src/sim/types';

const make = (size: 1 | 3, seed: number, level = 1, human: [boolean, boolean] = [false, false]) =>
  newMatch({ size, level, human, seed, chars: size === 1 ? [6, 6] : [0, 1, 2, 3, 4, 5] });

function play(s: GameState, counts: Record<string, number> = {}) {
  let n = 0;
  while (s.phase !== 'over' && n++ < 60 * 600) {
    step(s, [null, null]);
    for (const e of s.events) counts[e.k + (e.k === 'score' ? ':' + e.s : '')] = (counts[e.k + (e.k === 'score' ? ':' + e.s : '')] ?? 0) + 1;
    for (const p of s.players) {
      if (!Number.isFinite(p.x + p.y + p.z)) throw new Error('bad player position');
      if (Math.abs(p.x) > COURT.hx + 0.6 || Math.abs(p.z) > COURT.hz + 0.6) throw new Error('player left the court');
    }
    if (!Number.isFinite(s.ball.x + s.ball.y + s.ball.z)) throw new Error('bad ball position');
  }
  return counts;
}

describe('match', () => {
  for (const size of [1, 3] as const)
    it(`${size}v${size} computer matches finish with believable, varied play`, () => {
      const c: Record<string, number> = {};
      let total = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const s = make(size, seed * 77);
        play(s, c);
        expect(s.phase).toBe('over');
        expect(s.score[0]).not.toBe(s.score[1]);
        total += s.score[0] + s.score[1];
      }
      if (process.env.STATS) console.log(size, 'avg total', total / 20, c);
      expect(total / 20).toBeGreaterThan(20);
      for (const k of ['score:dunk', 'score:three', 'score:two', 'block', 'steal', 'power', 'fire', 'rim']) expect(c[k], k).toBeGreaterThan(0);
    });

  it('is deterministic for a seed and survives a JSON round trip', () => {
    const a = make(3, 5);
    let b = make(3, 5);
    for (let i = 0; i < 3000; i++) {
      step(a, [null, null]);
      step(b, [null, null]);
      if (i % 500 === 0) b = JSON.parse(JSON.stringify(b));
    }
    expect(b).toEqual(a);
  });
});

describe('controls', () => {
  function withBall(size: 1 | 3) {
    const s = make(size, 9, 0, [true, false]);
    s.phase = 'live';
    Object.assign(s.ball, { mode: 'held', holder: 0, last: 0 });
    s.poss = 0;
    for (const p of s.players) if (p.team === 1) p.x = -10;
    return s;
  }
  const inp = (o: Partial<Input>): Input => ({ ...noInput(), ...o });

  it('turbo toward the hoop plus shoot is a dunk', () => {
    const s = withBall(1);
    Object.assign(s.players[0], { x: 5, z: 0 });
    for (let i = 0; i < 20; i++) step(s, [inp({ mx: 1, t: true }), null]);
    step(s, [inp({ mx: 1, t: true, a: true }), null]);
    expect(s.players[0].act).toBe('dunk');
    for (let i = 0; i < 120 && s.phase === 'live'; i++) step(s, [noInput(), null]);
    expect(s.score[0]).toBe(2);
  });

  it('shoot from range is a jump shot, and good timing helps', () => {
    const s = withBall(1);
    Object.assign(s.players[0], { x: 2, z: 0 });
    step(s, [inp({ a: true }), null]);
    expect(s.players[0].act).toBe('shoot');
    expect(shotChance(s, s.players[0], BEST_RELEASE)).toBeGreaterThan(shotChance(s, s.players[0], 0.12) + 0.2);
    for (let i = 0; i < 20; i++) step(s, [inp({ a: true }), null]);
    step(s, [noInput(), null]);
    expect(s.ball.mode).toBe('shot');
  });

  it('pass moves control to the teammate, and a held button does not pass twice', () => {
    const s = withBall(3);
    step(s, [inp({ b: true }), null]);
    expect(s.ball.mode).toBe('pass');
    const to = s.ctl[0];
    expect(to).not.toBe(0);
    for (let i = 0; i < 60; i++) step(s, [inp({ b: true }), null]);
    expect(s.ball.holder).toBe(to);
  });

  it('the stick picks the dribble move, and the ball changes hands', () => {
    for (const [mx, mz, want] of [[1, 0, 'spin'], [-1, 0, 'stepback'], [0, 1, 'cross'], [0, -1, 'cross'], [0, 0, 'hesi']] as const) {
      const s = withBall(1);
      step(s, [inp({ b: true, mx, mz }), null]);
      expect(s.players[0].act).toBe(want);
      expect(s.players[0].hand).toBe(want === 'cross' || want === 'hesi' ? -1 : 1);
    }
  });

  it('a swipe beats the stick, and one made early waits for the last move', () => {
    const s = withBall(1);
    step(s, [inp({ mx: 1, b: true, dx: 0, dz: 1 }), null]);
    expect(s.players[0].act).toBe('cross');
    for (let i = 0; i < 18; i++) step(s, [inp({ mx: 1 }), null]);
    expect(s.players[0].x).toBeGreaterThan(-1.4); // kept running while cutting across
    for (let i = 0; i < 8; i++) step(s, [inp({ mx: 1, b: true, dx: -1, dz: 0 }), null]);
    expect(s.players[0].act).toBe('stepback');
  });

  it('a shot pressed during a dribble move comes right after it', () => {
    const s = withBall(1);
    step(s, [inp({ b: true, mx: -1 }), null]);
    step(s, [inp({ a: true }), null]);
    expect(s.players[0].act).toBe('stepback');
    for (let i = 0; i < 18; i++) step(s, [inp({ a: true }), null]);
    expect(s.players[0].act).toBe('shoot');
  });

  it('a move on a reaching defender breaks ankles most of the time, and never from far away', () => {
    let near = 0, far = 0;
    for (let seed = 0; seed < 40; seed++) for (const gap of [1.2, 5]) {
      const s = withBall(1);
      s.seed = seed * 999;
      Object.assign(s.players[1], { x: s.players[0].x + gap, z: 0, act: 'steal', actDur: 0.28, used: true });
      step(s, [inp({ b: true, mz: 1 }), null]);
      if (s.events.some((e) => e.k === 'ankles')) { if (gap < 2) near++; else far++; }
    }
    expect(near).toBeGreaterThan(20);
    expect(far).toBe(0);
  });

  it('the pass button is a spin move in 1v1', () => {
    const s = withBall(1);
    step(s, [inp({ b: true, mx: 1 }), null]);
    expect(s.players[0].act).toBe('spin');
  });
});
