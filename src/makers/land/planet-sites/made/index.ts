import { BoundedMap } from '../../../../core/memory/cache';
import { broken } from '../../../../core/result';
// source: cloud/planet-land-2 (src/makers/land/terrain)
import { CHANNELS, patchSteps } from '../../surfaces/relief/height.ts';
import type { Highland, HighlandPoint } from '../../surfaces/relief/highland';
import type { Round } from '../../surfaces/relief/height-parts.ts';
import { Colour } from '../../surfaces/colour.ts';
import { SPECTRA, sample, type Material } from '../../surfaces/materials.ts';
import { waterColour } from '../../surfaces/sea.ts';
import { PAINT_UM } from '../land/paint';
import { WORLDS, macro, prepare, type Kind } from '../../surfaces/worlds.ts';
import { CHANNELS as FIRST_CHANNELS, Patch as FirstPatch } from '../../terrain/cloud-ground/height.ts';
import { FirstColour } from '../../terrain/cloud-ground/colour.ts';
import { WORLDS as FIRST, macro as firstMacro, prepare as firstPrepare } from '../../terrain/cloud-ground/worlds.ts';
import { GEOLOGY, type GeoWorld } from '../../terrain/geology';
import type { Mixture } from '../../../../core/physics/matter/substances/tables/mixtures';
import { LAVA_SOILS } from '../../terrain/planet-lava/soils';
import { LAVA_WORLDS, type WorldKind } from '../../terrain/planet-lava/globe.ts';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Sheet } from '../land/ground/relief';
import type { Substance } from '../land/spectra';
import { type SiteWorld } from '../site-place';

export type SoilKind = Exclude<Kind, 'earth' | 'ocean'>;
// source: cloud/planet-surfaces
export type FirstKind = `first-${SoilKind}`;
export type PaintKind = 'first-earth' | 'earth' | WorldKind;
// source: cloud/planet-geology
export type MadeKind = SoilKind | FirstKind | PaintKind | GeoWorld | SiteWorld | GrownWorld;
export interface GrownWorld { grown: 'ice' | 'moon' | 'lava' | 'io' | 'magma'; radiusM: number; gravity: number; age: number; star: { T: number; flux: number; radius: number }; axis?: Vector3 }
interface Piece { highland?: Highland; focus(d: Vector3, rad: number): void; at(d: Vector3, fields: Float64Array, out: { h: number; c: Float64Array }, horizon?: boolean, ready?: HighlandPoint): void; broad?(d: Vector3, fields: Float64Array, ask?: boolean): number | null; known?: number | null }
export interface MadeWorld { kind: MadeKind; seed?: number; old: { R: number; top?: number; kind: Kind; craters?: unknown; age?: number; star?: { T: number; flux: number; radius: number }; axis?: Vector3 }; channels: number; broad: (d: Vector3, out: Float64Array, at?: number) => void; piece: (mid: Vector3, rad: number, texel: number, page?: Round) => Generator<void, Piece>;   colour?: Pick<Colour, 'ground' | 'mats'> }
const isFirst = (k: MadeKind): k is FirstKind => typeof k === 'string' && k.startsWith('first-') && k !== 'first-earth';
const isGrown = (k: MadeKind): k is GrownWorld => typeof k === 'object' && 'grown' in k;
export const sortOf = (k: MadeKind): MadeKind => isGrown(k) ? k.grown : isFirst(k) ? k.slice(6) as SoilKind : k;
const isSite = (k: MadeKind): k is SiteWorld => typeof k === 'object' && 'site' in k && !('geology' in k);
const lawName = (k: MadeKind): MadeKind => isGrown(k) ? k.grown : k;
const isGeo = (k: MadeKind): k is GeoWorld => typeof k === 'object' && 'geology' in k;
export const painted = (m: MadeKind | MadeWorld): boolean => { const k = lawName(kindOf(m)); return typeof k === 'object' || k === 'first-earth' || k === 'earth' || k in LAVA_WORLDS; };
export const geologyOf = (m: MadeKind | MadeWorld): GeoWorld | null => { const k = kindOf(m); return isGeo(k) ? k : null; };
export const inWorker = (land: { made?: MadeKind; place?: unknown }): boolean => !!land.made && (isGeo(land.made) || isSite(land.made) || land.made === 'earth') || !!land.place;
const AIRLESS: readonly (readonly [Material, Substance])[] = [['highland', 'highland'], ['mare', 'lunar plain'], ['titanium', 'titanium plain'], ['fresh', 'young highland'], ['freshMare', 'young plain']];
const LISTS: Record<SoilKind | FirstKind, readonly (readonly [Material, Substance])[]> = {
  'first-mars': [['marsRock', 'first grey-red rock'], ['marsDust', 'first dust'], ['marsSand', 'dark sand'], ['co2Ice', 'dry ice']],
  'first-moon': AIRLESS,
  'first-rock': AIRLESS,
  'first-ice': [['oldIce', 'old ice'], ['stain', 'first ice stain'], ['blueIce', 'blue ice']],
  'first-lava': [['lavaRock', 'lava rock'], ['ash', 'sulphur ash']],
  mars: [['marsRock', 'grey-red rock'], ['marsDust', 'dust'], ['marsSand', 'dark sand'], ['shale', 'shale'], ['redRock', 'sandstone'], ['co2Ice', 'dry ice']],
  moon: AIRLESS,
  rock: AIRLESS,
  ice: [['oldIce', 'old ice'], ['stain', 'ice stain'], ['blueIce', 'blue ice']],
  lava: [['lavaRock', 'lava rock'], ['redRock', 'sandstone'], ['gravel', 'gravel'], ['ash', 'sulphur ash']],
};
export const BRIGHT = 1.6;
const kindOf = (m: MadeKind | MadeWorld): MadeKind => typeof m === 'string' || 'geology' in m || 'site' in m || 'grown' in m ? m : m.kind;
export const madeList = (m: MadeKind | MadeWorld): readonly Substance[] => [...LISTS[lawName(kindOf(m)) as SoilKind | FirstKind].map(x => x[1]), 'shade'];
export const brightOf = (land: { made?: MadeKind }) => land.made && !painted(land.made) ? BRIGHT : 1;
// source: makers/land/planet-surfaces/render.ts (ground light law)
export function lawOf(land: { made?: MadeKind; place?: { maker: string } }): { surge: number; width: number; hot: number } {
  const k = land.made && sortOf(land.made);
  if (!k) return { surge: 0, width: 0, hot: 0 };
  if (k === 'first-earth' || k === 'earth') return { surge: 0, width: -1, hot: 0 };
  if (typeof k === 'string' && k in LAVA_WORLDS) return { surge: 0, width: -1, hot: -2 - LAVA_WORLDS[k as WorldKind].dims };
  if (isSite(k)) return k.soil ? { surge: 0.8, width: 0.06, hot: 0 } : { surge: k.wet ? 1 : 0, width: -1, hot: k.hot ? -1 : 0 };
  if (isGeo(k)) return { surge: k.geology === 'terra' ? 0.16 : 0.30, width: -2, hot: k.geology === 'ember' || k.geology === 'forge' ? -1 : 0 };
  if (k === 'lava') { const s = isGrown(land.made!) ? land.made.star : WORLDS.lava.star; return { surge: 0, width: -1, hot: 0.985 * s.T * Math.sqrt(s.radius) }; }
  return { ...k === 'mars' ? { surge: 0.9, width: 0.07 } : k === 'ice' ? { surge: 0.5, width: 0.02 } : { surge: 1.6, width: 0.06 }, hot: 0 };
}
const worlds = new BoundedMap<string, MadeWorld>(2);
const isLava = (k: MadeKind): k is WorldKind => typeof k === 'string' && k in LAVA_WORLDS;
export function molten(made: MadeKind): boolean {
  const kind = sortOf(made);
  return isLava(kind) ? LAVA_WORLDS[kind].molten : lawOf({ made }).hot > 0;
}
const grownOf = (k: GrownWorld) => { const law = k.grown === 'io' || k.grown === 'magma' ? WORLDS.moon : WORLDS[k.grown]; return { ...law, R: k.radiusM, g: k.gravity, age: k.age, star: k.star, ...law.craters ? { craters: { ...law.craters, g: k.gravity } } : {}, ...k.axis ? { axis: k.axis } : {} }; };
export const lavaSoils = (m: MadeKind | MadeWorld): readonly Mixture[] | undefined => { const k = kindOf(m), sort = isGrown(k) ? k.grown : k; return typeof sort === 'string' && sort in LAVA_SOILS ? LAVA_SOILS[sort as WorldKind] : undefined; };
export const oldWorld = (kind: MadeKind) => isGrown(kind) ? grownOf(kind) : kind === 'first-earth' ? FIRST.earth : isFirst(kind) ? FIRST[sortOf(kind) as SoilKind] : isSite(kind) ? { ...WORLDS.earth, R: kind.radiusM, g: kind.gravity, ...(kind.star ? { star: kind.star } : {}) } : isGeo(kind) ? { ...WORLDS.moon, R: GEOLOGY[kind.geology].radiusM, g: GEOLOGY[kind.geology].gravity } : isLava(kind) ? { ...WORLDS.moon, R: LAVA_WORLDS[kind].radiusM, star: LAVA_WORLDS[kind].star } : WORLDS[kind];
export function madeWorld(kind: MadeKind, radiusM: number, seed = oldWorld(kind).seed): MadeWorld {
  const key = `${typeof kind === 'object' ? JSON.stringify(kind) : kind} ${radiusM} ${seed}`, had = worlds.get(key);
  if (had) return had;
  if (typeof kind === 'object' && !isGrown(kind) || isLava(lawName(kind))) return { kind, seed, old: { R: radiusM, kind: 'rock' }, channels: 0, broad: () => {}, piece: () => { broken('This world has a maker of its own'); } };
  if (kind === 'first-earth') {
    const old = firstPrepare({ ...FIRST.earth, R: radiusM, seed }), w: MadeWorld = { kind, old, channels: FIRST_CHANNELS, broad: (d, o, i) => firstMacro(old, d, o, i), piece: function* (mid, rad, texel) { return new FirstPatch(old, mid, rad, texel); } };
    worlds.set(key, w);
    return w;
  }
  if (kind === 'earth') {
    // source: cloud/planet-land-2
    const old = prepare({ ...WORLDS.earth, R: radiusM, seed }), mats = Object.fromEntries((Object.keys(SPECTRA) as Material[]).map(m => [m, Float64Array.from(PAINT_UM, um => sample(SPECTRA[m], um))]));
    const w: MadeWorld = { kind, old, channels: CHANNELS, broad: (d, o, i) => macro(old, d, o, i), piece: (mid, rad, texel, page) => patchSteps(old, mid, rad, texel, page), colour: new Colour(old, 3, mats, [0.05, 0.4, 3].map(c => Float64Array.from(PAINT_UM, um => waterColour(um, c, 1e4, 0)))) }; worlds.set(key, w);
    return w;
  }
  if (isFirst(kind)) {
    const old = firstPrepare({ ...FIRST[sortOf(kind) as SoilKind], R: radiusM, seed }), rows = LISTS[kind], n = rows.length, colour = new FirstColour(old, n, Object.fromEntries(rows.map(([m], i) => [m, Float64Array.from({ length: n }, (_, k) => Number(k === i))])));
    colour.shares = true;
    const w: MadeWorld = { kind, old, channels: FIRST_CHANNELS, broad: (d, o, i) => firstMacro(old, d, o, i), piece: function* (mid, rad, texel) { return new FirstPatch(old, mid, rad, texel); }, colour }; worlds.set(key, w);
    return w;
  }
  const old = prepare({ ...(isGrown(kind) ? grownOf(kind) : WORLDS[kind as SoilKind]), R: radiusM, seed }), rows = LISTS[lawName(kind) as SoilKind], n = rows.length;
  const colour = new Colour(old, n, Object.fromEntries(rows.map(([m], i) => [m, Float64Array.from({ length: n }, (_, k) => Number(k === i))])));
  const w: MadeWorld = { kind, old, channels: CHANNELS, broad: (d, o, i) => macro(old, d, o, i), piece: (mid, rad, texel, page) => patchSteps(old, mid, rad, texel, page), colour };
  colour.shares = true;
  worlds.set(key, w);
  return w;
}

// source: makers/land/surfaces/relief/height.ts (C)
export interface MadeSheet extends Sheet { c: Float64Array; map: Float32Array }
export { madeSheet } from './sheet';
