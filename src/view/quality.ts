export interface Settings { ratio: number; mirror: boolean; bloom: boolean }

const WINDOW = 50; // frames per measurement
const SLOW = 0.024; // seconds per frame that counts as struggling

/** Trades looks for speed, one step at a time, on phones that cannot keep up. */
export class Quality {
  private steps: Settings[];
  private at = 0;
  private total = 0;
  private frames = 0;
  private before = 0; // average frame time when the first step down was taken
  private settled = false;

  constructor(pixels = globalThis.devicePixelRatio || 1) {
    const r = Math.min(pixels, 2), low = Math.min(r, 1.4);
    this.steps = [
      { ratio: r, mirror: true, bloom: true },
      { ratio: low, mirror: true, bloom: true },
      { ratio: low, mirror: false, bloom: true },
      { ratio: Math.min(r, 1.2), mirror: false, bloom: false },
    ];
  }
  get now() { return this.steps[this.at]; }

  /** Feed one frame's duration. True when the settings changed. */
  sample(dt: number): boolean {
    if (this.settled || dt >= 0.1) return false; // a pause or a tab switch, not a slow phone
    this.total += dt;
    if (++this.frames < WINDOW) return false;
    const mean = this.total / this.frames;
    this.total = this.frames = 0;
    if (mean < SLOW) { this.before = 0; return false; }
    if (!this.at) this.before = mean;
    if (this.at < this.steps.length - 1) { this.at++; return true; }
    this.settled = true;
    // Nothing helped, so the phone is capping its frame rate (battery saver). Keep the good looks.
    if (this.before && mean > this.before * 0.9) { this.at = 0; return true; }
    return false;
  }
}
