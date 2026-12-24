// The shoes and basketball a player designs. Everything is a small number, so a design
// survives being saved on this phone or sent to a friend's, and nothing odd can get in.

export const PALETTE: { name: string; hex: number }[] = [
  { name: 'White', hex: 0xffffff }, { name: 'Black', hex: 0x161a2e }, { name: 'Red', hex: 0xff3040 }, { name: 'Orange', hex: 0xff8a2b },
  { name: 'Gold', hex: 0xffc02e }, { name: 'Yellow', hex: 0xfff04d }, { name: 'Lime', hex: 0x9dff3d }, { name: 'Green', hex: 0x1fc46a },
  { name: 'Mint', hex: 0x3df2c4 }, { name: 'Cyan', hex: 0x35c9ff }, { name: 'Blue', hex: 0x3b5bff }, { name: 'Purple', hex: 0x8a4dff },
  { name: 'Pink', hex: 0xff7ad9 }, { name: 'Hot pink', hex: 0xff2e88 },
];
const [WHITE, BLACK, RED, ORANGE, GOLD, YELLOW, LIME, , MINT, CYAN, BLUE, PURPLE, PINK] = PALETTE.keys();

export const SHAPES = ['Low', 'Mid', 'High'];
export const PATTERNS = ['Plain', 'Fade', 'Flames', 'Lightning', 'Stripes', 'Splatter', 'Checks', 'Stars', 'Camo', 'Drip', 'Galaxy'];
export const LOGOS = ['None', 'Bolt', 'Flame', 'Star', 'Crown', 'Number'];
export const TRAILS = ['Off', 'Streak', 'Sparks'];

export interface Shoe { shape: number; main: number; accent: number; sole: number; laces: number; pattern: number; logo: number; num: number; trail: number }
export interface BallLook { main: number; accent: number; lines: number; pattern: number }
/** Null means the character's own shoes, or the classic orange ball. */
export interface Gear { shoe: Shoe | null; ball: BallLook | null }

const LIMITS: Record<keyof Shoe, number> = {
  shape: SHAPES.length, main: PALETTE.length, accent: PALETTE.length, sole: PALETTE.length, laces: PALETTE.length,
  pattern: PATTERNS.length, logo: LOGOS.length, num: 100, trail: TRAILS.length,
};
const BALL_LIMITS: Record<keyof BallLook, number> = { main: PALETTE.length, accent: PALETTE.length, lines: PALETTE.length, pattern: PATTERNS.length };

function clean<T extends object>(v: unknown, limits: Record<keyof T, number>): T | null {
  if (!v || typeof v !== 'object') return null;
  const from = v as Record<string, unknown>, to = {} as Record<string, number>;
  for (const [k, n] of Object.entries<number>(limits)) {
    const x = from[k];
    to[k] = typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < n ? x : 0;
  }
  return to as T;
}
export function cleanGear(v: unknown): Gear {
  const g = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const ball = clean<BallLook>(g.ball, BALL_LIMITS);
  if (ball?.main === BLACK) ball.main = ORANGE; // a black ball would vanish into the night
  return { shoe: clean<Shoe>(g.shoe, LIMITS), ball };
}

const shoe = (shape: number, main: number, accent: number, sole: number, laces: number, pattern = 0, logo = 0): Shoe =>
  ({ shape, main, accent, sole, laces, pattern, logo, num: 0, trail: 0 });
/** What each character wears until the player designs something, in CHARACTERS order. */
export const CHARACTER_SHOES: Shoe[] = [
  shoe(0, YELLOW, BLACK, WHITE, BLACK, 0, 1), // Dash
  shoe(2, RED, WHITE, WHITE, WHITE), // Moose
  shoe(1, WHITE, PURPLE, PURPLE, PURPLE, 0, 3), // Juno
  shoe(2, MINT, PURPLE, LIME, WHITE, 3), // Zig
  shoe(1, PINK, WHITE, WHITE, YELLOW, 7), // Koko
  shoe(2, PURPLE, GOLD, GOLD, GOLD), // Stilts
  shoe(1, CYAN, BLUE, WHITE, WHITE, 1), // Remy
  shoe(0, LIME, BLACK, RED, RED, 6), // Pip
];
export const CLASSIC_BALL: BallLook = { main: ORANGE, accent: WHITE, lines: BLACK, pattern: 0 };

const die = (n: number) => Math.floor(Math.random() * n);
/** A colour that is not one of those already used. */
const other = (...used: number[]) => { let c; do c = die(PALETTE.length); while (used.includes(c)); return c; };
export function randomShoe(num: number): Shoe {
  const main = die(PALETTE.length), accent = other(main);
  return { shape: die(SHAPES.length), main, accent, sole: other(BLACK, main), laces: other(main), pattern: die(PATTERNS.length), logo: die(LOGOS.length), num, trail: die(TRAILS.length) };
}
export function randomBall(): BallLook {
  const main = other(BLACK), accent = other(main);
  return { main, accent, lines: Math.random() < 0.6 && accent !== BLACK ? BLACK : other(main, accent), pattern: 1 + die(PATTERNS.length - 1) };
}
