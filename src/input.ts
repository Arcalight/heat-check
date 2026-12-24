import type { Input } from './sim/types';
import { noInput } from './sim/types';

const REACH = 52; // pixels of drag for full speed
const SWIPE = 20;
const TURBO = 70; // drag past this for turbo

/** Left thumb: a stick that jumps to wherever you touch. Right thumb: two buttons. Plus a keyboard. */
export class Controls {
  private stick = { on: false, ox: 0, oy: 0, x: 0, y: 0 };
  private btn = { a: false, b: false };
  /** With the ball, the right thumb swipes for dribble moves instead of pressing the second button. */
  dribbling = false;
  private flick = { x: 0, y: 0, px: 0, py: 0, swiped: false, dx: 0, dz: 0, tap: false, until: 0 };
  private keys = new Set<string>();
  private base = document.getElementById('stick')!;
  private knob = document.getElementById('knob')!;

  constructor(zone: HTMLElement, a: HTMLElement, private second: HTMLElement, pad: HTMLElement) {
    // Fingers are followed with touch events, which list the ones that began on the stick's side.
    // Pointer ids are not relied on: the old code broke if a browser gave a negative one.
    const touch = (e: TouchEvent) => {
      e.preventDefault();
      const t = e.targetTouches[e.targetTouches.length - 1];
      if (!t) this.lift();
      else if (e.type === 'touchmove') this.drag(t.clientX, t.clientY);
      else if (e.type === 'touchstart') this.press(t.clientX, t.clientY);
    };
    for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) zone.addEventListener(n, touch, { passive: false });
    zone.addEventListener('mousedown', (e) => this.press(e.clientX, e.clientY));
    addEventListener('mousemove', (e) => { if (this.stick.on && e.buttons) this.drag(e.clientX, e.clientY); });
    addEventListener('mouseup', () => this.lift());

    const hold = (el: HTMLElement, k: 'a' | 'b') => {
      const set = (v: boolean) => { this.btn[k] = v; el.classList.toggle('down', v); };
      el.addEventListener('pointerdown', (e) => { try { el.setPointerCapture(e.pointerId); } catch { /* released */ } set(true); });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, () => set(false));
    };
    hold(a, 'a');

    // The second button, and the open space around it, which only takes swipes.
    let mode: 'off' | 'press' | 'swipe' = 'off';
    const down = (x: number, y: number, onButton: boolean) => {
      mode = this.dribbling ? 'swipe' : onButton ? 'press' : 'off';
      if (mode === 'press') this.btn.b = true;
      Object.assign(this.flick, { x, y, px: 0, py: 0, swiped: false });
      second.classList.toggle('down', onButton);
    };
    const up = (onButton: boolean) => {
      if (mode === 'swipe' && onButton && !this.flick.swiped) this.fire(0, 0, true);
      mode = 'off';
      this.btn.b = false;
      second.classList.remove('down');
    };
    for (const el of [second, pad]) {
      const on = el === second;
      const touch = (e: TouchEvent) => {
        e.preventDefault();
        const t = e.targetTouches[0];
        if (!t) up(on && e.type === 'touchend');
        else if (e.type === 'touchstart' && e.targetTouches.length === 1) down(t.clientX, t.clientY, on);
        else if (e.type === 'touchmove' && mode === 'swipe') this.swipe(t.clientX, t.clientY);
      };
      for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) el.addEventListener(n, touch, { passive: false });
      el.addEventListener('mousedown', (e) => {
        down(e.clientX, e.clientY, on);
        const move = (m: MouseEvent) => { if (mode === 'swipe') this.swipe(m.clientX, m.clientY); };
        addEventListener('mousemove', move);
        addEventListener('mouseup', () => { removeEventListener('mousemove', move); up(on); }, { once: true });
      });
    }

    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || (e.code === 'Space' && document.body.dataset.screen === 'game')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.reset());
  }

  reset() {
    this.keys.clear();
    this.btn.a = this.btn.b = false;
    this.flick.until = 0;
    this.lift();
  }

  read(): Input {
    const i = noInput(), k = (...c: string[]) => c.some((x) => this.keys.has(x));
    const s = this.stick, d = Math.hypot(s.x, s.y);
    if (s.on && d > 8) {
      const m = Math.min(1, d / REACH);
      i.mx = (s.x / d) * m;
      i.mz = (s.y / d) * m;
      i.t = d > TURBO;
    }
    const kx = +k('ArrowRight', 'KeyD') - +k('ArrowLeft', 'KeyA'), kz = +k('ArrowDown', 'KeyS') - +k('ArrowUp', 'KeyW');
    if (kx || kz) { const n = Math.hypot(kx, kz); i.mx = kx / n; i.mz = kz / n; }
    i.t ||= k('ShiftLeft', 'ShiftRight');
    i.a = this.btn.a || k('Space', 'KeyK');
    i.b = this.btn.b || k('KeyJ', 'KeyE');
    const f = this.flick;
    if (performance.now() < f.until) {
      i.b = true;
      if (!f.tap) { i.dx = f.dx; i.dz = f.dz; }
    }
    return i;
  }

  /** Fires once per direction, so one thumb can chain moves without lifting. */
  private swipe(x: number, y: number) {
    const f = this.flick, dx = x - f.x, dy = y - f.y, d = Math.hypot(dx, dy);
    if (d < SWIPE) return;
    f.x = x; f.y = y;
    const ux = dx / d, uy = dy / d;
    if (f.swiped && ux * f.px + uy * f.py > 0.5) return; // still the same swipe
    f.px = ux; f.py = uy; f.swiped = true;
    this.fire(ux, uy, false);
  }

  private fire(dx: number, dz: number, tap: boolean) {
    // Held for a moment so that a slow connection or the end of the last move can't miss it.
    Object.assign(this.flick, { dx, dz, tap, until: performance.now() + (tap ? 90 : 170) });
    this.second.dataset.dir = tap ? '' : Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'right' : 'left') : dz > 0 ? 'down' : 'up';
    setTimeout(() => { if (performance.now() >= this.flick.until) this.second.dataset.dir = ''; }, 260);
  }

  private press(x: number, y: number) {
    this.stick = { on: true, ox: x, oy: y, x: 0, y: 0 };
    this.draw();
  }

  private drag(x: number, y: number) {
    const s = this.stick;
    if (!s.on) return this.press(x, y);
    s.x = x - s.ox;
    s.y = y - s.oy;
    const d = Math.hypot(s.x, s.y), max = TURBO + 14;
    if (d > max) { // bring the base along so turning around stays quick
      s.ox += (s.x / d) * (d - max); s.oy += (s.y / d) * (d - max);
      s.x *= max / d; s.y *= max / d;
    }
    this.draw();
  }

  private lift() {
    this.stick.on = false;
    this.stick.x = this.stick.y = 0;
    this.draw();
  }

  private draw() {
    const s = this.stick, on = s.on;
    this.base.classList.toggle('on', on);
    this.base.classList.toggle('turbo', on && Math.hypot(s.x, s.y) > TURBO);
    // At rest the stylesheet parks it in the corner.
    this.base.style.left = on ? `${s.ox}px` : '';
    this.base.style.top = on ? `${s.oy}px` : '';
    this.knob.style.transform = `translate(${s.x}px, ${s.y}px)`;
  }
}
