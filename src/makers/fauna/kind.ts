/** What every kind of animal is whose body comes from a record: a design (plans), an animal of the first makers (beasts) or one of a cast (cast). It knows none of them by name. Jobs make the body; the clock alone moves it. */
import { oldWgsl } from '../craft/laid/dress';
import { mat3ToQuat } from '../../core/camera';
import { stream } from '../../core/stream';
import { kind, type Item, type Kind, type Made, type Quat, wgslName } from '../../engine/kind';
import type { RowSpec } from '../../engine/rows';
import { materialRow, type MaterialRow } from '../../core/matter-types';
import { limbs } from './plans/anatomy';
import { stand } from './beasts/bones';
import { tones } from './beasts/paint';
import { design, type Design } from './plans/bodies';
import type { V3 } from './plans/kit';
import { strike } from './plans/stance';
import { BEAST_CELL, COLOURS, beastOf, filmOf, hairWords, planOf, plateWords, skinWords, standing, type Being, type Fine } from './plans/words';
import { FPS } from './plans/records/clips';
import { filmRoom, filmSecs } from './aloft/aloft';
import { sizeOfAloft } from './aloft/sizes';
import { sizeOf, sizeOfBred, wayOf } from './cast/cast';
import beingWgsl from './plans/being.wgsl?raw';
import { phase, rate } from '../../universe/clock';
import wgsl from './animal.wgsl?raw';
import { COUNTS, FILMS, MADE_BY } from './counts';

/** `form`: what the jobs make. The rest follows from it but for `size`, `own` (0 to 1) and `ahead`: how far it is in its movement when the clock stands at nought. */
export interface Animal { form: Form; size: number; own: number; ahead: number; seenM: number; reachM: number; middleM: V3; halfM: V3; longM: number; filmS: number; mean: V3; /** Whole way through its film beside what its bones do, in its own measure: of one that shares its body with others. */ go: V3; /** Of its outside, K, where its maker told that; else as warm as the place. */ kelvin?: number }
export interface Form { being: Being; longM: number; pieces: Pieces }
/** Into how many runs its triangles, hairs and scales are cut, so that no one draw is too long. */
export type Pieces = readonly [skin: number, hair: number, scales: number];
export interface Part { number: number }

const BIG = 4e5;
interface Room { lo: V3; hi: V3 }
/** The room its axes and sheets take in a stance; walked on, for a movement. */
export function roomOf(b: Being): Room {
  if (b.cast) {
    // On film a leg or a neck swings out of the room of the first moment, and one that goes takes its way with it.
    const { lo, hi } = sizeOf(b.cast), s = b.cast.film ?? 0; if (!s) return { lo: [...lo], hi: [...hi] };
    const long = Math.max(...hi.map((v, k) => v - lo[k]!)), way = wayOf(b.cast, s); return { lo: lo.map((v, k) => v - 0.2 * long + Math.min(0, way[k]!)) as V3, hi: hi.map((v, k) => v + 0.2 * long + Math.max(0, way[k]!)) as V3 };
  }
  if (b.bred) { const { lo, hi } = sizeOfBred(b.bred); return { lo: [...lo], hi: [...hi] }; }
  if (b.cousin) { const { h, up } = b.cousin; return { lo: [-1.6 * h, -1.6 * h, -0.2 * h], hi: [1.6 * h, 1.6 * h, 1.1 * up + 0.1 * h] }; }
  // A herring; its school's drifting specks; whale and turtle of length 1.
  if (b.sea) return b.sea.is === 'sea' ? { lo: [-1, -0.7, -0.5], hi: [1, 0.7, 0.5] } : b.pose === 'specks' ? { lo: [-2.7, 0.1, -1.9], hi: [2.7, 5.4, 1.9] } : { lo: [-0.2, -0.09, -0.06], hi: [0.2, 0.09, 0.06] };
  if (b.swims) { const w = b.swims.kind === 'ray' ? 0.62 : 0.5; return b.swims.kind === 'jelly' ? { lo: [-0.7, -0.7, -1.6], hi: [0.7, 0.7, 0.8] } : { lo: [-1.1, -w, -0.6], hi: [1.1, w, 0.7] }; }
  if (b.aloft) { const { lo, hi } = sizeOfAloft(b.aloft); return b.aloft.film ? filmRoom(b.aloft, lo, hi) : { lo: [...lo], hi: [...hi] }; }
  if (b.beast) {
    const g = beastOf(b.beast), sk = stand(g.f, g.ask), all = [...sk.spine, ...sk.chains.flatMap(c => c.p)], r = 0.3 * g.size;
    return { lo: [0, 1, 2].map(k => Math.min(...all.map(p => p[k]! * g.size)) - r) as V3, hi: [0, 1, 2].map(k => Math.max(...all.map(p => p[k]! * g.size)) + r) as V3 };
  }
  const P = planOf(b), d = design(b.design), rest = limbs(P), lo: V3 = [9e9, 9e9, 9e9], hi: V3 = [-9e9, -9e9, -9e9], hair = Math.max(0, ...Object.values(d.coat ?? {}).map(c => c.fur?.L ?? 0)), sheet = Math.max(0, ...(P.sheets ?? []).map(s => Math.max(0, ...s.h ?? []) * 1.1 + 0.3 * Math.abs(s.sag ?? 0)));
  const take = (L: ReturnType<typeof limbs>, at?: readonly number[]) => { for (const l of L) if (!l.a.carve && !l.a.hidden) for (const s of l.st) { const r = Math.max(s.w, s.d) * 1.5 + hair + sheet, p = at ? [0, 1, 2].map(k => at[4 * k]! * s.p[0] + at[4 * k + 1]! * s.p[1] + at[4 * k + 2]! * s.p[2] + at[4 * k + 3]!) : s.p; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]! - r); hi[k] = Math.max(hi[k]!, p[k]! + r); } } };
  if (b.pose !== 'clip') take(standing(b, P));
  else { const film = filmOf(b.design)!; for (let i = 0; i < film.secs * FPS; i++) { const q = film.pose(i / FPS) as { s: Parameters<typeof strike>[2]; at?: number[] }; if (i % 3 === 0) take(strike(P, rest, q.s), q.at); } }
  return { lo, hi };
}
const known = new Map<string, Omit<Animal, 'size' | 'own' | 'ahead' | 'seenM' | 'go'>>();
/** The same object for the same body: a job is then asked for once. */
function formed(b: Being): Omit<Animal, 'size' | 'own' | 'ahead' | 'seenM' | 'go'> {
  const key = JSON.stringify(b), had = known.get(key); if (had) return had;
  const film = b.pose === 'clip' ? FILMS[b.design] : undefined, { lo, hi } = film ? { lo: film[0] as V3, hi: film[1] as V3 } : roomOf(b), d: Pick<Design, 'coat' | 'poses'> = b.beast || b.cast || b.bred || b.aloft || b.swims || b.sea || b.cousin ? { poses: {} } : design(b.design), n = b.cast ? [sizeOf(b.cast).triangles, sizeOf(b.cast).hairs ?? 0, 0] : b.bred ? [sizeOfBred(b.bred).triangles, 0, 0] : b.aloft ? [sizeOfAloft(b.aloft).triangles, 0, 0] : b.swims ? [40000, 0, 0] : COUNTS[b.design] ?? (b.cousin ? [2.5e5, 4.2e5, 0] : b.beast ? [2.5e5, beastOf(b.beast).f.hide.fur ? 4.2e5 : 0, 0] : [4e5, 0, 0]), cut = (corners: number) => corners ? Math.ceil(corners / BIG) : 0, still = b.pose === 'clip' && !b.cast ? roomOf({ ...b, pose: Object.keys(d.poses)[0]! }) : { lo, hi }, longM = Math.max(...still.hi.map((v, k) => v - still.lo[k]!));
  const coat = d.coat?.body ?? d.coat?.stem ?? Object.values(d.coat ?? {})[0], mean = (coat ? coat.back.map((v, i) => 0.7 * v + 0.3 * (coat.belly?.[i] ?? v)) : b.cast ? sizeOf(b.cast).mean : b.bred ? sizeOfBred(b.bred).mean : b.aloft ? sizeOfAloft(b.aloft).mean : b.cousin ? [0.12, 0.09, 0.06] : b.swims ? [0.3, 0.35, 0.4] : b.beast ? tones(beastOf(b.beast).f).base : [0.18, 0.18, 0.18]) as V3;
  const made = { form: { being: b, longM, pieces: [cut(3 * n[0]), cut(18 * n[1]), cut(180 * n[2])] as Pieces }, middleM: lo.map((v, k) => (v + hi[k]!) / 2) as V3, halfM: lo.map((v, k) => (hi[k]! - v) / 2) as V3, reachM: Math.hypot(...lo.map((v, k) => Math.max(-v, hi[k]!))), longM, filmS: b.cast ? b.cast.film ?? 0 : b.bred ? b.bred.film ?? 0 : b.aloft ? filmSecs(b.aloft) : film ? film[2] : b.pose === 'clip' ? filmOf(b.design)!.secs : 0, mean };
  known.set(key, made); return made;
}
/** One of them at a place. `size`: over the design's own. */
export function animalAt(n: number, place: Item<Animal>['place'], being: Being, o: { size?: number; ahead?: number; seenM?: number; go?: V3; kelvin?: number } = {}): Item<Animal, Part> {
  const f = formed(being), size = o.size ?? 1, go = o.go ?? [0, 0, 0], way = Math.hypot(...go), ball = { at: f.middleM.map((v, k) => v + go[k]! / 2) as V3, reachM: Math.hypot(...f.halfM) + way / 2 }, runs = f.form.pieces;
  return { n, place, data: { ...f, reachM: f.reachM + way, go, size, own: stream(n, 'alien.own') / 2 ** 32, ahead: o.ahead ?? 0, seenM: o.seenM ?? 400 * f.longM, ...o.kelvin && { kelvin: o.kelvin } }, pieces: runs.flatMap(k => Array.from({ length: k }, (_, number) => ({ number }))), groups: runs.flatMap((count, mesh) => count ? [{ ...ball, count, mesh }] : []), size };
}

/** Size and turn of the old makers' matrix. */
export function sizeTurn(m: ArrayLike<number>): { size: number; turn: Quat } { const size = Math.hypot(m[0]!, m[4]!, m[8]!); return { size, turn: mat3ToQuat([0, 1, 2, 4, 5, 6, 8, 9, 10].map(i => m[i]! / size)) as Quat }; }
/** First by `b`, then by `a`. */
export const after = (a: Quat, b: Quat): Quat => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
/** A maker's colour as a material: shares of its three, and of none. */
const painted = (c: V3): MaterialRow => { const all = Math.max(1, c[0] + c[1] + c[2]), s = c.map(v => v / all); return materialRow({ sub: COLOURS as [number, number, number, number], share: [s[0]!, s[1]!, s[2]!, Math.max(0, 1 - s[0]! - s[1]! - s[2]!)], rough: 0.5 }); };
/** By level: cells, as a share of its length or of the design's own, and share of the hairs. */
const own = (f: Form): number => f.being.cast ? sizeOf(f.being.cast).px : f.being.bred || f.being.aloft || f.being.swims || f.being.sea || f.being.cousin ? f.longM / 250 : f.being.beast ? BEAST_CELL * beastOf(f.being.beast).size : planOf(f.being).cell;
const FINE: readonly ((f: Form) => Fine)[] = [f => ({ cell: f.longM / 60 / own(f), hairs: 0.05, plain: true }), f => ({ cell: Math.max(1, f.longM / 170 / own(f)), hairs: 0.12, plain: true }), () => ({ cell: 1, hairs: 0.22 }), () => ({ cell: 1, hairs: 0.4 })];
const OFF: readonly ((a: Animal) => number)[] = [a => 0.5 * a.longM, a => a.longM / 60, a => Math.max(1.2 * own(a.form), a.longM / 170), a => own(a.form), a => 0.3 * own(a.form)];
const MS = [4000, 12000, 60000, 60000], MAKE = { skin: skinWords, hair: hairWords, scales: plateWords };
const job = (make: keyof typeof MAKE, l: number) => ({ estimateMs: MS[l]!, keep: MADE_BY, of: (a: Animal) => a.form, run: (f: Form): Made => MAKE[make](f.being, { ...FINE[l]!(f), level: l }, f.pieces[make === 'skin' ? 0 : make === 'hair' ? 1 : 2] || 1) });

export type Placing = Pick<Kind<RowSpec, Animal, Part>, 'place' | 'wanted'>;
/** A kind for animals whose bodies are made by jobs. `placing`: who puts them where. */
export const animalKind = (id: string, o: { imagined?: true } & Placing) => kind({
  id,
  under: ['body'],
  ...o,
  reachM: ({ data: a }) => a.size * a.reachM,
  point: a => ({ halfM: a.halfM.map(v => v * a.size) as V3, at: a.middleM.map(v => v * a.size) as V3, material: painted(a.mean), filled: 0.4 }),
  levels: OFF.map((off, l) => ({
    error: (a: Animal) => ({ lengthM: a.size * off(a), light: 0.02 }), bytes: () => [0, 1e6, 6e6, 3e7, 5e7][l]!, whole: true as const,
    ...l ? { needs: { job: `skin${l === 4 ? 3 : l}` } } : { corners: 60 }, more: [l ? { needs: { job: `hair${l}` } } : { corners: 0 }, l ? { needs: { job: `scales${l === 4 ? 3 : l}` } } : { corners: 0 }],
  })),
  row: { fixed: { middle: 'vec3f', size: 'f32', half: 'vec3f', reach: 'f32', mean: 'vec3f', own: 'f32', seen: 'f32', go: 'vec3f', kelvin: 'f32' }, time: { now: 'f32' } },
  fixed: (a: Animal) => ({ middle: a.middleM, size: a.size, half: a.halfM, reach: a.reachM, mean: a.mean, own: a.own, seen: a.seenM, go: a.go, kelvin: a.kelvin ?? 0 }),
  time: (a, t) => ({ now: a.filmS ? (phase(t, rate(a.filmS)) + a.ahead) % 1 : 0 }),
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  jobs: Object.fromEntries([['skin', 1], ['skin', 2], ['skin', 3], ['hair', 1], ['hair', 2], ['hair', 3], ['hair', 4], ['scales', 1], ['scales', 2], ['scales', 3]].map(([m, l]) => [`${m}${l}`, job(m as keyof typeof MAKE, (l as number) - 1)])),
  gpu: { wgsl: `${oldWgsl}\n${beingWgsl}\n${wgsl.replaceAll('KIND_', `${wgslName(id)}_`)}` },
});
