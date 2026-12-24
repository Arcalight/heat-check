// A chunky basketball shoe and a designed ball, built from the choices in gear.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLASSIC_BALL, PALETTE, type BallLook, type Shoe } from '../gear';
import { NO_MIRROR, canvasTexture, glow, inked, painted } from './materials';
import { paintBall, paintShoe } from './paint';

const HEEL = -0.15, LENGTH = 0.54, GROUND = -0.5, DECK = -0.43;
const TOPS = [0.13, 0.2, 0.29]; // how far each shape's collar rises above the sole
const step = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
/** Half width and height of the upper, s running from heel (0) to toe (1). */
const wide = (s: number) => mix(0.104, 0.128, step(s, 0.4, 0.72)) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(s * 2 - 1), 3.4)));
const high = (s: number, top: number) => mix(mix(top, 0.15, step(s, 0.46, 0.56)), 0.095, step(s, 0.5, 0.82)) * (s > 0.82 ? Math.sqrt(1 - ((s - 0.82) / 0.18) ** 2 * 0.85) : 1);

function upper(top: number) {
  const S = 32, A = 20, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= S; i++) {
    const s = (1 - Math.cos((i / S) * Math.PI)) / 2 * 0.5 + (i / S) * 0.5, w = wide(s), h = high(s, top);
    for (let j = 0; j <= A; j++) {
      const a = (j / A) * Math.PI, c = Math.cos(a), y = h * Math.pow(Math.sin(a), 0.62);
      const waist = 1 - 0.14 * step(y, 0.1, 0.2); // the ankle is narrower than the foot
      pos.push(w * waist * Math.sign(c) * Math.pow(Math.abs(c), 0.62), DECK + y, HEEL + s * LENGTH);
      uv.push(s, j / A);
      if (i < S && j < A) { const n = i * (A + 1) + j; idx.push(n, n + 1, n + A + 1, n + 1, n + A + 2, n + A + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function soleShape() {
  const o = new THREE.Shape(), N = 28;
  for (let i = 0; i <= N; i++) { const s = (1 - Math.cos((i / N) * Math.PI)) / 2; o.lineTo(wide(s) + 0.004, -(HEEL + s * LENGTH)); }
  for (let i = N; i >= 0; i--) { const s = (1 - Math.cos((i / N) * Math.PI)) / 2; o.lineTo(-wide(s) - 0.004, -(HEEL + s * LENGTH)); }
  return new THREE.ExtrudeGeometry(o, { depth: DECK - GROUND - 0.02, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, GROUND + 0.012, 0);
}
function laces(top: number) {
  const bars = [0.55, 0.61, 0.67, 0.73].map((s) => new THREE.CapsuleGeometry(0.011, 0.085, 3, 6).rotateZ(Math.PI / 2).translate(0, DECK + high(s, top) + 0.004, HEEL + s * LENGTH));
  return mergeGeometries(bars);
}
/** A padded collar around the ankle and the tongue standing up in front of it. */
function collar(top: number) {
  const ring = new THREE.TorusGeometry(0.1, 0.022, 8, 22).rotateX(Math.PI / 2).scale(0.92, 1, 1.12).translate(0, DECK + top - 0.012, -0.015);
  const tongue = new THREE.CapsuleGeometry(0.042, 0.05, 4, 12).rotateZ(Math.PI / 2).scale(1, 1, 0.42).rotateX(0.35).translate(0, DECK + top + 0.012, 0.1);
  return mergeGeometries([ring, tongue]);
}
const HOLE = new THREE.CircleGeometry(0.1, 24).rotateX(-Math.PI / 2).scale(0.92, 1, 1.12).translate(0, 0, -0.015);
const SOLE = soleShape();
const parts = TOPS.map((t) => ({ upper: upper(t), laces: laces(t), collar: collar(t) }));

/** Shoes for one player. Call lightFor(team) first; dispose() when the player leaves. */
export class ShoeKit {
  private made: THREE.Material[] = [];
  private map: THREE.Texture;
  private skin: THREE.Material;
  /** Up close, on the design screen, everything is dimmed below the point where it would bloom. */
  constructor(private look: Shoe, private inGame = true) {
    this.map = canvasTexture(512, 512, (g) => paintShoe(g, 512, 512, look));
    this.skin = painted(this.map, inGame ? 1 : 0.78);
    this.made.push(this.skin);
  }
  /** One shoe, placed to hang from a shin. */
  shoe() {
    const l = this.look, p = parts[l.shape], g = new THREE.Group();
    const color = (i: number, gain: number) => { const m = glow(PALETTE[i].hex, gain); this.made.push(m); return m; };
    const body = inked(p.upper, 0xffffff, this.inGame);
    body.material = this.skin;
    const lace = new THREE.Mesh(p.laces, color(l.laces, this.inGame ? 0.95 : 0.72)), pad = new THREE.Mesh(p.collar, color(l.accent, 0.62));
    // The sole lights up, which is what makes a shoe readable from across the court.
    const sole = new THREE.Mesh(SOLE, color(l.sole, !this.inGame ? 0.78 : l.sole === 1 ? 1 : 1.25));
    lace.layers.set(NO_MIRROR); pad.layers.set(NO_MIRROR);
    g.add(body, sole, lace, pad);
    if (!this.inGame) { const hole = new THREE.Mesh(HOLE, color(1, 0.35)); hole.position.y = DECK + TOPS[l.shape] + 0.004; g.add(hole); }
    return g;
  }
  dispose() { this.map.dispose(); this.made.forEach((m) => m.dispose()); }
}

/** A ball that can change its design in place. */
export class BallKit {
  readonly root = new THREE.Group();
  private skins = new Map<BallLook, { skin: THREE.Material; seam: THREE.Material; map: THREE.Texture }>();
  private body: THREE.Mesh;
  private seams: THREE.Mesh[] = [];
  look: BallLook | null = null;
  constructor(private inGame = true) {
    this.body = inked(new THREE.SphereGeometry(0.17, 28, 20), 0xffffff, inGame);
    this.root.add(this.body);
    const t = new THREE.TorusGeometry(0.17, 0.008, 6, 32);
    for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) {
      const m = new THREE.Mesh(t);
      m.rotation.set(r[0], r[1], r[2]);
      this.seams.push(m); this.root.add(m);
    }
    this.wear(null);
  }
  wear(b: BallLook | null) {
    const look = b ?? CLASSIC_BALL;
    if (look === this.look) return;
    this.look = look;
    let s = this.skins.get(look);
    if (!s) {
      const map = canvasTexture(512, 256, (g) => paintBall(g, 512, 256, look));
      map.wrapS = THREE.RepeatWrapping;
      s = { map, skin: painted(map, this.inGame ? 1 : 0.78), seam: glow(look === CLASSIC_BALL ? 0x3a1206 : PALETTE[look.lines].hex, this.inGame ? 1 : 0.78) };
      this.skins.set(look, s);
    }
    this.body.material = s.skin;
    for (const m of this.seams) m.material = s.seam;
  }
  /** Drop the textures of every design but the classic one. */
  clear() {
    this.wear(null);
    for (const [k, s] of this.skins) if (k !== CLASSIC_BALL) { s.map.dispose(); s.skin.dispose(); s.seam.dispose(); this.skins.delete(k); }
  }
}
