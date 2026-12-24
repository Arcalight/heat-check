import * as THREE from 'three';
import { HOOP_X, POWERS, RIM_Y, hoopX, type PowerId } from '../sim/data';
import type { GameEvent, GameState, Player } from '../sim/types';
import { timeScale } from '../sim/sim';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { NO_MIRROR, canvasTexture, glow, lightFor } from './materials';
import { PALETTE, TRAILS, type BallLook, type Gear, type Shoe } from '../gear';
import { BallKit, ShoeKit } from './shoe';
import { Fx } from './fx';
import { Hero } from './hero';
import { TEAM_COLORS, theme } from './theme';
import { World } from './world';
import { Quality } from './quality';

const FLAMES = [0xffe14d, 0xffa02b, 0xff5a1f, 0xff3a3a];
const still = matchMedia('(prefers-reduced-motion: reduce)');
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class View {
  private composer: EffectComposer | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 260);
  private world: World;
  private fx: Fx;
  private heroes: Hero[] = [];
  private balls = new BallKit();
  private ball: THREE.Group;
  private gear: Gear[] = [];
  private studio: { key: string; root: THREE.Group; drop: () => void } | null = null;
  private ballSpot: THREE.Mesh;
  private marker: THREE.Group;
  private pickup = new THREE.Group();
  private icons = {} as Record<PowerId, THREE.Texture>;
  private time = 0;
  private cam = { x: 0, y: 7, z: 17, lx: 0, ly: 1.4, fov: 38 };
  private shake = 0;
  private stage: Hero | null = null;
  private stageKey = '';
  private v = new THREE.Vector3();
  private w = 1; private h = 1;
  private quality = new Quality();
  private ballSize = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    this.camera.layers.enable(NO_MIRROR);
    this.world = new World(this.scene);
    this.fx = new Fx(this.scene);

    this.ball = this.balls.root;
    this.scene.add(this.ball);
    this.ballSpot = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20).rotateX(-Math.PI / 2), glow(0xffa04a, 1, { transparent: true, opacity: 0.4, depthWrite: false }));
    this.scene.add(this.ballSpot);

    this.marker = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false });
    this.marker.add(new THREE.Mesh(new THREE.RingGeometry(0.44, 0.53, 36).rotateX(-Math.PI / 2), ringMat));
    this.scene.add(this.marker);

    for (const id of Object.keys(POWERS) as PowerId[]) {
      const p = POWERS[id];
      this.icons[id] = canvasTexture(128, 128, (g) => {
        g.fillStyle = '#050817'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
        g.fillStyle = '#' + p.color.toString(16).padStart(6, '0'); g.beginPath(); g.arc(64, 64, 53, 0, 7); g.fill();
        g.translate(28, 28); g.scale(3, 3); g.fillStyle = '#050817'; g.fill(new Path2D(p.icon));
      });
    }
    const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.icons.bolt, depthWrite: false }));
    disc.scale.setScalar(1.15);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 2.6, 24, 1, true).translate(0, 1.3, 0),
      new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, opacity: 0.55,
        map: canvasTexture(4, 64, (g) => { const l = g.createLinearGradient(0, 0, 0, 64); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(1, '#fff'); g.fillStyle = l; g.fillRect(0, 0, 4, 64); }),
      }),
    );
    this.pickup.add(disc, beam);
    this.pickup.visible = false;
    this.scene.add(this.pickup);
    this.resize();
  }

  resize() {
    const c = this.renderer.domElement, { ratio, bloom, mirror } = this.quality.now;
    this.w = c.clientWidth || innerWidth; this.h = c.clientHeight || innerHeight;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.w, this.h, false);
    this.world.mirror(mirror);
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    const W = Math.round(this.w * ratio), H = Math.round(this.h * ratio);
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.setPixelRatio(1);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (bloom) this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), theme.bloom.strength, theme.bloom.radius, theme.bloom.threshold));
    this.composer.addPass(new OutputPass());
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
  }

  /** gear holds each player's own designs, in player order. */
  setMatch(s: GameState | null, gear: Gear[] = []) {
    for (const h of this.heroes) { this.scene.remove(h.root); h.dispose(); }
    for (const h of this.world.hoops) h.broken = false;
    this.heroes = [];
    this.gear = gear;
    this.balls.clear();
    this.closeStudio();
    if (this.stage) { this.scene.remove(this.stage.root); this.stage.dispose(); this.stage = null; this.stageKey = ''; }
    if (!s) return;
    for (const p of s.players) {
      const h = new Hero(p.char, p.team, gear[p.id]?.shoe);
      this.heroes[p.id] = h;
      this.scene.add(h.root);
    }
  }

  /** Screen position of a point above a player, for HUD elements that follow them. */
  project(x: number, y: number, z: number) {
    this.v.set(x, y, z).project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * this.w, y: (-this.v.y * 0.5 + 0.5) * this.h };
  }

  /** Menu shot: one character on the court with the skyline behind. stand is the point on screen between their feet. */
  menu(char: number, gear: Gear, stand: { x: number; y: number }, dt: number) {
    this.time += dt;
    this.closeStudio();
    this.balls.wear(gear.ball);
    const key = JSON.stringify([char, gear.shoe]);
    if (key !== this.stageKey) {
      if (this.stage) { this.scene.remove(this.stage.root); this.stage.dispose(); }
      this.stage = new Hero(char, 0, gear.shoe);
      this.stageKey = key;
      this.scene.add(this.stage.root);
      this.fx.burst(0, 1.1, 0, 22, FLAMES, 4, { life: 0.5, g: 2 });
    }
    const T = this.time;
    const p = { id: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, act: 'run', face: 0.25 + Math.sin(T * 0.6) * 0.35, power: null } as unknown as Player;
    const y = 0.17 + Math.abs(Math.sin(T * 5)) * 0.85;
    this.stage!.root.position.set(0, 0, 0);
    this.stage!.update(p, dt, T, true, y, 0);
    this.ball.visible = true;
    this.ball.position.set(-Math.cos(p.face) * 0.38 + Math.sin(p.face) * 0.3, y, Math.sin(p.face) * 0.38 + Math.cos(p.face) * 0.3);
    this.ball.rotation.x += dt * 5;
    this.ballSpot.position.set(this.ball.position.x, 0.02, this.ball.position.z);
    this.marker.visible = this.pickup.visible = false;
    // Stand the whole character, shoes and all, on top of the card at this phone's size.
    const tall = this.w < this.h, top = tall ? 96 : 8;
    this.camera.fov = 36;
    const scale = Math.max(40, stand.y - top) / 2.65; // pixels per metre
    const cx = (this.w / 2 - stand.x) / scale, cy = (stand.y - this.h / 2) / scale;
    this.camera.position.set(cx, 1.7, this.h / (2 * Math.tan(Math.PI / 10) * scale));
    this.camera.lookAt(cx, cy, 0);
    this.camera.updateProjectionMatrix();
    this.draw(dt);
  }

  /** Close-up of a design, turned by the player's finger. */
  design(what: { shoe: Shoe } | { ball: BallLook }, turn: number, tilt: number, dt: number) {
    this.time += dt;
    if (this.stage) { this.scene.remove(this.stage.root); this.stage.dispose(); this.stage = null; this.stageKey = ''; }
    const key = JSON.stringify(what);
    if (key !== this.studio?.key) {
      this.closeStudio();
      const root = new THREE.Group();
      let drop: () => void;
      lightFor(-1);
      if ('shoe' in what) {
        const kit = new ShoeKit(what.shoe, false);
        for (const side of [1, -1]) { const s = kit.shoe(); s.position.set(side * 0.19, 0.36, -0.12 - side * 0.09); root.add(s); }
        root.scale.setScalar(3);
        drop = () => kit.dispose();
      } else {
        const kit = new BallKit(false);
        kit.wear(what.ball);
        root.add(kit.root);
        root.scale.setScalar(4.6);
        drop = () => kit.clear();
      }
      this.scene.add(root);
      this.studio = { key, root, drop };
    }
    this.studio!.root.position.set(0, 1.35, 0);
    this.studio!.root.rotation.set(tilt, turn, 0, 'XYZ');
    this.ball.visible = this.ballSpot.visible = this.marker.visible = this.pickup.visible = false;
    const tall = this.w < this.h;
    this.camera.fov = 34;
    this.camera.position.set(tall ? 0 : 1.05, 1.9, tall ? 9.6 : 5.1);
    this.camera.lookAt(tall ? 0 : 1.05, tall ? -0.15 : 1.3, 0);
    this.camera.updateProjectionMatrix();
    this.draw(dt);
  }
  private closeStudio() {
    if (!this.studio) return;
    this.scene.remove(this.studio.root);
    this.studio.drop();
    this.studio = null;
    this.ballSpot.visible = true;
  }

  frame(prev: GameState, s: GameState, alpha: number, dt: number, me: number) {
    this.time += dt;
    const T = this.time, b = s.ball;
    let hold: Hero | null = null;
    for (const p of s.players) {
      const q = prev.players[p.id], h = this.heroes[p.id];
      const jump = Math.hypot(p.x - q.x, p.z - q.z) > 2;
      const k = jump ? 1 : alpha;
      h.root.position.set(mix(q.x, p.x, k), mix(q.y, p.y, k), mix(q.z, p.z, k));
      const has = b.mode === 'held' && b.holder === p.id;
      // Whoever dunked has their own celebration.
      const won = s.phase === 'over' && s.score[p.team] > s.score[1 - p.team], showy = s.how === 'dunk' && b.last === p.id;
      const cheer = won || (s.phase === 'scored' && s.next !== p.team && s.phaseT < (showy ? s.broken >= 0 ? 9 : 1.6 : 1.1)) ? (showy ? 2 + (p.style % 4) : 1) : 0;
      h.update(p, dt, T, has, b.y, cheer, won ? 9 : s.phaseT);
      if (has && (p.act === 'shoot' || p.act === 'fake' || p.act === 'dunk')) hold = h;
      if (p.fire > 0) for (let i = 0; i < 2; i++)
        this.fx.one(h.root.position.x + (Math.random() - 0.5) * 0.6, h.root.position.y + Math.random() * 1.7, h.root.position.z + (Math.random() - 0.5) * 0.6, 0, 1.6 + Math.random() * 1.6, 0, FLAMES[Math.floor(Math.random() * 4)], { size: 0.3, life: 0.45, g: -1 });
      const trail = TRAILS[h.shoes.trail];
      if (trail !== 'Off' && p.y < 0.6 && Math.hypot(p.vx, p.vz) > 3.5) {
        h.feet[Math.floor(T * 60) % 2].getWorldPosition(this.v);
        const c = PALETTE[h.shoes.sole].hex;
        if (trail === 'Streak') this.fx.one(this.v.x, 0.12 + p.y, this.v.z, 0, 0, 0, c, { size: 0.24, life: 0.4, g: 0 });
        else if (Math.random() < 0.5) this.fx.one(this.v.x, 0.1 + p.y, this.v.z, (Math.random() - 0.5) * 2, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 2, c, { size: 0.13, life: 0.45, g: 5 });
      }
      if (p.power === 'bolt' && Math.hypot(p.vx, p.vz) > 4) this.fx.one(h.root.position.x, 0.3 + Math.random() * 1.4, h.root.position.z, 0, 0, 0, 0xffe14d, { size: 0.16, life: 0.35, g: 0 });
    }

    const a = prev.ball, far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 1.5;
    const bk = far ? 1 : alpha;
    if (hold) {
      hold.root.updateMatrixWorld(true);
      hold.palm.getWorldPosition(this.ball.position);
    } else this.ball.position.set(mix(a.x, b.x, bk), mix(a.y, b.y, bk), mix(a.z, b.z, bk));
    this.ball.rotation.x += dt * (b.mode === 'shot' ? -9 : 7);
    const bp = this.ball.position;
    this.ballSize += ((b.big > 0 ? 2.8 : 1) - this.ballSize) * Math.min(1, dt * 9);
    this.ball.scale.setScalar(this.ballSize);
    this.ballSpot.scale.setScalar(this.ballSize);
    if (hold) bp.y += (this.ballSize - 1) * 0.15;
    this.ballSpot.position.set(bp.x, 0.02, bp.z);
    const owner = b.last >= 0 ? s.players[b.last] : null;
    // The ball belongs to whoever touched it last, and looks like it.
    this.balls.wear(this.gear[b.last]?.ball ?? null);
    this.world.hoops.forEach((h, side) => { h.broken = s.broken === side; h.slow = timeScale(s); });
    if (b.mode === 'shot' || hold) {
      const hot = owner && owner.fire > 0, gold = b.gold || (owner && owner.power === 'gold');
      this.fx.one(bp.x, bp.y, bp.z, 0, 0, 0, gold ? 0xffd23d : hot ? FLAMES[Math.floor(Math.random() * 4)] : 0xfff3dc, { size: hot || gold ? 0.36 : 0.17, life: hot || gold ? 0.5 : 0.28, g: hot ? -2 : 0 });
    }

    const mp = s.players[me], mh = this.heroes[me];
    this.marker.visible = !!mp && s.phase !== 'over';
    if (mp) {
      this.marker.position.set(mh.root.position.x, 0.03, mh.root.position.z);
      this.marker.scale.setScalar(mh.root.scale.x);
    }

    this.pickup.visible = !!s.pickup;
    if (s.pickup) {
      const [disc, beam] = this.pickup.children as [THREE.Sprite, THREE.Mesh];
      disc.material.map = this.icons[s.pickup.kind];
      disc.position.y = 1.05 + Math.sin(T * 3) * 0.12;
      (beam.material as THREE.MeshBasicMaterial).color.setHex(POWERS[s.pickup.kind].color);
      this.pickup.position.set(s.pickup.x, 0.02, s.pickup.z);
      disc.visible = s.pickup.t > 3 || Math.sin(T * 16) > -0.3;
    }

    this.follow(s, dt, bp);
    this.draw(dt);
  }

  private follow(s: GameState, dt: number, bp: THREE.Vector3) {
    const aspect = this.w / this.h, c = this.cam;
    const dunker = s.players.find((p) => p.act === 'dunk' || p.act === 'hang');
    const hero = dunker && dunker.actDur > 0.8 && !still.matches;
    let tx = bp.x;
    const xs = s.players.map((p) => p.x);
    tx = tx * 0.65 + ((Math.min(...xs) + Math.max(...xs)) / 2) * 0.35;
    if (s.poss >= 0) tx += Math.sign(hoopX(s.poss)) * 1.2;
    // Fit about 17 m of court across the screen, less in portrait.
    const wide = aspect > 1;
    const span = wide ? 17.5 : 10;
    const fov = wide ? 34 : 50;
    const distance = Math.min(24, span / 2 / (Math.tan((fov * Math.PI) / 360) * aspect));
    // Sideways, the camera slides past the hoop far enough to keep the baseline clear of the buttons.
    const limit = Math.max(0, HOOP_X + 2.4 - span / 2 + (wide ? 2.2 : 0));
    tx = Math.max(-limit, Math.min(limit, tx));
    // Upright, a steeper view turns the spare height into court.
    let gz = wide ? distance * 0.93 : distance * 0.8 + 1.2, gy = 1.6 + distance * (wide ? 0.42 : 0.6), ly = wide ? 0.15 : 0.6;
    if (hero) { tx = mix(dunker.x, hoopX(dunker.team), 0.4); gz *= 0.74; gy *= 0.62; ly = Math.max(2.4, dunker.y + 1); }
    const k = 1 - Math.exp(-(hero ? 5 : 3.4) * dt);
    c.x += (tx - c.x) * k; c.y += (gy - c.y) * k; c.z += (gz - c.z) * k; c.ly += (ly - c.ly) * k; c.lx += (tx - c.lx) * k;
    this.shake *= Math.exp(-5 * dt);
    const j = still.matches ? 0 : this.shake * 0.35;
    this.camera.fov = fov;
    this.camera.position.set(c.x + (Math.random() - 0.5) * j, c.y + (Math.random() - 0.5) * j, c.z);
    this.camera.lookAt(c.lx, c.ly, wide ? -0.6 : 1.2);
    this.camera.updateProjectionMatrix();
  }

  private draw(dt: number) {
    // iPhones report the old size for a while after turning, and don't always say when it changes,
    // so compare against the canvas itself on every frame.
    const c = this.renderer.domElement;
    if (this.quality.sample(dt) || c.clientWidth !== this.w || c.clientHeight !== this.h) this.resize();
    this.world.update(dt, this.time);
    this.fx.update(dt);
    this.fx.mat.uniforms.px.value = (this.h * this.quality.now.ratio) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const cp = this.camera.position;
    [...this.heroes].filter(Boolean).sort((a, b) => b.root.position.distanceToSquared(cp) - a.root.position.distanceToSquared(cp)).forEach((h, i) => h.setLayer(i + 1));
    this.stage?.setLayer(1);
    this.composer!.render(dt);
  }

  event(e: GameEvent, s: GameState) {
    const p = e.p !== undefined ? s.players[e.p] : null, fx = this.fx;
    switch (e.k) {
      case 'score': {
        const side = p!.team, hoop = this.world.hoops[side], hx = hoopX(side);
        hoop.score(s.ball.big > 0);
        this.world.excite = Math.min(1.6, this.world.excite + (e.s === 'two' ? 0.6 : 1.1));
        if (e.s === 'dunk') {
          hoop.hit(1); this.shake = 1;
          fx.ring(hx, RIM_Y, 0, 0xffffff, 3.4);
          fx.ring(hx, 0.05, 0, TEAM_COLORS[side], 4.5);
          fx.burst(hx, RIM_Y, 0, 60, [0xffffff, TEAM_COLORS[side], 0xffc53d], 9, { size: 0.2 });
          if (e.big) for (let i = 0; i < 90; i++) // confetti from above
            fx.one(hx * 0.8 + (Math.random() - 0.5) * 9, 4.5 + Math.random() * 3, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 2, -0.5, (Math.random() - 0.5) * 2, [0xffffff, TEAM_COLORS[side], 0xffc53d, 0x8dff7a][i % 4], { size: 0.13, life: 1.4 + Math.random() * 1.2, g: 1.6, drag: 0.7 });
        } else fx.burst(hx, RIM_Y - 0.3, 0, e.s === 'three' ? 44 : 20, [0xffffff, TEAM_COLORS[side], 0xffc53d], e.s === 'three' ? 7 : 4, { size: 0.16 });
        break;
      }
      case 'rim': this.world.hoops[e.x! > 0 ? 0 : 1].hit(0.35); break;
      case 'takeoff': fx.ring(p!.x, 0.05, p!.z, 0xffffff, 1.6); fx.burst(p!.x, 0.1, p!.z, 14, [0xfff3dc, 0xd9c3a0], 3.5, { size: 0.22, life: 0.5 }); break;
      case 'block': this.shake = 0.6; fx.burst(p!.x, p!.y + 2.4, p!.z, 26, [0xffffff, 0x7be7ff], 7); break;
      case 'steal': fx.burst(p!.x, 1, p!.z, 14, [0xffffff, 0xffc53d], 4, { life: 0.4 }); break;
      case 'shove': this.shake = Math.max(this.shake, 0.4); fx.burst(e.x!, 1.1, e.z!, 18, [0xffffff, 0xffc53d, 0xff6a2b], 6, { life: 0.45 }); break;
      case 'fake': fx.burst(p!.x, 0.1, p!.z, 8, [0xfff3dc], 2, { life: 0.3 }); break;
      case 'bit': fx.ring(e.x!, 0.05, e.z!, 0xffffff, 1.8); break;
      case 'shatter': this.shake = 1.6; fx.ring(e.x!, RIM_Y, 0, 0xffffff, 6); fx.burst(e.x!, RIM_Y + 0.4, 0, 90, [0xffffff, 0xc4d2ff, 0x7be7ff], 8, { size: 0.12, life: 1.2 }); this.world.excite = 1.6; break;
      case 'move': fx.burst(p!.x, 0.1, p!.z, 12, [0xfff3dc, TEAM_COLORS[p!.team]], 3, { life: 0.4 }); break;
      case 'ankles': fx.ring(e.x!, 0.05, e.z!, 0xffffff, 2.2); fx.burst(e.x!, 0.2, e.z!, 22, [0xffffff, 0xffc53d], 4, { life: 0.5 }); this.world.excite = Math.min(1.6, this.world.excite + 0.8); break;
      case 'spawn': fx.burst(e.x!, 0.8, e.z!, 24, [POWERS[e.s as PowerId].color, 0xffffff], 5, { life: 0.6 }); break;
      case 'power': fx.ring(e.x!, 0.05, e.z!, POWERS[e.s as PowerId].color, 3); fx.burst(e.x!, 1, e.z!, 40, [POWERS[e.s as PowerId].color, 0xffffff], 7); break;
      case 'freeze': for (const q of s.players) if (q.act === 'frozen') fx.burst(q.x, 1.2, q.z, 34, [0xffffff, 0x9bebff], 5); this.shake = 0.4; break;
      case 'fire': fx.ring(p!.x, 0.05, p!.z, 0xff6a2b, 4); fx.burst(p!.x, 1, p!.z, 60, FLAMES, 8, { size: 0.28 }); this.world.excite = 1.6; break;
      case 'perfect': fx.burst(p!.x, p!.y + 2.4, p!.z, 12, [0x8dff7a, 0xffffff], 3, { life: 0.4 }); break;
    }
  }
}
