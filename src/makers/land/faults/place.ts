/** A scene of cloud/faults-and-fire as ground of the engine. Pages hold what is open ground; the cliffs of columns, the blocks and the loose stones are the maker's own solid, and stand on them as things (kinds/hanging-rock). */
import { type V3, dot } from '../planet-surfaces/core.ts';
import { planck } from '../planet-surfaces/materials.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import { type HangingRock, HOLDS_TOPS } from '../hanging.ts';
import type { SiteMaker } from '../site.ts';
import { lampAt } from '../lava-places/heat.ts';
import { askFault, FAULTS, faultScene, type Fault, type FaultScene, told } from './index.ts';

export const isFault = (id: string): boolean => id.startsWith('fault-') && (FAULTS as readonly string[]).includes(id.slice(6));
/** Seen close, where the solid is cut small; the others show it from afar, or none. */
const CLOSE = /^fault-(ridge-(stand|down)|columns|rope|rope-close|scarp|slip-stand|ice|io|mud|wrinkle|skylight|lake|ladder-[34])$/, SOLID = /^fault-(neck|shield-rim|maar)$/;
/** With steam or ash over them. */
export const faultSmokes = (id: string): boolean => id === 'fault-lake' || id === 'fault-ash';
export const faultHangs = (id: string): boolean => CLOSE.test(id) || SOLID.test(id);
/** Colour and dimming of water from above (draw.rs, ray): 1/m, and what the water itself sends back, at the page's three colours. */
const WATER = { takes: [0.395, 0.1, 0.063], gives: [0.004, 0.024, 0.030] } as const;
/** The three colours in which the maker keeps the light of melt, um, and the sun it measures them by (optics.rs, glow). */
const RED = 0.65, BLUE = 0.45, SUN = 5772, DISC = 6.8e-5;
/** The black body that has this light, given as `Scene::lamps` has it. */
export function melt(r: number, b: number, wide: 0 | 1 = 0) {
  if (!(r > 0)) return { heat: 0, much: 0 };
  const red = r * planck(RED, SUN) * DISC, blue = Math.max(b * planck(BLUE, SUN) * DISC, 1e-30); let lo = 600, hi = 3900;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (planck(BLUE, m) / planck(RED, m) < blue / red) lo = m; else hi = m; }
  return lampAt(lo, red / planck(RED, lo), wide);
}
export interface FaultPlace extends SiteMaker { scene: FaultScene; R: number }
let held: { id: string; place: FaultPlace } | null = null;
export function faultPlace(site: string): FaultPlace {
  if (held?.id === site) return held.place;
  const id = site.slice(6) as Fault, scene = faultScene(id), R = scene.R, close = CLOSE.test(site), solid = faultHangs(site), /* Where nothing stands on the pages as a thing they hold its blocks and walls themselves, however near. */ tops = close ? 0.12 : solid ? HOLDS_TOPS : 0, ask = <T>(f: Parameters<typeof askFault<T>>[1]) => askFault(id, f);
  const hangs: HangingRock | undefined = solid ? { gap: (x, y, z, fp) => ask(c => c.gap(x, y, z, fp)), scale: 1, range: (x, y) => ask(c => [c.low(x, y), c.high(x, y)] as const), R, from: [0, 0], side: close ? 2 : 16, lies: 'gnomonic' } : undefined;
  const place: FaultPlace = { scene, R, ...(hangs ? { hangs } : {}),
    // Its plane is seen from the world's middle, not from above.
    flat(d: V3) { const w = dot(d, PLACE); return [dot(d, EAST) / w * R, dot(d, NORTH) / w * R, w > 0.2 * Math.hypot(...d)]; },
    height: (x, y, fp) => ask(c => Math.max(fp >= tops ? c.top(x, y, fp) : c.ground(x, y, fp), c.water(x, y, fp))),
    paint(x, y, z, _steep, fp, o, n) {
      ask(c => {
        const deep = n ? 0 : c.water(x, y, fp) - c.ground(x, y, fp), at = deep > 0 ? c.ground(x, y, fp) : z, e = Math.max(0.6 * fp, 5e-4), h = (a: number, b: number) => fp >= tops ? c.top(a, b, fp) : c.ground(a, b, fp);
        let N = n; if (!N) { const X = -(h(x + e, y) - h(x - e, y)) / (2 * e), Y = -(h(x, y + e) - h(x, y - e)) / (2 * e), l = Math.hypot(X, Y, 1); N = [X / l, Y / l, 1 / l]; }
        c.paint(x, y, at, N[0], N[1], N[2], fp); const q = told(c); o.rough = 0; o.soil = false; o.closed = 0; o.water = 0; o.warm = q[3]!; o.open = 1; o.gloss = 0; o.lamp = melt(q[5]!, q[7]!);
        for (let k = 0; k < 3; k++) o.sent[k] = q[k]!;
        if (deep > 0) { o.water = 1; for (let k = 0; k < 3; k++) { const left = Math.exp(-2 * WATER.takes[k]! * deep); o.sent[k] = o.sent[k]! * left + WATER.gives[k]! * (1 - left); } }
      });
    } };
  held = { id: site, place };
  return place;
}
