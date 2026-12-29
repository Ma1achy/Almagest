/** The land map that the old climate and cloud columns read, from a world of ours: longitude by latitude, north row first, six numbers a place (planet-clouds land.ts). */
import { A, broad, large, readAt, type Globe } from '../photometric/body/living/globe';
import type { Planet } from '../photometric/body/living/record';

/** Height m, relief (0 flat to 1 mountains), warmth at sea level K, rain m a year, sand (not kept here: 0), share of land. */
export const LAND = 6, LAND_WIDE = 1152;
export function landMap(p: Planet, g: Globe, wide = LAND_WIDE): Float32Array<ArrayBuffer> {
  const high = wide / 2, out = new Float32Array(wide * high * LAND);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const la = Math.PI / 2 - Math.PI * (y + 0.5) / high, lo = 2 * Math.PI * (x + 0.5) / wide - Math.PI, d: [number, number, number] = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], l = large(p, d), h = broad(l, g.shore, p);
    out.set([h, h > 0 ? l.range : 0, readAt(g.warmth, A, d), readAt(g.rain, A, d), 0, h > 0 ? 1 : 0], (y * wide + x) * LAND);
  }
  return out;
}
/** What of a world's record the climate is told (door.rs `like`): size, spin, gravity, pressure, and how much warmer it is than the Earth of the old record. */
export const likeOf = (p: Planet, radiusM: number) => [radiusM, 2 * Math.PI / Math.abs(p.day), p.gravity, p.pressure, p.warmth - 288] as const;
