/** A place of cloud/planet-lava as ground of the engine: heights and colours at any width, how warm its melt is there, and the light that melt throws on the ground round it. */
import { type V3, dot, len } from '../planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import { irradiance } from '../planet-lava/trace.ts';
import type { SiteMaker } from '../site.ts';
import { heatOf, lampOf } from './heat.ts';
import { type LavaScene, SHOTS } from './shots.ts';

export const isLavaPlace = (id: string) => id.startsWith('lava-') && id.slice(5) in SHOTS;
export interface LavaPlace extends SiteMaker { scene: LavaScene; R: number }
/** Rays to its lights: the old pictures took three by chance at each pixel, whose mean this is. */
const RAYS = 10, TURNS = [0.137, 0.371, 0.613, 0.859], R = 6.4e6;
let held: { make: () => LavaScene; place: LavaPlace } | null = null;
/** One place is held: seconds to a minute to solve. */
export function lavaPlace(id: string): LavaPlace {
  const { make } = SHOTS[id.slice(5)]!; if (held?.make === make) return held.place;
  held = null; const s = make(), al = [0, 0, 0], own = [0, 0, 0], E = [0, 0, 0], light = new Float64Array(3), one = new Float64Array(3);
  const place: LavaPlace = { scene: s, R,
    flat(d: V3) { const l = len(d); return [dot(d, EAST) * R / l, dot(d, NORTH) * R / l, dot(d, PLACE) > 0]; },
    height: (x, y, fp) => s.height(x, y, fp),
    paint(x, y, z, _steep, fp, out) {
      const e = Math.max(fp * 0.6, 0.002), gx = (s.height(x + e, y, fp) - s.height(x - e, y, fp)) / (2 * e), gy = (s.height(x, y + e, fp) - s.height(x, y - e, fp)) / (2 * e), n = 1 / Math.hypot(1, gx, gy);
      own.fill(0); const gloss = s.stuff(x, y, z, n, fp, al, own); out.sent.set(al); out.rough = 0; out.soil = false; out.water = 0; out.closed = 0;
      if (s.shaft?.(x, y, z, E)) light.set(E); else { light.fill(0); for (const r of TURNS) { irradiance(s.gs, s.lights, x, y, z, -gx * n, -gy * n, n, r, RAYS, one); for (let c = 0; c < 3; c++) light[c]! += one[c]! / TURNS.length; } }
      const h = heatOf(own); out.warm = h.kelvin; out.open = h.share; out.lamp = lampOf(light); out.gloss = s.walled ? -gloss : gloss;
    } };
  held = { make, place };
  return place;
}
