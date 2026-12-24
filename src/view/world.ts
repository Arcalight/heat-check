// The rooftop court and everything around it.
import * as THREE from 'three';
import { COURT, HOOP_X, RIM_Y, THREE as ARC } from '../sim/data';
import { canvasTexture, inked, toon } from './materials';
import { TEAM_COLORS } from './hero';

const W = 25, D = 14.6;
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');

function courtTexture() {
  const k = 80;
  return canvasTexture(W * k, Math.round(D * k), (g) => {
    const X = (x: number) => (x + W / 2) * k, Z = (z: number) => (z + D / 2) * k;
    g.fillStyle = '#2b2350'; g.fillRect(0, 0, W * k, D * k);
    // Painted slab: two halves in each team's colour family with big offset arcs.
    const hx = COURT.hx + 0.35, hz = COURT.hz + 0.35;
    g.save();
    g.beginPath(); g.rect(X(-hx), Z(-hz), hx * 2 * k, hz * 2 * k); g.clip();
    g.fillStyle = '#f5e3c0'; g.fillRect(0, 0, W * k, D * k);
    for (const s of [-1, 1]) {
      const cols = s > 0 ? ['#ffb58a', '#ff8f5c', '#f0693a'] : ['#9fe6d8', '#58cdbd', '#1fa79c'];
      [ARC + 1.9, ARC, ARC - 2.4].forEach((r, i) => {
        g.fillStyle = cols[i]; g.beginPath(); g.arc(X(s * HOOP_X), Z(0), r * k, 0, 7); g.fill();
      });
    }
    g.restore();
    g.strokeStyle = '#fffaf0'; g.lineWidth = 0.09 * k; g.lineJoin = 'round';
    g.strokeRect(X(-hx), Z(-hz), hx * 2 * k, hz * 2 * k);
    g.beginPath(); g.moveTo(X(0), Z(-hz)); g.lineTo(X(0), Z(hz)); g.stroke();
    for (const s of [-1, 1]) {
      g.beginPath(); g.arc(X(s * HOOP_X), Z(0), ARC * k, 0, 7); 
      g.save(); g.clip(); g.restore(); g.stroke();
      g.strokeRect(X(s > 0 ? HOOP_X - 4.2 : -hx), Z(-1.8), (hx - HOOP_X + 4.2) * k, 3.6 * k);
      g.beginPath(); g.arc(X(s * (HOOP_X - 4.2)), Z(0), 1.8 * k, 0, 7); g.stroke();
    }
    g.fillStyle = '#2b2350'; g.beginPath(); g.arc(X(0), Z(0), 1.95 * k, 0, 7); g.fill(); g.stroke();
    // Centre mark: a flame around a ball.
    g.save(); g.translate(X(0), Z(0)); g.scale(k * 1.25, k * 1.25);
    const flame = (sc: number, c: string) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(0, -1.25 * sc);
      g.bezierCurveTo(0.25 * sc, -0.7 * sc, 0.95 * sc, -0.4 * sc, 0.85 * sc, 0.35 * sc);
      g.bezierCurveTo(0.75 * sc, 1.05 * sc, -0.75 * sc, 1.05 * sc, -0.85 * sc, 0.35 * sc);
      g.bezierCurveTo(-0.9 * sc, 0, -0.55 * sc, -0.25 * sc, -0.45 * sc, -0.6 * sc);
      g.bezierCurveTo(-0.2 * sc, -0.45 * sc, 0, -0.8 * sc, 0, -1.25 * sc); g.fill();
    };
    flame(1, '#ff6a2b'); flame(0.68, '#ffc53d');
    g.restore();
    // Worn paint.
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = i % 2 ? 'rgba(28,18,48,.05)' : 'rgba(255,255,255,.07)';
      g.fillRect(Math.random() * W * k, Math.random() * D * k, 2 + Math.random() * 18, 1 + Math.random() * 3);
    }
  });
}

export class Hoop {
  readonly group = new THREE.Group();
  private rim = new THREE.Group();
  private net: THREE.LineSegments;
  private base: Float32Array;
  private shake = 0;
  private swish = 0;
  private stretch = 0;
  private ring!: THREE.Mesh;

  constructor(private side: number) {
    const s = side, g = this.group;
    const pole = inked(new THREE.CylinderGeometry(0.13, 0.16, 3.7, 12), 0x3b2f6b);
    pole.position.set(s * (HOOP_X + 1.75), 1.85, 0);
    const beam = inked(new THREE.CylinderGeometry(0.08, 0.1, 1.4, 10).rotateZ(Math.PI / 2), 0x3b2f6b);
    beam.position.set(s * (HOOP_X + 1.1), 3.45, 0);
    const pad = inked(new THREE.CylinderGeometry(0.27, 0.27, 1.7, 14), TEAM_COLORS[s > 0 ? 0 : 1]);
    pad.position.set(s * (HOOP_X + 1.75), 0.9, 0);
    g.add(pole, beam, pad);
    const board = inked(new THREE.BoxGeometry(0.07, 1.2, 1.9), 0xfffaf0);
    board.position.set(s * 0.43, 0.42, 0);
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.2),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: canvasTexture(380, 240, (c) => {
          c.lineWidth = 16; c.strokeStyle = css(TEAM_COLORS[s > 0 ? 0 : 1]); c.strokeRect(8, 8, 364, 224); c.strokeRect(132, 92, 116, 88);
        }),
      }),
    );
    mark.position.set(s * 0.39, 0.42, 0);
    mark.rotation.y = (-s * Math.PI) / 2;
    const ring = inked(new THREE.TorusGeometry(0.29, 0.032, 8, 26).rotateX(Math.PI / 2), 0xff4b1f);
    const neck = inked(new THREE.BoxGeometry(0.16, 0.05, 0.18), 0xff4b1f);
    neck.position.x = s * 0.36;
    this.ring = ring;
    const pts: number[] = [], N = 10, rows = 4;
    const at = (i: number, r: number) => {
      const a = ((i + r * 0.5) / N) * Math.PI * 2, rad = 0.28 - r * 0.035;
      return [Math.cos(a) * rad, -r * 0.13, Math.sin(a) * rad];
    };
    for (let r = 0; r < rows; r++) for (let i = 0; i < N; i++) pts.push(...at(i, r), ...at(i, r + 1), ...at(i, r), ...at(i - 1, r + 1));
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.base = new Float32Array(pts);
    this.net = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.rim.add(board, mark, ring, neck, this.net);
    this.rim.position.set(s * HOOP_X, RIM_Y, 0);
    g.add(this.rim);
  }
  hit(power: number) { this.shake = Math.max(this.shake, power); }
  /** A giant ball makes the rim stretch to let it through. */
  score(big = false) { this.swish = 1; if (big) this.stretch = 1; }
  update(dt: number, time: number) {
    this.shake *= Math.exp(-3.2 * dt);
    this.rim.rotation.z = Math.sin(time * 38) * 0.09 * this.shake * this.side;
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
  excite = 0;
  private crowdBody: THREE.InstancedMesh;
  private crowdHead: THREE.InstancedMesh;
  private seats: { x: number; y: number; z: number; r: number }[] = [];
  private bulbs: THREE.Points;
  private m = new THREE.Matrix4();

  constructor(scene: THREE.Scene) {
    scene.fog = new THREE.Fog(0xf08a7a, 34, 95);

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(120, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `varying float h;
          void main(){
            vec3 c = mix(vec3(1.,.66,.40), vec3(.95,.38,.42), smoothstep(-.02,.13,h));
            c = mix(c, vec3(.42,.20,.52), smoothstep(.10,.32,h));
            c = mix(c, vec3(.11,.09,.27), smoothstep(.28,.72,h));
            gl_FragColor = vec4(c,1.);
          }`,
      }),
    );
    scene.add(sky);
    const sun = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.MeshBasicMaterial({ color: 0xffe3a0, fog: false }));
    sun.position.set(-22, 9, -88);
    scene.add(sun);

    scene.add(new THREE.HemisphereLight(0xbfc4ff, 0xff9b78, 1.7));
    const key = new THREE.DirectionalLight(0xffe2bd, 2.5);
    key.position.set(-7, 15, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1024);
    Object.assign(key.shadow.camera, { left: -14, right: 14, top: 10, bottom: -10, near: 2, far: 36 });
    key.shadow.bias = -0.0012;
    key.shadow.normalBias = 0.03;
    scene.add(key);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: courtTexture() }));
    floor.receiveShadow = true;
    scene.add(floor);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(44, 6, 30), toon(0x4a3a78));
    roof.position.set(0, -3.04, -3);
    scene.add(roof);

    this.hoops = [new Hoop(1), new Hoop(-1)];
    scene.add(this.hoops[0].group, this.hoops[1].group);
    this.fence(scene);
    this.city(scene);

    // Stands behind the fence.
    const colors = [0xff6a2b, 0x14c4b4, 0xffc53d, 0xfff0d0, 0x7a5cff, 0xff7ad9];
    const skins = [0x8d5a3b, 0xf0b48c, 0xc98a5e, 0x5e3a28, 0xf3c7a2];
    for (let row = 0; row < 4; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(27, 0.7, 1.15), toon(row % 2 ? 0x54428a : 0x61509c));
      step.position.set(0, 0.1 + row * 0.62, -8.6 - row * 1.15);
      scene.add(step);
      for (let i = 0; i < 27; i++) {
        if (Math.random() < 0.12) continue;
        this.seats.push({ x: -13 + i + (row % 2) * 0.5 + (Math.random() - 0.5) * 0.3, y: 0.45 + row * 0.62, z: -8.6 - row * 1.15, r: Math.random() * 6 });
      }
    }
    const n = this.seats.length;
    this.crowdBody = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.27, 0.42, 3, 8).translate(0, 0.45, 0), toon(0xffffff), n);
    this.crowdHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.23, 10, 8).translate(0, 1.12, 0), toon(0xffffff), n);
    // Muted, so the players stand out against them.
    const col = new THREE.Color(), dusk = new THREE.Color(0x3a2a66);
    for (let i = 0; i < n; i++) {
      this.crowdBody.setColorAt(i, col.setHex(colors[Math.floor(Math.random() * colors.length)]).lerp(dusk, 0.5));
      this.crowdHead.setColorAt(i, col.setHex(skins[Math.floor(Math.random() * skins.length)]).lerp(dusk, 0.35));
    }
    this.crowdBody.frustumCulled = this.crowdHead.frustumCulled = false;
    scene.add(this.crowdBody, this.crowdHead);

    // Strings of bulbs over the court.
    const pts: number[] = [];
    for (const [z0, z1] of [[-7.2, -7.2], [-7.2, -12]] as const)
      for (let s = 0; s < 4; s++) for (let i = 0; i <= 12; i++) {
        const t = i / 12, sag = 4 * t * (1 - t);
        pts.push(-12.4 + (s + t) * 6.2, 5.6 + (z1 < -8 ? 1.4 : 0) - sag * 0.7, z0 + (z1 - z0) * 0.9);
      }
    this.bulbs = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      new THREE.PointsMaterial({
        size: 0.55, color: 0xffdf9a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        map: canvasTexture(64, 64, (g) => {
          const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
          r.addColorStop(0, '#fff'); r.addColorStop(0.2, '#fff'); r.addColorStop(0.35, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = r; g.fillRect(0, 0, 64, 64);
        }),
      }),
    );
    scene.add(this.bulbs);
  }

  private fence(scene: THREE.Scene) {
    const link = canvasTexture(64, 64, (g) => {
      g.strokeStyle = 'rgba(235,225,255,.75)'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
    });
    link.wrapS = link.wrapT = THREE.RepeatWrapping;
    const wall = (w: number, h: number, x: number, z: number, ry: number) => {
      const map = link.clone();
      map.repeat.set(w * 2.2, h * 2.2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
      m.position.set(x, h / 2, z);
      m.rotation.y = ry;
      scene.add(m);
    };
    wall(24.8, 3, 0, -7.2, 0);
    for (const s of [-1, 1]) wall(8, 3, s * 12.4, -3.2, Math.PI / 2);
    const post = new THREE.CylinderGeometry(0.06, 0.06, 5.7, 8).translate(0, 2.85, 0);
    for (let i = 0; i <= 4; i++) {
      const p = inked(post, 0x2b2350);
      p.position.set(-12.4 + i * 6.2, 0, -7.2);
      scene.add(p);
    }
    const rail = inked(new THREE.CylinderGeometry(0.05, 0.05, 24.8, 8).rotateZ(Math.PI / 2), 0x2b2350);
    rail.position.set(0, 3, -7.2);
    scene.add(rail);
    // Painted sign on the back of the stands.
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.1), new THREE.MeshBasicMaterial({
      map: canvasTexture(1300, 210, (g) => {
        g.fillStyle = '#1c1230'; g.fillRect(0, 0, 1300, 210);
        g.strokeStyle = '#ffc53d'; g.lineWidth = 10; g.strokeRect(12, 12, 1276, 186);
        g.font = '130px Bungee, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#ff6a2b'; g.fillText('HEAT', 390, 112); g.fillStyle = '#fff3dc'; g.fillText('CHECK', 860, 112);
      }),
    }));
    sign.position.set(0, 5.1, -13.1);
    scene.add(sign);
  }

  private city(scene: THREE.Scene) {
    const lit = canvasTexture(128, 256, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 256);
      for (let y = 8; y < 250; y += 20) for (let x = 8; x < 120; x += 20) {
        g.fillStyle = Math.random() < 0.42 ? '#ffe7a8' : '#8f86b8'; g.fillRect(x, y, 11, 12);
      }
    });
    const mat = new THREE.MeshBasicMaterial({ map: lit });
    const n = 60, city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat, n);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const back = i % 3, x = -62 + (i / n) * 124 + Math.random() * 3, z = -27 - back * 13 - Math.random() * 4;
      const h = 14 + Math.random() * 15 + back * 5;
      m.makeScale(4 + Math.random() * 4, h, 5).setPosition(x, -12, z);
      city.setMatrixAt(i, m);
      city.setColorAt(i, c.setHex([0x4d3a7d, 0x6b4688, 0x8c5590][back]));
    }
    city.frustumCulled = false;
    scene.add(city);
  }

  update(dt: number, time: number) {
    this.excite *= Math.exp(-0.7 * dt);
    const e = 0.06 + this.excite;
    this.seats.forEach((s, i) => {
      const y = s.y + Math.abs(Math.sin(time * (3 + this.excite * 5) + s.r)) * 0.42 * Math.min(1.2, e);
      this.m.makeRotationZ(Math.sin(time * 4 + s.r) * 0.12 * e).setPosition(s.x, y, s.z);
      this.crowdBody.setMatrixAt(i, this.m);
      this.crowdHead.setMatrixAt(i, this.m);
    });
    this.crowdBody.instanceMatrix.needsUpdate = this.crowdHead.instanceMatrix.needsUpdate = true;
    this.hoops.forEach((h) => h.update(dt, time));
  }
}
