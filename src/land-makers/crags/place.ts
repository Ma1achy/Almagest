/** A place of cloud/crags as ground of the engine: open ground and what is seen through its water in pages, its rock as a solid that stands on them (kinds/hanging-rock). */
import { type V3, dot, len } from '../planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import type { HangingRock } from '../hanging.ts';
import type { SiteMaker } from '../site.ts';
import { askLaid, cragScene, CRAGS, type CragPlace, type CragScene, told } from './index.ts';

export const isCrag = (id: string): boolean => id.startsWith('crag-') && (CRAGS as readonly string[]).includes(id.slice(5));
/** The lake lies this high over the sea, m, so that its water is fresh and its own. */
const LIFT = 60, R = 6.371e6;
/** Pages with wider texels, m, hold the tops of the rock; finer ones the ground it stands on. */
const TOPS = 4;
export interface CragGround extends SiteMaker { scene: CragScene; R: number; lift: number }
let held: { id: string; place: CragGround } | null = null;
export function cragPlace(site: string): CragGround {
  if (held?.id === site) return held.place;
  const id = site.slice(5) as CragPlace, lift = id === 'lake' ? LIFT : 0, ask = <T>(f: Parameters<typeof askLaid<T>>[1]) => askLaid(id, f), scene = cragScene(id);
  const hangs: HangingRock = { gap: (x, y, z, fp) => ask(c => c.gap(x, y, z - lift, fp)), scale: 1, R, from: [0, 0], side: 64, range: (x, y) => ask(c => { const h = c.high(x, y); return h < -1e8 ? [0, 0] as const : [c.ground(x, y, 2) - 8 + lift, h + lift] as const; }) };
  const height = (x: number, y: number, fp: number) => ask(c => { const h = fp >= TOPS ? c.top(x, y, fp) : c.ground(x, y, fp); return (lift ? Math.max(h, 0) : h) + lift; });
  const place: CragGround = { scene, R, lift, hangs, height,
    flat(d: V3) { const l = len(d); return [dot(d, EAST) * R / l, dot(d, NORTH) * R / l, dot(d, PLACE) > 0]; },
    paint(x, y, z, _steep, fp, o, n) {
      o.rough = 0; o.soil = false; o.closed = 0; o.water = 0; o.warm = 0;
      if (n || (fp >= TOPS && z - lift > ask(c => c.ground(x, y, fp)) + 1)) {
        let N = n; if (!N) { const e = 0.6 * fp, X = -(height(x + e, y, fp) - height(x - e, y, fp)) / (2 * e), Y = -(height(x, y + e, fp) - height(x, y - e, fp)) / (2 * e), l = Math.hypot(X, Y, 1); N = [X / l, Y / l, 1 / l]; }
        const [a, b, k] = N; o.sent.set(ask(c => { c.paint(x, y, z - lift, a, b, k, fp); return told(c); })); return;
      }
      const q = ask(c => { c.tint(x, y, fp); return told(c); }); o.sent.set(q.subarray(0, 3)); o.water = q[3]!;
    } };
  held = { id: site, place };
  return place;
}
