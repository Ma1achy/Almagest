/** Which of the known giants a planet is like, and what that says of its shape, its air and its light, for all that asks: its own picture (store.ts) and its rings. */
import type { Reason } from '../../../engine/jobs';
import { work } from '../../../engine/jobs/index';
import type { Bands } from '../../../core/light/bands';
import type { V3 } from '../../../core/light/sunlight';
import { reflectAt, tops } from '../living/giants/model';
import type { Planet } from '../living/record';
import { sumsOf } from '../../ring/bands';
import type { Sends } from '../../ring/shade';
import { LAM } from '../../ring/systems';
import type { Sphere } from '../../../engine/worlds/scene';
import { readColumns, seen, tile, type Columns } from './columns';
import { KINDS, type KindName } from './kinds';
import { MEANS, mapLaid, pieceLaid, type MapWork, type PieceWork } from './jobs/work';

/** By the warmth of its tops: methane ice, ammonia ice under more haze or less, water; and too warm for any of them. */
export function kindOf(p: Planet): KindName { return p.like ?? (p.warmth < 95 ? p.seed % 2 ? 'neptune' : 'uranus' : p.warmth < 115 ? 'saturn' : p.warmth < 200 ? 'jupiter' : p.warmth < 380 ? 'veiled' : 'hot'); }
/** How far its turning flattens it. One that is like a known one has its shape; Saturn and Jupiter give up .63 and .73 of their pull at the equator over all of it. */
export const flatOf = (p: Planet, radiusM: number) => p.like ? KINDS[p.like].flat : Math.min(.68 * (2 * Math.PI / p.day) ** 2 * radiusM / p.gravity, .3);

const file = async (url: URL): Promise<ArrayBuffer> => {
  if (url.protocol === 'file:') { const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; }
  const r = await fetch(url); if (!r.ok) throw new Error(`${url.pathname.split('/').pop()} did not come: ${r.status}`); return r.arrayBuffer();
};
const MAPS: Record<KindName, () => URL> = { jupiter: () => new URL('./maps/jupiter.map', import.meta.url), saturn: () => new URL('./maps/saturn.map', import.meta.url), neptune: () => new URL('./maps/neptune.map', import.meta.url), hot: () => new URL('./maps/hot.map', import.meta.url), veiled: () => new URL('./maps/veiled.map', import.meta.url), uranus: () => new URL('./maps/uranus.map', import.meta.url),
  puffy: () => new URL('./maps/puffy.map', import.meta.url), helium: () => new URL('./maps/helium.map', import.meta.url), spinner: () => new URL('./maps/spinner.map', import.meta.url), dwarf: () => new URL('./maps/dwarf.map', import.meta.url), losing: () => new URL('./maps/puffy.map', import.meta.url) };
let columns: Columns | null = null, coming: Promise<Columns> | undefined;
export const columnsSoon = () => coming ??= file(new URL('./maps/columns.bin', import.meta.url)).then(b => columns = readColumns(b)).catch((e: unknown) => { coming = undefined; throw e; });
export const columnsHere = () => columns;
/** Slope that the ends of a map's third and fourth number stand for. */
export const STEEP = .35;
const maps = new Map<string, MapWork>();
const asked = new Map<string, { file: Promise<ArrayBuffer>; here?: Promise<MapWork>; users: number }>();
const mapKey = (k: KindName, radiusM: number) => `${k} ${radiusM}`;
export const mapHere = (k: KindName, radiusM: number) => maps.get(mapKey(k, radiusM));
/** The last three are kept: a map with its smaller rows is some 11 MB. */
export async function mapSoon(k: KindName, radiusM: number, reason: Reason = 'screen', signal?: AbortSignal,
  jobs = typeof Worker === 'undefined' ? undefined : work()): Promise<MapWork> {
  const key = mapKey(k, radiusM), known = maps.get(key);
  if (known) return known;
  let pending = asked.get(key);
  if (!pending) asked.set(key, pending = { file: file(MAPS[k]()), users: 0 });
  pending.users++;
  try {
    const data = await pending.file;
    signal?.throwIfAborted();
    const request = { name: k, file: data, radiusKm: radiusM / 1e3, steep: STEEP };
    const made = await (jobs ? mapLaid(request, reason, jobs, signal) : pending.here ??= mapLaid(request, reason));
    maps.set(key, made);
    if (maps.size > 3) maps.delete(maps.keys().next().value!);
    return made;
  } finally {
    if (!--pending.users) asked.delete(key);
  }
}
/** Pieces for close views (paint.ts PIECES) and the way to the middle of each on the axes of its map; they are fetched when the eye is near one. */
export const NEAR: readonly { name: string; kind: KindName; at: V3; url: () => URL }[] = [
  { name: 'spot', kind: 'jupiter', at: [.30952, -.8712, -.38107], url: () => new URL('./maps/storms/spot.piece', import.meta.url) }, { name: 'festoon', kind: 'jupiter', at: [.49627, -.85957, .12187], url: () => new URL('./maps/storms/festoon.piece', import.meta.url) },
  { name: 'southpole', kind: 'jupiter', at: [0, 0, -1], url: () => new URL('./maps/storms/southpole.piece', import.meta.url) }, { name: 'northpole', kind: 'jupiter', at: [0, 0, 1], url: () => new URL('./maps/storms/northpole.piece', import.meta.url) }, { name: 'hexagon', kind: 'saturn', at: [0, 0, 1], url: () => new URL('./maps/storms/hexagon.piece', import.meta.url) }];
export const pieceSoon = (name: string): Promise<PieceWork> => file(NEAR.find(n => n.name === name)!.url()).then(file => pieceLaid({ name, file }));
/** The weights of LAM in each channel, and past LAM the spectrum of its cloud. */
export function channelsOf(p: Planet, bands: Bands, kelvin: number): number[][] {
  const pale = tops(p).pale, at = (um: number) => reflectAt(pale, um);
  return sumsOf(bands, kelvin, um => at(um) / Math.max(at(um <= LAM[0] ? LAM[0] : LAM[LAM.length - 1]!), .01)).channels as number[][];
}

export interface GiantLook { /** Equator over pole. */ inv: number; /** Scale height of its air, radii. */ haze: number; sends(bands: Bands, kelvin: number): Sends; /** Changes when more of it is known. */ known: string }
const even = (albedo: number): Sends => star => { const x = albedo * Math.max(star, 0); return [x, x, x]; };
const looks = new WeakMap<Sphere, { known: string; look: GiantLook }>();
export function giantLook(s: Sphere): GiantLook {
  const p = s.planet, kind = p?.giant ? kindOf(p) : null, map = kind ? mapHere(kind, s.radiusM) : undefined, known = kind && (KINDS[kind].far || columns && map) ? kind : '', had = looks.get(s);
  if (had?.known === known) return had.look;
  const look: GiantLook = !p?.giant ? { inv: 1, haze: 5e-4, known, sends: () => even(s.albedo ?? .3) } : { inv: 1 / (1 - flatOf(p, s.radiusM)), haze: kind ? KINDS[kind].airM / s.radiusM : 5e-3, known,
    sends: (bands, kelvin) => {
      if (!kind || KINDS[kind].far || !columns || !map) return even(s.albedo ?? .5);
      // The mean column of each latitude stands for the weather.
      const K = KINDS[kind], c = columns[kind]!, W = channelsOf(p, bands, kelvin), kept = new Map<number, Float32Array>(), tiles = (a: number, i: number) => { let t = kept.get(100 * a + i); if (!t) kept.set(100 * a + i, t = tile(c, W, a, i, K.gain)); return t; };
      return (star, eye, between, z) => { const i = Math.min(Math.floor((Math.asin(z) / Math.PI + .5) * MEANS), MEANS - 1); return seen(tiles, c, map.mean[2 * i]!, map.mean[2 * i + 1]!, star, eye, between) as V3; };
    } };
  looks.set(s, { known, look }); return look;
}

export const heatOf = (p: Planet): [number, number] => [.5 * p.warmth, Math.max(1.6 * p.warmth + 400 * Number(p.warmth > 380), p.warmth + 60)];
export const CLOSE_KM = 110;
export function pieceNear(kind: KindName, eye: V3, pixel: number, radiusKm: number, now: string | null): string | null {
  let best: string | null = null, least = Infinity;
  for (const n of NEAR) {
    if (n.kind !== kind) continue; const to = eye.map((x, i) => x - n.at[i]!), d = Math.hypot(...to), over = to.reduce((a, x, i) => a + x * n.at[i]!, 0) / d;

    if (over > .05 && d * pixel * radiusKm < CLOSE_KM * (n.name === now ? 2 : 1) && d * (n.name === now ? .8 : 1) < least) { best = n.name; least = d * (n.name === now ? .8 : 1); }
  }
  return best;
}
