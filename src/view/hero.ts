// One procedurally built, procedurally animated player.
import * as THREE from 'three';
import { CHARACTERS, POWERS, isMove } from '../sim/data';
import type { Player } from '../sim/types';
import { glow, inked, lightFor, toon } from './materials';
import { CHARACTER_SHOES, type Shoe } from '../gear';
import { ShoeKit } from './shoe';
import { TEAM_COLORS } from './theme';

const TRIM = [0xffffff, 0xffffff];

const G = {
  upperArm: new THREE.CapsuleGeometry(0.085, 0.24, 4, 10).translate(0, -0.16, 0),
  foreArm: new THREE.CapsuleGeometry(0.075, 0.22, 4, 10).translate(0, -0.15, 0),
  hand: new THREE.SphereGeometry(0.105, 12, 10),
  thigh: new THREE.CapsuleGeometry(0.115, 0.26, 4, 10).translate(0, -0.18, 0),
  shorts: new THREE.CylinderGeometry(0.15, 0.19, 0.34, 14).translate(0, -0.15, 0),
  shin: new THREE.CapsuleGeometry(0.085, 0.26, 4, 10).translate(0, -0.18, 0),
  sock: new THREE.CylinderGeometry(0.095, 0.095, 0.13, 12).translate(0, -0.27, 0),
  torso: new THREE.CapsuleGeometry(0.235, 0.3, 6, 16).scale(1.08, 1, 0.82).translate(0, 0.3, 0),
  stripe: new THREE.CylinderGeometry(0.246, 0.246, 0.07, 18, 1, true).scale(1.08, 1, 0.82).translate(0, 0.27, 0),
  hips: new THREE.CapsuleGeometry(0.2, 0.06, 4, 14).scale(1.12, 0.85, 0.9),
  neck: new THREE.CylinderGeometry(0.08, 0.09, 0.14, 10),
  head: new THREE.SphereGeometry(0.29, 22, 18).scale(0.95, 1.02, 0.95),
  ear: new THREE.SphereGeometry(0.06, 8, 8),
  eye: new THREE.SphereGeometry(0.066, 12, 10).scale(1, 1.25, 0.5),
  pupil: new THREE.SphereGeometry(0.036, 10, 8).scale(1, 1.25, 0.5),
  brow: new THREE.CapsuleGeometry(0.016, 0.085, 3, 6).rotateZ(Math.PI / 2),
  mouth: new THREE.TorusGeometry(0.075, 0.014, 6, 12, Math.PI).rotateZ(Math.PI),
  nose: new THREE.SphereGeometry(0.035, 8, 8),
};

function buildHair(kind: string, color: number): THREE.Object3D {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, c = color) => {
    const m = inked(geo, c);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const cap = (r: number, amount: number) => new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI * amount);
  switch (kind) {
    case 'afro':
      add(new THREE.SphereGeometry(0.36, 18, 14), 0, 0.17, -0.08);
      add(new THREE.SphereGeometry(0.2, 12, 10), -0.24, 0.1, -0.06);
      add(new THREE.SphereGeometry(0.2, 12, 10), 0.24, 0.1, -0.06);
      break;
    case 'mohawk':
      for (let i = 0; i < 6; i++) add(new THREE.ConeGeometry(0.08, 0.26, 8), 0, 0.33 - Math.abs(i - 1.6) * 0.035, 0.17 - i * 0.1).rotation.x = 0.35 - i * 0.28;
      break;
    case 'bun':
      add(cap(0.305, 0.46), 0, 0.02, -0.02).rotation.x = -0.32;
      add(new THREE.SphereGeometry(0.14, 14, 10), 0, 0.33, -0.12);
      break;
    case 'cap':
      add(cap(0.31, 0.46), 0, 0.03, 0);
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.035, 18), 0, 0.07, 0.24).scale.z = 1.15;
      break;
    case 'spikes':
      add(cap(0.3, 0.42), 0, 0.02, -0.02).rotation.x = -0.28;
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * Math.PI * 2, r = i === 8 ? 0 : 0.17;
        const m = add(new THREE.ConeGeometry(0.075, 0.26, 7), Math.cos(a) * r, 0.33 - r * 0.35, Math.sin(a) * r - 0.04);
        m.rotation.set(Math.sin(a) * r * 3, 0, -Math.cos(a) * r * 3);
      }
      break;
    case 'locs':
      add(cap(0.305, 0.45), 0, 0.02, -0.02).rotation.x = -0.35;
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        const m = add(new THREE.CapsuleGeometry(0.045, 0.26, 3, 8), Math.cos(a) * 0.27, -0.04, Math.sin(a) * 0.23 - 0.03);
        m.rotation.z = Math.cos(a) * 0.25;
      }
      break;
    case 'flat':
      add(new THREE.CylinderGeometry(0.29, 0.26, 0.26, 18), 0, 0.23, -0.03);
      break;
    case 'headband':
      add(cap(0.3, 0.4), 0, 0.03, -0.03).rotation.x = -0.3;
      add(new THREE.CylinderGeometry(0.293, 0.293, 0.075, 22), 0, 0.1, 0, 0xffffff);
      break;
  }
  return g;
}

interface Pose {
  y: number; lean: number; twist: number; roll: number; nod: number;
  aLx: number; aLz: number; eL: number; aRx: number; aRz: number; eR: number;
  lL: number; kL: number; lR: number; kR: number;
}
const REST: Pose = { y: 0, lean: 0.06, twist: 0, roll: 0, nod: 0, aLx: 0.05, aLz: 0.16, eL: -0.35, aRx: 0.05, aRz: -0.16, eR: -0.35, lL: -0.12, kL: 0.24, lR: -0.12, kR: 0.24 };

export class Hero {
  readonly root = new THREE.Group();
  /** Where the ball sits when it is in the shooting hand. */
  readonly palm = new THREE.Object3D();
  private body = new THREE.Group(); // pivots around the middle for flips
  private hips = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private aL; private aR; private lL; private lR;
  private ice: THREE.Mesh;
  private aura: THREE.Mesh;
  private pool: THREE.Mesh;
  private layer = -1;
  private pose: Pose = { ...REST };
  private phase = 0;
  private grow = 1;
  private blink = 2;
  private eyes = new THREE.Group();

  readonly shoes: Shoe;
  private kit: ShoeKit;
  /** The two shoes, for effects that follow the feet. */
  readonly feet: THREE.Object3D[] = [];

  constructor(char: number, team: number, shoes: Shoe | null = null) {
    lightFor(team);
    this.shoes = shoes ?? CHARACTER_SHOES[char];
    this.kit = new ShoeKit(this.shoes);
    const c = CHARACTERS[char], jersey = TEAM_COLORS[team], trim = TRIM[team];
    const limb = (upper: THREE.Mesh, lower: THREE.Mesh[], jointY: number) => {
      const a = new THREE.Group(), b = new THREE.Group();
      a.add(upper, b);
      b.position.y = jointY;
      b.add(...lower);
      return { a, b };
    };
    const arm = (side: number) => {
      const hand = inked(G.hand, c.skin);
      hand.position.y = -0.36;
      const l = limb(inked(G.upperArm, c.skin), [inked(G.foreArm, c.skin), hand], -0.32);
      l.a.position.set(side * 0.31 * c.build, 0.5, 0);
      this.torso.add(l.a);
      return l;
    };
    const leg = (side: number) => {
      const l = limb(inked(G.thigh, c.skin), [inked(G.shin, c.skin), inked(G.sock, 0xffffff, false)], -0.38);
      const shoe = this.kit.shoe();
      shoe.position.x = side * 0.012; shoe.rotation.y = side * 0.14;
      l.b.add(shoe);
      this.feet.push(shoe);
      l.a.add(inked(G.shorts, jersey));
      l.a.position.set(side * 0.13 * c.build, -0.02, 0);
      this.hips.add(l.a);
      return l;
    };
    this.aL = arm(1); this.aR = arm(-1);
    this.lL = leg(1); this.lR = leg(-1);
    this.palm.position.set(0, -0.52, 0.06);
    this.aR.b.add(this.palm);

    const chest = inked(G.torso, jersey);
    chest.scale.x = chest.scale.z = c.build;
    const stripe = new THREE.Mesh(G.stripe, glow(trim, 0.9));
    stripe.scale.copy(chest.scale);
    const pelvis = inked(G.hips, jersey);
    pelvis.scale.x = c.build;
    const neck = inked(G.neck, c.skin, false);
    neck.position.y = 0.66;
    this.torso.add(chest, stripe, neck);
    this.torso.position.y = 0.06;

    this.head.position.y = 0.92;
    this.head.add(inked(G.head, c.skin), buildHair(c.hair, c.hairColor));
    for (const s of [-1, 1]) {
      const ear = inked(G.ear, c.skin); ear.position.set(s * 0.28, -0.02, 0);
      const eye = new THREE.Mesh(G.eye, new THREE.MeshBasicMaterial({ color: 0xe2e6f5 }));
      eye.position.set(s * 0.105, 0.01, 0.255); eye.rotation.y = s * 0.35;
      const pupil = new THREE.Mesh(G.pupil, new THREE.MeshBasicMaterial({ color: 0x07060f }));
      pupil.position.set(s * 0.1, 0.005, 0.285); pupil.rotation.y = s * 0.35;
      const brow = new THREE.Mesh(G.brow, toon(c.hairColor));
      brow.position.set(s * 0.115, 0.125, 0.262); brow.rotation.set(0, s * 0.4, s * 0.22);
      this.eyes.add(eye, pupil);
      this.head.add(ear, brow);
    }
    const mouth = new THREE.Mesh(G.mouth, new THREE.MeshBasicMaterial({ color: 0x07060f }));
    mouth.position.set(0.01, -0.1, 0.262);
    const nose = new THREE.Mesh(G.nose, toon(c.skin));
    nose.position.set(0, -0.05, 0.285);
    this.head.add(this.eyes, mouth, nose);
    this.torso.add(this.head);

    this.hips.add(pelvis, this.torso);
    this.body.add(this.hips);
    this.root.add(this.body);
    this.root.scale.set(1, 1, 1);
    this.body.scale.setScalar(c.tall);

    this.ice = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.05, 1).scale(0.75, 1.1, 0.75),
      new THREE.MeshPhongMaterial({ color: 0x9bebff, emissive: 0x4fb4dd, transparent: true, opacity: 0.5, flatShading: true, shininess: 120, depthWrite: false }),
    );
    this.ice.position.y = 1;
    this.ice.renderOrder = 40; // over the body it encloses
    this.aura = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.78, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    this.aura.position.y = 0.025;
    this.ice.visible = this.aura.visible = false;
    this.root.add(this.ice, this.aura);
    // Light the player spills on the floor.
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(0.95, 32).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(jersey) }, k: { value: 1 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; uniform float k; varying vec2 u; void main(){ float d = 1. - length(u - .5) * 2.; gl_FragColor = vec4(c, d * d * .55 * k); }',
    }));
    this.root.add(this.pool);
    lightFor(-1);
  }

  dispose() { this.kit.dispose(); }

  /** Draw order: outlines, then the body, nearer players after farther ones. */
  setLayer(n: number) {
    if (n === this.layer) return;
    this.layer = n;
    this.body.traverse((o) => { o.renderOrder = o.userData.hull ? n * 2 : n * 2 + 1; });
  }

  /** Move toward the pose for what the player is doing now. */
  update(p: Player, dt: number, time: number, hasBall: boolean, ballY: number, cheer: number, since = 0) {
    const speed = Math.hypot(p.vx, p.vz);
    this.phase += dt * (4 + speed * 1.75);
    const t: Pose = { ...REST };
    let rate = 16, flip = 0, spin = 0, sink = 0;
    const sw = Math.sin(this.phase), run = Math.min(1, speed / 4);

    if (p.act === 'run' || p.act === 'steal' || p.act === 'shove' || isMove(p.act)) {
      if (run > 0.15) {
        const a = 0.55 + 0.45 * Math.min(1, speed / 8);
        t.lL = -sw * a - 0.15; t.lR = sw * a - 0.15;
        t.kL = 0.35 + Math.max(0, Math.cos(this.phase)) * 1.1 * run;
        t.kR = 0.35 + Math.max(0, -Math.cos(this.phase)) * 1.1 * run;
        t.aLx = sw * a; t.aRx = -sw * a; t.eL = t.eR = -1.2;
        t.lean = 0.12 + speed * 0.028;
        t.y = Math.abs(Math.cos(this.phase)) * 0.05;
        t.twist = sw * 0.12;
        rate = 26;
      } else {
        const b = Math.sin(time * 3 + p.id * 2);
        t.y = -0.03 + b * 0.012;
        t.eL = t.eR = -0.5 - b * 0.05;
      }
      if (hasBall) {
        const h = Math.min(1, Math.max(0, (ballY - 0.17) / 0.85));
        const x = -0.35 - h * 0.45, e = -0.25 - h * 0.75;
        // The other arm guards the ball.
        if (p.hand > 0) { t.aRx = x; t.eR = e; t.aRz = -0.22; t.aLx = -0.55; t.aLz = 0.5; }
        else { t.aLx = x; t.eL = e; t.aLz = 0.22; t.aRx = -0.55; t.aRz = -0.5; }
        t.lean += 0.12; t.y -= 0.06;
      } else if (run <= 0.15 && !cheer) { t.aLz = 0.55; t.aRz = -0.55; t.aLx = t.aRx = -0.5; t.y -= 0.08; t.lL = t.lR = -0.42; t.kL = t.kR = 0.75; }
    }
    switch (p.act) {
      case 'spin': spin = Math.min(1, p.actT / (p.actDur || 1)) * Math.PI * 2; t.aLz = 0.9; t.y = -0.1; break;
      case 'cross': {
        const lat = Math.sign(p.vx * Math.cos(p.face) - p.vz * Math.sin(p.face)) || 1;
        t.y = -0.24; t.lean = 0.42; t.roll = -lat * 0.42; t.twist = -p.hand * 0.5;
        t.lL = lat > 0 ? -0.9 : 0.35; t.lR = lat > 0 ? 0.35 : -0.9; t.kL = t.kR = 0.95;
        t.aLx = t.aRx = -0.6; t.eL = t.eR = -0.5; rate = 34;
        break;
      }
      case 'stepback': {
        const k = Math.min(1, p.actT / (p.actDur || 1));
        t.y = Math.sin(k * Math.PI) * 0.22 - 0.06; t.lean = -0.22; t.nod = 0.1;
        t.lL = -0.95; t.kL = 0.5; t.lR = 0.3; t.kR = 0.75; rate = 34;
        break;
      }
      case 'hesi':
        t.y = -0.2; t.lean = 0.02; t.nod = -0.2; t.twist = p.hand * 0.35;
        t.lL = -0.95; t.kL = 1.0; t.lR = 0.5; t.kR = 0.75;
        t.aLx = t.aRx = -0.35; t.eL = t.eR = -0.4; rate = 32;
        break;
      case 'stumble': {
        const w = Math.sin(p.actT * 22), k = p.actT / (p.actDur || 1);
        t.y = -0.32 * Math.sin(Math.min(1, k * 1.3) * Math.PI); t.lean = -0.35; t.roll = w * 0.4; t.twist = -w * 0.5;
        t.aLx = -1.4 + w; t.aRx = -1.4 - w; t.aLz = 1.3; t.aRz = -1.3; t.eL = t.eR = -0.2;
        t.lL = -1.0 + w * 0.5; t.lR = 0.1 - w * 0.5; t.kL = 1.1; t.kR = 1.2; rate = 30;
        break;
      }
      case 'steal': t.aRx = -1.5; t.eR = -0.05; t.lean = 0.5; t.twist = 0.5; rate = 30; break;
      case 'shove': t.aLx = t.aRx = -1.55; t.eL = t.eR = p.actT > 0.07 ? -0.05 : -1.4; t.lean = 0.42; rate = 34; break;
      case 'shoot':
        t.aRx = p.used ? -2.75 : -2.55; t.eR = p.used ? -0.1 : -0.95; t.aRz = 0.05;
        t.aLx = p.used ? -2.2 : -2.5; t.eL = -0.8; t.aLz = -0.05;
        t.lL = -0.15; t.lR = 0.12; t.kL = t.kR = 0.35; t.lean = -0.05; t.nod = -0.25; rate = 22;
        break;
      case 'fake': {
        // Up on the toes with the ball high, then straight back down.
        const up = p.actT < p.actDur * 0.4;
        t.aRx = up ? -2.6 : -1.1; t.eR = up ? -0.9 : -1.3; t.aRz = 0.05;
        t.aLx = up ? -2.5 : -1.1; t.eL = up ? -0.8 : -1.2; t.aLz = -0.05;
        t.lL = t.lR = up ? -0.1 : -0.55; t.kL = t.kR = up ? 0.15 : 1; t.y = up ? 0.07 : -0.14; t.nod = -0.3; t.lean = up ? -0.05 : 0.2; rate = 32;
        break;
      }
      case 'jump':
        t.aLx = t.aRx = -2.95; t.eL = t.eR = -0.08; t.aLz = 0.12; t.aRz = -0.12;
        t.lL = -0.5; t.kL = 1.1; t.lR = 0.1; t.kR = 0.5; t.nod = -0.35;
        break;
      case 'dunk': {
        const k = Math.min(1, p.actT / (p.actDur || 1));
        const slam = k > 0.86, turn = Math.min(1, Math.max(0, (k - 0.18) / 0.62));
        const ease = turn * turn * (3 - 2 * turn);
        t.aRx = slam ? -2.1 : -2.95; t.eR = slam ? -0.1 : -0.35; t.aRz = -0.08;
        t.aLx = -0.7; t.aLz = 1.0; t.eL = -0.7;
        t.lL = -1.15; t.kL = 1.75; t.lR = 0.35; t.kR = 0.95; t.nod = -0.2; rate = 18;
        if (p.actDur > 0.72) {
          if (p.style === 0) { t.lL = -1.5; t.lR = -0.9; t.kL = t.kR = 0.35; } // rider
          if (p.style === 1) spin = ease * Math.PI * 2; // full turn
          if (p.style === 2) { t.aRx = -2.95 - ease * Math.PI * 2; rate = 60; } // windmill
          if (p.style === 3) flip = ease * Math.PI * 2; // front flip
          if (p.style === 4) { t.aRx = slam ? -2.1 : k > 0.62 ? -3.7 : -2.6; t.eR = slam ? -0.1 : -1.5; t.lL = t.lR = 0.5; t.kL = t.kR = 1.6; } // cocked back
        }
        break;
      }
      case 'hang':
        t.aRx = t.aLx = -2.7; t.eR = t.eL = -0.15;
        t.lL = -0.9 + Math.sin(time * 9) * 0.4; t.lR = -0.5 + Math.sin(time * 9 + 1) * 0.4; t.kL = 1.2; t.kR = 0.9;
        break;
      case 'down': {
        const k = p.actT / (p.actDur || 1);
        const lie = k < 0.7 ? Math.min(1, k * 6) : 1 - (k - 0.7) / 0.3;
        flip = -lie * 1.45; sink = lie * 0.86;
        t.aLz = 1.4; t.aRz = -1.4; t.lL = -0.6; t.lR = -0.2; t.kL = 0.7; t.kR = 0.4;
        break;
      }
      case 'frozen': t.aLx = -0.8; t.aRx = -1.4; t.lL = -0.5; t.lR = 0.3; break;
    }
    if (cheer && p.act === 'run') {
      const b = Math.abs(Math.sin(time * 8)), w = Math.sin(time * 9);
      switch (cheer) {
        case 2: // flex
          t.aLx = t.aRx = -0.15; t.aLz = 1.45; t.aRz = -1.45; t.eL = t.eR = -2.1 - b * 0.3;
          t.lean = -0.12; t.nod = -0.15; t.y = -0.05 - b * 0.05; t.lL = -0.4; t.lR = -0.4; t.kL = t.kR = 0.7; rate = 20;
          break;
        case 3: // roar with the arms wide
          t.aLx = t.aRx = -0.9 + w * 0.12; t.aLz = 1.5; t.aRz = -1.5; t.eL = t.eR = -0.15; t.lean = -0.38; t.nod = -0.45; t.y = b * 0.12;
          break;
        case 4: { // back flip, then arms up
          const k = Math.min(1, Math.max(0, (since - 0.75) / 0.6));
          flip = -k * k * (3 - 2 * k) * Math.PI * 2; sink = -Math.sin(k * Math.PI) * 1.1;
          if (k > 0 && k < 1) { t.lL = t.lR = -1.7; t.kL = t.kR = 1.9; t.aLx = t.aRx = -1.2; rate = 24; } else { t.aLx = t.aRx = -2.9; t.aLz = 0.5; t.aRz = -0.5; }
          break;
        }
        case 5: // dance
          t.roll = w * 0.28; t.twist = -w * 0.5; t.y = -0.1 - b * 0.1; t.aLx = -1.5 + w * 0.9; t.aRx = -1.5 - w * 0.9; t.eL = t.eR = -1.5;
          t.lL = -0.4 + w * 0.25; t.lR = -0.4 - w * 0.25; t.kL = t.kR = 0.75; rate = 24;
          break;
        default: t.aRx = -2.9; t.eR = -0.2 - b * 0.5; t.aLx = -2.6 + b * 0.4; t.aLz = 0.35;
      }
    }

    const f = 1 - Math.exp(-rate * dt), q = this.pose;
    for (const k in t) q[k as keyof Pose] += (t[k as keyof Pose] - q[k as keyof Pose]) * f;
    if (p.act !== 'dunk' && q.aRx < -4) q.aRx += Math.PI * 2;

    this.hips.position.y = 0.88 + q.y;
    this.torso.rotation.set(q.lean, q.twist, q.roll);
    this.head.rotation.set(q.nod - q.lean * 0.6, -q.twist, 0);
    this.aL.a.rotation.set(q.aLx, 0, q.aLz); this.aL.b.rotation.x = q.eL;
    this.aR.a.rotation.set(q.aRx, 0, q.aRz); this.aR.b.rotation.x = q.eR;
    this.lL.a.rotation.x = q.lL; this.lL.b.rotation.x = q.kL;
    this.lR.a.rotation.x = q.lR; this.lR.b.rotation.x = q.kR;

    // Flip about the waist rather than the feet.
    const mid = 1.0;
    this.body.rotation.set(flip, 0, 0);
    this.body.position.set(0, mid - Math.cos(flip) * mid - sink, -Math.sin(flip) * mid);
    if (p.act === 'down') this.body.position.z = 0;

    if ((this.blink -= dt) < 0) this.blink = 1.5 + Math.random() * 3;
    this.eyes.scale.y = this.blink < 0.09 ? 0.1 : 1;

    this.grow += ((p.power === 'giant' ? 1.5 : 1) - this.grow) * Math.min(1, dt * 9);
    this.root.scale.setScalar(this.grow);
    this.root.rotation.y = p.face + spin;
    this.pool.position.y = 0.015 - p.y / this.grow;
    (this.pool.material as THREE.ShaderMaterial).uniforms.k.value = 1 / (1 + p.y * 1.2);
    this.ice.visible = p.act === 'frozen';
    this.aura.visible = p.power !== null && p.y < 0.5;
    if (p.power) {
      const m = this.aura.material as THREE.MeshBasicMaterial;
      m.color.setHex(POWERS[p.power].color);
      m.opacity = p.powerT < 2 ? 0.4 + 0.4 * Math.sin(time * 18) : 0.8;
    }
  }
}
