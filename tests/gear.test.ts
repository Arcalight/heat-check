import { expect, it } from 'vitest';
import { CHARACTER_SHOES, PALETTE, cleanGear, randomBall, randomShoe } from '../src/gear';
import { cleanToHost } from '../src/net/room';
import { cleanProfile } from '../src/profile';
import { CHARACTERS } from '../src/sim/data';

it('a design survives the trip to the other phone', () => {
  for (let i = 0; i < 200; i++) {
    const gear = { shoe: randomShoe(23), ball: randomBall() };
    const got = cleanToHost(JSON.parse(JSON.stringify({ t: 'hi', char: 1, who: { name: 'Mika', gear } }))) as { who: { gear: unknown } };
    expect(got.who.gear).toEqual(gear);
  }
});
it('nonsense from the other phone becomes something drawable', () => {
  const g = cleanGear({ shoe: { main: 999, accent: -1, sole: 'red', shape: 1.5, num: 1e9, extra: '<b>' }, ball: { main: 1 } });
  expect(g.shoe).toEqual({ shape: 0, main: 0, accent: 0, sole: 0, laces: 0, pattern: 0, logo: 0, num: 0, trail: 0 });
  expect(PALETTE[g.ball!.main].name).not.toBe('Black');
  for (const v of [null, 5, 'x', { shoe: 7 }]) expect(cleanGear(v)).toEqual({ shoe: null, ball: null });
});
it('a profile from before the designer still loads', () => {
  expect(cleanProfile({ name: 'Ace', wins: 3 })).toMatchObject({ name: 'Ace', wins: 3, gear: { shoe: null, ball: null } });
});
it('every character has shoes', () => expect(CHARACTER_SHOES).toHaveLength(CHARACTERS.length));
