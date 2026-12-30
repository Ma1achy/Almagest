import { drawnCamera, type Vec } from './made-camera';
export * from './made-camera';

// Ground, a tree (a trunk and a crown) and stars, in metres, y up.
const TRUNK = { x: 0, z: 0, radius: .3, height: 3 }, CROWN = { centre: [0, 4, 0] as Vec, radius: 1.6 };
export const STARS: Vec[] = ([[-.35, .42, 1], [-.1, .5, 1], [.12, .38, 1], [.3, .47, 1], [.45, .36, 1]] as Vec[]).map(unit);
export function unit(v: Vec): Vec { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sun = unit([-.5, .8, -.4]);

export interface Hit { t: number; normal: Vec; thing: 'ground' | 'trunk' | 'crown' }
export function hit(o: Vec, d: Vec): Hit | undefined {
  let best: Hit | undefined;
  const offer = (t: number, normal: Vec, thing: Hit['thing']) => { if (t > 0 && (!best || t < best.t)) best = { t, normal, thing }; };
  if (d[1] < 0) offer(-o[1] / d[1], [0, 1, 0], 'ground');
  const ox = o[0] - TRUNK.x, oz = o[2] - TRUNK.z, a = d[0] ** 2 + d[2] ** 2, b = ox * d[0] + oz * d[2], c = ox ** 2 + oz ** 2 - TRUNK.radius ** 2;
  if (b * b >= a * c) {
    const t = (-b - Math.sqrt(b * b - a * c)) / a, y = o[1] + t * d[1];
    if (y >= 0 && y <= TRUNK.height) offer(t, unit([ox + t * d[0], 0, oz + t * d[2]]), 'trunk');
  }
  const from: Vec = [o[0] - CROWN.centre[0], o[1] - CROWN.centre[1], o[2] - CROWN.centre[2]], half = dot(from, d), inside = half ** 2 - dot(from, from) + CROWN.radius ** 2;
  if (inside >= 0) {
    const t = -half - Math.sqrt(inside);
    offer(t, unit([from[0] + t * d[0], from[1] + t * d[1], from[2] + t * d[2]]), 'crown');
  }
  return best;
}

export function lightOf(h: Hit | undefined, d: Vec): number {
  if (!h) return STARS.some(s => dot(s, d) > 1 - 2e-6) ? 1 : 0;
  const base = { ground: .45, trunk: .35, crown: .7 }[h.thing];
  return base * (.25 + .75 * Math.max(0, dot(h.normal, sun)));
}

export function picture(camera: ReturnType<typeof drawnCamera>) {
  const { width, height } = camera, light = new Float32Array(width * height), depth = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const d = unit(camera.ray(x + .5, y + .5)), h = hit(camera.eye, d);
    light[y * width + x] = lightOf(h, d);
    depth[y * width + x] = h ? h.t * dot(d, camera.forward) : 0;
  }
  return { light, depth };
}
