import { BoundedMap } from '../../../../core/memory/cache';
import { heldFile, fetchBytes, unreadable, type FileFault } from '../../../../core/loading/held-file';
import { attempt, attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import type { Reason } from '../../../../engine/run/jobs/queue';
import { work } from '../../../../engine/run/jobs/index';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { reflectAt, tops } from '../living/giants/model';
import type { Planet } from '../../../../makers/land/planet-sites/living/record';
import { giantDriftedAt } from '../../../../makers/land/weather/giant/index';
import type { GiantRecord, WeatherWorld } from '../../../../makers/land/weather/records';
import type { Moment } from '../../../../universe/time/clock';
import { LAM, sumsOf, type Sends } from '../../../../engine/simulate/light/visible-bands';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { readColumns, seen, tile, type Columns } from './columns';
import { KINDS, type KindName } from './kinds';
import { MEANS, layMap, mapLaid, pieceLaid, type MapWork, type PieceWork } from './jobs/work';

export function kindOf(p: Planet): KindName { return p.like ?? (p.warmth < 95 ? p.seed % 2 ? 'neptune' : 'uranus' : p.warmth < 115 ? 'saturn' : p.warmth < 200 ? 'jupiter' : p.warmth < 380 ? 'veiled' : 'hot'); }
export const flatOf = (p: Planet, radiusM: number) => p.like ? KINDS[p.like].flat : Math.min(.68 * (2 * Math.PI / p.day) ** 2 * radiusM / p.gravity, .3);

const file = async (url: URL) => {
  const name = url.pathname.split('/').pop()!;
  if (url.protocol !== 'file:') return fetchBytes(name, url);
  const held = heldFile(name, () => url), ready = await held.soon();
  return ready.ok ? held.bytes() : ready;
};
const MAPS: Record<KindName, () => URL> = { jupiter: () => new URL('./maps/jupiter.map', import.meta.url), saturn: () => new URL('./maps/saturn.map', import.meta.url), neptune: () => new URL('./maps/neptune.map', import.meta.url), hot: () => new URL('./maps/hot.map', import.meta.url), veiled: () => new URL('./maps/veiled.map', import.meta.url), uranus: () => new URL('./maps/uranus.map', import.meta.url),
  puffy: () => new URL('./maps/puffy.map', import.meta.url), helium: () => new URL('./maps/helium.map', import.meta.url), spinner: () => new URL('./maps/spinner.map', import.meta.url), dwarf: () => new URL('./maps/dwarf.map', import.meta.url), losing: () => new URL('./maps/puffy.map', import.meta.url) };
let columns: Columns | null = null, coming: Promise<Result<Columns, FileFault>> | undefined;
async function readWeather() {
  const data = await file(new URL('./maps/columns.bin', import.meta.url));
  if (!data.ok) return data;
  const read = attempt(() => readColumns(data.value), unreadable('weather columns'));
  if (read.ok) columns = read.value;
  return read;
}
export const columnsSoon = () => coming ??= readWeather().then(result => {
  if (!result.ok) coming = undefined;
  return result;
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
  jobs = typeof Worker === 'undefined' ? undefined : work(), gapPx?: () => number): Promise<Result<MapWork, FileFault>> {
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
    const result = await attemptAsync(() => jobs ? mapLaid(request, reason, jobs, signal, gapPx) : pending.here ??= mapLaid(request, reason), unreadable(k));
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
export async function pieceSoon(name: string, gapPx?: () => number): Promise<Result<PieceWork, FileFault>> {
  const piece = NEAR.find(n => n.name === name);
  if (!piece) return failed(unreadable(name)('unknown piece of weather'));
  const data = await file(piece.url());
  if (!data.ok) return data;
  const made = await attemptAsync(() => pieceLaid({ name, file: data.value }, gapPx), unreadable(name));
  return made.ok ? made.value : made;
}
export function channelsOf(p: Planet, bands: Bands, kelvin: number): number[][] {
  const pale = tops(p).pale, at = (um: number) => reflectAt(pale, um);
  return sumsOf(bands, kelvin, um => at(um) / Math.max(at(um <= LAM[0] ? LAM[0] : LAM[LAM.length - 1]!), .01)).channels as number[][];
}

export interface GiantLook {   inv: number;   haze: number; sends(bands: Bands, kelvin: number): Sends;   known: string }
const even = (albedo: number): Sends => star => { const x = albedo * Math.max(star, 0); return [x, x, x]; };
const looks = new WeakMap<Sphere, { known: string; look: GiantLook }>();
export function giantLook(s: Sphere): GiantLook {
  const p = s.planet, kind = p?.giant ? kindOf(p) : null, map = kind ? mapHere(kind, s.radiusM) : undefined, known = kind && (KINDS[kind].far || columns && map) ? kind : '', had = looks.get(s);
  if (had?.known === known) return had.look;
  const look: GiantLook = !p?.giant ? { inv: 1, haze: 5e-4, known, sends: () => even(s.albedo ?? .3) } : { inv: 1 / (1 - flatOf(p, s.radiusM)), haze: kind ? KINDS[kind].airM / s.radiusM : 5e-3, known,
    sends: (bands, kelvin) => {
      if (!kind || KINDS[kind].far || !columns || !map) return even(s.albedo ?? .5);
      const K = KINDS[kind], c = columns[kind]!, W = channelsOf(p, bands, kelvin), kept = new Map<number, Float32Array>(), tiles = (a: number, i: number) => { let t = kept.get(100 * a + i); if (!t) kept.set(100 * a + i, t = tile(c, W, a, i, K.gain)); return t; };
      return (star, eye, between, z) => { const i = Math.min(Math.floor((Math.asin(z) / Math.PI + .5) * MEANS), MEANS - 1); return seen(tiles, c, map.mean[2 * i]!, map.mean[2 * i + 1]!, star, eye, between) as Vector3; };
    } };
  looks.set(s, { known, look }); return look;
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
