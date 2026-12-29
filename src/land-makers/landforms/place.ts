/** A landform of cloud/landforms-dry as ground of the engine: height from above, colours and roughness at points of its plane (x east, y north, m). */
import { PLACE, EAST, NORTH, SiteGround, type Ground, type Look } from './scene.ts';
import { SITES } from './sites.ts';
import { WORLDS } from '../planet-surfaces/worlds.ts';
import { type V3, dot, len } from '../planet-surfaces/core.ts';
import { HOLDS_TOPS } from '../hanging.ts';
import type { Painting, SiteMaker } from '../site.ts';

const known = new Map<string, SiteMaker>();
export const isLandform = (id: string) => id in SITES;
export function landform(id: string, mats: Record<string, Float64Array>, n: number): SiteMaker {
  const key = `${id} ${n}`; let m = known.get(key);
  if (!m) { const s = SITES[id]!, g = s.ground(); known.set(key, m = maker(g, WORLDS[s.world].R, mats, n)); }
  return m;
}
/** Height of the first ground met from above: the clearance is followed down, as the old rays did; rock that hangs over is taken with what lies under it. */
function topAt(q: SiteGround, g: Ground, x: number, y: number, fp: number): number {
  const h = g.height(x, y, fp);
  const solid = g.solid && fp >= HOLDS_TOPS && fp < 20;
  if (!g.dress?.rock && !solid && !g.gap) return h;
  const gap = (z: number) => Math.min(q.clearance(x, y, z, fp), solid ? g.solid!(x, y, z, fp) : 1e9);
  let z = Math.min(g.top + 1, h + 60), c = gap(z), last = z;
  for (let i = 0; i < 400 && c > 0.02 * fp; i++) { last = z; z -= Math.max(c, 0.25 * fp); if (z < h - 40) return h; c = gap(z); }
  for (let k = 0, a = last, b = z; k < 7; k++) { const m = (a + b) / 2; if (gap(m) > 0) a = m; else b = m; z = b; }
  return z;
}
function maker(g: Ground, R: number, mats: Record<string, Float64Array>, n: number): SiteMaker {
  const q = new SiteGround(g, n, mats), alb = new Float64Array(n);
  return {
    // Both forms step by less than half of a true distance (towers.ts).
    ...(g.solid ? { hangs: { gap: (x, y, z, fp) => g.solid!(x, y, z, fp), scale: 0.4, range: (x, y) => [g.height(x, y, 4) - 6, g.top + 3], R, from: [0, 0] } } : {}),
    flat(d: V3) { const l = len(d); return [dot(d, EAST) * R / l, dot(d, NORTH) * R / l, dot(d, PLACE) > 0]; },
    height: (x, y, fp) => topAt(q, g, x, y, fp),
    paint(x, y, z, steep, fp, out: Painting) { q.paint(x, y, z, steep, fp, alb); out.sent.set(alb); const k: Look = q.lk; out.rough = k.rough; out.soil = k.soil; },
  };
}
