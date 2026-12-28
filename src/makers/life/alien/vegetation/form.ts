import { broken } from '../../../../core/result';
import type { LaidMaterial, LaidMesh, LaidMaker, Vector3 } from '../../../built/craft/laid/scene';
import { laidMesh } from '../../../built/craft/laid/kit';
import type { Shape } from '../../../built/craft/laid/shapes';
import { matsOf } from '../../../built/craft/laid/mesh';
import { packOld } from '../../../built/craft/laid/dress/pass';
import { Mesh, Rand, Scene, TAU, mix, scale, unit } from '../living-ground/kit.ts';
import { shine } from '../island-ecology/world.ts';
import { draw } from '../../../../core/random/chain';
import { spar } from '../island-ecology/worlds.ts';
import { grow, materials } from '../genomes/plant.ts';
import { type LandKey, type Sort, landFrom } from './claim';

export interface FormKey { land: LandKey; sort: number; form: number;   mats: readonly number[] }
export const FORMS = 6;
export const HEIGHTS = [6, 28, 62] as const;
export function formFor(s: Sort, chance: number, sine: number): number { return s.g.plant?.face ? Math.floor(2 * chance) + 2 * (sine < 0.29 ? 0 : sine < 0.71 ? 1 : 2) : Math.floor(FORMS * chance); }
const FINE = [2, 2, 1, 0] as const;

function spars(s: Sort, form: number, fine: number): Grown {
  const u = (use: string) => 2 * draw(s.seed, `wild.${use}`) - 1, wide = Math.exp(0.35 * u('wide')), stout = Math.exp(0.35 * u('stout')), cloud = Math.exp(0.6 * u('cloud')), hue = 0.5 * u('hue'), old = form % 3 === 2, n = fine === 2 ? 5 : old ? 9 : 16;
  const M = new Mesh(), R = new Rand((s.seed + form * 7919) >>> 0), tint = (v: Vector3): Vector3 => [v[0] * (1 + hue), v[1], v[2] * (1 - hue)];
  for (let i = 0; i < n; i++) {
    const a = R.u() * TAU, t = (0.12 + 0.62 * R.u() ** 0.8) * wide, fallen = old && R.u() < 0.35, L = (0.30 + 0.75 * R.u() ** 1.7) * (i ? 0.75 : 1.2), d = fallen ? unit([Math.cos(a), Math.sin(a), 0.08 + 0.1 * R.u()]) : unit([Math.cos(a) * t, Math.sin(a) * t, 1]), q = 0.12 * Math.sqrt(R.u()), thick = L * mix(0.035, 0.07, R.u()) * stout;
    spar(M, fallen ? [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.03] : [q * Math.cos(a), q * Math.sin(a), 0], d, L, thick, old || R.u() < 0.2 ? 1 : 0, R);
  }
  return { mesh: laidMesh(M), materials: [{ kind: 6, refl: [0.72, 0.74, 0.74], tran: tint([1.5, 0.75, 0.55]), rough: 0.2, bump: 1, spot: Math.min(0.3, 0.05 * cloud) }, { kind: 6, refl: [0.56, 0.55, 0.52], tran: tint([3.2, 2.6, 2.6]), rough: 0.45, bump: 2.5, spot: Math.min(0.8, 0.42 * cloud) }], sparks: [], H: 1, emit: null };
}
interface Grown { mesh: LaidMesh; materials: readonly LaidMaterial[]; sparks: ReturnType<typeof grow>['sparks']; H: number; emit: Vector3 | null }
function grown(s: Sort, star: number, form: number, fine: number): Grown {
  if (!s.g.plant) return spars(s, form, fine);
  const sc = new Scene(), lamp = s.g.plant.lamp, emit = s.glow && lamp ? scale(shine(s.glow), lamp) : null, mats = materials(sc, s.g, star, emit);
  const faced = !!s.g.plant.face, own = faced ? form & 1 : form, e = HEIGHTS[form >> 1]! * Math.PI / 180, q = grow(own ? { ...s.g, seed: (s.g.seed + own * 7919) >>> 0 } : s.g, mats, fine, faced ? [Math.cos(e), 0, Math.sin(e)] : undefined);
  return { mesh: laidMesh(q.M), materials: sc.mat, sparks: q.sparks, H: q.H, emit };
}
export interface Form { shape: Shape;   lamp: { p: Vector3; r: number; i: Vector3 } | null; triangles: number }
const forms = new Map<string, Form>();
export function formOf(land: LandKey, sort: number, form: number): Form {
  const key = JSON.stringify([land, sort, form]), had = forms.get(key); if (had) return had;
  const s = landFrom(land).sorts[sort]!, g = grown(s, land.home.star, form, 0), coarse = s.g.plant ? grown(s, land.home.star, form, 2) : g;
  const meshes = coarse === g ? [g.mesh] : [g.mesh, coarse.mesh], first = matsOf(meshes), mats = [...first, ...g.materials.map((_, i) => i).filter(i => !first.includes(i))];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const M of meshes) for (let i = 0; i < 3 * M.corners; i++) { const c = i % 3, v = M.p[i]!; if (v < lo[c]!) lo[c] = v; if (v > hi[c]!) hi[c] = v; }
  const A = g.sparks.reduce((t, a) => t + a.area, 0), { name, seed, home, still } = land, wide = Math.max(...hi.map((v, c) => v - lo[c]!));
  const made: Form = {
    triangles: coarse.mesh.triangles,
    shape: {
      of: { cut: { land: { name, seed, home, ...still && { still } }, sort, form, mats } satisfies FormKey, cellsM: [0.12, 0.1, 0.035, 0.01].map(k => k * wide) },
      mid: [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2],
      half: [0.52 * (hi[0]! - lo[0]!) + 1e-3, 0.52 * (hi[1]! - lo[1]!) + 1e-3, 0.52 * (hi[2]! - lo[2]!) + 1e-3],
      mats: mats.flatMap(n => packOld(g.materials[n]!)),
    },
    lamp: g.emit && A > 0 ? {
      p: [
        g.sparks.reduce((t, a) => t + a.p[0] * a.area, 0) / A,
        g.sparks.reduce((t, a) => t + a.p[1] * a.area, 0) / A,
        g.sparks.reduce((t, a) => t + a.p[2] * a.area, 0) / A,
      ],
      r: 0.4 * g.H,
      i: [g.emit[0] * A * 0.25, g.emit[1] * A * 0.25, g.emit[2] * A * 0.25],
    } : null,
  };
  if (forms.size > 600) forms.clear(); forms.set(key, made); return made;
}
export const wildMaker: LaidMaker<never> = { version: 'wild-1', most: 200_000, scene: () => { broken('A wild land has no scene: each plant is grown by itself'); }, cut: (c, level) => { const { land, sort, form } = c as FormKey; return grown(landFrom(land).sorts[sort]!, land.home.star, form, FINE[level]!).mesh; } };
