import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { buildGalaxyScene, isComposed } from '../../../../makers/cosmos/galaxy/scene/galaxy-spec';
import { vtPlace, VT_IDENTITY, type VtPlace } from '../../../../makers/cosmos/galaxy/scene/placement';
import { withFrame } from '../../../../makers/cosmos/galaxy/presets/procedural/placements';
import { solarLayer } from '../../../../makers/cosmos/galaxy/physics/dust/density';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { gamerOf } from '../../../../makers/cosmos/galaxy/physics/dust/field';
import { LUT_N, LUT_NA, gamerLut, type GamerParams } from '../../../../makers/cosmos/galaxy/physics/dust/gamer';
import { CALM, prepareGasMaps, rasterSteps, spreadIonised, type GasMaps } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { GAS_TABLE, GasParams } from '../../../../makers/cosmos/galaxy/physics/dust/gas/rows';
import { hasLanes, vtDustField } from '../../../../makers/cosmos/galaxy/physics/dust/gas/eddy';
import { localCavity } from '../../../../makers/cosmos/galaxy/subsystems/local-ism';
import { stellarPattern } from '../../../../makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import { calmLoss, vtSolarLayer } from '../fill-tables';
import { lightPeaks } from './light-peaks';
import { peakLevels, type GalaxyPeaks } from './cells';
import {
  GALAXY_LIGHT_GROUPS, GALAXY_THREAD_LUT_BANDS, GALAXY_THREAD_LUT_N, GalaxyHead,
} from './layout';
import { buildLayerMap, buildMipChain2D, cloudRows, inHalves, olderRowSteps, starMapSteps, unevenGas } from './maps';
import { params as gasLaw } from '../../../../makers/cosmos/galaxy/physics/data/params';
import { galaxyMixtureSteps, type GalaxyMixture } from './mixture';

export interface GalaxyMatter {
  readonly place: VtPlace;
  readonly side: number;
  readonly lum: number;
  readonly clumpedMsun: number;
  readonly rows: Float32Array;
  readonly mixture: GalaxyMixture;
  readonly peaks: GalaxyPeaks;
  readonly radius: number;
  readonly halfZ: number;
  readonly knots?: Float32Array;
}

const LAYER_SIDE = 256;
// source: cloud/galaxy-real dust-volume-march.wgsl STAR_MAP_SPAN and stellar-source.wgsl: the light of a disc ends well inside its gas, and a galaxy that fills the picture has 2048 cells across it, 20 pc each. Coarser cells make every knot a soft ball.
const STAR_MAP_SPAN = .6, GAS_SIDE_MOST = 512, STAR_SIDE_MOST = 2048;
// source: e0d9805e3 volumetric-lighting.ts, four e-folds past the isophote of 1 Msun/pc2 of hydrogen
const LEAST_RADIUS = 4.6, GAS_FOLDS = 4;
// source: OURS, a galaxy with a finer map than this is large enough in the view to show its groups of stars one by one
const KNOTS_SIDE = 256;
const DUST_RISE_KPC = 0.16;
const HALO_DUST = 0.085;
const PATTERN_FIT = 20 + 256 * 12;

const threadTables = new Map<GamerParams, Float32Array>();
function threads(of: GamerParams): Float32Array {
  const kept = threadTables.get(of);
  if (kept) return kept;
  const rgba = gamerLut(of, 2, LUT_N, LUT_NA), table = new Float32Array(GALAXY_THREAD_LUT_N ** 2 * GALAXY_THREAD_LUT_BANDS);
  for (let i = 0; i < table.length; i++) table[i] = rgba[4 * i]!;
  threadTables.set(of, table);
  return table;
}

function placedParts(ctx: GalaxyStructureContext) {
  return isComposed(ctx.params)
    ? buildGalaxyScene(ctx.params).galaxies.map(({ spec, map }) => ({ ctx: withFrame(buildGalaxyStructureContext(spec.params, true)), place: vtPlace(map) }))
    : [{ ctx: withFrame(ctx), place: VT_IDENTITY }];
}

export function marchedParts(ctx: GalaxyStructureContext): GalaxyStructureContext[] {
  return placedParts(ctx).map(part => part.ctx);
}

type Part = ReturnType<typeof partSteps> extends Generator<void, infer P> ? P : never;
function* partSteps(ctx: GalaxyStructureContext, haloMsun: number, place: VtPlace) {
  const p = ctx.params, k = ctx.units.kpcPerUnit, mixture = yield* galaxyMixtureSteps(ctx);
  yield;
  const dustOn = !!ctx.gas && (p.dust ?? 1) > 0 && p.gasFraction !== 0;
  const radius = Math.max(LEAST_RADIUS, ctx.gas ? (ctx.gas.tables.profiles.rHI + GAS_FOLDS * ctx.gas.tables.profiles.hOut) / k : 0);
  const pattern = stellarPattern(ctx, radius), half = 2 ** Math.ceil(Math.log2(1.05 * radius));
  const halfZ = Math.max(2.2, 0.45 * radius);
  yield;
  const layers = inHalves(yield* buildLayerMap(ctx, LAYER_SIDE, half));
  return { ctx, haloMsun, place, k, mixture, dustOn, radius, halfZ, pattern, half, layers };
}

export type PreparedMatter = ReturnType<typeof prepareMatterSteps> extends Generator<void, infer M> ? M : never;
export function* prepareMatterSteps(ctx: GalaxyStructureContext, haloMsun: number) {
  const parts: Part[] = [];
  for (const part of placedParts(ctx)) parts.push(yield* partSteps(part.ctx, haloMsun, part.place));
  return {
    at: function* (side: number, older?: readonly (readonly Float32Array[])[]): Generator<void, GalaxyMatter[]> {
      const made: GalaxyMatter[] = [];
      for (const [i, part] of parts.entries()) made.push(yield* matterSteps(part, side, older?.map(band => band[i]!)));
      return made;
    },
    *older(side: number, from: number, to: number): Generator<void, readonly Float32Array[]> {
      const rows: Float32Array[] = [];
      for (const { ctx, pattern, half } of parts) rows.push(yield* olderRowSteps(ctx, pattern, starSideOf(side), STAR_MAP_SPAN * half, from, to));
      return rows;
    },
  };
}

export const starSideOf = (side: number) => Math.min(2 * side, STAR_SIDE_MOST);

export function galaxyMatter(ctx: GalaxyStructureContext, side: number, haloMsun = 1e12): GalaxyMatter {
  return atOnce(matterSteps(atOnce(partSteps(ctx, haloMsun, VT_IDENTITY)), side));
}

function* matterSteps(part: Part, side: number, older?: readonly Float32Array[]): Generator<void, GalaxyMatter> {
  const { ctx, haloMsun, place, k, mixture, dustOn, radius, halfZ, pattern, half, layers } = part;
  const p = ctx.params, gasSide = Math.min(side, GAS_SIDE_MOST), starSide = starSideOf(side), tallSide = Math.min(starSide, STAR_SIDE_MOST / 2), starHalf = STAR_MAP_SPAN * half;
  let gas: GasMaps | null = null;
  if (ctx.gas) {
    const prepared = prepareGasMaps(ctx.gas, ctx, gasSide, gasSide, true, false);
    gas = yield* rasterSteps(ctx.gas, ctx, prepared.rows, prepared, gasSide, false);
    yield* spreadIonised(gas, prepared, gasSide, k);
    if (ctx.uneven) gas = yield* unevenGas(gas, ctx.uneven, gasSide);
  }
  const none = new Float32Array(4), gasMap = gas ? buildMipChain2D(gas.map, gasSide, gasSide) : { data: none, mipCount: 1 };
  const gasAux = gas ? buildMipChain2D(gas.aux, gasSide, gasSide) : { data: none, mipCount: 1 };
  yield;
  const faces = yield* starMapSteps(ctx, pattern, starSide, starHalf, tallSide, older);
  yield;
  const stars = buildMipChain2D(faces.light, starSide, starSide), tall = buildMipChain2D(faces.tall, tallSide, tallSide);
  const clouds = gas && dustOn ? cloudRows(gas) : { rows: new Float32Array(0), halves: new Float32Array(0) };
  yield;

  const dust = inHalves(gasMap.data), glow = inHalves(gasAux.data), starlight = inHalves(stars.data);
  const parts = [dust, glow, starlight, layers, threads(gamerOf({ lanes: hasLanes(ctx) })), clouds.rows, inHalves(tall.data)];
  const firsts: number[] = [];
  let length = GalaxyHead.rows;
  for (const part of parts) { firsts.push(length); length += Math.ceil(part.length / 4); }
  const rows = new Float32Array(4 * length), words = new Uint32Array(rows.buffer);
  parts.forEach((part, i) => { if (part instanceof Uint32Array) words.set(part, 4 * firsts[i]!); else rows.set(part, 4 * firsts[i]!); });

  yield;
  const gp = gas?.params, read = (at: number) => gp![at]!;
  const profile = gp ? gp.slice(GasParams.float('profile'), GasParams.float('profile') + 8 * GAS_TABLE) : new Float32Array(8 * GAS_TABLE).fill(0.02);
  const field = vtDustField(ctx, p, true, gp), shear = ctx.gas?.tables.shear;
  const turn = new Float32Array(16), groupRows = new Float32Array(4 * GALAXY_LIGHT_GROUPS);
  if (shear) turn.set(shear.turn.slice(0, 16));
  mixture.groups.forEach((group, i) => groupRows.set([...group.centre, group.softRadius], 4 * i));
  const bubble = dustOn && (p.localBubble ?? 0) > 0 && read(GasParams.float('bubble1', 'on')) > 0;
  const cavity = bubble ? localCavity(k, p.localIsm ?? 1, p.localBubble) : new Float32Array(8), wall = cavity[3]! * cavity[7]!;
  if (bubble) ctx.gas!.solarLayer ??= solarLayer(ctx.gas!);
  const solar = vtSolarLayer(ctx) ?? { amp: [0, 0, 0, 0], plane: 0, heights: [0.015, 0.025, 0.05] };
  const lifted = gp ? read(GasParams.float('misc', 'lifted')) : 0.1, digHeight = gp ? read(GasParams.float('misc', 'digHeight')) : 0.2;
  const rMin = gp ? read(GasParams.float('geom', 'rMin')) : 0.005, lnSpan = gp ? read(GasParams.float('geom', 'lnSpan')) : 6;
  GalaxyHead.write({
    place: { radiusLimit: radius, halfZ, dustOn: dustOn ? 1 : 0 },
    gasGeom: { rMin, lnSpan, nR: gas ? gasSide : 1, nPhi: gas ? gasSide : 1 },
    gasMisc: { liftedHeight: lifted, digHeight, dustRise: DUST_RISE_KPC / k, clouds: clouds.halves.length / 3 },
    maps: { gasMap: firsts[0]!, gasAux: firsts[1]!, starMap: firsts[2]!, layerMap: firsts[3]! },
    mapSizes: { gasMips: gasMap.mipCount, starSize: starSide, starMips: stars.mipCount, layerSize: LAYER_SIDE },
    starMaps: { tall: firsts[6]!, tallSize: tallSide, tallMips: tall.mipCount },
    mapExtents: { starHalf, layerHalf: half, calmBase: CALM, calmLoss: gp ? calmLoss(gp, k) : 0 },
    parts: { threads: firsts[4]!, clouds: firsts[5]!, groups: mixture.groups.length },
    haloExt: { haloMass: haloMsun / 1e12, haloRadius: Math.max(4.8, radius), haloPlaneZ: 0 },
    haloDust: { haloHeight: 0.78, haloExtentZ: 1.15, haloStrength: dustOn ? HALO_DUST * (p.dust ?? 1) : 0, haloFreq: 0.34 },
    bubble0: { cx: cavity[0]!, cy: cavity[1]!, cz: cavity[2]!, radius: cavity[3]! },
    bubble1: { north: cavity[4]!, south: cavity[6]!, shell: wall, on: bubble ? 1 : 0 },
    solar0: { ampH2: solar.amp[0]!, ampCold: solar.amp[1]!, ampWarm: solar.amp[2]!, ampLifted: solar.amp[3]! },
    solar1: { planeZ: solar.plane, hH2: solar.heights[0]!, hCold: solar.heights[1]!, hWarm: solar.heights[2]! },
    solar2: { wallScale: wall, blendRadius: cavity[3]!, winding: ctx.winding, shearMaxR: shear ? shear.maxR / k : 1 },
    gamerScale: { topPeriod: field[0]!, ratio: field[1]!, shear: field[2]!, vertical: field[3]! },
    gamerShape: { strengthOn: field[4]!, coreRadius: field[5]!, driveFull: field[6]!, driveSmall: field[7]! },
    gamerPhase: { phaseX: field[8]!, phaseY: field[9]!, phaseZ: field[10]!, hand: ctx.hand },
    gamerAmp: field.subarray(12, 28),
    gamerMeta: { alpha: field[28]!, octaveRms: field[29]!, decay: field[30]!, filamentBands: field[31]! },
    shearTurn: turn,
    stellarBar: {
      cosBar: pattern[0]!, sinBar: pattern[1]!, barLen: pattern[2]!,
      barMinor: pattern[3]!,
    },
    stellarBulge: { bulgeRe: pattern[4]!, bulgeFlat: pattern[5]!, sersicN: pattern[6]!, bpPseudobulge: pattern[7]! },
    stellarDisc: { height: Math.max(0.01, pattern[11]!), barEnds: ctx.uneven?.barEnds ?? 0 },
    bulgeFit: { bn: pattern[16]!, slope: pattern[17]!, norm: pattern[18]!, floorNorm: pattern[PATTERN_FIT + 3]! },
    haloGeom: { haloRe: pattern[PATTERN_FIT]!, haloFlat: pattern[PATTERN_FIT + 1]!, haloN: pattern[PATTERN_FIT + 2]! },
    haloFit: { bn: pattern[PATTERN_FIT + 4]!, slope: pattern[PATTERN_FIT + 5]!, norm: pattern[PATTERN_FIT + 6]!, floorNorm: pattern[PATTERN_FIT + 7]! },
    groups: groupRows,
    gasRows: profile,
    ...lightPeaks(starlight, layers, dust, glow, starSide, LAYER_SIDE, gas ? gasSide : 1, starHalf, half, rMin, lnSpan),
  }, rows);

  const peaks: GalaxyPeaks = {
    rMin, lnSpan, lifted, digHeight, dustOn, heights: profile,
    most: gas ? peakLevels(gas.map, gas.aux, gasSide) : peakLevels(new Float32Array(4 * 64 * 64), new Float32Array(4 * 64 * 64), 64),
    cloudHalves: clouds.halves,
    cloudCentres: Float32Array.from({ length: clouds.halves.length }, (_, i) => clouds.rows[16 * Math.floor(i / 3) + i % 3]!),
    ...bubble ? { solar: {
      x: cavity[0]!, y: cavity[1]!, reach: 2 * cavity[3]!,
      most: solar.amp.reduce((sum, amp, i) => sum + amp * (i < 3 ? 0.4534498 / solar.heights[i]! : 0.5 / lifted), 0),
    } } : {},
  };
  return { place, side, lum: p.intrinsicLum1e6LsunR, clumpedMsun: ctx.gas ? ctx.gas.tables.mH2 * (1 - gasLaw.diffuseH2) : 0, rows, mixture, peaks, radius, halfZ, ...side >= KNOTS_SIDE && faces.knots && { knots: faces.knots } };
}
