/** A landform of cloud/landforms-fire as ground of the engine: its page is solved once (seconds to minutes), then heights and colours are asked of it at any width. */
import { type V3, dot, len } from '../planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import { type Grid, grid, ground } from '../planet-lava/trace.ts';
import { shared } from '../planet-lava/fast.ts';
import type { SiteMaker } from '../site.ts';
import { clothe } from './grow.ts';
import { NOWATER, type Patch } from './page.ts';
import { EARTHLOOK, type Paint, type SceneArgs, heightAt, paintAt } from './scene.ts';
import { SHOTS, type Shot } from './shots.ts';

export const isFire = (id: string) => id.startsWith('fire-') && id.slice(5) in SHOTS;
/** Cells a side of the country round a page. */
const FAR = 1024, SHORE = 5;
export interface FirePlace extends SiteMaker { scene: SceneArgs; /** The old camera and what it looked at. */ stand: { eye: number[]; at: number[] }; R: number; lift: number; wet: boolean; hot: boolean }
/** Where the old camera stood: `eye` is over the ground there, and `perch` takes the highest spot about it (`sees`: with the target in sight). x, y, z on the plane, m. */
function standing(o: Shot, gs: Grid[]): { eye: number[]; at: number[] } {
  const up = (v: number[]) => o.abs ? v : [v[0]!, v[1]!, ground(gs, v[0]!, v[1]!) + v[2]!]; let e = o.eye;
  if (o.perch) {
    let b = -1e9; const T = up(o.at);
    for (let k = 0; k < 900; k++) {
      const r = o.perch * Math.sqrt(k / 900), a = k * 2.399963, x = o.eye[0]! + r * Math.cos(a), y = o.eye[1]! + r * Math.sin(a), z = ground(gs, x, y); let ok = true;
      if (o.sees) for (let q = 1; q < 60 && ok; q++) { const f = q / 64; if (ground(gs, x + (T[0]! - x) * f, y + (T[1]! - y) * f) > z + o.eye[2]! + (T[2]! - z - o.eye[2]!) * f) ok = false; }
      if (ok && z > b) { b = z; e = [x, y, o.eye[2]!]; }
    }
  }
  return { eye: up(e), at: up(o.at) };
}
let solved: { page: () => Patch; was: Patch } | null = null, held: { id: string; place: FirePlace } | null = null;
/** One place is held, and the solve under it: several pictures stand on one. */
export function firePlace(id: string): FirePlace {
  if (held?.id === id) return held.place;
  held = null; const o = SHOTS[id.slice(5)]!; if (solved?.page !== o.page) { solved = null; solved = { page: o.page, was: o.page() }; }
  const p = { ...solved.was, veg: solved.was.veg.slice(), snow: solved.was.snow.slice() } as Patch; clothe(p, { ...o.clim, ...(o.bare ? { bare: o.bare } : {}), ...(o.years ? { years: o.years } : {}) }); o.after?.(p);
  const size = o.farSize ?? Math.max(9e4, p.size * 5), outer = grid(FAR, size, shared(FAR ** 2)); for (let j = 0; j < FAR; j++) for (let i = 0; i < FAR; i++) outer.h[j * FAR + i] = o.far((i + 0.5) * size / FAR - size / 2, (j + 0.5) * size / FAR - size / 2);
  let low = Infinity, wet = o.clim.sea !== undefined, hot = false;
  for (let q = 0; q < p.h.length; q++) { const w = p.water[q]!; low = Math.min(low, Math.max(p.h[q]!, w)); wet ||= w > NOWATER / 2; hot ||= p.heat[q]! > 500; }
  for (const z of outer.h) low = Math.min(low, Math.max(z, o.clim.sea ?? -Infinity));
  const gs = [grid(p.n, p.size, p.h), outer], stand = standing(o, gs), A: SceneArgs = { p, gs, look: { ...EARTHLOOK, ...o.look }, clim: o.clim, eye: stand.eye, ...(o.clear ? { clear: o.clear } : {}) }, R = o.planetR ?? 6.4e6, lift = wet ? SHORE - low : 0, one: Paint = { sent: [0, 0, 0], closed: 0, water: 0, warm: 0 };
  const place: FirePlace = { scene: A, stand, R, lift, wet, hot,
    flat(d: V3) { const l = len(d); return [dot(d, EAST) * R / l, dot(d, NORTH) * R / l, dot(d, PLACE) > 0]; },
    height: (x, y, fp) => heightAt(A, x, y, fp) + lift,
    paint(x, y, z, steep, fp, out) { paintAt(A, x, y, z - lift, fp, 1 / Math.hypot(1, steep), one); out.sent.set(one.sent); out.rough = 0; out.soil = false; out.water = one.water; out.closed = one.closed; out.warm = one.warm; } };
  held = { id, place };
  return place;
}
