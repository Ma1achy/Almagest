import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { buildGalaxyScene, isComposed } from '../../../../makers/cosmos/galaxy/scene/galaxy-spec';
import { withFrame } from '../../../../makers/cosmos/galaxy/presets/procedural/assembly';
import { isAccepted } from '../../../../makers/cosmos/galaxy/generator/index';
import { BAR_Q } from '../../../../makers/cosmos/galaxy/physics/stellar/bar';
import { solarLayer } from '../../../../makers/cosmos/galaxy/physics/dust/density';
import { GAMER_DEFAULTS, LUT_N, LUT_NA, gamerLut } from '../../../../makers/cosmos/galaxy/physics/dust/gamer';
import { CALM, prepareGasMaps, rasterRows, type GasMaps } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { GAS_TABLE, GasParams } from '../../../../makers/cosmos/galaxy/physics/dust/gas/rows';
import { vtDustField } from '../../../../makers/cosmos/galaxy/physics/dust/gas/eddy';
import { localCavity } from '../../../../makers/cosmos/galaxy/subsystems/local-ism';
import { stellarPattern } from '../../../../makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import { clamp } from '../../../../core/math/vec';
import { calmLoss, vtSolarLayer } from '../fill-tables';
import { peakLevels, type GalaxyPeaks } from './cells';
import {
  GALAXY_LIGHT_GROUPS, GALAXY_SHADOW, GALAXY_STYLE_ACCEPTED, GALAXY_STYLE_LENS, GALAXY_THREAD_LUT_BANDS, GALAXY_THREAD_LUT_N, GalaxyHead,
} from './layout';
import { buildLayerMap, buildMipChain2D, buildStarSurfaceMap, cloudRows } from './maps';
import { galaxyMixture, type GalaxyMixture } from './mixture';
import { buildShadowResidualGrid } from './shadow';

export interface GalaxyMatter {
  readonly side: number;
  readonly shadowed: boolean;
  readonly lum: number;
  readonly rows: Float32Array;
  readonly mixture: GalaxyMixture;
  readonly peaks: GalaxyPeaks;
  readonly radius: number;
  readonly halfZ: number;
}

const STAR_HALF = 4.6;
const LAYER_HALF = 6;
const LAYER_SIDE = 64;
const LEAST_RADIUS = 5.2;
const MOST_RADIUS = 7.5;
const DUST_RISE_KPC = 0.16;
const HALO_DUST = 0.085;
const PATTERN_FIT = 20 + 256 * 12;

let threadTable: Float32Array | undefined;
function threads(): Float32Array {
  if (threadTable) return threadTable;
  const rgba = gamerLut(GAMER_DEFAULTS, 2, LUT_N, LUT_NA), table = new Float32Array(GALAXY_THREAD_LUT_N ** 2 * GALAXY_THREAD_LUT_BANDS);
  for (let i = 0; i < table.length; i++) table[i] = rgba[4 * i]!;
  return threadTable = table;
}

export function marchedParts(ctx: GalaxyStructureContext): GalaxyStructureContext[] {
  return isComposed(ctx.params)
    ? buildGalaxyScene(ctx.params).galaxies.map(({ spec }) => withFrame(buildGalaxyStructureContext(spec.params, true)))
    : [withFrame(ctx)];
}

export function galaxyMatter(ctx: GalaxyStructureContext, side: number, { shadowed = true, haloMsun = 1e12 } = {}): GalaxyMatter {
  const p = ctx.params, k = ctx.units.kpcPerUnit, accepted = isAccepted(p), mixture = galaxyMixture(ctx);
  const dustOn = !!ctx.gas && (p.dust ?? 1) > 0 && p.gasFraction !== 0;
  const radius = Math.min(MOST_RADIUS, Math.max(LEAST_RADIUS, ctx.gas ? (ctx.gas.tables.profiles.rHI + 3.5 * ctx.gas.tables.profiles.hOut) / k : LEAST_RADIUS));
  const halfZ = Math.max(2.2, 0.45 * radius);
  let gas: GasMaps | null = null;
  if (ctx.gas) {
    const prepared = prepareGasMaps(ctx.gas, ctx, side, side, true, accepted);
    gas = rasterRows(ctx.gas, ctx, prepared.rows, prepared, side, accepted);
  }
  const none = new Float32Array(4), gasMap = gas ? buildMipChain2D(gas.map, side, side) : { data: none, mipCount: 1 };
  const gasAux = gas ? buildMipChain2D(gas.aux, side, side) : { data: none, mipCount: 1 };
  const stars = buildMipChain2D(buildStarSurfaceMap(ctx, side, STAR_HALF, accepted, !accepted), side, side);
  const layers = buildLayerMap(ctx, LAYER_SIDE, LAYER_HALF);
  const shadowXy = Math.min(radius, LEAST_RADIUS), shadowZ = Math.min(halfZ, 1.8);
  const shadow = buildShadowResidualGrid(dustOn && shadowed ? gas : null, mixture.groups, shadowXy, shadowZ, 1);
  const clouds = gas && dustOn ? cloudRows(gas) : { rows: new Float32Array(0), halves: new Float32Array(0) };

  const parts = [gasMap.data, gasAux.data, stars.data, layers, threads(), shadow, clouds.rows];
  const firsts: number[] = [];
  let length = GalaxyHead.rows;
  for (const part of parts) { firsts.push(length); length += Math.ceil(part.length / 4); }
  const rows = new Float32Array(4 * length);
  parts.forEach((part, i) => rows.set(part, 4 * firsts[i]!));

  const gp = gas?.params, read = (at: number) => gp![at]!;
  const profile = gp ? gp.slice(GasParams.float('profile'), GasParams.float('profile') + 8 * GAS_TABLE) : new Float32Array(8 * GAS_TABLE).fill(0.02);
  const pattern = stellarPattern(ctx, radius), field = vtDustField(ctx, p, true, gp), shear = ctx.gas?.tables.shear;
  const turn = new Float32Array(16), groupRows = new Float32Array(4 * GALAXY_LIGHT_GROUPS);
  if (shear) turn.set(shear.turn.slice(0, 16));
  mixture.groups.forEach((group, i) => groupRows.set([...group.centre, group.softRadius], 4 * i));
  const bubble = dustOn && (p.localBubble ?? 0) > 0 && read(GasParams.float('bubble1', 'on')) > 0;
  const cavity = bubble ? localCavity(k, p.localIsm ?? 1, p.localBubble) : new Float32Array(8), wall = cavity[3]! * cavity[7]!;
  if (bubble) ctx.gas!.solarLayer ??= solarLayer(ctx.gas!);
  const solar = vtSolarLayer(ctx) ?? { amp: [0, 0, 0, 0], plane: 0, heights: [0.015, 0.025, 0.05] };
  const lifted = gp ? read(GasParams.float('misc', 'lifted')) : 0.1, digHeight = gp ? read(GasParams.float('misc', 'digHeight')) : 0.2;
  const rMin = gp ? read(GasParams.float('geom', 'rMin')) : 0.005, lnSpan = gp ? read(GasParams.float('geom', 'lnSpan')) : 6;
  const lens = p.bar > 0.1;
  GalaxyHead.write({
    place: { radiusLimit: radius, halfZ, dustOn: dustOn ? 1 : 0, style: (accepted ? GALAXY_STYLE_ACCEPTED : 0) | (lens ? GALAXY_STYLE_LENS : 0) },
    gasGeom: { rMin, lnSpan, nR: gas ? side : 1, nPhi: gas ? side : 1 },
    gasMisc: { liftedHeight: lifted, digHeight, dustRise: accepted ? 0 : DUST_RISE_KPC / k, clouds: clouds.halves.length / 3 },
    maps: { gasMap: firsts[0]!, gasAux: firsts[1]!, starMap: firsts[2]!, layerMap: firsts[3]! },
    mapSizes: { gasMips: gasMap.mipCount, starSize: side, starMips: stars.mipCount, layerSize: LAYER_SIDE },
    mapExtents: { starHalf: STAR_HALF, layerHalf: LAYER_HALF, calmBase: accepted ? 0 : CALM, calmLoss: accepted || !gp ? 0 : calmLoss(gp, k) },
    parts: { threads: firsts[4]!, shadow: firsts[5]!, clouds: firsts[6]!, groups: mixture.groups.length },
    shadowDims: { ...GALAXY_SHADOW, halfXy: shadowXy },
    shadowExt: { halfZ: shadowZ, haloMass: haloMsun / 1e12, haloRadius: Math.max(4.8, radius), haloPlaneZ: 0 },
    haloDust: { haloHeight: 0.78, haloExtentZ: 1.15, haloStrength: dustOn ? HALO_DUST * (p.dust ?? 1) : 0, haloFreq: 0.34 },
    bubble0: { cx: cavity[0]!, cy: cavity[1]!, cz: cavity[2]!, radius: cavity[3]! },
    bubble1: { north: cavity[4]!, south: cavity[6]!, shell: wall, on: bubble ? 1 : 0 },
    solar0: { ampH2: solar.amp[0]!, ampCold: solar.amp[1]!, ampWarm: solar.amp[2]!, ampLifted: solar.amp[3]! },
    solar1: { planeZ: solar.plane, hH2: solar.heights[0]!, hCold: solar.heights[1]!, hWarm: solar.heights[2]! },
    solar2: { wallScale: wall, blendRadius: cavity[3]!, winding: ctx.winding, shearMaxR: shear ? shear.maxR / k : 1 },
    gamerScale: { topPeriod: field[0]!, ratio: field[1]!, shear: field[2]!, vertical: field[3]! },
    gamerShape: { strengthOn: field[4]!, coreRadius: field[5]!, driveFull: field[6]!, driveSmall: field[7]! },
    gamerPhase: { phaseX: field[8]!, phaseY: field[9]!, phaseZ: field[10]!, flatMode: field[11]! },
    gamerAmp: field.subarray(12, 28),
    gamerMeta: { alpha: field[28]!, octaveRms: field[29]!, decay: field[30]!, filamentBands: 0 },
    shearTurn: turn,
    stellarBar: {
      cosBar: pattern[0]!, sinBar: pattern[1]!, barLen: pattern[2]!,
      barMinor: p.barLen * (accepted ? p.barWidth ?? 0.066 : clamp(p.barWidth ?? BAR_Q, 0.15, 0.8)),
    },
    stellarBulge: { bulgeRe: pattern[4]!, bulgeFlat: pattern[5]!, sersicN: pattern[6]!, bpPseudobulge: pattern[7]! },
    stellarDisc: { height: Math.max(0.01, pattern[11]!), warpStrength: p.warpStrength ?? 0, warpAngleRad: (p.warpAngleDeg ?? 0) * Math.PI / 180 },
    bulgeFit: { bn: pattern[16]!, slope: pattern[17]!, norm: pattern[18]!, floorNorm: pattern[PATTERN_FIT + 3]! },
    haloGeom: { haloRe: pattern[PATTERN_FIT]!, haloFlat: pattern[PATTERN_FIT + 1]!, haloN: pattern[PATTERN_FIT + 2]! },
    haloFit: { bn: pattern[PATTERN_FIT + 4]!, slope: pattern[PATTERN_FIT + 5]!, norm: pattern[PATTERN_FIT + 6]!, floorNorm: pattern[PATTERN_FIT + 7]! },
    lensParams: { lensRadius: Math.max(0.15, 0.82 * p.barLen), lensShare: lens ? 0.28 : 0 },
    groups: groupRows,
    gasRows: profile,
  }, rows);

  const peaks: GalaxyPeaks = {
    rMin, lnSpan, lifted, digHeight, dustOn, heights: profile,
    most: gas ? peakLevels(gas.map, gas.aux, side) : peakLevels(new Float32Array(4 * 64 * 64), new Float32Array(4 * 64 * 64), 64),
    cloudHalves: clouds.halves,
    cloudCentres: Float32Array.from({ length: clouds.halves.length }, (_, i) => clouds.rows[16 * Math.floor(i / 3) + i % 3]!),
    ...bubble ? { solar: {
      x: cavity[0]!, y: cavity[1]!, reach: 2 * cavity[3]!,
      most: solar.amp.reduce((sum, amp, i) => sum + amp * (i < 3 ? 0.4534498 / solar.heights[i]! : 0.5 / lifted), 0),
    } } : {},
  };
  return { side, shadowed, lum: p.intrinsicLum1e6LsunR, rows, mixture, peaks, radius, halfZ };
}
