import { BoundedMap } from '../../../../core/memory/cache';
import { heldFile, fetchBytes, unreadable, type FileFault } from '../../../../core/loading/held-file';
import { attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import type { Reason } from '../../../../engine/run/jobs/queue';
import { work } from '../../../../engine/run/jobs/index';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { reflectAt, tops } from '../living/giants/model';
import { equatorM, equatorOverPole } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import type { Planet } from '../../../../makers/land/planet-sites/living/record';
import { giantDriftedAt } from '../../../../makers/land/weather/giant/index';
import type { GiantRecord, WeatherWorld } from '../../../../makers/land/weather/records';
import type { Moment } from '../../../../universe/time/clock';
import { LAM, sumsOf } from '../../../../engine/simulate/light/visible-bands';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import type { Columns } from '../../../../engine/simulate/light/columns';
import { columnsFrom } from '../../../../engine/simulate/light/column-file';
import type { BallLight } from '../../../../engine/simulate/light/ball-reflection';
import type { BallLook } from '../../../../engine/render/volume/rings/gives';
import { KINDS, type KindName } from './kinds';
import { layMap, mapLaid, pieceLaid, type MapWork, type PieceWork } from './jobs/work';

export function kindOf(p: Planet): KindName { return p.like ?? (p.warmth < 95 ? p.seed % 2 ? 'neptune' : 'uranus' : p.warmth < 115 ? 'saturn' : p.warmth < 200 ? 'jupiter' : p.warmth < 380 ? 'veiled' : 'hot'); }

const file = async (url: URL) => {
  const name = url.pathname.split('/').pop()!;
  if (url.protocol !== 'file:') return fetchBytes(name, url);
  const held = heldFile(name, () => url), ready = await held.soon();
  return ready.ok ? held.bytes() : ready;
};
const MAPS: Record<KindName, () => URL> = { jupiter: () => new URL('./maps/jupiter.map', import.meta.url), saturn: () => new URL('./maps/saturn.map', import.meta.url), neptune: () => new URL('./maps/neptune.map', import.meta.url), hot: () => new URL('./maps/hot.map', import.meta.url), veiled: () => new URL('./maps/veiled.map', import.meta.url), uranus: () => new URL('./maps/uranus.map', import.meta.url),
  puffy: () => new URL('./maps/puffy.map', import.meta.url), helium: () => new URL('./maps/helium.map', import.meta.url), spinner: () => new URL('./maps/spinner.map', import.meta.url), dwarf: () => new URL('./maps/dwarf.map', import.meta.url), losing: () => new URL('./maps/puffy.map', import.meta.url) };
const columnFile = () => new URL('./maps/columns.bin', import.meta.url);
let columns: Columns | undefined;
export const columnsSoon = () => columnsFrom(columnFile()).then(answer => {
  if (answer.ok) columns = answer.value;
  return answer;
});
export const columnsHere = () => columns;
export const STEEP = .35;
const maps = new BoundedMap<string, MapWork>(3);
const asked = new Map<string, { file: ReturnType<typeof file>; here?: Promise<Result<MapWork, FileFault>>; users: number }>();
const mapKey = (k: KindName, radiusM: number) => `${k} ${radiusM}`;
export async function mapOwn(k: KindName, radiusM: number): Promise<Result<MapWork, FileFault>> {
  const known = maps.get(mapKey(k, radiusM));
  if (known) return succeeded(known);
  const data = await file(MAPS[k]());
  if (!data.ok) return data;
  return layMap({ file: data.value, radiusKm: radiusM / 1e3, steep: STEEP });
}
export const mapHere = (k: KindName, radiusM: number) => maps.get(mapKey(k, radiusM));
export async function mapSoon(k: KindName, radiusM: number, reason: Reason = 'screen', signal?: AbortSignal,
  jobs = typeof Worker === 'undefined' ? undefined : work()): Promise<Result<MapWork, FileFault>> {
  const key = mapKey(k, radiusM), known = maps.get(key);
  if (known) return succeeded(known);
  let pending = asked.get(key);
  if (!pending) asked.set(key, pending = { file: file(MAPS[k]()), users: 0 });
  pending.users++;
  try {
    const data = await pending.file;
    if (!data.ok) return data;
    if (signal?.aborted) return failed(unreadable(k)(signal.reason));
    const request = { name: k, file: data.value, radiusKm: radiusM / 1e3, steep: STEEP };
    const result = await attemptAsync(() => jobs ? mapLaid(request, reason, jobs, signal) : pending.here ??= mapLaid(request, reason), unreadable(k));
    if (!result.ok) return result;
    const made = result.value;
    if (!made.ok) return made;
    maps.set(key, made.value);
    return made;
  } finally {
    if (!--pending.users) asked.delete(key);
  }
}
export const NEAR: readonly { name: string; kind: KindName; at: Vector3; url: () => URL }[] = [
  { name: 'spot', kind: 'jupiter', at: [.30952, -.8712, -.38107], url: () => new URL('./maps/storms/spot.piece', import.meta.url) }, { name: 'festoon', kind: 'jupiter', at: [.49627, -.85957, .12187], url: () => new URL('./maps/storms/festoon.piece', import.meta.url) },
  { name: 'southpole', kind: 'jupiter', at: [0, 0, -1], url: () => new URL('./maps/storms/southpole.piece', import.meta.url) }, { name: 'northpole', kind: 'jupiter', at: [0, 0, 1], url: () => new URL('./maps/storms/northpole.piece', import.meta.url) }, { name: 'hexagon', kind: 'saturn', at: [0, 0, 1], url: () => new URL('./maps/storms/hexagon.piece', import.meta.url) }];
export async function pieceSoon(name: string): Promise<Result<PieceWork, FileFault>> {
  const piece = NEAR.find(n => n.name === name);
  if (!piece) return failed(unreadable(name)('unknown piece of weather'));
  const data = await file(piece.url());
  if (!data.ok) return data;
  const made = await attemptAsync(() => pieceLaid({ name, file: data.value }), unreadable(name));
  return made.ok ? made.value : made;
}
export function channelsOf(p: Planet, bands: Bands, kelvin: number): number[][] {
  const pale = tops(p).pale, at = (um: number) => reflectAt(pale, um);
  return sumsOf(bands, kelvin, um => at(um) / Math.max(at(um <= LAM[0] ? LAM[0] : LAM[LAM.length - 1]!), .01)).channels as number[][];
}

const looks = new WeakMap<Sphere, BallLook>();
export function giantLook(s: Sphere): BallLook {
  const p = s.planet, wideM = equatorM(s), kind = p?.giant ? kindOf(p) : null, map = kind ? mapHere(kind, wideM) : undefined, known = kind && (KINDS[kind].far || map) ? kind : '', had = looks.get(s);
  if (had?.known === known) return had;
  const look: BallLook = !p?.giant ? { inv: 1, haze: 5e-4, known, light: () => ({ kind: 'diffuse', albedo: s.albedo ?? .3 }) } : {
    inv: equatorOverPole(s), haze: kind ? KINDS[kind].airM / wideM : 5e-3, known,
    light: (bands, kelvin): BallLight | undefined => {
      if (!kind || KINDS[kind].far) return { kind: 'diffuse', albedo: s.albedo ?? .5 };
      if (!map) return;
      return { kind: 'columns', url: columnFile().href, column: kind, channels: channelsOf(p, bands, kelvin), mean: map.mean, gain: KINDS[kind].gain };
    },
  };
  looks.set(s, look);
  return look;
}

export const heatOf = (p: Planet): [number, number] => [.5 * p.warmth, Math.max(1.6 * p.warmth + 400 * Number(p.warmth > 380), p.warmth + 60)];
export const CLOSE_KM = 110;
export function piecesAt(record: GiantRecord, world: WeatherWorld, moment: Moment): typeof NEAR {
  return NEAR.map(n => ({ ...n, at: giantDriftedAt(record, world, n.at, moment) }));
}
export function piecesNear(kind: KindName, eye: Vector3, pixel: number, radiusKm: number, now: ReadonlySet<string>, pieces: typeof NEAR = NEAR): { readonly name: string; readonly farRadii: number }[] {
  return pieces.flatMap(({ name, kind: of, at }) => {
    if (of !== kind) return [];
    const to = eye.map((x, i) => x - at[i]!), farRadii = Math.hypot(...to), over = to.reduce((a, x, i) => a + x * at[i]!, 0) / farRadii;
    return over > .05 && farRadii * pixel * radiusKm < CLOSE_KM * (now.has(name) ? 2 : 1) ? [{ name, farRadii }] : [];
  }).sort((a, b) => a.farRadii - b.farRadii);
}
