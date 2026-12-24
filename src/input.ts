import type { Input } from './sim/types';
import { noInput } from './sim/types';

const REACH = 52; // pixels of drag for full speed
const TURBO = 70; // drag past this for turbo

/** Left thumb: a stick that appears where you touch. Right thumb: two buttons. Plus a keyboard. */
export class Controls {
  private stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private btn = { a: false, b: false };
  private keys = new Set<string>();
  private base = document.getElementById('stick')!;
  private knob = document.getElementById('knob')!;

  constructor(zone: HTMLElement, a: HTMLElement, b: HTMLElement) {
    zone.addEventListener('pointerdown', (e) => {
      if (this.stick.id >= 0) return;
      // The touch may be gone already, in which case there is nothing to capture.
      try { zone.setPointerCapture(e.pointerId); } catch { /* released */ }
      this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      this.draw();
    });
    zone.addEventListener('pointermove', (e) => {
      const s = this.stick;
      if (e.pointerId !== s.id) return;
      s.x = e.clientX - s.ox;
      s.y = e.clientY - s.oy;
      const d = Math.hypot(s.x, s.y), max = TURBO + 14;
      if (d > max) { // drag the base along so turning around stays quick
        s.ox += (s.x / d) * (d - max); s.oy += (s.y / d) * (d - max);
        s.x *= max / d; s.y *= max / d;
      }
      this.draw();
    });
    const end = (e: PointerEvent) => { if (e.pointerId === this.stick.id) { this.stick.id = -1; this.stick.x = this.stick.y = 0; this.draw(); } };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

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
    this.stick.id = -1;
    this.stick.x = this.stick.y = 0;
    this.draw();
  }

  read(): Input {
    const i = noInput(), k = (...c: string[]) => c.some((x) => this.keys.has(x));
    const s = this.stick, d = Math.hypot(s.x, s.y);
    if (s.id >= 0 && d > 8) {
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

  private draw() {
    const s = this.stick, on = s.id >= 0;
    this.base.classList.toggle('on', on);
    this.base.classList.toggle('turbo', on && Math.hypot(s.x, s.y) > TURBO);
    if (on) this.base.style.transform = `translate(${s.ox}px, ${s.oy}px)`;
    else this.base.style.transform = '';
    this.knob.style.transform = `translate(${s.x}px, ${s.y}px)`;
  }
}
