import { expect, it } from 'vitest';
import { Quality } from '../src/view/quality';

const run = (q: Quality, frames: number, cost: () => number) => { for (let i = 0; i < frames; i++) q.sample(cost()); };

it('stays at full quality on a fast phone', () => {
  const q = new Quality(3);
  run(q, 2000, () => 1 / 60);
  expect(q.now).toEqual({ ratio: 2, mirror: true, bloom: true });
});
it('steps down only as far as needed', () => {
  const q = new Quality(3);
  run(q, 2000, () => (q.now.mirror ? 0.035 : 0.017));
  expect(q.now.mirror).toBe(false);
  expect(q.now.bloom).toBe(true);
});
it('keeps the look when battery saver caps the frame rate', () => {
  const q = new Quality(3);
  run(q, 2000, () => 1 / 30);
  expect(q.now).toEqual({ ratio: 2, mirror: true, bloom: true });
});
