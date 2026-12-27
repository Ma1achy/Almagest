// source: cloud/planet-land-2 (src/makers/land)
import { CHANNELS, Patch } from '../../../../makers/land/planet-surfaces/height.ts';
import { Colour } from '../../../../makers/land/planet-surfaces/colour.ts';
import { SPECTRA, sample, type Material } from '../../../../makers/land/planet-surfaces/materials.ts';
import { waterColour } from '../../../../makers/land/planet-surfaces/sea.ts';
import { PAINT_UM } from '../page/paint';
import { FIELDS as BROAD, WORLDS, macro, prepare, type Kind } from '../../../../makers/land/planet-surfaces/worlds.ts';
import { CHANNELS as FIRST_CHANNELS, Patch as FirstPatch } from '../../../../makers/land/cloud-ground/height.ts';
import { FirstColour } from '../../../../makers/land/cloud-ground/colour.ts';
import { WORLDS as FIRST, macro as firstMacro, prepare as firstPrepare } from '../../../../makers/land/cloud-ground/worlds.ts';
import { GEOLOGY, type GeoWorld } from '../../../../makers/land/geology';
import { LAVA_WORLDS, type WorldKind } from '../../../../makers/land/planet-lava/globe.ts';
import { CELLS, direction, nodeAt, texelM } from '../../../../core/math/cube';
import type { Vector3 } from '../../../../core/light/sunlight';
import type { Sheet } from '../ground/relief';
import type { Substance } from '../page/spectra';
import { onOld, type SiteWorld } from '../../../../engine/things/site-place';

export type SoilKind = Exclude<Kind, 'earth' | 'ocean'>;
// source: cloud/planet-surfaces
export type FirstKind = `first-${SoilKind}`;
export type PaintKind = 'first-earth' | 'earth' | WorldKind;
// source: cloud/planet-geology
export type MadeKind = SoilKind | FirstKind | PaintKind | GeoWorld | SiteWorld | GrownWorld;
/** One of the old laws for a world that a seed made: its own size, pull, age of the ground (Gyr), star over it (T in K, W/m2, angular radius) and, on a locked world, the way to the star on the ground's axes. Which law follows from its causes (engine/worlds/grown.ts); where its craters, cracks, vents and mountains lie, from its seed. */
export interface GrownWorld { grown: 'ice' | 'moon' | 'lava' | 'io' | 'magma'; radiusM: number; gravity: number; age: number; star: { T: number; flux: number; radius: number }; axis?: Vector3 }
/** What a maker has for a round piece of ground: its height, m, and channels at a direction on its own axes, from the broad fields there. */
interface Piece { focus(d: Vector3, rad: number): void; at(d: Vector3, fields: Float64Array, out: { h: number; c: Float64Array }): void; broad?(d: Vector3, fields: Float64Array, ask?: boolean): number | null; known?: number | null }
export interface MadeWorld { kind: MadeKind; seed?: number; old: { R: number; kind: Kind; craters?: unknown; age?: number; star?: { T: number; flux: number; radius: number }; axis?: Vector3 }; channels: number; broad: (d: Vector3, out: Float64Array, at?: number) => void; piece: (mid: Vector3, rad: number, texel: number) => Piece;   colour?: Pick<Colour, 'ground'> }
const isFirst = (k: MadeKind): k is FirstKind => typeof k === 'string' && k.startsWith('first-') && k !== 'first-earth';
const isGrown = (k: MadeKind): k is GrownWorld => typeof k === 'object' && 'grown' in k;
export const sortOf = (k: MadeKind): MadeKind => isGrown(k) ? k.grown : isFirst(k) ? k.slice(6) as SoilKind : k;
const isSite = (k: MadeKind): k is SiteWorld => typeof k === 'object' && 'site' in k && !('geology' in k);
const lawName = (k: MadeKind): MadeKind => isGrown(k) ? k.grown : k;
const isGeo = (k: MadeKind): k is GeoWorld => typeof k === 'object' && 'geology' in k;
export const painted = (m: MadeKind | MadeWorld): boolean => { const k = lawName(kindOf(m)); return typeof k === 'object' || k === 'first-earth' || k === 'earth' || k in LAVA_WORLDS; };
export const geologyOf = (m: MadeKind | MadeWorld): GeoWorld | null => { const k = kindOf(m); return isGeo(k) ? k : null; };
export const inWorker = (land: { made?: MadeKind; place?: unknown }): boolean => !!land.made && (isGeo(land.made) || isSite(land.made) || land.made === 'earth') || !!land.place;
const LISTS: Record<SoilKind | FirstKind, readonly (readonly [Material, Substance])[]> = {
  'first-mars': [['marsRock', 'first grey-red rock'], ['marsDust', 'first dust'], ['marsSand', 'dark sand'], ['co2Ice', 'dry ice']],
  'first-moon': [['highland', 'highland'], ['mare', 'lunar plain'], ['fresh', 'fresh rock']],
  'first-rock': [['highland', 'highland'], ['mare', 'lunar plain'], ['fresh', 'fresh rock']],
  'first-ice': [['oldIce', 'old ice'], ['stain', 'first ice stain'], ['blueIce', 'blue ice']],
  'first-lava': [['lavaRock', 'lava rock'], ['ash', 'sulphur ash']],
  mars: [['marsRock', 'grey-red rock'], ['marsDust', 'dust'], ['marsSand', 'dark sand'], ['shale', 'shale'], ['redRock', 'sandstone'], ['co2Ice', 'dry ice']],
  moon: [['highland', 'highland'], ['mare', 'lunar plain'], ['fresh', 'fresh rock']],
  rock: [['highland', 'highland'], ['mare', 'lunar plain'], ['fresh', 'fresh rock']],
  ice: [['oldIce', 'old ice'], ['stain', 'ice stain'], ['blueIce', 'blue ice']],
  lava: [['lavaRock', 'lava rock'], ['redRock', 'sandstone'], ['gravel', 'gravel'], ['ash', 'sulphur ash']],
};
export const BRIGHT = 1.6;
const kindOf = (m: MadeKind | MadeWorld): MadeKind => typeof m === 'string' || 'geology' in m || 'site' in m || 'grown' in m ? m : m.kind;
export const madeList = (m: MadeKind | MadeWorld): readonly Substance[] => [...LISTS[lawName(kindOf(m)) as SoilKind | FirstKind].map(x => x[1]), 'shade'];
export const brightOf = (land: { made?: MadeKind }) => land.made && !painted(land.made) ? BRIGHT : 1;
/** The light law of its ground (planet-surfaces/render.ts, ground): surge and width of Hapke's; a width below 0: plain matte facets. `hot`: K where the sun stands overhead. */
export function lawOf(land: { made?: MadeKind; place?: { maker: string } }): { surge: number; width: number; hot: number } {
  const k = land.made && sortOf(land.made);
  if (!k) return { surge: land.place?.maker === 'moon' ? -1 : 0, width: 0, hot: 0 };
  if (k === 'first-earth' || k === 'earth') return { surge: 0, width: -1, hot: 0 };
  if (typeof k === 'string' && k in LAVA_WORLDS) return { surge: 0, width: -1, hot: -2 - LAVA_WORLDS[k as WorldKind].dims };
  if (isSite(k)) return k.soil ? { surge: 0.8, width: 0.06, hot: 0 } : { surge: k.wet ? 1 : 0, width: -1, hot: k.hot ? -1 : 0 };
  if (isGeo(k)) return { surge: k.geology === 'terra' ? 0.16 : 0.30, width: -2, hot: k.geology === 'ember' || k.geology === 'forge' ? -1 : 0 };
  if (k === 'lava') { const s = isGrown(land.made!) ? land.made.star : WORLDS.lava.star; return { surge: 0, width: -1, hot: 0.985 * s.T * Math.sqrt(s.radius) }; }
  return { ...k === 'mars' ? { surge: 0.9, width: 0.07 } : k === 'ice' ? { surge: 0.5, width: 0.02 } : { surge: 1.6, width: 0.06 }, hot: 0 };
}
const worlds = new Map<string, MadeWorld>();
const isLava = (k: MadeKind): k is WorldKind => typeof k === 'string' && k in LAVA_WORLDS;
const grownOf = (k: GrownWorld) => { const law = k.grown === 'io' || k.grown === 'magma' ? WORLDS.moon : WORLDS[k.grown]; return { ...law, R: k.radiusM, g: k.gravity, age: k.age, star: k.star, ...law.craters ? { craters: { ...law.craters, g: k.gravity } } : {}, ...k.axis ? { axis: k.axis } : {} }; };
export const oldWorld = (kind: MadeKind) => isGrown(kind) ? grownOf(kind) : kind === 'first-earth' ? FIRST.earth : isFirst(kind) ? FIRST[sortOf(kind) as SoilKind] : isSite(kind) ? { ...WORLDS.earth, R: kind.radiusM, g: kind.gravity, ...(kind.star ? { star: kind.star } : {}) } : isGeo(kind) ? { ...WORLDS.moon, R: GEOLOGY[kind.geology].radiusM, g: GEOLOGY[kind.geology].gravity } : isLava(kind) ? { ...WORLDS.moon, R: LAVA_WORLDS[kind].radiusM, star: LAVA_WORLDS[kind].star } : WORLDS[kind];
export function madeWorld(kind: MadeKind, radiusM: number, seed = oldWorld(kind).seed): MadeWorld {
  const key = `${typeof kind === 'object' ? JSON.stringify(kind) : kind} ${radiusM} ${seed}`, had = worlds.get(key);
  if (had) return had;
  if (typeof kind === 'object' && !isGrown(kind) || isLava(lawName(kind))) return { kind, seed, old: { R: radiusM, kind: 'rock' }, channels: 0, broad: () => {}, piece: () => { throw new Error('This world has a maker of its own'); } };
  if (kind === 'first-earth') {
    const old = firstPrepare({ ...FIRST.earth, R: radiusM, seed }), w: MadeWorld = { kind, old, channels: FIRST_CHANNELS, broad: (d, o, i) => firstMacro(old, d, o, i), piece: (mid, rad, texel) => new FirstPatch(old, mid, rad, texel) };
    worlds.set(key, w);
    return w;
  }
  if (kind === 'earth') {
    // source: cloud/planet-land-2
    const old = prepare({ ...WORLDS.earth, R: radiusM, seed }), mats = Object.fromEntries((Object.keys(SPECTRA) as Material[]).map(m => [m, Float64Array.from(PAINT_UM, um => sample(SPECTRA[m], um))]));
    const w: MadeWorld = { kind, old, channels: CHANNELS, broad: (d, o, i) => macro(old, d, o, i), piece: (mid, rad, texel) => new Patch(old, mid, rad, texel), colour: new Colour(old, 3, mats, [0.05, 0.4, 3].map(c => Float64Array.from(PAINT_UM, um => waterColour(um, c, 1e4, 0)))) }; worlds.set(key, w);
    return w;
  }
  if (isFirst(kind)) {
    const old = firstPrepare({ ...FIRST[sortOf(kind) as SoilKind], R: radiusM, seed }), rows = LISTS[kind], n = rows.length, colour = new FirstColour(old, n, Object.fromEntries(rows.map(([m], i) => [m, Float64Array.from({ length: n }, (_, k) => Number(k === i))])));
    colour.shares = true;
    const w: MadeWorld = { kind, old, channels: FIRST_CHANNELS, broad: (d, o, i) => firstMacro(old, d, o, i), piece: (mid, rad, texel) => new FirstPatch(old, mid, rad, texel), colour }; worlds.set(key, w);
    return w;
  }
  const old = prepare({ ...(isGrown(kind) ? grownOf(kind) : WORLDS[kind as SoilKind]), R: radiusM, seed }), rows = LISTS[lawName(kind) as SoilKind], n = rows.length;
  const colour = new Colour(old, n, Object.fromEntries(rows.map(([m], i) => [m, Float64Array.from({ length: n }, (_, k) => Number(k === i))])));
  const w: MadeWorld = { kind, old, channels: CHANNELS, broad: (d, o, i) => macro(old, d, o, i), piece: (mid, rad, texel) => new Patch(old, mid, rad, texel), colour };
  colour.shares = true;
  worlds.set(key, w);
  return w;
}

// source: makers/land/planet-surfaces/height.ts (C)
export interface MadeSheet extends Sheet { c: Float64Array; /** Height of the maker's broad map alone, m. */ map: Float32Array }
const BLOCK = 9, COARSE = 8;
const cubic = (t: number) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t];
export function madeSheet(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number): MadeSheet {
  const w = m.old, CH = m.channels, n = nx * ny, R = w.R, texel = texelM(R, level), none = new Float32Array(0), at = (x: number, y: number) => onOld(direction(face, nodeAt(level, x), nodeAt(level, y)));
  const out: MadeSheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: new Float32Array(n), age: none, fresh: none, held: none, wake: none, rubble: none, m: new Float64Array(0), c: new Float64Array(n * CH), map: new Float32Array(n) };
  const mid = at(x0 + (nx - 1) / 2, y0 + (ny - 1) / 2), away = (a: Vector3, b: Vector3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const rad = 1.06 * R * Math.max(...[[0, 0], [nx - 1, 0], [0, ny - 1], [nx - 1, ny - 1]].map(([x, y]) => away(at(x0 + x!, y0 + y!), mid)), texel / R), patch = m.piece(mid, rad, texel);
  const coarse = texel * CELLS > R / 160, gx = Math.floor(x0 / COARSE) - 1, gy = Math.floor(y0 / COARSE) - 1, K = Math.floor((x0 + nx - 1) / COARSE) + 3 - gx, L = Math.floor((y0 + ny - 1) / COARSE) + 3 - gy;
  const f = new Float64Array(BROAD), grid = coarse ? f : new Float64Array(K * L * BROAD);
  if (!coarse) for (let b = 0; b < L; b++) for (let a = 0; a < K; a++) m.broad(at((gx + a) * COARSE, (gy + b) * COARSE), grid, (b * K + a) * BROAD);
  const slow = !coarse && (patch.broad?.(mid, f, true) ?? null) !== null ? new Float64Array(K * L) : null;
  if (slow) for (let b = 0; b < L; b++) for (let a = 0; a < K; a++) { for (let k = 0; k < BROAD; k++) f[k] = grid[(b * K + a) * BROAD + k]!; slow[b * K + a] = patch.broad!(at((gx + a) * COARSE, (gy + b) * COARSE), f)!; }
  const one = { h: 0, c: new Float64Array(CH) };
  for (let by = 0; by < ny; by += BLOCK) for (let bx = 0; bx < nx; bx += BLOCK) {
    const wx = Math.min(BLOCK, nx - bx), wy = Math.min(BLOCK, ny - by), q0 = at(x0 + bx + (wx - 1) / 2, y0 + by + (wy - 1) / 2);
    let far = 0; for (const [a, b] of [[0, 0], [wx - 1, 0], [0, wy - 1], [wx - 1, wy - 1]]) far = Math.max(far, away(at(x0 + bx + a!, y0 + by + b!), q0));
    patch.focus(q0, Math.max(far * R * 1.02, texel));
    for (let y = by; y < by + wy; y++) for (let x = bx; x < bx + wx; x++) {
      const d = at(x0 + x, y0 + y);
      if (coarse) m.broad(d, f);
      else {
        const X = (x0 + x) / COARSE - gx, Y = (y0 + y) / COARSE - gy, a = Math.floor(X), b = Math.floor(Y), u = cubic(X - a), v = cubic(Y - b);
        f.fill(0); let known = 0;
        for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { const z = u[p]! * v[q]!, o = (b + q - 1) * K + a + p - 1; for (let k = 0; k < BROAD; k++) f[k]! += z * grid[o * BROAD + k]!; if (slow) known += z * slow[o]!; }
        if (slow) patch.known = known;
        for (let k = 1; k < BROAD; k++) if (k !== 2 && !(k === 5 && w.kind === 'moon') && f[k]! < 0) f[k] = 0;
        if (f[6]! > 1) f[6] = 1; if (f[7]! > 1) f[7] = 1; if (f[5]! > 1) f[5] = 1;
      }
      patch.at(d, f, one);
      const o = y * nx + x; out.h[o] = one.h; out.lost[o] = one.c[0]!; out.c.set(one.c, o * CH); out.map[o] = f[0]!;
    }
  }
  return out;
}
