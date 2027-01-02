import { each } from '../../../core/math/geometry/components';
import { worldKind, type Kind, type PlaceContext, type Cell, type SettingsSpec, type SettingsOf } from '../../run/things/kind';
import type { Item, PieceGroup } from '../../../makers/shared/records/things';
import type { Quat } from '../../../core/physics/matter/types';
import { type Moment, phase, rate } from '../../../universe/time/clock';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import type { Faces } from '../../run/things/solid';
import type { Lamp } from '../../../core/physics/light/emission/lamp';
import type { Mist } from '../../../makers/shared/records/air/mist';
import { dressOf, OLD_MAT, type Dress } from '../../../makers/shared/laid/dress/pass';
import { broken } from '../../../core/result';
import { MOST_MATS, coarser, gather, pack, placeOn, spanOf } from '../../../makers/shared/laid/mesh';
import type { LaidMaker, LaidMesh, Rows, Vector3 } from '../../../makers/shared/laid/scene';
import type { Copy, Laid, Shape, Source } from '../../../makers/shared/laid/shapes';

export interface Thing extends Shape { spanM: number; grow: number; mists?: readonly Mist[]; lamps?: readonly Lamp[]; film?: { secs: number; at: readonly number[] } }

export function filmBy(secs: number, m: readonly (readonly number[])[], by: Vector3 = [0, 0, 0]): NonNullable<Thing['film']> {
  const a = m[0]!, at = m.flatMap(b => {
    const s = (a[0]! ** 2 + a[4]! ** 2 + a[8]! ** 2),
      r = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => (b[4 * i]! * a[4 * j]! + b[4 * i + 1]! * a[4 * j + 1]! + b[4 * i + 2]! * a[4 * j + 2]!) / s)),
      p = [0, 1, 2].map(k => a[4 * k + 3]! + by[k]!);
    return [...mat3ToQuat(r), ...[0, 1, 2].map(i => b[4 * i + 3]! + by[i]! - r[3 * i]! * p[0]! - r[3 * i + 1]! * p[1]! - r[3 * i + 2]! * p[2]!), 1];
  });
  return { secs, at };
}
export function moving(i: Item<Thing, Copy>, film: NonNullable<Thing['film']>): Item<Thing, Copy> {
  let far = 0;
  for (let k = 0; k < film.at.length; k += 8) {
    const q = film.at.slice(k, k + 4);
    for (const g of i.groups ?? []) { const p = turnedBy(g.at, q); far = Math.max(far, Math.hypot(...p.map((v, c) => v + film.at[k + 4 + c]! - g.at[c]!))); }
  }
  return { ...i, data: { ...i.data, spanM: i.data.spanM + far, film }, groups: i.groups?.map(g => ({ ...g, reachM: g.reachM + far })) };
}
const turnedBy = (v: Vector3, q: readonly number[]): Vector3 => {
  const [x, y, z, w] = q as [number, number, number, number], a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a];
};

const RUN = 40;
// source: OURS, a copy takes its level of detail from the sphere of its run, so a run is no wider than a few of its copies
const RUN_SIZES = 4;
// source: OURS, each step keeps about three times the detail of the one before; the first is for a thing ten pixels wide
const COARSE = [5, 14, 45, 150] as const;
export const LEVELS = COARSE.length + 1;
const cutLevel = (level: number) => Math.max(0, level - 1);
// source: OURS, a shape that is cut at four sizes has its first level from the coarsest cut, in cells three times as large; what falls into one cell is off by half of it
const FIRST_CELLS = 3, firstCellM = ({ cellsM }: Extract<Source, { cut: unknown }>) => FIRST_CELLS * cellsM[0]!;

const stretch = (m: Rows) => Math.max(Math.hypot(m[0]!, m[4]!, m[8]!), Math.hypot(m[1]!, m[5]!, m[9]!), Math.hypot(m[2]!, m[6]!, m[10]!));
function runs(all: readonly Copy[], sizeM: number): (readonly Copy[])[] {
  if (all.length <= 1) return all.length ? [all] : [];
  const wide = [3, 7, 11].map(i => { let a = Infinity, b = -Infinity; for (const c of all) { a = Math.min(a, c.m[i]!); b = Math.max(b, c.m[i]!); } return b - a; });
  if (all.length <= RUN && Math.max(...wide) <= RUN_SIZES * sizeM) return [all];
  const i = 3 + 4 * wide.indexOf(Math.max(...wide)),
    order = [...all].sort((p, q) => p.m[i]! - q.m[i]!),
    half = all.length >> 1;
  return [...runs(order.slice(0, half), sizeM), ...runs(order.slice(half), sizeM)];
}
export function item(n: number, place: {
  frame: string;
  offset: [number, number, number];
  turn: Quat }, { shape, copies }: Laid, mists?: readonly Mist[], lamps?: readonly Lamp[]): Item<Thing, Copy> {
  const r = Math.hypot(...shape.half), mostM = r * Math.max(...copies.map(c => stretch(c.m))), parts = mostM > 5 ? copies.map(c => [c]) : runs(copies, 2 * mostM), groups = parts.map((l): PieceGroup => {
    const mids = l.map(c => placeOn(c.m, ...shape.mid)), at = each(k => { const v = mids.map(q => q[k]!); return (Math.min(...v) + Math.max(...v)) / 2; });
    return { count: l.length, at, reachM: Math.max(...l.map((c, i) => 1.01 * r * stretch(c.m) + Math.hypot(mids[i]![0] - at[0], mids[i]![1] - at[1], mids[i]![2] - at[2]))) };
  });
  return {
    n,
    place,
    data: {
      ...shape,
      spanM: Math.max(
        ...groups.map(g => Math.hypot(...g.at) + g.reachM),
        ...(mists ?? []).map(q => Math.hypot(...q.at) + (q.is === 'drop' ? 2 * q.high + q.half + 6 : q.is === 'fall' ? 2 * q.high + 33 * Math.hypot(...q.wind) + 2 * q.half : Math.hypot(...q.half))),
        ...(lamps ?? []).map(q => Math.hypot(...q.p))
      ),
      grow: Math.max(...copies.map(c => stretch(c.m))),
      ...mists?.length && { mists },
      ...lamps?.length && { lamps } },
    pieces: parts.flat(),
    groups };
}
const offByM = (t: Thing, l: number) => t.grow * ('cut' in t.of ? l === 0 ? 0.5 * firstCellM(t.of) : 0.3 * t.of.cellsM[cutLevel(l)]! : l === LEVELS - 1 ? 1e-5 * Math.max(...t.half) : Math.max(...t.half) / COARSE[l]!);
const keys = new Map<string, Source>(), keyOf = (t: Thing): Source => { const k = JSON.stringify(t.of); return keys.get(k) ?? keys.set(k, t.of).get(k)!; };

// source: OURS, whoever has laid a scene cuts all of its shapes; a sea took 37 s and a gigabyte on every hand
const scenes = new WeakMap<Source, string>();
function sceneOf(id: string, q: Source): string | undefined {
  if (!('ask' in q)) return undefined;
  const known = scenes.get(q) ?? `${id} ${JSON.stringify(q.ask)}`;
  scenes.set(q, known);
  return known;
}

export function wordsOf(maker: LaidMaker, q: Source, level: number, skied = false) {
  if ('cut' in q) {
    const all = gather([maker.cut!(q.cut, cutLevel(level))], [{ mesh: 0 }], (q.cut as { mats?: readonly number[] }).mats); let o = all;
    for (let n = 400; o.index.length / 3 > (maker.most ?? Infinity); n *= 0.7) o = coarser(all, spanOf(all) / n);
    return pack(level ? o : coarser(o, firstCellM(q)), skied);
  }
  const whole = gather(maker.scene(q.ask).meshes, q.parts);
  return pack(level === LEVELS - 1 ? whole : coarser(whole, spanOf(whole) / COARSE[level]!), skied);
}

const GIVES = new Set([0, 13]);
function firm(maker: LaidMaker, q: Source): Faces {
  const p: number[] = [], f: number[] = [];
  const lay = (M: LaidMesh, m: Rows | undefined, gives: (material: number) => boolean) => {
    const to = new Map<number, number>();
    for (let i = 0; i < M.triangles; i++) if (!gives(M.m[i]!)) for (let c = 0; c < 3; c++) {
      const v = M.f[3 * i + c]!;
      let w = to.get(v);
      if (w === undefined) { to.set(v, w = p.length / 3);
      const [x, y, z] = [M.p[3 * v]!, M.p[3 * v + 1]!, M.p[3 * v + 2]!];
      p.push(...m ? placeOn(m, x, y, z) : [x, y, z]); }
      f.push(w);
    }
  };
  if ('cut' in q) lay(maker.cut!(q.cut, cutLevel(LEVELS - 2)), undefined, () => false);
  else { const { meshes, materials } = maker.scene(q.ask), gives = (m: number) => GIVES.has(materials[m]?.kind ?? 4);
  for (const { mesh, m } of q.parts) lay(meshes[mesh]!, m, gives); }
  return { p: Float32Array.from(p), f: Uint32Array.from(f) };
}

const NAMES = Array.from({ length: MOST_MATS * OLD_MAT }, (_, i) => `m${i}`);
export function laidKind<T extends SettingsSpec = Record<never, never>>(id: string, maker: LaidMaker, o: Pick<Kind, 'under'> & Partial<Pick<Kind, 'imagined' | 'fields' | 'wanted'>> & {
  skied?: boolean;
  settings?: T;
  layers: NonNullable<Kind['place']>['layers'];
  items(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Iterable<Item<Thing, Copy>>;
  soft?: true | { test(ask: unknown): boolean }['test'];
  sceneMs?: number;
  moving?: true;
  wears?: readonly Dress[];
  heat?: true }) {
  const worn = (mats: readonly number[]) => {
    for (let at = 0; o.wears && at < mats.length; at += OLD_MAT) if (!o.wears.includes(dressOf(mats[at]!))) broken(`'${id}' wears a dress it does not name. Add '${dressOf(mats[at]!)}' to its wears`);
  };
  const still = [0, 0, 0, 1, 0, 0, 0, 1];
  return Object.assign(worldKind({
    id, under: o.under, ...o.moving
      && { joints: {
        count: () => 1,
        at: (t: Thing, m: Moment, out: Float32Array) => {
          const f = t.film, n = f ? f.at.length / 8 : 0, i = f ? 8 * Math.min(n - 1, Math.floor(phase(m, rate(f.secs)) * n)) : 0;
          out.set(f ? f.at.slice(i, i + 8) : still);
        } } }, ...o.imagined && { imagined: true as const }, ...o.settings && { settings: o.settings }, ...o.fields && { fields: o.fields }, ...o.wanted && { wanted: o.wanted as never },
    place: { layers: o.layers, items: o.items },
    scene: (t: Thing) => sceneOf(id, t.of),
    reachM: (i: Item<Thing, Copy>) => i.data.spanM,
    mist: (t: Thing) => t.mists ?? [],
    lamps: (t: Thing) => t.lamps ?? [],
    levels: [
      { error: (t: Thing) => ({ lengthM: 0.5 * t.grow * Math.max(...t.half), light: 0.2 }), corners: 60, bytes: () => 0 },
      ...Array.from({ length: LEVELS }, (_, l) => ({ error: (t: Thing) => ({ lengthM: offByM(t, l), light: 0.01 }), needs: { job: `cut${l}` }, bytes: () => 1e5 * 4 ** l })),
    ],
    row: { fixed: { mid: 'vec3f', half: 'vec3f', ...Object.fromEntries(NAMES.map(n => [n, 'f32' as const])) } },
    fixed: (t: Thing) => (worn(t.mats), { mid: t.mid, half: t.half, ...Object.fromEntries(NAMES.map((n, i) => [n, t.mats[i] ?? 0])) }) as never,
    piece: { row: { fixed: { a: 'vec4f', b: 'vec4f', c: 'vec4f', tint: 'vec3f' } }, values: (c: Copy) => ({ a: c.m.slice(0, 4), b: c.m.slice(4, 8), c: c.m.slice(8, 12), tint: c.tint }) },
    ...o.soft !== true
      && { solid: {
        estimateMs: o.sceneMs ?? 8000,
        keep: maker.version,
        of: (t: Thing) => 'ask' in t.of && typeof o.soft === 'function' && o.soft(t.of.ask) ? null : keyOf(t),
        at: (c: Copy) => ({ rows: c.m }),
        scene: (q: Source) => sceneOf(id, q),
        faces: (q: Source) => firm(maker, q) } },
    jobs: Object.fromEntries(Array.from(
      { length: LEVELS },
      (_, l) => [`cut${l}`, { estimateMs: o.sceneMs ?? 8000, keep: `${maker.version}|laid-${o.skied ? 6 : 5}`, of: keyOf, alone: (q: Source) => sceneOf(id, q), run: (q: Source) => wordsOf(maker, q, l, o.skied) }]
    )),
  }), { laid: { skied: !!o.skied, moving: !!o.moving, heat: !!o.heat, ...o.wears && { wears: o.wears } } });
}
