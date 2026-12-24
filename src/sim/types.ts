import type { PowerId } from './data';

/** What one controller sends each tick. Buttons are levels, not edges. */
export interface Input {
  mx: number; // -1..1, + is right
  mz: number; // -1..1, + is toward the camera
  t: boolean; // turbo
  a: boolean; // shoot / jump
  b: boolean; // dribble move / pass / steal
  /** Direction of a right-thumb swipe, sent with `b` for a moment. Picks a dribble move. */
  dx?: number;
  dz?: number;
  /** How far into the jump the shot was let go, as seen on a remote phone. Hides network delay. */
  rel?: number;
}
export const noInput = (): Input => ({ mx: 0, mz: 0, t: false, a: false, b: false });

export type Move = 'spin' | 'cross' | 'stepback' | 'hesi';
export type Act = 'run' | 'shoot' | 'fake' | 'jump' | 'dunk' | 'hang' | Move | 'steal' | 'shove' | 'stumble' | 'down' | 'frozen';

export interface Player {
  id: number;
  team: number;
  slot: number;
  char: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  face: number; // yaw, 0 faces the camera (+z)
  act: Act;
  actT: number;
  actDur: number;
  ax: number; az: number; // where the current dunk started
  style: number; // dunk style
  used: boolean; // this jump, steal or shove has already had its chance, or a shot is waiting for this dribble move
  hand: 1 | -1; // dribbling hand, 1 is right
  edge: number; // seconds left of being quicker and shooting cleaner after a dribble move
  turbo: number;
  cool: number; // until next steal or shove
  safe: number; // cannot be stolen from or shoved
  noCatch: number;
  streak: number;
  fire: number;
  power: PowerId | null;
  powerT: number;
  pa: boolean; pb: boolean; // last tick's buttons, for AI players
  bufA: number; bufB: number; // seconds left to act on a press that came slightly too early
  ai: { side: number; sideT: number; rel: number };
  pts: number; dunks: number; blocks: number; steals: number;
}

export interface Ball {
  mode: 'held' | 'shot' | 'pass' | 'loose';
  holder: number;
  last: number; // last player to touch it
  target: number; // pass receiver
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  t: number; // time in the current mode
  dur: number;
  made: boolean;
  pts: number;
  gold: boolean;
  big: number; // seconds left as a giant ball
  tried: number; // bitmask of defenders that already had a go at it
}

export interface Pickup { kind: PowerId; x: number; z: number; t: number }

export type EventKind =
  | 'bounce' | 'rim' | 'pass' | 'jump' | 'shoot' | 'release' | 'perfect' | 'takeoff' | 'score' | 'block' | 'steal'
  | 'shove' | 'move' | 'ankles' | 'fake' | 'bit' | 'shatter' | 'spawn' | 'power' | 'freeze' | 'fire' | 'warm' | 'cold' | 'whistle' | 'buzzer'
  | 'overtime' | 'go' | 'shotclock';

export interface GameEvent { k: EventKind; p?: number; n?: number; x?: number; z?: number; s?: string; /** A dunk from far enough out to show off. */ big?: boolean }

export interface GameState {
  tick: number;
  seed: number;
  size: 1 | 3;
  level: number;
  calm: number; // the computer leaves the ball alone until the clock drops below this
  human: [boolean, boolean];
  ctl: [number, number];
  prev: [{ a: boolean; b: boolean }, { a: boolean; b: boolean }];
  phase: 'tip' | 'live' | 'scored' | 'over';
  phaseT: number;
  rest: number; // how long play stops after the latest basket
  next: number; // team that gets the ball after a basket
  how: string; // what kind of basket the last one was
  broken: number; // team whose winning dunk shattered the backboard, or -1
  clock: number;
  shotClock: number;
  poss: number;
  ot: number;
  score: [number, number];
  players: Player[];
  ball: Ball;
  pickup: Pickup | null;
  pickupT: number;
  events: GameEvent[];
}
