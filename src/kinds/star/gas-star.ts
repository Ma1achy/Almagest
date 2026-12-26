/**
 * Stars whose look is their gas (gas-star.wgsl, line by line from cloud/stars-look-3): hot winds, Wolf-Rayet stars and their nebulae, fast flattened stars, carbon stars in dust, brown dwarfs, white dwarfs with rubble. What a star is follows
 * from its record (universe/systems/gassy.ts); here its numbers become the shader's rows. The widest one in the picture is drawn so; the others keep the surface of star.ts or an even disc.
 */
import { Table } from '../../engine/table';
import gasWgsl from './shaders/gas-star.wgsl?raw';
import cellsWgsl from './shaders/star-cells.wgsl?raw';
import noiseWgsl from './shaders/star-noise.wgsl?raw';
import { seconds, type Moment } from '../../universe/clock';
import { flattened, turning, type Gassy } from '../../universe/systems/gassy';
import type { Bands, BodyFrame } from '../../engine/body/frame';
import type { V3 } from '../../core/sunlight';
import { HELIUM_II, HYDROGEN, lineShare, NEBULA_RED, OXYGEN, type Lines } from '../../engine/body/line-light';
import { glowRows } from './neutron';
import type { PartLayer, TracePart } from '../../engine/body/parts';
import { radiance } from '../../core/planck';
import type { BodyScene, Sphere } from '../../engine/body/scene';
import { leaves } from './star';
import { LAYER_TEXELS, type TableRoom } from '../../engine/body/tables';

export interface GasStarLook { gas: Gassy; seed: number; /** its own axes now as rows on the scene's, right-handed as one sees them */ axes: number[]; mass: number; day: number; /** the pattern's time at the record's moment, and that moment */ t: number; since: Moment }
const KINDS = { wind: 0, 'wolf-rayet': 0, fast: 0, dust: 1, brown: 2, rubble: 3, nebula: 4 } as const, PC = 3.0856775814913673e16, G = 6.6743e-11;
/** Lines of a Wolf-Rayet star of carbon: ionised helium and carbon in blue, carbon again in green and yellow. */
const WOLF: Lines = [[.4650, 1], [.4686, .6], [.5696, .55], [.5808, .55]];
/** Light of the gas at the ring's inner edge over the star's, times that edge's radius cubed, as light from the star falls on a flat ring: half as bright in red as the ring's middle, as the study prints it. */
export const RUBBLE_GAS = 4.9e-4;
export const GasRows = new Table('GAS', { x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z', 't'], z: ['x', 'y', 'z'], own: ['kind', 'kelvin', 'seed', 'reach'], a: ['x', 'y', 'z', 'w'], b: ['x', 'y', 'z', 'w'], c: ['x', 'y', 'z', 'w'], d: ['x', 'y', 'z', 'w'], red: ['r', 'g', 'b'], blue: ['r', 'g', 'b'], hue: ['r', 'g', 'b'] } as const);
/** Share of a black body's light that the molecules and metals of a cool star leave in a band, by the study's pictures: a carbon star's (1, .62, .36), a brown dwarf's dull magenta, from the broad line of sodium. */
function hueOf(g: Gassy, kelvin: number, bands: Bands): V3 {
  if (g.kind !== 'dust' && g.kind !== 'brown') return [1, 1, 1]; const keep = (um: number) => g.kind === 'dust' ? leaves(kelvin, um) / radiance(kelvin, um) * Math.exp(-6 * Math.max(.62 - um, 0)) : um > 1.2 ? 1 : Math.exp(-4.5 / (1 + (Math.log(um / .589) / .13) ** 2));
  return [0, 1, 2].map(c => { let a = 0, b = 0; for (const [um, w] of bands.channels[c]!) { const l = w * radiance(kelvin, um, bands.z); a += l * keep(um / (1 + bands.z)); b += l; } return Math.max(a / (b || 1e-30), 0); }) as V3;
}
/** Seconds of the pattern's unit: a wind crosses the star's radius, a disc turns at its foot, a dust shell goes a radius on, a day of a brown dwarf. */
function unitS(s: Sphere, g: GasStarLook): number { const turn = Math.sqrt(s.radiusM ** 3 / (G * g.mass)); switch (g.gas.kind) { case 'wind': case 'wolf-rayet': return s.radiusM / 2e6; case 'fast': return turn; case 'rubble': return turn * 17 ** 1.5; case 'dust': return s.radiusM / 1.5e4; case 'brown': return Math.max(g.day, 3600); default: return Infinity; } }
/** How far its gas goes, radii. */
export const gasReach = (s: Sphere, g: Gassy) => g.kind === 'wind' ? 16 : g.kind === 'wolf-rayet' ? 24 : g.kind === 'fast' ? 9 : g.kind === 'dust' ? 12.7 * g.gap : g.kind === 'rubble' ? 1.06 * g.outer : g.kind === 'nebula' ? 1.25 * g.parsecs * PC / s.radiusM : 1;
export function gasRows(s: Sphere, row: number, view: (v: readonly number[]) => V3, bands: Bands, now: Moment): Float32Array<ArrayBuffer> {
  const g = s.gassy!, k = g.gas, out = new Float32Array(4 * LAYER_TEXELS), ax = (i: number) => { const v = view(g.axes.slice(3 * i, 3 * i + 3)); return { x: v[0], y: v[1], z: v[2] }; }, lines = (l: Lines, by: number) => { const v = lineShare(bands, l); return { r: v[0] * by, g: v[1] * by, b: v[2] * by }; }, four = (x = 0, y = 0, z = 0, w = 0) => ({ x, y, z, w });
  const flat = k.kind === 'wind' || k.kind === 'fast' ? flattened(turning({ mass: g.mass, radius: s.radiusM, day: g.day })) : null, t = (g.t + seconds(now - g.since) / unitS(s, g)) % 65536, hue = hueOf(k, s.temperatureK, bands), wind = Math.max(k.kind === 'wind' ? k.depth / .035 : 1, 0);
  const said = k.kind === 'wind' ? { a: four(k.depth, .01 * wind * wind, .02, k.clump), b: four(k.streams, .32 * g.t, .32, .8), c: four(0, 0, flat!.o2, flat!.equator), d: four(flat!.level, flat!.pull), red: lines(HYDROGEN, .1), blue: lines(HELIUM_II, .05) }
    : k.kind === 'wolf-rayet' ? { a: four(k.depth, .3, .5, k.clump), b: four(k.streams, .22 * g.t, .22, 1), c: four(1, 0, 0, 1), d: four(1, 1), red: lines(NEBULA_RED, .34), blue: lines(WOLF, .22) }
    : k.kind === 'fast' ? { a: four(0, 1), b: four(0, 0, .32, .8), c: four(0, k.disc, flat!.o2, flat!.equator), d: four(flat!.level, flat!.pull), red: lines(HYDROGEN, k.disc > 5 ? .26 : 1.1) }
    : k.kind === 'dust' ? { a: four(k.from, k.depth, k.gap, k.bipolar) } : k.kind === 'brown' ? { a: four(k.deep, k.top, k.bands, .6 * k.aurora), b: four(k.lean, k.leanAt, k.oval), red: lines(HYDROGEN, 1) }
    : k.kind === 'rubble' ? { a: four(k.inner, k.outer, k.depth, RUBBLE_GAS), red: lines([[.65628, 1], [.8542, 2.5], [.8662, 2.25], [.8498, 2]], 1 / .636) }
    // Its lines give off a share of the star's light that goes as its depth: one part in four of what the star sends out, spread over its face [A].
    : { a: four(k.parsecs * PC / s.radiusM, k.depth, .25 * Math.max(...[0, 1, 2].map(c => bands.channels[c]!.reduce((q, [um, w]) => q + w * radiance(s.temperatureK, um, bands.z), 0))) * Math.PI * (s.radiusM / (k.parsecs * PC)) ** 2, .01 * (s.radiusM / (k.parsecs * PC)) ** 2 * 50), red: lines(NEBULA_RED, 1), blue: lines(OXYGEN, 1) };
  GasRows.writeSome({ x: { ...ax(0), ball: row }, y: { ...ax(1), t }, z: ax(2), own: { kind: KINDS[k.kind], kelvin: s.temperatureK, seed: g.seed % 65536, reach: gasReach(s, k) }, hue: { r: hue[0], g: hue[1], b: hue[2] }, ...said }, out);
  return out;
}
export const gasPart: TracePart = { id: 'gassy', shares: [noiseWgsl, cellsWgsl], module: gasWgsl, tables: 2, at: { ball: `if (b.star > 0.5 && gs_here(b)) {
  let seen = gs_look(b, p, d, ahead, id.xy);
  light += through * seen.light;
  if (dist == 0.0 && (seen.hit > 0.5 || seen.through.y < 0.98)) { dist = b.dist; }
  through *= seen.through;
  continue;
}` } };
export class GasStarLayer implements PartLayer {
  readonly part = gasPart; private readonly none = new Float32Array(4 * LAYER_TEXELS).fill(-1, 3, 4); private bandsOf = '';
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.gassy); }
  wanted(scene: BodyScene) { return GasStarLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): void {
    if (!room) throw new Error('A star of gas needs its place among the tables');
    const wide = f.order.map((s, row) => ({ s, row, a: s.gassy ? s.radiusM * gasReach(s, s.gassy.gas) / Math.hypot(...f.eyeKm[row]!) : -1 })).filter(x => x.a > 0).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1))[0], key = JSON.stringify(bands);
    if (!wide) { room.put(0, this.none); return; }
    if (room.fresh || key !== this.bandsOf) { this.bandsOf = key; room.put(1, glowRows(bands)); }
    room.put(0, gasRows(wide.s, wide.row, f.view, bands, scene.time));
  }
  destroy(): void {}
}
