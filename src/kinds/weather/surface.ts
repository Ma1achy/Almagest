/** The sea under the old weather, in the map that the trace reads (kinds/planet/living/air/weather.ts MAP): warmth, wind and ice from the climate's fine page, by the laws of render.rs `ground`. */
import { onOld } from '../planet/land/made';
import { MAP } from '../planet/living/air/weather';
import { grains } from '../../makers/land/cloud-ground/index';
import { FINE } from './columns/pass';
import type { V3 } from './march/sky';

/** Channels of the fine page (kinds/weather/core/src/weather.rs `ch`): wind along the ground east and north, m/s; warmth of the surface, K. */
export const UL = 11, TS = 16;
/** One channel at a direction of the old axes, straight lines between the page's places: longitude by latitude, north row first. */
export function fineAt(fine: Float32Array, wide: number, d: V3, channel: number): number {
  const high = wide / 2, x = (Math.atan2(d[1], d[0]) / (2 * Math.PI) + 0.5) * wide - 0.5, y = (0.5 - Math.asin(Math.min(Math.max(d[2], -1), 1)) / Math.PI) * high - 0.5, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const at = (a: number, b: number) => fine[(Math.min(Math.max(b, 0), high - 1) * wide + ((a % wide) + wide) % wide) * FINE + channel]!;
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export function surfaceMap(fine: Float32Array, wide: number, radiusKm: number): Uint8Array<ArrayBuffer> {
  const [W, H] = MAP, out = new Uint8Array(W * H * 8), c = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1)), foot = 2 * Math.PI * radiusKm / W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = 2 * (y + 0.5) / H - 1, a = 2 * Math.PI * ((x + 0.5) / W - 0.5), r = Math.sqrt(1 - z * z), d = onOld([r * Math.cos(a), r * Math.sin(a), z]), o = 4 * (y * W + x), T = fineAt(fine, wide, d, TS), [n1, n2] = grains(d, radiusKm, foot);
    // For the sea from high up: warmth over 255 K by 13 K, where ice comes and goes; its grain is the shader's (old-weather.wgsl). For the water near the eye: the share of ice itself.
    out[o] = c((T - 255) / 13); out[o + 3] = c(smooth(263, 259.5, T + 1.2 * n1 + 0.8 * n2));
    out.set([c(T / 400), 0, c(Math.hypot(fineAt(fine, wide, d, UL), fineAt(fine, wide, d, UL + 1)) / 40), 255], o + 4 * W * H);
  }
  return out;
}
