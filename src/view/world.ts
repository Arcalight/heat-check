// The night court and everything around it.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { COURT, HOOP_X, RIM_Y, THREE as ARC } from '../sim/data';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NO_MIRROR, canvasTexture, glow, inked } from './materials';
import { TEAM_COLORS, theme } from './theme';

const W = 25, D = 14.6;
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');
type G2 = CanvasRenderingContext2D;

function flame(g: G2, sc: number) {
  g.beginPath(); g.moveTo(0, -1.25 * sc);
  g.bezierCurveTo(0.25 * sc, -0.7 * sc, 0.95 * sc, -0.4 * sc, 0.85 * sc, 0.35 * sc);
  g.bezierCurveTo(0.75 * sc, 1.05 * sc, -0.75 * sc, 1.05 * sc, -0.85 * sc, 0.35 * sc);
  g.bezierCurveTo(-0.9 * sc, 0, -0.55 * sc, -0.25 * sc, -0.45 * sc, -0.6 * sc);
  g.bezierCurveTo(-0.2 * sc, -0.45 * sc, 0, -0.8 * sc, 0, -1.25 * sc);
}

function courtTexture() {
  const k = 80;
  return canvasTexture(W * k, Math.round(D * k), (g) => {
    const X = (x: number) => (x + W / 2) * k, Z = (z: number) => (z + D / 2) * k;
    const hx = COURT.hx + 0.35, hz = COURT.hz + 0.35, [c0, c1] = TEAM_COLORS.map(css);
    g.fillStyle = css(theme.night); g.fillRect(0, 0, W * k, D * k);
    g.lineJoin = 'round';
    const inside = (f: () => void) => { g.save(); g.beginPath(); g.rect(X(-hx), Z(-hz), hx * 2 * k, hz * 2 * k); g.clip(); f(); g.restore(); };
    const markings = (col: (s: number) => string, w: number) => {
      g.lineWidth = w * k;
      for (const s of [-1, 1]) {
        g.strokeStyle = col(s);
        g.beginPath(); g.moveTo(X(0), Z(-hz)); g.lineTo(X(s * hx), Z(-hz)); g.lineTo(X(s * hx), Z(hz)); g.lineTo(X(0), Z(hz)); g.stroke();
        inside(() => { g.beginPath(); g.arc(X(s * HOOP_X), Z(0), ARC * k, 0, 7); g.stroke(); });
        g.strokeRect(X(s > 0 ? HOOP_X - 4.2 : -hx), Z(-1.8), (hx - HOOP_X + 4.2) * k, 3.6 * k);
        g.beginPath(); g.arc(X(s * (HOOP_X - 4.2)), Z(0), 1.8 * k, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke();
      }
    };
    inside(() => { g.fillStyle = css(theme.court); g.fillRect(0, 0, W * k, D * k); });
    markings((s) => (s > 0 ? c0 : c1), 0.07);
    g.strokeStyle = css(theme.centre); g.beginPath(); g.moveTo(X(0), Z(-hz)); g.lineTo(X(0), Z(-1.8)); g.moveTo(X(0), Z(1.8)); g.lineTo(X(0), Z(hz)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(0), 1.8 * k, 0, 7); g.stroke();
    g.save(); g.translate(X(0), Z(0)); g.scale(k, k); g.lineWidth = 0.07; flame(g, 1.05); g.stroke(); g.restore();
  });
}

/** Polished floor: the painted court plus a soft mirror of what stands on it. */
function floor(unmirrored: THREE.Object3D[]): { mesh: THREE.Object3D; mirror(on: boolean): void } {
  const m = new Reflector(new THREE.PlaneGeometry(W, D), {
    textureWidth: 768, textureHeight: 512, multisample: 0,
    shader: {
      name: 'floor',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, map: { value: null }, amount: { value: 0 }, gain: { value: 1 } },
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 r; varying vec2 u; void main(){ u = uv; r = textureMatrix * vec4(position,1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse, map; uniform float amount, gain; uniform vec3 color; varying vec4 r; varying vec2 u;
        void main(){
          vec2 p = r.xy / r.w; vec3 s = vec3(0.);
          for (int i = -6; i <= 6; i++) s += min(vec3(1.4), texture2D(tDiffuse, p + vec2(0., float(i) * .0028)).rgb);
          gl_FragColor = vec4(texture2D(map, u).rgb * gain * color + s / 13. * amount, 1.);
          #include <colorspace_fragment>
        }`,
    },
  });
  const f = (m.material as THREE.ShaderMaterial).uniforms;
  f.map.value = courtTexture();
  f.color.value = new THREE.Color(1, 1, 1);
  f.amount.value = theme.reflect;
  f.gain.value = 1.25;
  m.rotation.x = -Math.PI / 2;
  // Lettering and nets make a messy mirror image, so leave them out of it.
  const reflect = m.onBeforeRender;
  let on = true;
  m.onBeforeRender = (...a) => {
    if (!on) return;
    for (const o of unmirrored) o.visible = false;
    reflect.apply(m, a);
    for (const o of unmirrored) o.visible = true;
  };
  return { mesh: m, mirror(v) { on = v; f.amount.value = v ? theme.reflect : 0; } };
}

export class Hoop {
  readonly group = new THREE.Group();
  readonly rim = new THREE.Group();
  private net: THREE.LineSegments;
  private base: Float32Array;
  private shake = 0;
  private swish = 0;
  private stretch = 0;
  private ring!: THREE.Mesh;
  private board!: THREE.Mesh;
  private beam!: THREE.Mesh;
  private glass: { mesh: THREE.Mesh; bits: { at: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; turn: THREE.Euler; tri: THREE.Vector3[] }[] } | null = null;
  private gone = -1; // seconds since the backboard broke
  slow = 1;

  constructor(private side: number) {
    const s = side, g = this.group, own = TEAM_COLORS[s > 0 ? 0 : 1];
    const pole = inked(new THREE.CylinderGeometry(0.1, 0.12, 3.7, 14), theme.prop);
    pole.position.set(s * (HOOP_X + 1.75), 1.85, 0);
    const beam = inked(new THREE.CylinderGeometry(0.06, 0.08, 1.4, 12).rotateZ(Math.PI / 2), theme.prop);
    beam.position.set(s * (HOOP_X + 1.1), 3.45, 0);
    const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 1.5, 18), glow(theme.prop, 1.4));
    strip.position.set(s * (HOOP_X + 1.75), 0.8, 0);
    const bandGeo = new THREE.TorusGeometry(0.2, 0.022, 8, 28).rotateX(Math.PI / 2);
    for (const y of [0.1, 1.5]) { const b = new THREE.Mesh(bandGeo, glow(own, 1.7)); b.position.set(s * (HOOP_X + 1.75), y, 0); g.add(b); }
    g.add(pole, beam, strip);

    // A glass backboard with a tube of light around it.
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.3), glow(0xffffff, 1, {
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      map: canvasTexture(500, 325, (c) => {
        c.fillStyle = 'rgba(150,170,255,.13)'; c.beginPath(); c.roundRect(12, 12, 476, 301, 18); c.fill();
        c.lineWidth = 13; c.strokeStyle = css(own); c.stroke();
        c.lineWidth = 11; c.strokeRect(182, 142, 136, 104);
      }),
    }));
    board.position.set(s * 0.4, 0.42, 0);
    board.rotation.y = (-s * Math.PI) / 2;
    const hot = theme.hoop;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 8, 32).rotateX(Math.PI / 2), glow(hot, 1.6));
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.14), glow(hot, 1.2));
    neck.position.x = s * 0.35;
    this.ring = ring;
    this.board = board;
    this.beam = beam;
    const pts: number[] = [], N = 10, rows = 4;
    const at = (i: number, r: number) => {
      const a = ((i + r * 0.5) / N) * Math.PI * 2, rad = 0.28 - r * 0.035;
      return [Math.cos(a) * rad, -r * 0.13, Math.sin(a) * rad];
    };
    for (let r = 0; r < rows; r++) for (let i = 0; i < N; i++) pts.push(...at(i, r), ...at(i, r + 1), ...at(i, r), ...at(i - 1, r + 1));
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.base = new Float32Array(pts);
    this.net = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xe6ecff }));
    this.rim.add(board, ring, neck, this.net);
    this.rim.position.set(s * HOOP_X, RIM_Y, 0);
    g.add(this.rim);
  }
  /** Break the backboard, or put up a new one. */
  set broken(on: boolean) {
    if (on === this.gone >= 0) return;
    this.gone = on ? 0 : -1;
    this.board.visible = !on;
    this.beam.rotation.z = 0;
    this.rim.position.y = RIM_Y;
    this.rim.rotation.set(0, 0, 0);
    if (this.glass) { this.group.remove(this.glass.mesh); this.glass.mesh.geometry.dispose(); this.glass = null; }
    if (on) this.shatter();
  }
  private shatter() {
    const s = this.side, NX = 9, NY = 6, r = Math.random, bits = [], own = new THREE.Color(TEAM_COLORS[s > 0 ? 0 : 1]);
    // Jittered corners, so the pieces look broken rather than cut.
    const corner = Array.from({ length: (NX + 1) * (NY + 1) }, (_, n) => {
      const i = n % (NX + 1), j = Math.floor(n / (NX + 1)), inX = i > 0 && i < NX, inY = j > 0 && j < NY;
      return new THREE.Vector3(0, ((j + (inY ? r() - 0.5 : 0) * 0.8) / NY - 0.5) * 1.3, ((i + (inX ? r() - 0.5 : 0) * 0.8) / NX - 0.5) * 2);
    });
    const col: number[] = [], c = new THREE.Color();
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, q = [a, a + 1, a + NX + 1, a + NX + 2];
      for (const t of [[q[0], q[1], q[2]], [q[1], q[3], q[2]]]) {
        const p = t.map((k) => corner[k]), mid = new THREE.Vector3().add(p[0]).add(p[1]).add(p[2]).divideScalar(3);
        const push = 1.2 + 2.6 * Math.exp(-mid.length() * 1.4) + r();
        bits.push({
          at: new THREE.Vector3(s * (HOOP_X + 0.4), RIM_Y + 0.42 + mid.y, mid.z), tri: p.map((k) => k.clone().sub(mid)), turn: new THREE.Euler(),
          v: new THREE.Vector3(-s * push * (0.5 + r()), mid.y * 2.6 + r() * 2.4, mid.z * 2.6 + (r() - 0.5) * 1.6), spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(16),
        });
        const edge = i === 0 || j === 0 || i === NX - 1 || j === NY - 1;
        c.copy(edge ? own : new THREE.Color(0xc4d2ff)).multiplyScalar(0.8 + r() * 0.7);
        for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
      }
    }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(bits.length * 9), 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.75, depthWrite: false }));
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.glass = { mesh, bits };
  }
  private fall(dt: number) {
    this.gone += dt;
    const g = this.gone, pos = this.glass!.mesh.geometry.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
    this.glass!.bits.forEach((b, n) => {
      b.v.y -= 9.5 * dt;
      b.at.addScaledVector(b.v, dt);
      if (b.at.y < 0.04) { b.at.y = 0.04; b.v.set(b.v.x * 0.55, b.v.y < -1.5 ? -b.v.y * 0.28 : 0, b.v.z * 0.55); b.spin.multiplyScalar(0.4); if (b.v.y === 0) { b.turn.z = Math.PI / 2; b.turn.x = 0; b.spin.set(0, 0, 0); } }
      b.turn.x += b.spin.x * dt; b.turn.y += b.spin.y * dt; b.turn.z += b.spin.z * dt;
      b.tri.forEach((t, k) => { v.copy(t).applyEuler(b.turn).add(b.at); pos.setXYZ(n * 3 + k, v.x, v.y, v.z); });
    });
    pos.needsUpdate = true;
    // The rim hangs on for a moment, then drops and bounces once. The arm that held it sags.
    const t = Math.max(0, g - 0.35), land = Math.sqrt((2 * (RIM_Y - 0.08)) / 11), after = t - land;
    this.rim.position.y = t < land ? RIM_Y - 5.5 * t * t : 0.08 + (after < 0.5 ? 4 * 0.35 * (after / 0.5) * (1 - after / 0.5) : 0);
    this.rim.rotation.z = -this.side * Math.min(1, t / land) * 0.25 * (after > 0.5 ? 0.3 : 1);
    this.beam.rotation.z = this.side * -0.16 * Math.min(1, g * 2);
  }
  hit(power: number) { this.shake = Math.max(this.shake, power); }
  /** A giant ball makes the rim stretch to let it through. */
  score(big = false) { this.swish = 1; if (big) this.stretch = 1; }
  update(dt: number, time: number) {
    this.shake *= Math.exp(-3.2 * dt);
    if (this.gone >= 0) this.fall(dt * this.slow);
    else this.rim.rotation.z = Math.sin(time * 38) * 0.09 * this.shake * this.side;
    this.stretch *= Math.exp(-5 * dt);
    this.ring.scale.set(1 + this.stretch * 0.9, 1, 1 + this.stretch * 0.9);
    this.swish *= Math.exp(-4 * dt);
    if (this.swish > 0.01) {
      const a = this.net.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) {
        const y = this.base[i * 3 + 1], k = 1 + this.swish * Math.sin(time * 22 + y * 9) * -y * 1.4;
        a.setXYZ(i, this.base[i * 3] * k, y * (1 + this.swish * 0.35 * Math.sin(time * 26)), this.base[i * 3 + 2] * k);
      }
      a.needsUpdate = true;
    }
  }
}

export class World {
  readonly hoops: [Hoop, Hoop];
  /** Turn the floor's mirror off on phones that need the speed. */
  readonly mirror: (on: boolean) => void;
  excite = 0;
  private sign!: THREE.MeshBasicMaterial;
  private phones!: THREE.PointsMaterial;
  private unmirrored: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene) {
    const c3 = (n: number) => { const c = new THREE.Color(n); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
    const [s0, s1, s2] = theme.sky.map(c3);
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(120, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying float h; void main(){ vec3 c = mix(${s0}, ${s1}, smoothstep(-.05,.16,h)); c = mix(c, ${s2}, smoothstep(.12,.5,h)); gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
        }`,
    })));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 60).rotateX(-Math.PI / 2), glow(theme.night));
    ground.position.set(0, -0.05, 0);
    const deck = floor(this.unmirrored);
    this.mirror = deck.mirror;
    scene.add(deck.mesh, ground);
    this.hoops = [new Hoop(1), new Hoop(-1)];
    scene.add(this.hoops[0].group, this.hoops[1].group);
    this.unmirrored.push(this.hoops[0].rim, this.hoops[1].rim);
    this.stands(scene);
    this.backdrop(scene);
  }

  /** Dark stands: a low wall with one clean line of light, and the crowd's phones behind it. */
  private stands(scene: THREE.Scene) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(25, 0.75, 0.2), glow(theme.prop));
    wall.position.set(0, 0.37, -7.6);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 25, 8).rotateZ(Math.PI / 2), glow(0xc9bcff, 0.8));
    rail.position.set(0, 0.78, -7.5);
    scene.add(wall, rail);
    const pts: number[] = [], cols: number[] = [], c = new THREE.Color(), rnd = Math.random;
    for (let i = 0; i < theme.lights; i++) {
      const row = Math.floor(rnd() * 4);
      pts.push((rnd() - 0.5) * 25.5, 1.4 + row * 0.62 + rnd() * 0.4, -8.35 - row * 1.15);
      c.setHex(theme.lightColors[Math.floor(rnd() * theme.lightColors.length)]).multiplyScalar(0.5 + rnd());
      cols.push(c.r, c.g, c.b);
    }
    this.phones = new THREE.PointsMaterial({
      size: 0.13, vertexColors: true, transparent: true, depthWrite: false,
      map: canvasTexture(32, 32, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 13, 0, 7); g.fill(); }),
    });
    scene.add(new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)).setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)),
      this.phones,
    ));
  }

  /** The ring of light, the sign and a dim skyline. */
  private backdrop(scene: THREE.Scene) {
    const rnd = Math.random, towers: THREE.BufferGeometry[] = [], tint = new THREE.Color();
    for (let i = 0; i < 22; i++) {
      const w = 5 + rnd() * 3, h = 11 + rnd() * 9;
      const geo = new THREE.BoxGeometry(w, h, w * 0.8).translate(-60 + (i / 21) * 120, h / 2 - 9, -44 - (i % 2) * 8);
      tint.setHex(i % 2 ? 0x100c20 : 0x0b0816);
      const n = geo.attributes.position.count;
      geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [tint.r, tint.g, tint.b]).flat(), 3));
      towers.push(geo);
    }
    // One mesh for the whole skyline, so it is drawn in one go.
    const skyline = new THREE.Mesh(mergeGeometries(towers), glow(0xffffff, 1, { vertexColors: true }));
    skyline.layers.set(NO_MIRROR);
    scene.add(skyline);
    const [a, d] = theme.team.map((c) => new THREE.Color(c)), [b, c] = theme.ring.map((v) => new THREE.Color(v)), q = new THREE.Color();
    const ring = (r: number, tube: number, gain: number) => {
      const geo = new THREE.TorusGeometry(r, tube, 10, 120), n = geo.attributes.position, col: number[] = [];
      for (let i = 0; i < n.count; i++) {
        const t = 0.5 - n.getX(i) / (2 * (r + tube)); // right to left
        if (t < 0.33) q.lerpColors(a, b, t * 3);
        else if (t < 0.67) q.lerpColors(b, c, t * 3 - 1);
        else q.lerpColors(c, d, Math.min(1, t * 3 - 2));
        col.push(q.r, q.g, q.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.Mesh(geo, glow(0xffffff, gain, { vertexColors: true }));
      m.position.set(0, 7.4, -24);
      scene.add(m);
      // Kept out of the court's mirror so the floor stays easy to read.
      this.unmirrored.push(m);
    };
    ring(9.6, 0.2, 1.43);
    ring(8.7, 0.05, 0.83);
    this.sign = glow(0xffffff, 0.62, {
      transparent: true, depthWrite: false,
      map: canvasTexture(1500, 260, (g) => {
        g.font = '800 128px Unbounded, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
        g.fillText('HEAT CHECK', 750, 140);
      }),
    });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(15, 2.6), this.sign);
    s.position.set(0, 6.6, -13.6);
    scene.add(s);
    this.unmirrored.push(s);
  }

  update(dt: number, time: number) {
    this.excite *= Math.exp(-0.7 * dt);
    // The sign and the crowd's phones flare up with the action.
    const e = Math.min(1, this.excite);
    this.sign.color.setScalar(0.62 * (1 + e * 0.2));
    this.phones.size = 0.13 * (1 + e * (0.5 + 0.4 * Math.sin(time * 18)));
    this.hoops.forEach((h) => h.update(dt, time));
  }
}
