/** A landform of cloud/landforms-water as ground of the engine: its map is made once (seconds to a minute), then heights and colours are asked of it at any width. */
import { type V3, dot, len } from '../planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import { HOLDS_TOPS } from '../hanging.ts';
import type { Painting, SiteMaker } from '../site.ts';
import { DRY, type Region } from './region.ts';
import { Drawer, type RGB, prepare } from './view.ts';
import { WATER } from './channels/scenes.ts';

export const isWater = (id: string) => id.startsWith('water-') && id.slice(6) in WATER;
/** Lowest dry or wet surface stands this high, m: the engine's own sea lies at 0 and must not come in. */
const SHORE = 5;
export interface WaterPlace extends SiteMaker { region: Region; lift: number }
let held: { id: string; place: WaterPlace } | null = null;
/** One map is held: the largest has four million cells of a dozen numbers. */
export function waterPlace(id: string): WaterPlace {
  if (held?.id !== id) { held = null; const s = WATER[id.slice(6)]!, r = s.build(); held = { id, place: maker(r, new Drawer(r, prepare(r, s.look(r)), s.look(r))) }; }
  return held.place;
}
function maker(r: Region, q: Drawer): WaterPlace {
  const half = r.n * r.dx / 2, out: RGB = [0, 0, 0]; let least = Infinity;
  for (let i = 0; i < r.n * r.n; i++) least = Math.min(least, Math.max(r.rock[i]! + r.soil[i]! + r.ice[i]!, r.water[i]!));
  const lift = SHORE - least, v = r.vol;
  /** Rock that hangs over, met from above. */
  const over = (x: number, y: number, fp: number): number => {
    if (!v || fp < HOLDS_TOPS || x < v.x0 || y < v.y0 || x > v.x0 + v.nx * v.s || y > v.y0 + v.ny * v.s) return DRY;
    for (let z = v.z0 + (v.nz - 1) * v.s, step = v.s / 2, last = z; z > v.z0; last = z, z -= step) if (q.rockAt(x, y, z, fp) > 0) { let a = last, b = z; for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (q.rockAt(x, y, m, fp) > 0) b = m; else a = m; } return b; }
    return DRY;
  };
  const dry = (x: number, y: number, fp: number) => Math.max(q.ground(x, y, fp), over(x, y, fp));
  return { region: r, lift,
    ...(v ? { hangs: { gap: (x: number, y: number, z: number, fp: number) => { const s = q.rockAt(x, y, z - lift, fp); return s < -1e8 ? 1e3 : -s; }, scale: 0.7, R: r.R, from: [half, half] as const,
      range: (x: number, y: number) => x < v.x0 || y < v.y0 || x > v.x0 + v.nx * v.s || y > v.y0 + v.ny * v.s ? [0, 0] as const : [v.z0 + lift, v.z0 + (v.nz - 1) * v.s + lift] as const } } : {}),
    flat(d: V3) { const l = len(d); return [dot(d, EAST) * r.R / l + half, dot(d, NORTH) * r.R / l + half, dot(d, PLACE) > 0]; },
    height: (x, y, fp) => Math.max(dry(x, y, fp), q.wet(x, y)) + lift,
    paint(x, y, z, steep, fp, o: Painting) {
      const w = q.wet(x, y), h = q.ground(x, y, fp), rock = over(x, y, fp); z -= lift; const hung = v && z > h + 0.05 && z > w && q.rockAt(x, y, z, fp) > -0.3; o.soil = false; o.rough = 0; o.water = 0; o.closed = 0;
      if (!hung && w > Math.max(h, rock)) { o.water = 1 - q.through(x, y, w, fp, out); o.sent.set(out); return; }
      if (hung || rock > h) { q.w.fill(0); q.w[15] = 1; q.tree = q.stone = 0; q.occ = 1; }
      o.closed = 1 - q.occ; const near = w > DRY / 2 ? Math.min(1, Math.max(0, (0.5 - (z - w)) / 0.48)) : 0; o.sent.set(q.paint(x, y, z, fp, near * near * (3 - 2 * near), steep));
    } };
}
