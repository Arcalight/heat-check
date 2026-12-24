// The shoe and ball designer screen. Every tap is saved, so there is no save button to forget.
import { CHARACTER_SHOES, CLASSIC_BALL, LOGOS, PALETTE, PATTERNS, SHAPES, TRAILS, randomBall, randomShoe, type BallLook, type Gear, type Shoe } from './gear';
import { LOGO_PATHS, css, pattern } from './view/paint';

const $ = (id: string) => document.getElementById(id)!;
type Kind = 'shoe' | 'ball';
interface Part { key: string; name: string; show: 'color' | 'pattern' | 'words' | 'logo'; words?: string[] }
const PARTS: Record<Kind, Part[]> = {
  shoe: [
    { key: 'shape', name: 'Style', show: 'words', words: SHAPES }, { key: 'pattern', name: 'Pattern', show: 'pattern' },
    { key: 'main', name: 'Main', show: 'color' }, { key: 'accent', name: 'Second', show: 'color' },
    { key: 'sole', name: 'Sole', show: 'color' }, { key: 'laces', name: 'Laces', show: 'color' },
    { key: 'logo', name: 'Logo', show: 'logo' }, { key: 'trail', name: 'Trail', show: 'words', words: TRAILS },
  ],
  ball: [
    { key: 'pattern', name: 'Pattern', show: 'pattern' }, { key: 'main', name: 'Main', show: 'color' },
    { key: 'accent', name: 'Second', show: 'color' }, { key: 'lines', name: 'Lines', show: 'color' },
  ],
};
const BLACK = PALETTE.findIndex((c) => c.name === 'Black');

export class Designer {
  turn = 0.9;
  tilt = 0.22;
  private kind: Kind = 'shoe';
  private at: Record<Kind, string> = { shoe: 'pattern', ball: 'pattern' };
  private held = false;
  private idle = 9;
  private char = 0;
  private who = '';
  private gear: Gear = { shoe: null, ball: null };

  constructor(private save: (g: Gear) => void, private click: () => void) {
    for (const k of ['shoe', 'ball'] as const) $(`tab-${k}`).onclick = () => { this.kind = k; this.click(); this.draw(); };
    $('gearrandom').onclick = () => {
      if (this.kind === 'shoe') this.set({ shoe: randomShoe(this.shoe.num) }); else this.set({ ball: randomBall() });
      this.idle = 9;
    };
    $('gearreset').onclick = () => this.set(this.kind === 'shoe' ? { shoe: null } : { ball: null });
    const num = $('gearnum') as HTMLInputElement;
    num.oninput = () => { num.value = num.value.replace(/\D/g, '').slice(0, 2); this.set({ shoe: { ...this.shoe, num: Number(num.value) } }, false); };
    num.onkeydown = (e) => { if (e.key === 'Enter') num.blur(); };
    const spin = $('gearspin');
    let x = 0, y = 0;
    spin.onpointerdown = (e) => { spin.setPointerCapture(e.pointerId); this.held = true; x = e.clientX; y = e.clientY; };
    spin.onpointermove = (e) => {
      if (!this.held) return;
      this.turn += (e.clientX - x) * 0.012; this.tilt = Math.max(-0.5, Math.min(1.1, this.tilt + (e.clientY - y) * 0.008));
      x = e.clientX; y = e.clientY; this.idle = 0;
    };
    spin.onpointerup = spin.onpointercancel = () => { this.held = false; };
  }

  open(gear: Gear, char: number, who: string) {
    this.gear = gear; this.char = char; this.who = who;
    this.idle = 9;
    this.draw();
  }
  private get shoe(): Shoe { return this.gear.shoe ?? CHARACTER_SHOES[this.char]; }
  private get ball(): BallLook { return this.gear.ball ?? CLASSIC_BALL; }
  get showing() { return this.kind === 'shoe' ? { shoe: this.shoe } : { ball: this.ball }; }
  /** Turn slowly until someone takes hold, and again once they have let go for a while. */
  tick(dt: number) { if (!this.held && (this.idle += dt) > 4) this.turn += dt * 0.55; }

  private set(g: Partial<Gear>, redraw = true) {
    this.gear = { ...this.gear, ...g };
    this.save(this.gear);
    if (redraw) { this.click(); this.draw(); }
  }
  private pick(key: string, v: number) {
    const now = { ...(this.kind === 'shoe' ? this.shoe : this.ball) } as Record<string, number>;
    // Two colours that match would hide the pattern, so trade them instead.
    if (key === 'main' && v === now.accent) now.accent = now.main;
    if (key === 'accent' && v === now.main) now.main = now.accent;
    now[key] = v;
    if (this.kind === 'ball' && now.main === BLACK) return;
    this.set(this.kind === 'shoe' ? { shoe: now as unknown as Shoe } : { ball: now as unknown as BallLook });
  }

  private draw() {
    const kind = this.kind, look = (kind === 'shoe' ? this.shoe : this.ball) as unknown as Record<string, number>;
    for (const k of ['shoe', 'ball']) $(`tab-${k}`).setAttribute('aria-pressed', String(k === kind));
    const parts = $('gearparts'), opts = $('gearopts');
    parts.textContent = opts.textContent = '';
    for (const p of PARTS[kind]) {
      const b = document.createElement('button');
      b.textContent = p.name;
      b.setAttribute('aria-pressed', String(p.key === this.at[kind]));
      if (p.show === 'color') { const i = document.createElement('i'); i.style.background = css(look[p.key]); b.prepend(i); }
      b.onclick = () => { this.at[kind] = p.key; this.click(); this.draw(); };
      parts.append(b);
    }
    const part = PARTS[kind].find((p) => p.key === this.at[kind])!;
    opts.dataset.show = part.show;
    $('gearnumrow').hidden = !(part.key === 'logo' && LOGOS[look.logo] === 'Number');
    const names = part.show === 'color' ? PALETTE.map((c) => c.name) : part.show === 'pattern' ? PATTERNS : part.show === 'logo' ? LOGOS : part.words!;
    names.forEach((name, i) => {
      if (kind === 'ball' && part.key === 'main' && i === BLACK) return; // it would vanish into the night
      const b = document.createElement('button');
      b.setAttribute('aria-pressed', String(look[part.key] === i));
      b.setAttribute('aria-label', name);
      if (part.show === 'color') b.style.background = css(i);
      else if (part.show === 'pattern') {
        const c = document.createElement('canvas');
        c.width = 128; c.height = 64;
        pattern(c.getContext('2d')!, 128, 64, i, css(look.main), css(look.accent));
        b.append(c, name);
      } else if (LOGO_PATHS[name]) b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${LOGO_PATHS[name]}"/></svg>`;
      else b.textContent = name === 'Number' ? '#' : name;
      b.onclick = () => this.pick(part.key, i);
      opts.append(b);
    });
    const num = $('gearnum') as HTMLInputElement;
    if (document.activeElement !== num) num.value = String(this.shoe.num);
    $('gearreset').textContent = kind === 'shoe' ? `${this.who}'s own shoes` : 'Classic ball';
    $('gearreset').hidden = !this.gear[kind];
  }
}
