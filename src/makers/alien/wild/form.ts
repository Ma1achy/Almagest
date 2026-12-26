/** One plant of a wild land (claim.ts), grown by the old maker's own growth (makers/alien/old/life-core/plant.ts) from its record: at four finenesses, with the lamps it bears. Same key, same plant. */
import type { LaidMaterial, LaidMesh, LaidMaker, V3 } from '../../craft/laid/scene';
import { laidMesh } from '../../craft/laid/kit';
import { type Shape } from '../../craft/laid/kind';
import { matsOf } from '../../craft/laid/mesh';
import { packOld } from '../../craft/laid/dress';
import { Mesh, Rand, Scene, TAU, mix, scale, unit } from '../old/living-ground/kit.ts';
import { shine } from '../old/alien-lands/world.ts';
import { draw } from '../../../core/chain';
import { spar } from '../old/alien-lands/worlds.ts';
import { grow, materials } from '../old/life-core/plant.ts';
import { type LandKey, type Sort, landFrom } from './claim';

/** `sort`: by its number in the land; `form`: which plant of its kind. */
export interface FormKey { land: LandKey; sort: number; form: number; /** Its materials in the order of the shape's. */ mats: readonly number[] }
/** Plants grown of each kind: every near one is one of these, turned, scaled, leant and tinted for itself. The old lands had five. */
export const FORMS = 6;
/** Leaves that hold themselves square to one light (`face`) are grown for it as it stands over the plant's own x: at these heights, degrees. Such a kind has two plants for each. */
export const HEIGHTS = [6, 28, 62] as const;
/** Which form a plant of a kind has: by its own chance, 0 to 1, and by the light's height, as the sine. */
export function formFor(s: Sort, chance: number, sine: number): number { return s.g.plant?.face ? Math.floor(2 * chance) + 2 * (sine < 0.29 ? 0 : sine < 0.71 ? 1 : 2) : Math.floor(FORMS * chance); }
/** Fineness of the old growth at each level: 2 far, 0 near. */
const FINE = [2, 2, 1, 0] as const;

/** A bunch of the glass spars of SEL, as its old picture stood them (makers/alien/old/alien-lands/worlds.ts `bunch`): one in three has stood for ages, milky, some of it fallen. The seed moves how wide, stout and clear the bunches of a world are. */
function spars(s: Sort, form: number, fine: number): Grown {
  const u = (use: string) => 2 * draw(s.seed, `wild.${use}`) - 1, wide = Math.exp(0.35 * u('wide')), stout = Math.exp(0.35 * u('stout')), cloud = Math.exp(0.6 * u('cloud')), hue = 0.5 * u('hue'), old = form % 3 === 2, n = fine === 2 ? 5 : old ? 9 : 16;
  const M = new Mesh(), R = new Rand((s.seed + form * 7919) >>> 0), tint = (v: V3): V3 => [v[0] * (1 + hue), v[1], v[2] * (1 - hue)];
  for (let i = 0; i < n; i++) {
    const a = R.u() * TAU, t = (0.12 + 0.62 * R.u() ** 0.8) * wide, fallen = old && R.u() < 0.35, L = (0.30 + 0.75 * R.u() ** 1.7) * (i ? 0.75 : 1.2), d = fallen ? unit([Math.cos(a), Math.sin(a), 0.08 + 0.1 * R.u()]) : unit([Math.cos(a) * t, Math.sin(a) * t, 1]), q = 0.12 * Math.sqrt(R.u()), thick = L * mix(0.035, 0.07, R.u()) * stout;
    spar(M, fallen ? [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.03] : [q * Math.cos(a), q * Math.sin(a), 0], d, L, thick, old || R.u() < 0.2 ? 1 : 0, R);
  }
  return { mesh: laidMesh(M), materials: [{ kind: 6, refl: [0.72, 0.74, 0.74], tran: tint([1.5, 0.75, 0.55]), rough: 0.2, bump: 1, spot: Math.min(0.3, 0.05 * cloud) }, { kind: 6, refl: [0.56, 0.55, 0.52], tran: tint([3.2, 2.6, 2.6]), rough: 0.45, bump: 2.5, spot: Math.min(0.8, 0.42 * cloud) }], sparks: [], H: 1, emit: null };
}
interface Grown { mesh: LaidMesh; materials: readonly LaidMaterial[]; sparks: ReturnType<typeof grow>['sparks']; H: number; emit: V3 | null }
function grown(s: Sort, star: number, form: number, fine: number): Grown {
  if (!s.g.plant) return spars(s, form, fine);
  const sc = new Scene(), lamp = s.g.plant.lamp, emit = s.glow && lamp ? scale(shine(s.glow), lamp) as unknown as V3 : null, mats = materials(sc, s.g, star, emit as never);
  // Another plant of the kind has its plan and other chances (makers/alien/old/wild-worlds/grow.ts `planted`).
  const faced = !!s.g.plant.face, own = faced ? form & 1 : form, e = HEIGHTS[form >> 1]! * Math.PI / 180, q = grow(own ? { ...s.g, seed: (s.g.seed + own * 7919) >>> 0 } : s.g, mats, fine, faced ? [Math.cos(e), 0, Math.sin(e)] : undefined);
  return { mesh: laidMesh(q.M), materials: sc.mat as unknown as LaidMaterial[], sparks: q.sparks, H: q.H, emit };
}
export interface Form { shape: Shape; /** One lamp for all its glowing skin, or none. */ lamp: { p: V3; r: number; i: V3 } | null; triangles: number }
const forms = new Map<string, Form>();
/** What the placing of plants knows of a form: its size, its materials, its lamp. */
export function formOf(land: LandKey, sort: number, form: number): Form {
  const key = JSON.stringify([land, sort, form]), had = forms.get(key); if (had) return had;
  const s = landFrom(land).sorts[sort]!, g = grown(s, land.home.star, form, s.g.plant ? 2 : 0), M = g.mesh, first = matsOf([M]), mats = [...first, ...g.materials.map((_, i) => i).filter(i => !first.includes(i))], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 3 * M.corners; i++) { const c = i % 3, v = M.p[i]!; if (v < lo[c]!) lo[c] = v; if (v > hi[c]!) hi[c] = v; }
  const A = g.sparks.reduce((t, a) => t + a.area, 0), { name, seed, home, still } = land, wide = Math.max(...hi.map((v, c) => v - lo[c]!));
  const made: Form = {
    triangles: M.triangles,
    // The near plant reaches a little farther than this one, and where it has many organs it has more of them.
    shape: { of: { cut: { land: { name, seed, home, ...still && { still } }, sort, form, mats } satisfies FormKey, cellsM: [0.12, 0.1, 0.035, 0.01].map(k => k * wide) }, mid: lo.map((v, c) => (v + hi[c]!) / 2) as unknown as V3, half: lo.map((v, c) => 0.6 * (hi[c]! - v) * (M.triangles > 2000 ? 1.18 : 1) + 1e-3) as unknown as V3, mats: mats.flatMap(n => packOld(g.materials[n]!)) },
    // A lamp stands for its glowing skin: brightness times area over four, as for a small round body (makers/alien/old/alien-lands/sow.ts `light`).
    lamp: g.emit && A > 0 ? { p: [0, 1, 2].map(c => g.sparks.reduce((t, a) => t + a.p[c]! * a.area, 0) / A) as unknown as V3, r: 0.4 * g.H, i: g.emit.map(e => e * A * 0.25) as unknown as V3 } : null,
  };
  if (forms.size > 600) forms.clear(); forms.set(key, made); return made;
}
export const wildMaker: LaidMaker<never> = { version: 'wild-1', most: 200_000, scene: () => { throw new Error('A wild land has no scene: each plant is grown by itself'); }, cut: (c, level) => { const { land, sort, form } = c as FormKey; return grown(landFrom(land).sorts[sort]!, land.home.star, form, FINE[level]!).mesh; } };
