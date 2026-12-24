import { expect, it } from 'vitest';
import { cleanToHost } from '../src/net/room';

it('swipes from the other phone arrive, and nonsense does not', () => {
  const read = (i: object) => (cleanToHost({ t: 'in', i }) as { i: { dx?: number; dz?: number } }).i;
  expect(read({ mx: 0, mz: 0, b: true, dx: -1, dz: 0.2 })).toMatchObject({ b: true, dx: -1, dz: 0.2 });
  expect(read({ mx: 0, mz: 0, b: true }).dx).toBeUndefined();
  expect(Math.abs(read({ dx: 1e9, dz: 'up' }).dx!)).toBeLessThanOrEqual(1);
  expect(read({ dx: 1e9, dz: 'up' }).dz).toBeUndefined();
});
