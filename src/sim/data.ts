// Static game data: court dimensions, characters, dribble moves, power-ups and difficulty levels.
import type { Move } from './types';

export const DT = 1 / 60;
export const COURT = { hx: 11.2, hz: 6.2 };
export const HOOP_X = 9.6;
export const RIM_Y = 3.05;
export const THREE = 6.4;
export const MATCH_SECONDS = 120;
export const SHOT_CLOCK = 15;

/** Team 0 attacks the right-hand hoop, team 1 the left-hand one. */
export const hoopX = (team: number) => (team === 0 ? HOOP_X : -HOOP_X);

export type Hair = 'afro' | 'mohawk' | 'bun' | 'cap' | 'spikes' | 'locs' | 'flat' | 'headband';

export interface Character {
  name: string;
  tag: string;
  skin: number;
  hair: Hair;
  hairColor: number;
  shoes: number;
  build: number; // body width multiplier
  tall: number; // body height multiplier
  /** Each stat runs 1 to 5. */
  speed: number;
  shot: number;
  dunk: number;
  guard: number;
}

export const CHARACTERS: Character[] = [
  { name: 'Dash', tag: 'Blink and gone', skin: 0x8d5a3b, hair: 'flat', hairColor: 0x1b1420, shoes: 0xffe14d, build: 0.92, tall: 0.96, speed: 5, shot: 3, dunk: 3, guard: 2 },
  { name: 'Moose', tag: 'Moves the hoop', skin: 0xf0b48c, hair: 'headband', hairColor: 0xb5562a, shoes: 0xff5a4d, build: 1.25, tall: 1.1, speed: 2, shot: 2, dunk: 5, guard: 5 },
  { name: 'Juno', tag: 'Rain from deep', skin: 0xc98a5e, hair: 'bun', hairColor: 0x3a1d4d, shoes: 0xffffff, build: 0.9, tall: 0.98, speed: 3, shot: 5, dunk: 2, guard: 3 },
  { name: 'Zig', tag: 'Total showtime', skin: 0xe8a57c, hair: 'mohawk', hairColor: 0x3df2a4, shoes: 0x3df2a4, build: 0.95, tall: 1.0, speed: 4, shot: 3, dunk: 4, guard: 2 },
  { name: 'Koko', tag: 'Sticky fingers', skin: 0x5e3a28, hair: 'afro', hairColor: 0x24140f, shoes: 0xff7ad9, build: 0.95, tall: 0.97, speed: 4, shot: 3, dunk: 2, guard: 4 },
  { name: 'Stilts', tag: 'Lives up there', skin: 0xf3c7a2, hair: 'spikes', hairColor: 0xffd23d, shoes: 0x7a5cff, build: 0.88, tall: 1.18, speed: 2, shot: 4, dunk: 4, guard: 4 },
  { name: 'Remy', tag: 'Does it all', skin: 0x74472f, hair: 'locs', hairColor: 0x2b1a16, shoes: 0x35c9ff, build: 1.0, tall: 1.03, speed: 3, shot: 4, dunk: 4, guard: 3 },
  { name: 'Pip', tag: 'Small and rude', skin: 0xdfa27a, hair: 'cap', hairColor: 0xff4d6d, shoes: 0x9dff3d, build: 0.95, tall: 0.86, speed: 5, shot: 4, dunk: 1, guard: 3 },
];

/** Dribble moves. A swipe or the stick picks one, relative to the hoop you attack. */
export const MOVES: Record<Move, { name: string; secs: number; speed: number; turbo: number; safe: number }> = {
  spin: { name: 'Spin', secs: 0.34, speed: 10.5, turbo: 0.22, safe: 0.5 },
  cross: { name: 'Cross', secs: 0.24, speed: 9, turbo: 0.14, safe: 0.32 },
  stepback: { name: 'Step back', secs: 0.3, speed: 8, turbo: 0.16, safe: 0.4 },
  hesi: { name: 'Hesi', secs: 0.28, speed: 0, turbo: 0.08, safe: 0.3 },
};
export const isMove = (act: string): act is Move => act in MOVES;

export type PowerId = 'moon' | 'bolt' | 'magnet' | 'giant' | 'freeze' | 'gold' | 'bigball';

export interface Power {
  name: string;
  blurb: string;
  color: number;
  seconds: number; // 0 means it acts at once
  icon: string; // SVG path on a 24x24 grid
}

export const POWERS: Record<PowerId, Power> = {
  moon: { name: 'Moon Boots', blurb: 'Dunk from way out', color: 0xb58cff, seconds: 9, icon: 'M12 2l7 8h-4v5H9v-5H5zM7 18h10v3H7z' },
  bolt: { name: 'Lightning', blurb: 'Super speed', color: 0xffe14d, seconds: 9, icon: 'M14 1L4 14h6l-2 9 11-14h-7z' },
  magnet: { name: 'Magnet Hands', blurb: 'The ball comes to you', color: 0xff5a6e, seconds: 9, icon: 'M4 3h5v9a3 3 0 006 0V3h5v9a8 8 0 01-16 0z' },
  giant: { name: 'Giant', blurb: 'Flatten everyone', color: 0x6dff8a, seconds: 8, icon: 'M12 1a3.4 3.4 0 110 6.8A3.4 3.4 0 0112 1zM3 9h18v5h-4v9h-4v-6h-2v6H7v-9H3z' },
  freeze: { name: 'Freeze', blurb: 'Ice the other team', color: 0x7be7ff, seconds: 0, icon: 'M11 1h2v7l6-3.500 1 1.700L14 9.700l0 4.600 6 3.500-1 1.700-6-3.500v7h-2v-7l-6 3.500-1-1.700 6-3.500V9.700L4 6.200l1-1.700L11 8z' },
  gold: { name: 'Golden Ball', blurb: 'Next basket counts double', color: 0xffb52e, seconds: 14, icon: 'M12 1l3.200 7 7.600.800-5.700 5.100 1.600 7.500L12 17.500l-6.700 3.900 1.600-7.500L1.200 8.800 8.800 8z' },
  bigball: { name: 'Big Ball', blurb: 'Easy to score, easy to steal', color: 0xff9a4d, seconds: 0, icon: 'M12 1a11 11 0 110 22 11 11 0 010-22zM11 3v8H3v2h8v8h2v-8h8v-2h-8V3z' },
};
export const BIG_BALL_SECONDS = 10;
export const POWER_IDS = Object.keys(POWERS) as PowerId[];

export interface Level {
  name: string;
  speed: number;
  timing: number; // spread of shot release, seconds
  steal: number; // attempts per second when in range
  shove: number;
  jump: number;
  dribble: number; // moves per second when guarded closely
  fake: number; // share of guarded shots that are pump fakes
  bite: number; // jumps per second at a shot that may be a fake
  aim: number; // added to shot chance
}

export const LEVELS: Level[] = [
  { name: 'Rookie', speed: 0.8, timing: 0.17, steal: 0.35, shove: 0.05, jump: 1.2, dribble: 0.4, fake: 0.1, bite: 3.2, aim: -0.12 },
  { name: 'Pro', speed: 0.93, timing: 0.1, steal: 0.8, shove: 0.2, jump: 3, dribble: 1, fake: 0.2, bite: 2.4, aim: 0 },
  { name: 'Legend', speed: 1.03, timing: 0.05, steal: 1.4, shove: 0.45, jump: 6, dribble: 1.8, fake: 0.3, bite: 1.5, aim: 0.05 },
];
