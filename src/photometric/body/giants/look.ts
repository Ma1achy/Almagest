/** Which of the known giants a planet is like, and what that says of its shape, its air and its light, for all that asks: its own picture (store.ts) and its rings. */
import type { Bands } from '../frame';
import type { V3 } from '../light';
import { reflectAt, tops } from '../living/giant';
import type { Planet } from '../living/record';
import { sumsOf } from '../rings/bands';
import type { Debris, DebrisName, LineDebris } from '../rings/debris';
import type { Sends } from '../rings/shade';
import { LAM } from '../rings/systems';
import type { Sphere } from '../scene';
import { readColumns, seen, tile, type Columns } from './columns';
import { KINDS, type KindName } from './kinds';
import { debrisLaid, lineLaid, MEANS, mapLaid, pieceLaid, type MapWork, type PieceWork } from './work';

/** By the warmth of its tops: methane ice, ammonia ice under more haze or less, water; and too warm for any of them. */
export function kindOf(p: Planet): KindName { return p.like ?? (p.warmth < 95 ? p.seed % 2 ? 'neptune' : 'uranus' : p.warmth < 115 ? 'saturn' : p.warmth < 200 ? 'jupiter' : p.warmth < 380 ? 'veiled' : 'hot'); }
/** How far its turning flattens it. One that is like a known one has its shape; Saturn and Jupiter give up .63 and .73 of their pull at the equator over all of it. */
export const flatOf = (p: Planet, radiusM: number) => p.like ? KINDS[p.like].flat : Math.min(.68 * (2 * Math.PI / p.day) ** 2 * radiusM / p.gravity, .3);

/** A file that comes with the engine. */
export const file = async (url: URL): Promise<ArrayBuffer> => {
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
const maps = new Map<string, MapWork>(), asked = new Map<string, Promise<MapWork>>(), mapKey = (k: KindName, radiusM: number) => `${k} ${Math.round(radiusM / 1e3)}`;
export const mapHere = (k: KindName, radiusM: number) => maps.get(mapKey(k, radiusM));
/** The last three are kept: a map with its smaller rows is some 11 MB. */
export function mapSoon(k: KindName, radiusM: number): Promise<MapWork> {
  const key = mapKey(k, radiusM); let p = asked.get(key);
  if (!p) asked.set(key, p = file(MAPS[k]()).then(f => mapLaid({ file: f, radiusKm: radiusM / 1e3, steep: STEEP })).then(m => { maps.set(key, m); if (maps.size > 3) { const old = maps.keys().next().value!; maps.delete(old); asked.delete(old); } return m; }).catch((e: unknown) => { asked.delete(key); throw e; }));
  return p;
}
/** Pieces for close views (paint.ts PIECES) and the way to the middle of each on the axes of its map; they are fetched when the eye is near one. */
export const NEAR: readonly { name: string; kind: KindName; at: V3; url: () => URL }[] = [
  { name: 'spot', kind: 'jupiter', at: [.30952, -.8712, -.38107], url: () => new URL('./maps/spot.piece', import.meta.url) }, { name: 'festoon', kind: 'jupiter', at: [.49627, -.85957, .12187], url: () => new URL('./maps/festoon.piece', import.meta.url) },
  { name: 'southpole', kind: 'jupiter', at: [0, 0, -1], url: () => new URL('./maps/southpole.piece', import.meta.url) }, { name: 'northpole', kind: 'jupiter', at: [0, 0, 1], url: () => new URL('./maps/northpole.piece', import.meta.url) }, { name: 'hexagon', kind: 'saturn', at: [0, 0, 1], url: () => new URL('./maps/hexagon.piece', import.meta.url) }];
const DEBRIS: Record<DebrisName, () => URL> = { young: () => new URL('./maps/young.debris', import.meta.url), cross: () => new URL('./maps/cross.debris', import.meta.url) }, clouds = new Map<DebrisName, Promise<Debris | LineDebris>>();
export const debrisSoon = (name: DebrisName): Promise<Debris | LineDebris> => { let p = clouds.get(name); if (!p) clouds.set(name, p = file(DEBRIS[name]()).then((f): Promise<Debris | LineDebris> => name === 'cross' ? lineLaid(f) : debrisLaid(f)).catch((e: unknown) => { clouds.delete(name); throw e; })); return p; };
export const pieceSoon = (name: string): Promise<PieceWork> => file(NEAR.find(n => n.name === name)!.url()).then(pieceLaid);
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
