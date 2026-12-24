import * as THREE from 'three';
import { theme } from './theme';

/** The floor's mirror only sees layer 0, so what sits on this layer costs nothing to reflect. */
export const NO_MIRROR = 1;

const cache = new Map<string, THREE.Material>();
let team = -1;
/** Which team's light falls on what is built next. -1 is scenery. */
export function lightFor(t: number) { team = t; }

/** Two flat tones plus a crisp edge of neon light. */
export function toon(color: number): THREE.ShaderMaterial {
  const key = `${team}/${color}`;
  let m = cache.get(key) as THREE.ShaderMaterial | undefined;
  if (m) return m;
  const base = new THREE.Color(color);
  if (team >= 0) base.lerp(new THREE.Color(theme.night).multiplyScalar(1.6), theme.sink);
  m = shaded(base, null);
  cache.set(key, m);
  return m;
}
/** A design in its full colours. Unlike a character's own colours it doesn't sink into the night. */
export const painted = (map: THREE.Texture, bright = 1) => shaded(new THREE.Color(bright, bright, bright), map);

function shaded(base: THREE.Color, map: THREE.Texture | null): THREE.ShaderMaterial {
  const t = theme, prop = team < 0;
  return new THREE.ShaderMaterial({
    defines: map ? { MAP: '' } : {},
    uniforms: {
      base: { value: base }, map: { value: map },
      light: { value: new THREE.Color(prop ? t.propEdge : t.team[team]) },
      lo: { value: t.lo }, hi: { value: t.hi }, rim: { value: prop ? 0.25 : t.rim },
    },
    vertexShader: `varying vec3 n; varying vec3 v; varying vec2 q;
      void main(){ q = uv; vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 base, light; uniform float lo, hi, rim; uniform sampler2D map; varying vec3 n; varying vec3 v; varying vec2 q;
      void main(){
        vec3 N = normalize(n); float f = 1. - max(0., dot(N, normalize(v)));
        float lit = smoothstep(.02, .10, dot(N, normalize(vec3(-.45,.75,.5))));
        vec3 c = base * mix(lo, hi, lit);
        #ifdef MAP
        c *= texture2D(map, q).rgb;
        #endif
        float side = smoothstep(-.35, .5, dot(N, normalize(vec3(.8,.35,-.1))));
        c += light * rim * smoothstep(.56, .68, f) * (.35 + .65 * side);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

function hull(): THREE.MeshBasicMaterial {
  const key = `${team}/hull`;
  let m = cache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (m) return m;
  const w = (team < 0 ? 0.012 : theme.edge).toFixed(4);
  // A player's outline never covers their own body, so only the outer silhouette is drawn.
  m = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: team < 0 });
  m.color.setHex(team < 0 ? theme.propEdge : theme.team[team]).multiplyScalar(team < 0 ? 0.9 : theme.edgeGain);
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${w};`);
  };
  m.customProgramCacheKey = () => 'hull' + w;
  cache.set(key, m);
  return m;
}

/** Mesh with a line of light around it. */
export function inked(geo: THREE.BufferGeometry, color: number, outline = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  if (outline) {
    const h = new THREE.Mesh(geo, hull());
    h.userData.hull = true;
    h.layers.set(NO_MIRROR);
    m.add(h);
  }
  return m;
}
/** Plain unlit colour; gain above 1 makes it glow. */
export function glow(color: number, gain = 1, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial(extra);
  m.color.setHex(color).multiplyScalar(gain);
  return m;
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
