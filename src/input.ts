import type { Input } from './sim/types';
import { noInput } from './sim/types';

const REACH = 52; // pixels of drag for full speed
const TURBO = 70; // drag past this for turbo

/** Left thumb: a stick that jumps to wherever you touch. Right thumb: two buttons. Plus a keyboard. */
export class Controls {
  private stick = { on: false, ox: 0, oy: 0, x: 0, y: 0 };
  private btn = { a: false, b: false };
  private keys = new Set<string>();
  private base = document.getElementById('stick')!;
  private knob = document.getElementById('knob')!;

  constructor(zone: HTMLElement, a: HTMLElement, b: HTMLElement) {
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
    hold(b, 'b');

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
    return i;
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
