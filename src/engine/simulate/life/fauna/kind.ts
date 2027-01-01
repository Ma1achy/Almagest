import * as det from '../../../../core/math/det';
import { skinLevel } from './skin';
import { succeeded, type Result } from '../../../../core/result';
import { checkAnimal, type AnimalFault } from '../../../../makers/life/fauna/request';
import { mat3ToQuat } from '../../../../core/physics/frames/rotation';
import { stream } from '../../../../core/stream';
import { worldKind, type Kind } from '../../../run/things/kind';
import type { Item, Made } from '../../../../makers/shared/records/things';
import type { Quat } from '../../../../core/physics/matter/types';
import type { RowSpec } from '../../../run/things/row-spec';
import { materialRow, type MaterialRow } from '../../../../core/physics/matter/types';
import { limbs } from '../../../../makers/life/fauna/plans/anatomy';
import { stand } from '../../../../makers/life/fauna/beasts/bones';
import { tones } from '../../../../makers/life/fauna/beasts/paint';
import { recordedDesign as design, type Design } from '../../../../makers/life/fauna/plans/bodies';
import type { Vector3 } from '../../../../makers/life/fauna/plans/kit';
import { strike } from '../../../../makers/life/fauna/plans/stance';
import { BEAST_CELL, COLOURS, beastOf, filmOf, hairWords, planOf, plateWords, skinWords, standing, type Being, type Fine } from '../../../../makers/life/fauna/plans/words';
import { FPS } from '../../../../makers/life/fauna/plans/records/clips';
import { filmRoom, filmSecs } from '../../../../makers/life/fauna/aloft/index';
import { sizeOfAloft } from '../../../../makers/life/fauna/aloft/sizes';
import { placedSize, sizeOf, sizeOfBred, wayOf } from '../../../../makers/life/fauna/cast/index';
import { phase, rate, type Moment } from '../../../../universe/time/clock';
import { each } from '../../../../core/math/geometry/components';
import { hairsOf, roomOfShape, shapeCellM } from '../../../../makers/life/creatures/skin/room';
import { COUNTS, FILMS, MADE_BY } from '../../../../makers/life/fauna/counts';

export interface Animal {
  form: Form;
  size: number;
  own: number;
  ahead: number;
  seenM: number;
  reachM: number;
  middleM: Vector3;
  halfM: Vector3;
  longM: number;
  filmS: number;
  mean: Vector3;
  go: Vector3;
  kelvin?: number;
  moves?: Mover }
export interface Mover { readonly joints: number; pose(at: Moment, out: Float32Array): void }
export interface Form { being: Being; longM: number; pieces: Pieces }
export type Pieces = readonly [skin: number, hair: number, scales: number];
export interface Part { number: number }

const BIG = 4e5;
interface Room { lo: Vector3; hi: Vector3 }
export function roomOf(b: Being): Room {
  if (b.cast) {
    const { lo, hi } = placedSize(sizeOf(b.cast)), s = b.cast.film ?? 0; if (!s) return { lo: [...lo], hi: [...hi] };
    const long = Math.max(...hi.map((v, k) => v - lo[k]!)),
      way = wayOf(b.cast, s);
    return { lo: lo.map((v, k) => v - 0.2 * long + Math.min(0, way[k]!)) as Vector3, hi: hi.map((v, k) => v + 0.2 * long + Math.max(0, way[k]!)) as Vector3 };
  }
  if (b.bred) { const { lo, hi } = placedSize(sizeOfBred(b.bred)); return { lo: [...lo], hi: [...hi] }; }
  if (b.grown) return roomOfShape(b.grown);
  if (b.cousin) { const { h, up } = b.cousin; return { lo: [-1.6 * h, -1.6 * h, -0.2 * h], hi: [1.6 * h, 1.6 * h, 1.1 * up + 0.1 * h] }; }
  if (b.sea) return b.sea.is === 'sea' ? { lo: [-1, -0.7, -0.5], hi: [1, 0.7, 0.5] } : b.pose === 'specks' ? {
    lo: [-2.7, 0.1, -1.9], hi: [2.7, 5.4, 1.9] } : { lo: [-0.2, -0.09, -0.06], hi: [0.2, 0.09, 0.06] };
  if (b.swims) { const w = b.swims.kind === 'ray' ? 0.62 : 0.5;
  return b.swims.kind === 'jelly' ? { lo: [-0.7, -0.7, -1.6], hi: [0.7, 0.7, 0.8] } : { lo: [-1.1, -w, -0.6], hi: [1.1, w, 0.7] }; }
  if (b.aloft) { const { lo, hi } = placedSize(sizeOfAloft(b.aloft)); return b.aloft.film ? filmRoom(b.aloft, lo, hi) : { lo: [...lo], hi: [...hi] }; }
  if (b.beast) {
    const g = beastOf(b.beast), sk = stand(g.f, g.ask), all = [...sk.spine, ...sk.chains.flatMap(c => c.p)], r = 0.3 * g.size;
    return { lo: [0, 1, 2].map(k => Math.min(...all.map(p => p[k]! * g.size)) - r) as Vector3, hi: [0, 1, 2].map(k => Math.max(...all.map(p => p[k]! * g.size)) + r) as Vector3 };
  }
  const P = planOf(b),
    d = design(b.design),
    rest = limbs(P),
    lo: Vector3 = [9e9, 9e9, 9e9],
    hi: Vector3 = [-9e9, -9e9, -9e9],
    hair = Math.max(0, ...Object.values(d.coat ?? {}).map(c => c.fur?.L ?? 0)),
    sheet = Math.max(0, ...(P.sheets ?? []).map(s => Math.max(0, ...s.h ?? []) * 1.1 + 0.3 * Math.abs(s.sag ?? 0)));
  const take = (L: ReturnType<typeof limbs>, at?: readonly number[]) => {
    for (const l of L) if (!l.a.carve && !l.a.hidden) for (const s of l.st) {
      const r = Math.max(s.w, s.d) * 1.5 + hair + sheet, p = at ? [0, 1, 2].map(k => at[4 * k]! * s.p[0] + at[4 * k + 1]! * s.p[1] + at[4 * k + 2]! * s.p[2] + at[4 * k + 3]!) : s.p;
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]! - r); hi[k] = Math.max(hi[k]!, p[k]! + r); }
    }
  };
  if (b.pose !== 'clip') take(standing(b, P));
  else {
    const film = filmOf(b.design)!;
    for (let i = 0; i < film.secs * FPS; i++) { const q = film.pose(i / FPS) as { s: Parameters<typeof strike>[2]; at?: number[] };
    if (i % 3 === 0) take(strike(P, rest, q.s), q.at); }
  }
  return { lo, hi };
}
const known = new Map<string, Omit<Animal, 'size' | 'own' | 'ahead' | 'seenM' | 'go'>>();
function formed(b: Being): Omit<Animal, 'size' | 'own' | 'ahead' | 'seenM' | 'go'> {
  const key = JSON.stringify(b), had = known.get(key); if (had) return had;
  const film = b.pose === 'clip' ? FILMS[b.design] : undefined,
    { lo, hi } = film ? { lo: film[0] as Vector3, hi: film[1] as Vector3 } : roomOf(b),
    d: Pick<Design, 'coat' | 'poses'> = b.grown || b.beast || b.cast || b.bred || b.aloft || b.swims || b.sea || b.cousin ? { poses: {} } : design(b.design),
    n = b.grown ? [1.6e5, hairsOf(b.grown), 0] : b.cast ? [placedSize(sizeOf(b.cast)).triangles, placedSize(sizeOf(b.cast)).hairs ?? 0, 0] : b.bred
      ? [placedSize(sizeOfBred(b.bred)).triangles, 0, 0] : b.aloft ? [placedSize(sizeOfAloft(b.aloft)).triangles, 0, 0]
        : b.swims ? [40000, 0, 0] : COUNTS[b.design] ?? (b.cousin ? [2.5e5, 4.2e5, 0] : b.beast ? [2.5e5, beastOf(b.beast).f.hide.fur ? 4.2e5 : 0, 0] : [4e5, 0, 0]),
    cut = (corners: number) => corners ? Math.ceil(corners / BIG) : 0,
    still = b.pose === 'clip' && !b.cast ? roomOf({ ...b, pose: Object.keys(d.poses)[0]! }) : { lo, hi },
    longM = Math.max(...still.hi.map((v, k) => v - still.lo[k]!));
  const coat = d.coat?.body ?? d.coat?.stem ?? Object.values(d.coat ?? {})[0],
    mean = (b.grown ? each(k => 0.7 * b.grown!.coat.back[k]! + 0.3 * b.grown!.coat.belly[k]!) : coat ? coat.back.map((v, i) => 0.7 * v + 0.3 * (coat.belly?.[i] ?? v)) : b.cast ? placedSize(sizeOf(b.cast)).mean
      : b.bred ? placedSize(sizeOfBred(b.bred)).mean : b.aloft ? placedSize(sizeOfAloft(b.aloft)).mean : b.cousin
        ? [0.12, 0.09, 0.06] : b.swims ? [0.3, 0.35, 0.4] : b.beast ? tones(beastOf(b.beast).f).base : [0.18, 0.18, 0.18]) as Vector3;
  const made = {
    form: { being: b, longM, pieces: [cut(3 * n[0]), cut(18 * n[1]), cut(180 * n[2])] as Pieces },
    middleM: lo.map((v, k) => (v + hi[k]!) / 2) as Vector3,
    halfM: lo.map((v, k) => (hi[k]! - v) / 2) as Vector3,
    reachM: det.hypot(...lo.map((v, k) => Math.max(-v, hi[k]!))),
    longM,
    filmS: b.cast ? b.cast.film ?? 0 : b.bred ? b.bred.film ?? 0 : b.aloft ? filmSecs(b.aloft) : film ? film[2] : b.pose === 'clip' ? filmOf(b.design)!.secs : 0,
    mean };
  known.set(key, made); return made;
}
export function animalAt(
  n: number,
  place: Item<Animal>['place'],
  being: Being,
  o: { size?: number; ahead?: number; seenM?: number; go?: Vector3; kelvin?: number; moves?: Mover } = {}
): Result<Item<Animal, Part>, AnimalFault> {
  const checked = checkAnimal(being);
  if (!checked.ok) return checked;
  const f = formed(being),
    size = o.size ?? 1,
    go = o.go ?? [0, 0, 0],
    way = det.hypot(...go),
    ball = { at: f.middleM.map((v, k) => v + go[k]! / 2) as Vector3, reachM: det.hypot(...f.halfM) + way / 2 },
    runs = f.form.pieces;
  return succeeded<Item<Animal, Part>>({
    n,
    place,
    data: { ...f, reachM: f.reachM + way, go, size, own: stream(n, 'alien.own') / det.whole(2, 32), ahead: o.ahead ?? 0, seenM: o.seenM ?? 400 * f.longM, ...o.kelvin && { kelvin: o.kelvin }, ...o.moves && { moves: o.moves } },
    pieces: runs.flatMap(k => Array.from({ length: k }, (_, number) => ({ number }))),
    groups: runs.flatMap((count, mesh) => count ? [{ ...ball, count, mesh }] : []),
    size });
}

export function sizeTurn(m: ArrayLike<number>): { size: number; turn: Quat } {
  const size = det.hypot(m[0]!, m[4]!, m[8]!);
  return { size, turn: mat3ToQuat([0, 1, 2, 4, 5, 6, 8, 9, 10].map(i => m[i]! / size)) as Quat };
}
export const after = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
const painted = (c: Vector3): MaterialRow => {
  const all = Math.max(1, c[0] + c[1] + c[2]), s = c.map(v => v / all);
  return materialRow({ sub: COLOURS as [number, number, number, number], share: [s[0]!, s[1]!, s[2]!, Math.max(0, 1 - s[0]! - s[1]! - s[2]!)], rough: 0.5 });
};
const own = (f: Form): number => f.being.grown ? shapeCellM(f.being.grown) : f.being.cast ? placedSize(sizeOf(f.being.cast)).px
  : f.being.bred || f.being.aloft || f.being.swims || f.being.sea || f.being.cousin ? f.longM / 250 : f.being.beast ? BEAST_CELL * beastOf(f.being.beast).size : planOf(f.being).cell;
const FINE: readonly ((f: Form) => Fine)[] = [
  f => ({ cell: f.longM / 60 / own(f), hairs: 0.05, plain: true }),
  f => ({ cell: Math.max(1, f.longM / 170 / own(f)), hairs: 0.12, plain: true }),
  () => ({ cell: 1, hairs: 0.22 }),
  () => ({ cell: 1, hairs: 0.4 })
];
const OFF: readonly ((a: Animal) => number)[] = [a => 0.5 * a.longM, a => a.longM / 60, a => Math.max(1.2 * own(a.form), a.longM / 170), a => own(a.form), a => 0.3 * own(a.form)];
// source: OURS, measured: one body of a cast takes 25 to 90 s to grow at any level on one core
const HUNG_MS = 900_000;
const SKINS = MADE_BY + '-taut-2';
const MS = [4000, 12000, 60000, 60000], MAKE = { skin: skinWords, hair: hairWords, scales: plateWords };
const job = (make: keyof typeof MAKE, l: number) => ({
  estimateMs: MS[l]!, hungMs: HUNG_MS,
  keep: make === 'skin' && l < 2 ? SKINS + '-reduced-1' : SKINS,
  of: (a: Animal) => a.form,
  run(f: Form): Made {
    const pieces = f.pieces[make === 'skin' ? 0 : make === 'hair' ? 1 : 2] || 1;
    const made = MAKE[make](f.being, { ...FINE[l]!(f), level: l }, pieces);
    // source: projected disc budgets of about 450 and 7200 triangles at one triangle per pixel.
    return make === 'skin' && l < 2 ? skinLevel(made, pieces, l ? 48 : 12) : made;
  },
});

export type Placing = Pick<Kind<RowSpec, Animal, Part>, 'place' | 'wanted'>;
export const animalKind = (id: string, o: { imagined?: true } & Placing) => worldKind({
  id,
  under: ['body'],
  ...o,
  reachM: ({ data: a }) => a.size * a.reachM,
  detailScale: a => a.size,
  point: a => ({ halfM: a.halfM.map(v => v * a.size) as Vector3, at: a.middleM.map(v => v * a.size) as Vector3, material: painted(a.mean), filled: 0.4 }),
  levels: OFF.map((off, l) => ({
    error: (a: Animal) => ({ lengthM: a.size * off(a), light: 0.02 }), bytes: () => [0, 1e6, 6e6, 3e7, 5e7][l]!, whole: true as const,
    ...l ? { needs: { job: `skin${l === 4 ? 3 : l}` } } : { corners: 60 }, more: [
      l ? { needs: { job: `hair${l}` } } : { corners: 0 },
      l ? { needs: { job: `scales${l === 4 ? 3 : l}` } } : { corners: 0 }
    ],
  })),
  row: { fixed: { middle: 'vec3f', size: 'f32', half: 'vec3f', reach: 'f32', mean: 'vec3f', own: 'f32', seen: 'f32', go: 'vec3f', kelvin: 'f32' }, time: { now: 'f32' } },
  fixed: (a: Animal) => ({ middle: a.middleM, size: a.size, half: a.halfM, reach: a.reachM, mean: a.mean, own: a.own, seen: a.seenM, go: a.go, kelvin: a.kelvin ?? 0 }),
  time: (a, t) => ({ now: a.filmS ? (phase(t, rate(a.filmS)) + a.ahead) % 1 : 0 }),
  joints: { count: (a: Animal) => a.moves?.joints ?? 0, at: (a: Animal, t: Moment, out: Float32Array) => a.moves?.pose(t, out) },
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  jobs: Object.fromEntries([
    ['skin', 1],
    ['skin', 2],
    ['skin', 3],
    ['hair', 1],
    ['hair', 2],
    ['hair', 3],
    ['hair', 4],
    ['scales', 1],
    ['scales', 2],
    ['scales', 3]
  ].map(([m, l]) => [`${m}${l}`, job(m as keyof typeof MAKE, (l as number) - 1)])),
});
