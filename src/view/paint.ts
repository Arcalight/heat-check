// Paints shoe and ball designs onto canvases.
import { LOGOS, PALETTE, PATTERNS, type BallLook, type Shoe } from '../gear';
import { POWERS } from '../sim/data';

type G = CanvasRenderingContext2D;
export const css = (i: number) => '#' + PALETTE[i].hex.toString(16).padStart(6, '0');
const INK = '#0b0f24';

/** The same scatter every time, so a design looks alike on both phones. */
function dice(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

function star(g: G, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i / 5) * Math.PI - Math.PI / 2, d = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
  g.closePath(); g.fill();
}
/** Blobs, repeated across the left and right edges so the pattern wraps around a ball. */
function blob(g: G, w: number, x: number, y: number, r: number) {
  for (const o of [-w, 0, w]) { g.beginPath(); g.arc(x + o, y, r, 0, 7); g.fill(); }
}

/** Fill w by h with a pattern. The top of the canvas is the top of the thing. */
export function pattern(g: G, w: number, h: number, kind: number, main: string, accent: string) {
  const r = dice(4242);
  g.fillStyle = main; g.fillRect(0, 0, w, h);
  g.fillStyle = accent;
  switch (PATTERNS[kind]) {
    case 'Fade': {
      const l = g.createLinearGradient(0, h * 0.1, 0, h * 0.95);
      l.addColorStop(0, main); l.addColorStop(1, accent);
      g.fillStyle = l; g.fillRect(0, 0, w, h);
      break;
    }
    case 'Flames': {
      const n = 6, s = w / n;
      const tongues = (top: number, lean: number) => {
        g.beginPath(); g.moveTo(0, h);
        for (let i = 0; i < n; i++) {
          const x = i * s, y = h * (top + (i % 2) * 0.17), base = h * 0.8;
          g.lineTo(x, base);
          g.bezierCurveTo(x + s * 0.1, h * 0.6, x + s * (0.1 - lean), y + h * 0.18, x + s * (0.35 - lean), y);
          g.bezierCurveTo(x + s * 0.5, y + h * 0.2, x + s * 1.05, h * 0.55, x + s, base);
        }
        g.lineTo(w, h); g.fill();
      };
      tongues(0.18, 0.3);
      g.globalAlpha = 0.55; g.fillStyle = '#fff'; tongues(0.56, 0.2); g.globalAlpha = 1;
      break;
    }
    case 'Lightning':
      g.strokeStyle = accent; g.lineJoin = 'miter';
      for (let i = 0; i < 5; i++) {
        const x = ((i + 0.5) / 5) * w; g.lineWidth = w * (i % 2 ? 0.018 : 0.032);
        g.beginPath(); g.moveTo(x + w * 0.05, 0);
        for (let k = 1; k <= 5; k++) g.lineTo(x + (k % 2 ? -1 : 1) * w * 0.045, (h * k) / 5 + (k % 2 ? h * 0.06 : -h * 0.04));
        g.stroke();
      }
      break;
    case 'Stripes': {
      const s = w / 8;
      for (let i = -4; i < 9; i++) { g.beginPath(); g.moveTo(i * s, h); g.lineTo(i * s + s / 2, h); g.lineTo(i * s + s / 2 + s * 2, 0); g.lineTo(i * s + s * 2, 0); g.fill(); }
      break;
    }
    case 'Splatter':
      for (let i = 0; i < 60; i++) blob(g, w, r() * w, r() * h, h * (r() < 0.2 ? 0.05 + r() * 0.06 : 0.01 + r() * 0.025));
      break;
    case 'Checks': {
      const s = w / 12;
      for (let y = 0; y * s < h; y++) for (let x = y % 2; x < 12; x += 2) g.fillRect(x * s, y * s, s, s);
      break;
    }
    case 'Stars':
      for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) star(g, ((x + (y % 2 ? 0.75 : 0.25)) / 6) * w, ((y + 0.5) / 3) * h, h * 0.13);
      break;
    case 'Camo':
      for (const [c, a] of [[accent, 1], [INK, 0.45], [accent, 0.55]] as const) {
        g.fillStyle = c; g.globalAlpha = a;
        const p = new Path2D(); // one path, so overlapping blobs keep one tone
        for (let i = 0; i < 9; i++) { let x = r() * w, y = r() * h; for (let k = 0; k < 4; k++) { const d = h * (0.05 + r() * 0.05); for (const o of [-w, 0, w]) { p.moveTo(x + o + d, y); p.arc(x + o, y, d, 0, 7); } x += (r() - 0.4) * h * 0.2; y += (r() - 0.5) * h * 0.1; } }
        g.fill(p);
      }
      g.globalAlpha = 1;
      break;
    case 'Drip': {
      const n = 12, s = w / n;
      g.fillRect(0, 0, w, h * 0.3);
      for (let i = 0; i < n; i++) { const d = h * (0.32 + r() * 0.42); g.fillRect(i * s + s * 0.12, 0, s * 0.62, d); g.beginPath(); g.arc(i * s + s * 0.43, d, s * 0.31, 0, 7); g.fill(); }
      break;
    }
    case 'Galaxy':
      for (let i = 0; i < 16; i++) {
        const x = r() * w, y = r() * h, d = h * (0.2 + r() * 0.25);
        for (const o of [-w, 0, w]) { const l = g.createRadialGradient(x + o, y, 0, x + o, y, d); l.addColorStop(0, accent + '99'); l.addColorStop(1, accent + '00'); g.fillStyle = l; g.fillRect(x + o - d, y - d, d * 2, d * 2); }
      }
      g.fillStyle = '#fff';
      for (let i = 0; i < 70; i++) blob(g, w, r() * w, r() * h, h * (0.004 + r() * 0.011));
      break;
  }
}

/** Logo shapes on a 24 by 24 grid, our own and nobody's trademark. */
export const LOGO_PATHS: Record<string, string> = {
  Bolt: POWERS.bolt.icon,
  Flame: 'M12 1c1 4 6 6 6 13a6 6 0 01-12 2c-1-3 0-5 2-7 0 2 1 3 2 3 1-4-1-7 2-11z',
  Star: POWERS.gold.icon,
  Crown: 'M2 6l5 5 5-8 5 8 5-5-2 14H4z',
};
function logo(g: G, s: Shoe, x: number, y: number, size: number, flip: boolean) {
  const name = LOGOS[s.logo];
  if (name === 'None') return;
  g.save();
  g.translate(x, y); g.scale(flip ? -size / 24 : size / 24, (size / 24) * [1, 0.8, 0.66][s.shape]); // taller shoes stretch the canvas upward
  g.fillStyle = css(s.laces); g.strokeStyle = s.laces === 1 ? '#ffffff' : INK; g.lineWidth = 4; g.lineJoin = 'round';
  if (name === 'Number') {
    g.font = "italic 800 27px 'Saira Condensed', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeText(String(s.num), 0, 1); g.fillText(String(s.num), 0, 1);
  } else { g.translate(-12, -12); const p = new Path2D(LOGO_PATHS[name]); g.stroke(p); g.fill(p); }
  g.restore();
}

/** Both sides of the upper: heel at the left, toe at the right, laces along the middle of the canvas. */
export function paintShoe(g: G, W: number, H: number, s: Shoe) {
  const h = H / 2;
  for (const flip of [false, true]) {
    g.save();
    if (flip) g.translate(0, h); else { g.translate(0, h); g.scale(1, -1); }
    g.beginPath(); g.rect(0, 0, W, h); g.clip();
    pattern(g, W, h, s.pattern, css(s.main), css(s.accent));
    g.fillStyle = css(s.accent); g.strokeStyle = INK; g.lineWidth = W * 0.008;
    const panel = (d: string) => { const p = new Path2D(d); g.save(); g.scale(W / 100, h / 100); g.fill(p); g.restore(); g.save(); g.scale(W / 100, h / 100); g.lineWidth = 0.9; g.stroke(p); g.restore(); };
    panel('M101 -1V101H74C78 80 82 55 80 -1z'); // toe cap
    panel('M-1 101V35C8 38 16 60 17 101z'); // heel
    panel('M50 -1H76C74 10 66 17 54 17z'); // where the laces sit
    logo(g, s, W * (s.shape ? 0.33 : 0.4), h * (s.shape ? 0.64 : 0.6), h * 0.6, flip);
    g.restore();
  }
}
export function paintBall(g: G, W: number, H: number, b: BallLook) { pattern(g, W, H, b.pattern, css(b.main), css(b.accent)); }
