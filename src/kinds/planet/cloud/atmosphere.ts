import cloudLight from '../shaders/cloud-light.wgsl?raw';
import cloudMarch from '../shaders/cloud-march.wgsl?raw';
import cloudResolve from '../shaders/cloud-resolve.wgsl?raw';
import common from '../shaders/common.wgsl?raw';
import airCommon from '../shaders/air-common.wgsl?raw';
import cloudBlend from '../shaders/cloud-blend.wgsl?raw';
import cloudCommon from '../shaders/cloud-common.wgsl?raw';
import { resolveWgslModule } from '../../../engine/gpu/wgsl-modules';
import { CHEAP, DEFAULT, type Settings, type Sources } from '../settings';
import { MEAN, PHASE, SUN, airless, half, type AirData } from '../data';
import { DEPTH, DEPTHS, LATER, LATERS, SKIES, SKY, grains, ANGLES } from '../../../makers/worlds/air';
import type { Vector3 } from '../../../core/light/sunlight';

export const COSTS: Record<'cheap' | 'usual' | 'fine' | 'still', { scale: number; side: number; settle: number; set: Settings }> = {
  cheap: { scale: 1 / 3, side: 256, settle: 32, set: { ...CHEAP, lightPerFrame: 4, part: true } },
  usual: { scale: 1 / 2, side: 384, settle: 48, set: { ...DEFAULT, lightPerFrame: 6, part: true } },
  fine: { scale: 1, side: 512, settle: 64, set: { ...DEFAULT, quality: 1.2, lightPerFrame: 6, part: true } },
  still: { scale: 1, side: 512, settle: 3, set: { ...DEFAULT, block: 1, quality: 1.2, lightPerFrame: 96, part: true } },
};
const files = { 'common.wgsl': common, 'air-common.wgsl': airCommon, 'cloud-common.wgsl': cloudCommon, 'cloud-light.wgsl': cloudLight, 'cloud-march.wgsl': cloudMarch, 'cloud-resolve.wgsl': cloudResolve };
export const cloudSources = (): Sources => ({ 'cloud-light': resolveWgslModule('cloud-light.wgsl', files), 'cloud-march': resolveWgslModule('cloud-march.wgsl', files), 'cloud-resolve': resolveWgslModule('cloud-resolve.wgsl', files), 'air-view': '', 'planet-frame': '', 'cloud-blend': cloudBlend });

export function cloudAir(t: Float32Array, radiusKm: number, ground: Vector3): AirData {
  const out = airless(radiusKm), top = t[1]!, scale = t[2]!, low = radiusKm + t[3]!, clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
  const read = (o: number, [n, m]: readonly [number, number], y: number, x: number, c: number) => { const i = Math.min(Math.floor(y), n - 2), j = Math.min(Math.floor(x), m - 2), a = y - i, b = x - j, p = o + 4 * (i * m + j) + c, q = p + 4 * m; return (t[p]! * (1 - b) + t[p + 4]! * b) * (1 - a) + (t[q]! * (1 - b) + t[q + 4]! * b) * a; };
  const beam = (h: number, mu: number, c: number) => { const r = Math.max(radiusKm + h, low), e = -Math.sqrt(Math.max(1 - (low / r) ** 2, 0)); return h >= top ? 1 : Math.exp(-read(DEPTHS, DEPTH, Math.sqrt((r - low) / (top - t[3]!)) * (DEPTH[0] - 1), Math.sqrt(clamp((mu - e) / (1 - e), 0, 1)) * (DEPTH[1] - 1), c)); };
  const sky = (h: number, mu: number, c: number) => read(SKIES, SKY, clamp(h / (3 * scale), 0, 1) * (SKY[0] - 1), clamp((mu + 0.3) / 1.3, 0, 1) * (SKY[1] - 1), c), later = (h: number, mu: number, c: number) => read(LATERS, LATER, Math.sqrt(clamp(h / top, 0, 1)) * (LATER[0] - 1), clamp((mu + 0.4) / 1.4, 0, 1) * (LATER[1] - 1), c);
  const put = (o: Uint16Array, i: number, v: number[]) => { for (let k = 0; k < 4; k++) o[i * 4 + k] = half(v[k] ?? 1); };
  for (let j = 0; j < SUN[1]; j++) for (let i = 0; i < SUN[0]; i++) {
    const z = top * (j / (SUN[1] - 1)) ** 2, r = radiusKm + z, x = 2.02 * ((i + 0.5) / SUN[0]) ** 2 - 0.0104, h = Math.sqrt(z * (z + 2 * radiusKm)) / r, s = clamp((x + 0.0052) / 0.0104, 0, 1), lit = s * s * (3 - 2 * s);
    put(out.sun, j * SUN[0] + i, [0, 1, 2].map(c => lit * beam(z, Math.min(1, x - h), c)));
  }
  for (let j = 0; j < MEAN[1]; j++) for (let i = 0; i < MEAN[0]; i++) {
    const z = top * (j / (MEAN[1] - 1)) ** 2, q = 2 * (i + 0.5) / MEAN[0] - 1, mu = Math.sign(q) * q * q, fade = Math.exp(-Math.max(z - 3 * scale, 0) / scale);
    put(out.mean, j * MEAN[0] + i, [0, 1, 2].map(c => Math.max(0.5 * sky(z, mu, c) / Math.PI * fade, 0.5 * later(z, mu, c)) + 0.5 * later(z, mu, c) + 0.5 * ground[c]! * (beam(0, mu, c) * Math.max(mu, 0) + sky(0, mu, c)) / Math.PI));
  }
  const drop = dropPhase();
  for (let i = 0; i < PHASE; i++) {
    const at = Math.PI * ((i + 0.5) / PHASE) ** 2, x = Math.sqrt(at / Math.PI) * (ANGLES - 1), a = Math.min(Math.floor(x), ANGLES - 2), hg = (g: number) => (1 - g * g) / (1 + g * g - 2 * g * Math.cos(at)) ** 1.5;
    const ice = 0.55 * hg(0.92) + 0.44 * hg(0.45) + 0.9 * Math.exp(-(((at * 180 / Math.PI - 22.4) / (at * 180 / Math.PI < 22.4 ? 0.5 : 2.2)) ** 2));
    put(out.phase, i, [1, 1, 1]); put(out.phase, PHASE + i, [drop[a]! * (1 - x + a) + drop[a + 1]! * (x - a), ice, 0]);
  }
  out.top = top;
  return out;
}
let phase: Float64Array | null = null;
/** Of drops of 9 um, times 4 pi: rainbow and glory follow by themselves (Mie). */
const dropPhase = () => phase ??= grains({ depth: 1, radiusUm: 9, variance: 0.12, index: 1.333, absorbs: [[0.3, 1e-8], [1, 1e-8]] }, 0.55).phase.map(x => 4 * Math.PI * x);
export interface CloudView { at: Vector3; altKm: number; right: Vector3; up: Vector3; fwd: Vector3; focalPx: number; width: number; height: number;   sun: Vector3; /** Radians an hour that it moves to growing longitudes. */ turn?: number; hours: number; /** Seconds since the last picture: with the hours, the clock's speed. */ seconds?: number }
