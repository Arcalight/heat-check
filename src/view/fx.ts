import * as THREE from 'three';

const MAX = 700;
interface Spec { size?: number; life?: number; g?: number; drag?: number }

/** One pool of soft glowing particles plus a few shockwave rings. */
export class Fx {
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 4);
  private size = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private span = new Float32Array(MAX).fill(1);
  private base = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private next = 0;
  private live = true;
  private geo = new THREE.BufferGeometry();
  private rings: { m: THREE.Mesh; t: number; r: number }[] = [];
  readonly mat: THREE.ShaderMaterial;
  private c = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('tint', new THREE.BufferAttribute(this.col, 4));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { px: { value: 600 } },
      vertexShader: `attribute vec4 tint; attribute float size; uniform float px; varying vec4 c;
        void main(){ c = tint; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_PointSize = size * px / -p.z; }`,
      fragmentShader: `varying vec4 c;
        void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1. || c.a <= 0.) discard; gl_FragColor = vec4(c.rgb, c.a * smoothstep(1., .75, d));
        #include <colorspace_fragment>
        }`,
    });
    const pts = new THREE.Points(this.geo, this.mat);
    pts.frustumCulled = false;
    scene.add(pts);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      );
      m.visible = false;
      scene.add(m);
      this.rings.push({ m, t: 1, r: 1 });
    }
  }

  one(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, s: Spec = {}) {
    const i = this.next;
    this.live = true;
    this.next = (i + 1) % MAX;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.c.setHex(color);
    this.col.set([this.c.r, this.c.g, this.c.b, 1], i * 4);
    this.base[i] = s.size ?? 0.16;
    this.life[i] = this.span[i] = s.life ?? 0.7;
    this.grav[i] = s.g ?? 9;
    this.drag[i] = s.drag ?? 1;
  }

  burst(x: number, y: number, z: number, n: number, colors: number[], speed: number, s: Spec = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, u = Math.random() * 1.6 - 0.6, k = Math.sqrt(Math.max(0, 1 - u * u)), v = speed * (0.4 + Math.random() * 0.6);
      this.one(x, y, z, Math.cos(a) * k * v, u * v, Math.sin(a) * k * v, colors[i % colors.length], { ...s, life: (s.life ?? 0.8) * (0.6 + Math.random() * 0.4) });
    }
  }

  ring(x: number, y: number, z: number, color: number, r: number) {
    const e = this.rings.reduce((a, b) => (a.t > b.t ? a : b));
    e.t = 0; e.r = r;
    e.m.position.set(x, y, z);
    (e.m.material as THREE.MeshBasicMaterial).color.setHex(color);
    e.m.visible = true;
  }

  update(dt: number) {
    if (this.live) this.particles(dt);
    for (const e of this.rings) {
      if (e.t >= 1) { e.m.visible = false; continue; }
      e.t = Math.min(1, e.t + dt * 2.2);
      e.m.scale.setScalar(0.2 + e.r * (1 - (1 - e.t) ** 3));
      (e.m.material as THREE.MeshBasicMaterial).opacity = 1 - e.t;
    }
  }

  private particles(dt: number) {
    this.live = false;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; continue; }
      this.live = true;
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.span[i]), d = Math.exp(-this.drag[i] * dt), j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      for (let a = 0; a < 3; a++) { this.vel[j + a] *= d; this.pos[j + a] += this.vel[j + a] * dt; }
      if (this.pos[j + 1] < 0.04 && this.grav[i] > 0) { this.pos[j + 1] = 0.04; this.vel[j + 1] *= -0.4; }
      this.size[i] = this.base[i] * (0.25 + 0.75 * k);
      this.col[i * 4 + 3] = Math.min(1, k * 2.5);
    }
    for (const n of ['position', 'tint', 'size']) this.geo.attributes[n].needsUpdate = true;
  }
}
