// A landform's ground without the old picture maker round it (makers/land/landforms/scene.ts): what it is made of, the clearance of a point over it, and its colours. The scene's light, air
// and march are the engine's.
import { type V3, cross, noise, unit } from '../planet-surfaces/core.ts';
import { AIR, type AirKind } from '../planet-surfaces/air.ts';
import { type Material } from '../planet-surfaces/materials.ts';
import { type Floor, floorAt, floorMost, top as T0 } from '../terrain/floor.ts';
import { type Rock, face as F0, faceMost, faceOut, faceTone, solidGap } from '../terrain/face.ts';

/** What the ground is made of at a point: materials put on in order, each over the last. */
export class Look { mats: Material[] = []; share: number[] = []; mul = 1; rough = 0.03; soil = false; /** share of the shared ground material still in sight, under drifts and the like */ loose = 1; put(m: Material, s: number) { if (s > 0.002) { this.mats.push(m); this.share.push(s > 1 ? 1 : s); } } clear() { this.mats.length = this.share.length = 0; this.mul = this.loose = 1; this.rough = 0.03; this.soil = false; } }
/** The shared ground material (../terrain) with this landform's numbers and names. */
export interface Dress { rock?: Rock; /** level the beds are counted from, m */ z0?: number; floor?: Floor; /** share of loose ground by fine slope and place */ loose(x: number, y: number, steep: number): number; /** slope at large, for sorting */ tilt?(x: number, y: number): number;
  sand?: [Material, number][]; stone?: [Material, number][]; shrub?: Material; tuft?: Material; pale?: Material; run?: Material }
export { floorMost };
/** A finished landform, in metres on its own plane: x east, y north, height over the datum. */
export interface Ground { /** air other than the planet's usual */ air?: AirKind; top: number; low?: number; /** has cliffs: march in shorter steps */ steep?: boolean; /** share of the clearance that is safe to step, for walls */ stride?: number; /** distance from a point in the air within which there is surely no ground */ clear?(x: number, y: number, z: number): number; /** distance to rock that overhangs, m: never more than the true one */ solid?(x: number, y: number, z: number, fine: number): number; /** how many loose stones, 1 = the usual count for this world */ stones?(x: number, y: number): number; height(x: number, y: number, fp: number): number; look(x: number, y: number, z: number, steep: number, fp: number, out: Look): void; dress?: Dress; /** level distance within which the ground is surely gentle (slope under 0.15), for long steps over plains */ reach?(x: number, y: number): number; /** clearance in space, where the landform knows it better than its height map does */ gap?(x: number, y: number, z: number, fp: number): number }
export interface Cam { x: number; y: number; /** over the ground */ up: number; az: number; el: number; fov: number; sunAz: number; sunEl: number; width?: number; height?: number; time?: number }
/** Desert air: mineral dust, optical depth 0.10 at 0.55 micron, taking up blue more than red (PRIOR; 0.1 to 0.4 is usual over sand seas). */
export const DUSTY: AirKind = { ...AIR.earth!, mie: 5e-5, hm: 2000, mieSlope: 0.4, ssa: um => Math.min(0.985, 0.86 + 0.25 * (um - 0.4)), g: 0.72, ground: 0.3 };
export const PLACE: V3 = unit([0.88, 0.2, 0.4]);
/** The plane of a landform laid on its round world: east and north at PLACE. */
export const EAST: V3 = unit(cross([0, 0, 1], PLACE)), NORTH: V3 = cross(PLACE, EAST);
export class SiteGround {
  g: Ground; n: number; mats: Record<string, Float64Array>; lk = new Look();
  constructor(g: Ground, n: number, mats: Record<string, Float64Array>) { this.g = g; this.n = n; this.mats = mats; }
  /** Beds, joints and run-off on faces; stones, sand, cracks and plants on open ground: the same for every landform. */
  private over(x: number, y: number, z: number, steep: number, fp: number): void {
    const k = this.lk, D = this.g.dress!, q = k.loose, L = D.floor ? D.loose(x, y, steep) * q : 0; if (q < 0.02) return;
    if (D.rock && L < 0.98) { const R = D.rock, w = z - (D.z0 ?? 0), on = q - L; faceOut(R, x, y, w, Math.max(fp, 0.02)); faceTone(R, x, y, w, fp, 1 / Math.hypot(1, steep)); k.put(D.pale ?? 'limestone', on * 0.22 * Math.max(0, F0.pale)); k.put(D.run ?? 'basalt', on * 0.62 * F0.run); k.mul *= 1 + on * (0.20 * F0.tone - 0.32 * F0.crack); }
    if (L > 0.02) { floorAt(D.floor!, x, y, D.tilt?.(x, y) ?? 0, 0, fp); const o = T0; for (const [m, s] of D.sand ?? [['sand', 0.55]] as [Material, number][]) k.put(m, L * o.sand * s); for (const [m, s] of D.stone ?? [['shale', 0.7]] as [Material, number][]) k.put(m, L * o.stone * s); k.put(D.tuft ?? 'dryGrass', L * o.tuft * 0.9); k.put(D.shrub ?? 'forest', L * o.plant * 0.88); k.mul *= 1 + L * (0.55 * o.tone * (1 - o.plant) + o.plant * 0.7 * (0.55 + o.leaf) - 0.45 * o.crack - 0.3 * (1 - o.occ)); k.rough = 0.02 + 0.05 * (1 - L); }
  }
  paint(x: number, y: number, z: number, steep: number, fp: number, alb: Float64Array): void {
    const k = this.lk, n = this.n; k.clear(); this.g.look(x, y, z, steep, fp, k); if (this.g.dress) this.over(x, y, z, steep, fp); alb.fill(0);
    for (let i = 0; i < k.mats.length; i++) { const m = this.mats[k.mats[i]!]!, s = k.share[i]!; for (let j = 0; j < n; j++) alb[j]! += (m[j]! - alb[j]!) * s; } for (let j = 0; j < n; j++) alb[j] = Math.min(0.97, Math.max(0.004, alb[j]! * k.mul));
  }
  /** Clearance of a point over the drawn ground; near walls the rock itself is asked. */
  clearance(x: number, y: number, z: number, fp: number): number {
    const g = this.g, R = g.dress?.rock; if (!R) return z - g.height(x, y, fp); if (z > g.top + 1) return z - g.top; if (g.gap) return g.gap(x, y, z, fp); const M = faceMost(R), level = g.reach ? g.reach(x, y) > 5 : false; if (fp < 1.6 && g.dress!.floor) { const a = z - g.height(x, y, 1.6); if (a > 1.7 && (level || a > 4 * M + 1.7)) return level ? a - 0.9 : a - 3.9 * M; }      // well above stones and plants: they need not be read
    const h = g.height(x, y, fp), c = z - h; if (level) return c; if (Math.abs(c) > 4 * M) return c > 0 ? c - 3.9 * M : c;
    if (R.bed * 0.75 < 2 * fp) return c; const e = Math.max(4, 2 * fp), k = this.sl; if (Math.abs(x - k.x) + Math.abs(y - k.y) > 0.25 * e || k.e !== e) { const q = g.height(x, y, e); k.x = x; k.y = y; k.e = e; k.s = Math.hypot(g.height(x + e, y, e) - q, g.height(x, y + e, e) - q) / e; } const s = k.s; return solidGap(R, c, s, x, y, z - (g.dress!.z0 ?? 0), fp);
  }
  /** The slope at large changes little over a metre: kept from one step to the next. */
  private sl = { x: 1e30, y: 0, e: 0, s: 0 };
}
/** Smooth value noise in the plane with octaves down to fp; unit-ish variance. */
export function mottle(x: number, y: number, l: number, fp: number, seed: number, oct = 6, fall = 0.7): number { let s = 0, a = 1, v = 0; for (let o = 0; o < oct; o++, l *= 0.43, a *= fall) { v += a * a; if (l > 2 * fp) s += a * noise(x / l, y / l, o * 3.7 + 0.5, seed + o); const t = 0.8 * x - 0.6 * y; y = 0.6 * x + 0.8 * y; x = t; } return s / Math.sqrt(v); }
