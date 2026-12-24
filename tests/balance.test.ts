import { expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import { newMatch, step } from '../src/sim/sim';

/** A steady middling player on team 0 against each computer level. */
function winRate(level: number, games = 60) {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const s = newMatch({ size: 1, level, human: [true, false], chars: [6, 6], seed: 1000 + g * 31 });
    for (let n = 0; s.phase !== 'over' && n < 36000; n++) step(s, [think(s, s.players[0]), null]);
    wins += +(s.score[0] > s.score[1]);
  }
  return wins / games;
}

it('computer levels get steadily harder', () => {
  const [rookie, pro, legend] = [0, 1, 2].map((l) => winRate(l));
  if (process.env.STATS) console.log({ rookie, pro, legend });
  expect(rookie).toBeGreaterThan(0.65);
  expect(pro).toBeGreaterThan(0.3);
  expect(pro).toBeLessThan(rookie);
  expect(legend).toBeLessThan(0.45);
});
