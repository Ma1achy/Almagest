// Everything a face-on or tilted picture of one galaxy needs, from the engine's own CPU code, for preview.py:
//   npx vite-node tools/galaxy-real/export.ts OUT_DIR jobs.json     (a job: {id, preset, params?})
// Writes OUT/ID.json (numbers, and where each array lies) and OUT/ID.bin (little-endian float32).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { defaultSessionState } from '../../src/session/renderer-session';
import { compileBandLut, haPerMillionLsunR } from '../../src/photometric/spectra';
import { buildGasMaps, hydrogenPerDust } from '../../src/photometric/physics/dust/gas-maps';
import { vtDustField, calmLoss } from '../../src/photometric/volume/fill-tables';
import { VT_CALM } from '../../src/photometric/volume/sample-twin';
import { GAMER_BAND, GAMER_DEFAULTS, GAMER_LACUNARITY, GAMER_OFFSETS, GAMER_ROTATIONS, gamerLut } from '../../src/photometric/physics/dust/gamer';
import { stellarPattern } from '../../src/photometric/stellar-volume';
import { discSurface } from '../../src/photometric/physics/stellar-disc';
import { barShape, BAR_Q } from '../../src/photometric/physics/stellar-bar';
import { starLayers } from '../../src/photometric/physics/stellar-layers';
import { youngSources, youngClass, half } from '../../src/photometric/volume/young-map';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatComponent, Word, metaArchetype, metaComponent } from '../../src/photometric/generated/abi';
import { BAND_LUT_HEADER_VEC4S as HEAD, BAND_LUT_N_AGE as NA, BAND_LUT_N_STAR as NS, BAND_LUT_N_Z as NZ, LUT_AGE } from '../../src/photometric/generated/config';
import { HA_PER_PHOTON } from '../../src/photometric/physics/gas/ionisation';
import { regionPhotons } from '../../src/photometric/physics/nebular/leaks';
import { CLOUD_N, spitzer } from '../../src/photometric/physics/nebular/front';
import { SplatArchetype, VolumeKind, type ObsState, type ProceduralGalaxyParams } from '../../src/photometric/types';

export const BAND_SETS: Record<string, [string, string, string]> = {
  opt: ['hst.acs.f814w', 'hst.acs.f555w', 'hst.acs.f435w'],
  line: ['hst.acs.f658n', 'hst.acs.f658n', 'hst.acs.f658n'],
  uv: ['hst.wfc3.f336w', 'galex.nuv', 'galex.fuv'],
  nir: ['2mass.ks', '2mass.h', '2mass.j'],
};
const [out, jobFile] = process.argv.slice(-2) as [string, string];
mkdirSync(out, { recursive: true });
const table = (lut: Float32Array, at: number, n: number, v: number) => {
  let i = 0; while (i < n - 2 && lut[at + i + 1]! <= v) i++;
  const f = Math.min(1, Math.max(0, (v - lut[at + i]!) / (lut[at + i + 1]! - lut[at + i]!)));
  return [i, f] as const;
};
/** The band flux of a star row (tile-cull-count.wgsl eval_band_lut): [continuum, lines]. */
function flux(lut: Float32Array, light: number, age: number, z: number) {
  const [a, fa] = table(lut, LUT_AGE, NA, age), [b, fb] = table(lut, 0, NZ, z);
  return [HEAD, HEAD + NS].map((off) => [0, 1, 2].map((c) => light * [0, 1].reduce((s, j) => s + [0, 1].reduce((t, i) =>
    t + (j ? fb : 1 - fb) * (i ? fa : 1 - fa) * lut[4 * (off + (b + j) * NA + a + i) + c]!, 0), 0)));
}
for (const job of JSON.parse(readFileSync(jobFile, 'utf8')) as { id: string; preset: string; params?: Partial<ProceduralGalaxyParams>; map?: number }[]) {
  const t0 = Date.now(), base = defaultSessionState(1024, 1024, job.preset), params = { ...base.params, ...job.params } as ProceduralGalaxyParams;
const cat = generateProceduralSplats(params), ctx = cat.structureCtx, gas = ctx.gas;
  const arrays: Record<string, { at: number; shape: number[] }> = {}, parts: Float32Array[] = [];
  let at = 0;
  const put = (name: string, a: ArrayLike<number>, shape: number[]) => { const f = Float32Array.from(a); arrays[name] = { at, shape }; parts.push(f); at += f.length; };
  const luts = Object.fromEntries(Object.entries(BAND_SETS).map(([k, bandIds]) => [k, compileBandLut({ ...base.obs, distanceMpc: 20, redshiftZ: 0, surveyPreset: 'custom_bands', bandIds, presentMode: 2 } as ObsState)]));
  const words = new Uint32Array(cat.splats.buffer, cat.splats.byteOffset, cat.splats.length), light: Record<string, number[][]> = {}, regions: number[] = [], places: number[] = [], globulars: number[] = [], globularLight: number[] = [];
  for (const k in luts) light[k] = Array.from({ length: 8 }, () => [0, 0, 0]);
  let nRegions = 0;
  for (let i = 0; i < cat.count; i++) {
    const o = i * STRIDE, meta = words[o + Word.meta]!, amp = cat.splats[o + Word.log_amp]!, id = words[o + Word.seed_id]! & 0xffffff;
    if (amp < -21) continue;
    const kind = metaArchetype(meta), part = metaComponent(meta), l = amp > 20 ? amp : Math.log1p(Math.exp(amp)), spec = words[o + Word.spec01]!;
    const age = half(spec & 0xffff), z = half(spec >>> 16), neb = Math.min(1, Math.max(0, cat.splats[o + Word.dust_or_neb]!));
    if (kind === SplatArchetype.HII_NEBULA) {
      for (let k = 0; k < 3; k++) places.push(cat.splats[o + k]!);
      for (let k = 0; k < 3; k++) places.push(cat.splats[o + Word.scale + k]!);
      for (let k = 0; k < 4; k++) places.push(cat.splats[o + Word.quat + k]!);
      for (const k in luts) { const [c, n] = flux(luts[k]!.lut, l, age, z); regions.push(...c!.map((v, j) => v), ...n!.map((v) => v * neb)); }
      nRegions++;
      continue;
    }
    if (kind === VolumeKind.CLUSTER && part === SplatComponent.HALO) {
      // Globular clusters: 3 pc across, so points at any distance here.
      for (let k = 0; k < 3; k++) globulars.push(cat.splats[o + k]!);
      for (const k in luts) globularLight.push(...flux(luts[k]!.lut, l, age, z)[0]!);
      continue;
    }
    const pop = youngClass(part === SplatComponent.CLUMP && kind === VolumeKind.CLUSTER ? 5 : kind !== VolumeKind.STELLAR ? 8
      : part === SplatComponent.BULGE ? 0 : part === SplatComponent.HALO ? 1 : part === SplatComponent.BAR ? 2 : part === SplatComponent.DISC ? (id % 5 === 0 ? 4 : 3) : 8, id, age);
    if (pop > 7) continue;
    for (const k in luts) flux(luts[k]!.lut, l, age, z)[0]!.forEach((v, c) => { light[k]![pop]![c]! += v; });
  }
  // The regions with a map of their own, which the engine draws one by one: their stars, and the lines of the photons they turn into light.
  const own = ctx.hii, starsOf = gas?.ionised?.mappedStars ?? 0, pcs = 1000 * ctx.units.kpcPerUnit; let nMapped = 0;
  for (const c of own?.clusters ?? []) {
    const l = starsOf * c.massMsun / own!.mass, age = 6 + Math.log10(Math.max(1, c.ageMyr)), lines = HA_PER_PHOTON * regionPhotons(c) / Math.max(l * haPerMillionLsunR(age, c.logZ), 1e-30), s = .5 * spitzer(c.q, CLOUD_N, c.ageMyr) / pcs;
    places.push(...c.centre, s, s, s, 0, 0, 0, 1);
    for (const k in luts) { const [a, n] = flux(luts[k]!.lut, l, age, c.logZ); regions.push(...a!, ...n!.map((v) => v * lines)); }
    nRegions++; nMapped++;
  }
  put('regions', places, [nRegions, 10]); put('regionLight', regions, [nRegions, Object.keys(luts).length, 2, 3]);
  put('globulars', globulars, [globulars.length / 3, 3]); put('globularLight', globularLight, [globulars.length / 3, Object.keys(luts).length, 3]);
  const meta: Record<string, unknown> = {};
  const box = 8, pattern = stellarPattern(ctx, box);
  put('bar', Float32Array.from({ length: 256 * 256 }, (_, i) => barShape((i % 256) / 255, Math.floor(i / 256) / 255, params.barWidth ?? BAR_Q)), [256, 256]);
  put('pattern', pattern, [pattern.length]);
  { const n = 1024, half = 4.6; meta.discHalf = half; put('disc', discSurface(ctx, pattern, n, half), [n, n, 2]); }
  const young = ctx.young ?? youngSources(cat.splats, cat.count, 0, 1, { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], centre: [0, 0, 0], scale: 1 } as never);
  put('young', young, [young.length / 5, 5]); put('youngZ', Array.from({ length: young.length / 5 }, (_, i) => ctx.youngStars?.[2 * i + 1] ?? 0), [young.length / 5]);
  put('layers', starLayers(ctx, 256 * 256, (i) => [((i % 256) + .5) / 128 * box - box, (Math.floor(i / 256) + .5) / 128 * box - box]), [256, 256, 4]);
  if (gas?.tables) {
    const size = job.map ?? 1024, maps = buildGasMaps(gas, ctx, size, size), k = gas.kpcPerUnit;
    put('hydrogen', hydrogenPerDust(gas, maps.rMin, maps.lnSpan), [64]); put('gasParams', maps.params, [maps.params.length]); put('gasMap', maps.map, [size, size, 4]); put('gasAux', maps.aux, [size, size, 4]);
    const field = vtDustField(ctx, params, true, maps.params);
    field[11] = Math.max(0, -field[11]!);
    put('field', field, [32]); meta.sheets = field[31] || 4;
    if (field[31]) { const u = new Uint16Array(readFileSync(new URL('../../src/photometric/physics/data/gamer-lut-lanes.r16f', import.meta.url)).buffer.slice(0)); put('lut', Array.from(u, half), [5, 64, 64]); }
    else put('lut', gamerLut(GAMER_DEFAULTS).filter((_, i) => i % 4 === 0), [4, 64, 64]);
    put('octaves', GAMER_ROTATIONS.flatMap((r, i) => [...r, GAMER_LACUNARITY[i]!, ...GAMER_OFFSETS[i]!]), [GAMER_ROTATIONS.length, 13]);
    const shear = gas.tables.shear;
    if (shear) { put('shear', shear.turn, [shear.turn.length]); meta.shearMax = shear.maxR / k; }
    Object.assign(meta, { calm: VT_CALM, calmLoss: calmLoss(maps.params, k), band: GAMER_BAND });
  }
  writeFileSync(join(out, job.id + '.bin'), Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))));
  writeFileSync(join(out, job.id + '.json'), JSON.stringify({ job, params, kpcPerUnit: ctx.units.kpcPerUnit, winding: ctx.winding, box, distanceMpc: 20, ...meta,
    bands: BAND_SETS, kExt: Object.fromEntries(Object.entries(luts).map(([k, l]) => [k, l.kExt])), light, arrays }));
  console.log(job.id, cat.count, 'rows', nRegions, 'regions', nMapped, 'of them mapped', young.length / 5, 'groups', globulars.length / 3, 'globulars', ((Date.now() - t0) / 1000).toFixed(1), 's');
}
