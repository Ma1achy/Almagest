/**
 * The home world's ground (cloud/one-world-2, one-world/world/bake.ts): what lies on the land of planet-land at one place. Trees and open ground are terrain's `forest` and `floor`, steep ground is
 * its shared rock, and on a young world without roots the rain cuts gullies; the last metres before the sea come from shore.ts. Numbers and order are the old program's; it painted at sixteen
 * wavelengths, this at any. Places are metres east and north of the coast that every picture was taken from, equal distances outward.
 */
import { type V3, fbm, noise, sat, shown, smooth } from '../planet-surfaces/core.ts';
import { C } from '../planet-surfaces/height.ts';
import { SPECTRA, sample } from '../planet-surfaces/materials.ts';
import { type Wood, canopy, leafTint, stand, tree, treeGap } from '../terrain/forest.ts';
import { type Floor, floorAt, top } from '../terrain/floor.ts';
import { gullies } from '../planet-land/detail.ts';
import { ROCKS, face, gap, lean, locate, place as spot } from '../planet-land/walls.ts';
import { faceTone } from '../terrain/face.ts';
import { SHORE, type Shore, type Ground } from './shore.ts';

/** `home`: the world as it is. `young`: the same before oxygen (theoretical): bare basalt and black sand, one-world/world/shots/young.rec. */
export type Home = 'home' | 'home-young';
export const isHome = (k: unknown): k is Home => k === 'home' || k === 'home-young';
interface Law { bare: boolean; dark: number; stone: number; stones: number; shrubs: number; tuft: number; shore: Shore }
export const LAWS: Record<Home, Law> = {
  home: { bare: false, dark: 0, stone: 0.5, stones: 0.10, shrubs: 0.16, tuft: 0.35, shore: SHORE },
  'home-young': { bare: true, dark: 0.97, stone: 0.9, stones: 0.22, shrubs: 0, tuft: 0, shore: { ...SHORE, black: true } },
};
export const SEED = 21;
const D = Math.PI / 180, lonlat = (lo: number, la: number): V3 => [Math.cos(la * D) * Math.cos(lo * D), Math.cos(la * D) * Math.sin(lo * D), Math.sin(la * D)];
/** The site, and east and north there, on the world's old axes. */
export const SITE = lonlat(85.60, 31.87), EAST: V3 = (() => { const r = Math.max(Math.hypot(SITE[0], SITE[1]), 1e-9); return [-SITE[1] / r, SITE[0] / r, 0]; })();
export const NORTH: V3 = [SITE[1] * EAST[2] - SITE[2] * EAST[1], SITE[2] * EAST[0] - SITE[0] * EAST[2], SITE[0] * EAST[1] - SITE[1] * EAST[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Metres east and north of the site. */
export function flat(d: V3, R: number): [number, number] { const x = dot(d, EAST), y = dot(d, NORTH), s = Math.hypot(x, y), k = s < 1e-12 ? R : R * Math.atan2(s, dot(d, SITE)) / s; return [x * k, y * k]; }

const tint3 = (t: number[], l: number) => l < 0.46 ? t[2]! : l < 0.55 ? t[2]! + (t[1]! - t[2]!) * (l - 0.46) / 0.09 : l < 0.62 ? t[1]! + (t[0]! - t[1]!) * (l - 0.55) / 0.07 : t[0]!;
const WOOD: Wood = { H: 17, spire: 0.45, seed: 77 };
export class HomeGround {
  readonly law: Law; private um: readonly number[]; private p: Record<'shale' | 'stone' | 'sand' | 'dry' | 'bush' | 'forest' | 'basalt', number[]>; private floor: Floor; private tone = [1, 1, 1];
  constructor(kind: Home, um: readonly number[]) {
    const l = this.law = LAWS[kind], of = (m: keyof typeof SPECTRA, k = 1) => um.map(x => k * sample(SPECTRA[m], x)); this.um = um;
    this.p = { shale: of('shale', 0.95), stone: of('gravel'), sand: of('gravel'), dry: of('dryGrass'), bush: of('forest', 1.4), forest: of('forest'), basalt: of('basalt') };
    this.floor = { stone: l.stone, cover: l.stones, sharp: 0.5, wash: 14, shrub: 0.8, shrubs: l.shrubs, tuft: l.tuft, rough: 0.05, seed: 31 };
  }
  /** Before the ground's own colour is asked for: without roots nothing grows. */
  strip(ch: Float64Array): void { if (this.law.bare) { ch[C.b] = 0; ch[C.d] = 0; } }
  /** `p` on the sphere of radius R, `u` its direction; h0 the land's height; gx, gy its rise to the east and north; ch the land's channels; `alb` its colour, changed in place, as `out` is. */
  at(p: V3, u: V3, R: number, x: number, y: number, h0: number, gx: number, gy: number, ch: Float64Array, river: number, T: number, rough0: number, alb: Float64Array, out: Ground): void {
    const { bare, dark } = this.law, { um, p: P, tone, floor } = this, n = um.length, tan = Math.hypot(gx, gy); let h = h0, rough = rough0, wood_ = 0;
    if (dark) for (let z = 0; z < n; z++) alb[z] = alb[z]! + (P.basalt[z]! * (1 + 0.35 * noise(p[0] / 900, p[1] / 900, p[2] / 900, 71) + 0.25 * noise(p[0] / 140, p[1] / 140, p[2] / 140, 72)) - alb[z]!) * dark * (1 - smooth(0.45, 0.8, alb[n === 16 ? 12 : 0]!));
    if (h0 > 0.5 && T < 60 && !bare) {
      // Woods: how much forest colour the land gave this place says how dense they are; its paint is then swapped for real crowns.
      const T0 = ch[C.a]! - 273.15 - 0.0065 * h0, damp = sat(ch[C.damp]!), rain = ch[C.b]! * (0.72 + 0.9 * damp), want = smooth(1, 7, T0) * smooth(0.42, 0.85, rain) * smooth(1.05, 0.62, tan) * smooth(3, 14, h0) * (1 - river) * (1 - sat(ch[C.ice]!)), d = stand(want * (0.80 + 0.12 * noise(x / 900, y / 900, 0.4, 511)), x, y, tan, 5, T); wood_ = d;
      // Stands differ: age, kind, soil. Light and a little yellow go together.
      const kindOf = shown(400, T) * noise(x / 420, y / 420, 0.5, 512) + 0.7 * shown(110, T) * noise(x / 115, y / 115, 0.5, 513), age = Math.exp(0.17 * kindOf), warm = 0.05 * kindOf;
      const leaves = (K: number) => { leafTint(tone); for (let q = 0; q < n; q++) alb[q] = P.forest[q]! * tint3(tone, um[q]!) * K * (1 + warm * smooth(0.5, 0.6, um[q]!)); };
      if (T < 0.21 * WOOD.H * 2 * 0.5) { let z = 1.14 * WOOD.H; for (let s = 0; s < 34 && z > 0.05; s++) { const g = treeGap(WOOD, x, y, z, d, T); if (g < 0.12 * T + 0.05) break; z -= Math.max(g, 0.35 * T); } if (z > 0.3 && tree.kind) { h += z; leaves(age * 1.12); rough = 0.16; } else { canopy(WOOD, x, y, d, T); for (let q = 0; q < n; q++) alb[q]! *= tree.floor; } }
      else { canopy(WOOD, x, y, d, T); if (tree.kind) { h += tree.h; leaves(1.05 * age); rough = 0.2; } else for (let q = 0; q < n; q++) alb[q]! *= tree.floor; }
    }
    // Ground with no roots to hold it is cut by every rain: planet-land's gullies again, wider, deeper and on gentler slopes; and broken stone between them.
    if (bare && h0 > 1) { const dry = smooth(1, 12, h0) * (1 - river) * (1 - sat(ch[C.ice]!)), k = 2.3, cut = gullies(p, u, [0, 1, 2].map(q => k * (EAST[q]! * gx + NORTH[q]! * gy)) as V3, 460, T, 3, 641, 1.25 * dry); h += cut; const lump = dry * fbm(p, 70, 1.5, 0.75, T, 642, 0.3); h += lump; const d = Math.exp(sat(Math.abs(cut) / 14) * (cut > 0 ? 0.22 : -0.4) + 0.10 * lump); for (let z = 0; z < n; z++) alb[z]! *= d; }
    // Steep ground is the shared rock: its beds and joints, asked for in space, stand out of the slope; bare stone wears a coat of weather and lichen.
    if ((bare || h === h0) && tan > 0.45 && !(h0 < 0.5) && river < 0.5) {
      const ice = sat(ch[C.ice]!), stony = smooth(0.45, 0.85, tan) * (1 - wood_) * (1 - ice) * (1 - smooth(0.45, 0.7, alb[n === 16 ? 8 : 1]!)), coat = 0.55 * stony * (0.8 + 0.3 * noise(p[0] / 60, p[1] / 60, p[2] / 60, 521)); if (coat > 0) for (let z = 0; z < n; z++) alb[z] = alb[z]! + (P.shale[z]! * (1 + 0.3 * noise(p[0] / 17, p[1] / 17, p[2] / 17, 522)) - alb[z]!) * sat(coat);
      const lw = lean(tan); if (T < 3.3 && lw > 0) { const rk = ice > 0.5 ? ROCKS.ice! : ch[C.crystal]! > 0.5 ? ROCKS.massive! : ROCKS.bedded!, k = Math.min(1, lw / 0.9); locate(p, R + h0, R); h -= (bare ? 0.35 : 1) * gap(rk, 0, tan, T); faceTone(rk, spot.x, spot.y, spot.z, T, 1 / Math.hypot(1, tan)); const q = Math.min(1.6, Math.max(0.25, 1 + k * (0.3 * face.tone + 0.16 * face.pale) - k * (0.55 * face.crack + 0.45 * face.run))); for (let z = 0; z < n; z++) alb[z]! *= q; }
    }
    // Open ground: stones, washes, shrubs, tufts.
    if (T < 2 && h0 > 0.5 && river < 0.5 && tan < 0.75 && (bare || h === h0)) {
      floorAt(floor, x, y, gx, gy, T); h += top.h; const occ = top.occ;
      for (let z = 0; z < n; z++) { let v = alb[z]!; if (!bare) { v += (P.dry[z]! - v) * 0.35 * top.tuft; v += (P.bush[z]! * (1 + 0.5 * top.leaf) - v) * top.plant; } v += (P.sand[z]! - v) * 0.3 * top.sand * (bare ? 1 : 0.5); v += (P.stone[z]! * (1 + 0.5 * top.tone) - v) * 0.85 * top.stone; alb[z] = v * occ; }
    }
    out.h = h; out.rough = rough; out.wood = wood_;
  }
}
