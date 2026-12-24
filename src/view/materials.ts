import * as THREE from 'three';

const ramp = new THREE.DataTexture(new Uint8Array([120, 190, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

const cache = new Map<number, THREE.MeshToonMaterial>();
/** Shared cel-shaded material for a colour. */
export function toon(color: number): THREE.MeshToonMaterial {
  let m = cache.get(color);
  if (!m) cache.set(color, (m = new THREE.MeshToonMaterial({ color, gradientMap: ramp })));
  return m;
}

const ink = new THREE.MeshBasicMaterial({ color: 0x1c1230, side: THREE.BackSide });
ink.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.018;');
};

/** Mesh with a drawn outline, like a cartoon cel. */
export function inked(geo: THREE.BufferGeometry, color: number, outline = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.castShadow = true;
  if (outline) m.add(new THREE.Mesh(geo, ink));
  return m;
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
