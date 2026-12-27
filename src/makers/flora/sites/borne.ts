/**
 * What lives on trees and logs, and the stones that lie about: put there by the old maker itself (../growth/tree.ts `tree`, ../places/place.ts `log` and `lying`), which fills a scene of its own;
 * here is read off that scene which plant went where. Each comes back as a small plant, to be drawn like those of the ground.
 */
import { mat3ToQuat } from '../../../core/camera/state';
import { atOnce } from '../../galaxy/slices';
import type { Quat } from '../../../engine/kind';
import { type Affine, Scene, type V3, at, mul } from '../kit';
import { plant } from '../herbs/plants';
import type { Place, Species } from '../growth/grow';
import { grown, growingKept, log, lying } from '../places/place';
import { hangers } from '../growth/tree';
import { stonePositions } from '../places/between';
import { pegs } from '../forest/more';
import type { Country } from './causes/land';
import type { Site } from './site';

/** `z`: its foot is on the bark, not on the ground. */
export interface Borne { plant: string; at: V3; turn: Quat; size: number; form: number }
/** The plants that sit on wood; the old maker has four forms of each, the engine three. */
const ON_WOOD = ['ivy', 'bromeliad', 'nest-fern', 'tree-orchid', 'moss', 'feather-moss', 'fern', 'beard-lichen', 'bracket'] as const, FORMS = 3;
/** Which plant a mesh of a scene is: `plant` gives the same number for the same question. */
function names(sc: Scene, thin: number, star?: number): Map<number, { plant: string; form: number }> {
  const out = new Map<number, { plant: string; form: number }>();
  for (const n of ON_WOOD) for (let s = 0; s < 4; s++) out.set(sc.obj[plant(sc, n, s, thin, { star })]![0]!.mesh!, { plant: n, form: s % FORMS });
  return out;
}
function placed(plant: string, form: number, m: Affine): Borne {
  const size = Math.hypot(m[2]!, m[6]!, m[10]!), r = [0, 1, 2, 4, 5, 6, 8, 9, 10].map(i => m[i]! / size);
  return { plant, form, at: at(m, [0, 0, 0]), turn: mat3ToQuat(r), size };
}
export const bears = (E: Place): boolean => !!(E.ivy || E.epi || E.snag);
const kept = new Map<string, Borne[]>();
/** What sits on a tree grown so, on the tree's own axes. */
export function onTree(S: Species, E: Place): Borne[] {
  if (!bears(E)) return [];
  const k = S.name + JSON.stringify(E), had = kept.get(k);
  if (had) return had;
  const out: Borne[] = [];
  hangers(E, grown(S, E), (name, variant, m) => out.push(placed(name, variant % FORMS, m)));
  if (kept.size > 200) kept.clear();
  kept.set(k, out);
  return out;
}
export function* readyOnTree(S: Species, E: Place): Generator<undefined, void> {
  if (bears(E)) yield* growingKept(S, E);
  onTree(S, E);
}
/** The same for trees that stand: on the place's axes. */
export function* onTrees(all: Iterable<{ x: number; y: number; z: number; turn: number; size: number; E: Place; stem: { S: Species } }>): Iterable<Borne> {
  for (const t of all) {
    const c = Math.cos(t.turn), s = Math.sin(t.turn), half = [Math.sin(t.turn / 2), Math.cos(t.turn / 2)] as const;
    for (const b of onTree(t.stem.S, t.E)) {
      const [x, y, z] = b.at, [qx, qy, qz, qw] = b.turn;
      yield { ...b, size: b.size * t.size, at: [t.x + t.size * (c * x - s * y), t.y + t.size * (s * x + c * y), t.z + t.size * z], turn: [half[1] * qx - half[0] * qy, half[1] * qy + half[0] * qx, half[1] * qz + half[0] * qw, half[1] * qw - half[0] * qz] };
    }
  }
}
/** What sits on a log: shelves of fungus and moss; on the site's axes. */
export function onLog(site: Site, S: Species, x: number, y: number, turn: number, r: number, L: number, id: number): Borne[] {
  const sc = new Scene(), known = names(sc, 1), out: Borne[] = [];
  log(sc, site, S, x, y, turn, r, L, id);
  sc.instances((obj, m) => { for (const p of sc.obj[obj]!) { const k = known.get(p.mesh!); if (k) out.push(placed(k.plant, k.form, mul(m, p.m))); } });
  return out;
}
/** Stones whose middle is in the box. `much`: the old records' `stones`. The maker keeps a circle about its eye free, so it is asked from two places. */
export function stones(site: Site, much: number, x0: number, y0: number, x1: number, y1: number): Borne[] {
  if (much <= 0) return [];
  const x = (x0 + x1) / 2, y = (y0 + y1) / 2, reach = Math.max(x1 - x0, y1 - y0) / 2 + 5, out = new Map<string, Borne>();
  for (const off of [-3, 3]) {
    const sc = new Scene();
    lying(sc, site, [], { eye: [x + off, y, 0], reach, stones: much, litter: 0 });
    sc.instances((obj, m) => { if (m[3]! >= x0 && m[3]! < x1 && m[7]! >= y0 && m[7]! < y1) out.set(`${m[3]},${m[7]}`, placed('stone', obj % FORMS, m)); });
  }
  return [...out.values()];
}
/** Stones by what freed them (makers/flora/places/between.ts `stones`), asked from two places, since the maker keeps a circle about its eye free. */
export const freed = (land: Country, o: { much: number; max?: number }, x0: number, y0: number, x1: number, y1: number): Borne[] => atOnce(freeing(land, o, x0, y0, x1, y1));
export function* freeing(land: Country, o: { much: number; max?: number }, x0: number, y0: number, x1: number, y1: number): Generator<undefined, Borne[]> {
  const out = new Map<string, Borne>();
  for (const off of [-2, 2]) {
    stonePositions(land, { eye: [(x0 + x1) / 2 + off, (y0 + y1) / 2, 0], dir: 0, half: Math.PI, ...o },
      (obj, m) => out.set(`${m[3]},${m[7]}`, placed('stone', obj % FORMS, m)),
      [x0, y0, x1, y1]);
    yield;
  }
  return [...out.values()];
}
/** Breathing roots whose foot is in the box. The maker lays them within 16 m before its eye, 0.8 m off and in a wedge of 66 degrees to either side: so each piece of 12 m is asked for from 8.7 m beside it. */
export function breathing(land: Country, x0: number, y0: number, x1: number, y1: number): Borne[] {
  const out: Borne[] = [], nx = Math.ceil((x1 - x0) / 12), ny = Math.ceil((y1 - y0) / 12), w = (x1 - x0) / nx, h = (y1 - y0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = x0 + i * w, b = y0 + j * h, sc = new Scene();
    pegs(sc, land, [a + 6 - 8.7, b + h / 2, 0], 0);
    sc.instances((obj, m) => { if (m[3]! >= a && m[3]! < a + w && m[7]! >= b && m[7]! < b + h) out.push(placed('peg', obj % FORMS, m)); });
  }
  return out;
}
