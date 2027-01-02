import { each } from '../../../../core/math/geometry/components';
import { len, scale, sub, type Vector3 } from '../../../../core/math/vec';
import { lightSpeedMS, parsecM } from '../../../../core/physics/constants';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../core/physics/light/planck';
import { REC709_LUMA } from '../../../../core/physics/light/srgb.twin';
import { failed, succeeded } from '../../../../core/result';
import type { LightScene, Projection } from '../../../../engine/render/picture/contract';
import { inWatts, type Channels } from '../../../../engine/render/picture/bands';
import type { Sight } from '../../../../engine/render/picture/projection';
import { LAYER_TEXELS, layers } from '../../../../engine/render/worlds/layers';
import { limbDarkening, type Sphere } from '../../../../engine/simulate/worlds/scene';
import { SOURCE, type SunNow } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import { ASTROPHAGE_CELL } from '../../../../makers/life/star-life/constants';
import { takenShare, warmthRadiance } from '../../../../makers/life/star-life/cell/light';
import { MAT, softAt, type MatForm, type MatStar } from '../../../../makers/life/star-life/growth/mat';
import { apart } from '../../../../universe/systems/stars/feeding/record';
import { shellRadius } from '../../../../universe/systems/stars/nova';
import type { Answer } from '../../../../universe/address/faces';
import { showsHot, showsLine } from '../corona/lines';
import { FEED_OFFSETS, feedingRows } from '../feeding/index';
import { APART, type FedLook, type Turn } from '../feeding/take-over';
import { leaves } from '../flares';
import { gasRows } from '../gas/star';
import { giantRows } from '../giant/index';
import { crustAsk, neutronRows } from '../neutron/index';
import { CRUST } from '../neutron/crust';
import { sunRows } from '../sun';
import { unspotted } from '../sun/sunspots';
import type { StarTableCache } from './cache';
import {
  packCmeThreadPass,
  packEuvCoronaRows,
  packEuvThreadPass,
  packHAlphaThreadPass,
  packNovaThreadPass,
  packPetrovaThreadPass,
  packPulsarWebThreadPass,
  packWhiteCoronaRows,
  starEruptions,
  type ThreadPassData,
} from './corona-pack';
import { packPulsarWebRows, pulsarWebSeedBuffer, type PulsarWebSeedBuffer } from './pulsar-web';
import { sphereFromRecord, type StarPictureRecord } from './records';

export const STAR_HEADER_VEC4S = 16;
export const MAX_RESOLVED_STARS = 16;
export const RESOLVED_DISC_PX = 1.5;
// source: OURS, the maps of a fed star are asked for from sixteen times as far as they are seen
const FEEDING_SHOWN_PX = 4, FEEDING_AHEAD_PX = FEEDING_SHOWN_PX / 16;

export const STAR_FLAG_SUN = 1 << 0;
export const STAR_FLAG_HALPHA = 1 << 1;
export const STAR_FLAG_CORONA_EUV = 1 << 2;
export const STAR_FLAG_CORONA_WHITE = 1 << 3;
export const STAR_FLAG_GIANT = 1 << 4;
export const STAR_FLAG_GAS = 1 << 5;
export const STAR_FLAG_NEUTRON = 1 << 6;
export const STAR_FLAG_FEEDING = 1 << 7;
export const STAR_FLAG_NOVA_SHELL = 1 << 8;
export const STAR_FLAG_PULSAR_WEB = 1 << 9;
export const STAR_FLAG_STAR_LIFE = 1 << 10;
export const STAR_FLAG_SIMPLE_CORONA = 1 << 11;
export const STAR_FLAG_THREADS = 1 << 12;
export const STAR_FLAG_GOES = 1 << 13;
export const STAR_FLAG_COMES = 1 << 14;

export interface StarInput {
  readonly record: StarPictureRecord;
  readonly sight: Sight;
  readonly frame: number;
  readonly unitM: number;
  readonly emitterId: number;
  readonly occulter?: readonly [number, number];
  readonly laid: SunNow | undefined;
}

export function reachPxOf({ record, sight }: Pick<StarInput, 'record' | 'sight'>, focalPx: number): number {
  const distanceM = len(sub(record.positionM, sight.eye)), reachM = record.radiusM * record.reachRadii;
  return focalPx * (reachM / Math.max(distanceM - reachM, record.radiusM * 0.1));
}

export interface PackedStars {
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
  readonly starCount: number;
  readonly wm2PerNmgy: Vec3;
  readonly addresses: readonly string[];
  readonly flags: number;
  readonly comesShare: number;
  readonly told: string;
  readonly ways: readonly number[];
  readonly distancesM: readonly number[];
  readonly emitterIds: readonly number[];
  readonly headers: Float32Array<ArrayBuffer>;
  readonly tables: Float32Array<ArrayBuffer>;
  readonly threadPass?: ThreadPassData;
  readonly webSeeds?: PulsarWebSeedBuffer;
  readonly webKey?: string;
}

const f32Word = new Float32Array(1);
const u32Word = new Uint32Array(f32Word.buffer);
function u32Bits(value: number): number {
  u32Word[0] = value >>> 0;
  return f32Word[0]!;
}

const NMGY_W_M2_HZ = 3.631e-32;
const CRUST_LAYERS = Math.ceil((CRUST.rows * CRUST.columns) / 4 / LAYER_TEXELS);
// source: CIE D65 daylight white reference temperature (6500 K) for neutral display presentation
const DAYLIGHT_K = 6500;

export function meanDiscRadianceNmgy(temperatureK: number, bands: Bands): Vec3 {
  return each(c => {
    let sum = 0;
    for (const [um, weight] of bands.channels[c]!) {
      sum += weight * leaves(temperatureK, um, bands.z);
    }
    return sum;
  });
}

export const meanDiscWm2Sr = (temperatureK: number, channels: Channels): Vec3 => inWatts(channels, meanDiscRadianceNmgy(temperatureK, channels.bands));

export function daylightWhiteBalance(channels: Channels): Vec3 {
  const refNmgy = each(c => channels.bands.channels[c]!.reduce((s, [um, w]) => s + w * radiance(DAYLIGHT_K, um, channels.bands.z), 0));
  const refWm2 = inWatts(channels, refNmgy);
  const lum = REC709_LUMA[0]! * refWm2[0] + REC709_LUMA[1]! * refWm2[1] + REC709_LUMA[2]! * refWm2[2];
  if (!(lum > 0 && refWm2[0] > 0 && refWm2[1] > 0 && refWm2[2] > 0)) return [1, 1, 1];
  const ratios = each(c => refWm2[c]! / lum);
  if (Math.max(...ratios) / Math.min(...ratios) > 50) return [1, 1, 1];
  return each(c => lum / refWm2[c]!);
}

export function meanLimbCoefficient(temperatureK: number, bands: Bands): number {
  let num = 0;
  let den = 0;
  for (let c = 0; c < 3; c++) {
    for (const [um, weight] of bands.channels[c]!) {
      num += weight * limbDarkening(temperatureK, um, bands.z);
      den += weight;
    }
  }
  return Math.min(0.95, Math.max(0.05, num / Math.max(den, 1e-30)));
}

function starCameraFromSight(sight: Sight): (point: Vector3) => Vector3 {
  return point => {
    const cam = sight.camera(point);
    return [cam[0], -cam[1], -cam[2]];
  };
}

function unitVec(v: readonly number[]): Vector3 {
  const norm = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / norm, v[1]! / norm, v[2]! / norm];
}

function starLifeBandTerms(
  petrovaPowerW: number,
  radiusM: number,
  bands: Bands,
): { readonly taken: Vec3; readonly warmthNmgy: Vec3; readonly petrovaNmgy: Vec3 } {
  const areaM2 = 4 * Math.PI * radiusM * radiusM;
  const taken: Vec3 = [0, 0, 0];
  const warmthNmgy: Vec3 = [0, 0, 0];
  const petrovaNmgy: Vec3 = [0, 0, 0];
  const lineUm = ASTROPHAGE_CELL.driveLineWavelengthM * 1e6;
  const lineHalfUm = Math.max(0.5, lineUm * ASTROPHAGE_CELL.driveLineWidthRatio * 0.5);
  for (let c = 0; c < 3; c++) {
    let wSum = 0;
    let takeSum = 0;
    let warmSum = 0;
    let petSum = 0;
    for (const [um, weight] of bands.channels[c]!) {
      const restUm = um / (1 + bands.z);
      wSum += weight;
      takeSum += weight * takenShare(restUm, ASTROPHAGE_CELL);
      const bLambda = warmthRadiance(restUm, 1, ASTROPHAGE_CELL);
      const bNu = bLambda * ((restUm * 1e-6) ** 2) / lightSpeedMS;
      warmSum += weight * (bNu / NMGY_W_M2_HZ) / ((1 + bands.z) ** 3);
      if (Math.abs(restUm - lineUm) <= lineHalfUm) {
        const dNu = (lightSpeedMS / (lineUm * 1e-6)) * Math.max(ASTROPHAGE_CELL.driveLineWidthRatio, 0.02);
        const surfRadiance = (petrovaPowerW / Math.max(areaM2 * Math.PI, 1)) / Math.max(dNu * NMGY_W_M2_HZ, 1e-30);
        petSum += weight * surfRadiance;
      }
    }
    taken[c] = wSum > 0 ? takeSum / wSum : 1;
    warmthNmgy[c] = warmSum;
    petrovaNmgy[c] = petSum;
  }
  return { taken, warmthNmgy, petrovaNmgy };
}

class TableArena {
  private chunks: Float32Array[] = [];
  private totalVec4 = 1;

  constructor() {
    this.chunks.push(new Float32Array(4));
  }

  append(data: Float32Array): number {
    const offsetVec4 = this.totalVec4;
    const padded = Math.ceil(data.length / 4);
    if (padded * 4 === data.length) {
      this.chunks.push(data);
    } else {
      const copy = new Float32Array(padded * 4);
      copy.set(data);
      this.chunks.push(copy);
    }
    this.totalVec4 += padded;
    return offsetVec4;
  }

  finish(): Float32Array<ArrayBuffer> {
    const out = new Float32Array(this.totalVec4 * 4);
    let cursor = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, cursor);
      cursor += chunk.length;
    }
    return out;
  }
}

// source: OURS, a donor that the gas of a pair has taken in is no star of its own
const HIDDEN = -1;
const sidesOf = ({ stands, comes }: Turn): readonly (readonly [look: FedLook, side: number])[] =>
  comes ? [[stands, STAR_FLAG_GOES], [comes, STAR_FLAG_COMES]] : [[stands, 0]];

export function packStars(
  inputs: readonly StarInput[],
  view: Projection,
  channels: Channels,
  cache: StarTableCache,
  immediate = false,
): Answer<PackedStars> {
  const { width, height, focalPx } = view;
  if (!(width > 0 && height > 0 && focalPx > 0)) {
    return failed({ kind: 'outside-law', law: 'star-picture', says: 'Supply positive image dimensions and focal length.' });
  }
  const bands = channels.bands;
  const turns = new Map<string, Turn>(), donors = new Map<string, number>();
  for (const input of inputs) {
    const feeding = input.record.traits.feeding;
    if (!feeding) continue;
    const starCam = starCameraFromSight(input.sight);
    const distM = len(starCam(sub(input.record.positionM, input.sight.eye)));
    if (!(distM > 0)) continue;
    const sepM = apart(feeding.look.feeds);
    const apartPx = (sepM / distM) * focalPx;
    if (apartPx < (immediate ? FEEDING_SHOWN_PX : FEEDING_AHEAD_PX)) continue;
    const sphere = sphereFromRecord(input.record);
    const built = cache.feedingFor(sphere, immediate), wanted = apartPx >= FEEDING_SHOWN_PX ? built?.look : APART;
    const turn = immediate ? { stands: wanted ?? APART, share: 0 } : cache.takeOver.of(input.record.address, wanted);
    turns.set(input.record.address, turn);
    donors.set(`${input.record.galaxyAddress}|${feeding.companion.id}`, sidesOf(turn).filter(([look]) => !look.maps).reduce((flags, [, side]) => flags | side, turn.stands.maps && (!turn.comes || turn.comes.maps) ? HIDDEN : 0));
  }

  const candidates: {
    readonly input: StarInput;
    readonly posStarCam: Vector3;
    readonly distM: number;
    readonly radiusPx: number;
    readonly reachPx: number;
    readonly starCam: (v: Vector3) => Vector3;
    readonly side: number;
    readonly look?: FedLook;
  }[] = [];

  for (const input of inputs) {
    const starCam = starCameraFromSight(input.sight);
    const rel = sub(input.record.positionM, input.sight.eye);
    const posStarCam = starCam(rel);
    const distM = len(posStarCam);
    if (!(distM > 0)) continue;
    const reachM = input.record.radiusM * input.record.reachRadii;
    if (-posStarCam[2] + reachM <= 0) continue;
    const ratio = Math.min(0.999999, input.record.radiusM / distM);
    const radiusPx = focalPx * (input.record.radiusM / Math.max(distM, 1)) / Math.sqrt(Math.max(1e-12, 1 - ratio * ratio));
    const reachPx = reachPxOf(input, focalPx);
    if (reachPx < RESOLVED_DISC_PX) continue;
    const turn = turns.get(input.record.address), donor = donors.get(`${input.record.galaxyAddress}|${input.record.id}`) ?? 0;
    for (const [look, side] of turn ? sidesOf(turn) : [[undefined, donor] as const]) candidates.push({ input, posStarCam, distM, radiusPx, reachPx, starCam, side, look });
  }

  candidates.sort((a, b) => a.distM - b.distM);
  const chosen = candidates.filter(({ side }) => side !== HIDDEN).slice(0, MAX_RESOLVED_STARS);
  // source: OURS, each star once that has its light in the picture, also one that the gas of a pair has taken in
  const bodies = candidates.filter(({ input, side }, i) => candidates.findIndex(other => other.input === input) === i && (side === HIDDEN || chosen.some(one => one.input === input)));
  const headers = new Float32Array(Math.max(1, chosen.length) * STAR_HEADER_VEC4S * 4);
  const arena = new TableArena();
  const isEuv = showsHot(bands);
  const isHAlpha = showsLine(bands);
  let threadPass: ThreadPassData | undefined;
  let webSeeds: PulsarWebSeedBuffer | undefined;
  let webKey: string | undefined;
  let everyFlag = 0;

  for (let slot = 0; slot < chosen.length; slot++) {
    const { input, posStarCam, distM, radiusPx, starCam, side, look } = chosen[slot]!;
    const rec = input.record;
    const sphere: Sphere = sphereFromRecord(rec);
    const dirStarCam = unitVec(posStarCam);
    const ahead = -posStarCam[2] > 0;
    const atX = ahead ? posStarCam[0] / -posStarCam[2] : 0;
    const atY = ahead ? posStarCam[1] / -posStarCam[2] : 0;
    const limb = meanLimbCoefficient(rec.temperatureK, bands);
    const meanNmgy = meanDiscRadianceNmgy(rec.temperatureK, bands);
    const centerGlowNmgy: Vec3 = each(c => meanNmgy[c]! / (1 - limb / 3));

    const viewDir = (v: readonly number[]): Vector3 => starCam([v[0]!, v[1]!, v[2]!]);
    const ax0 = viewDir(rec.axes.slice(0, 3));
    const ax1 = viewDir(rec.axes.slice(3, 6));
    const ax2 = viewDir(rec.axes.slice(6, 9));

    let flags = side;
    let sunOff = 0;
    let coronaOff = 0;
    let giantOff = 0;
    let gasOff = 0;
    let neutronOff = 0;
    let feedingOff = 0;
    let webOff = 0;
    let webRadiusM = 0;
    let webReach = 0;
    let webAx0: Vector3 = ax0;
    let webAx1: Vector3 = ax1;
    let webAx2: Vector3 = ax2;
    let starLogShift = 0;
    let sunNowBuilt: SunNow | undefined;

    if (rec.traits.feeding && look?.maps) {
      const { star, flow } = look.maps, pair = cache.pairFor(sphere)!;
      const glow = cache.glowScaled(bands);
      const eyeKm = [posStarCam[0] / 1e3, posStarCam[1] / 1e3, posStarCam[2] / 1e3];
      const rows = feedingRows(pair, rec.traits.feeding.look, [slot, slot + 100], viewDir, eyeKm, bands, rec.moment, 2, glow.logShift);
      const feedBuf = new Float32Array(FEED_OFFSETS.all * LAYER_TEXELS * 4);
      feedBuf.set(rows, 0);
      feedBuf.set(glow.rows, FEED_OFFSETS.light * LAYER_TEXELS * 4);
      feedBuf.set(layers(pair.near, 3), FEED_OFFSETS.near * LAYER_TEXELS * 4);
      feedBuf.set(layers(star.warm, 4), FEED_OFFSETS.warm * LAYER_TEXELS * 4);
      feedBuf.set(layers(star.skin, 49), FEED_OFFSETS.skin * LAYER_TEXELS * 4);
      feedBuf.set(layers(flow.flow, FEED_OFFSETS.all - FEED_OFFSETS.flow), FEED_OFFSETS.flow * LAYER_TEXELS * 4);
      feedingOff = arena.append(feedBuf);
      starLogShift = glow.logShift;
      flags |= STAR_FLAG_FEEDING;
    }

    if (rec.traits.compact && !(flags & STAR_FLAG_FEEDING)) {
      const compact = rec.traits.compact;
      if (compact.star.kind === 'neutron star') {
        const glow = cache.glowScaled(bands);
        const ask = crustAsk(compact, rec.moment);
        const crust = ask ? cache.crustFor(ask, immediate) : undefined;
        const eyeM = [posStarCam[0], posStarCam[1], posStarCam[2]];
        const rows = neutronRows(sphere, slot, viewDir, bands, rec.moment, 0, !!crust, eyeM, 4 / focalPx, glow.logShift);
        const totalLayers = 2 + (crust ? CRUST_LAYERS : 0);
        const nsBuf = new Float32Array(totalLayers * LAYER_TEXELS * 4);
        nsBuf.set(rows, 0);
        nsBuf.set(glow.rows, LAYER_TEXELS * 4);
        if (crust) nsBuf.set(layers(crust.heat, CRUST_LAYERS), 2 * LAYER_TEXELS * 4);
        neutronOff = arena.append(nsBuf);
        starLogShift = glow.logShift;
        flags |= STAR_FLAG_NEUTRON;
      }
    }

    if (rec.traits.gas && !(flags & (STAR_FLAG_FEEDING | STAR_FLAG_NEUTRON))) {
      const glow = cache.glowScaled(bands);
      const rows = gasRows(sphere, slot, viewDir, bands, rec.moment, glow.logShift);
      const gasBuf = new Float32Array(2 * LAYER_TEXELS * 4);
      gasBuf.set(rows, 0);
      gasBuf.set(glow.rows, LAYER_TEXELS * 4);
      gasOff = arena.append(gasBuf);
      starLogShift = glow.logShift;
      flags |= STAR_FLAG_GAS;
    }

    if (rec.traits.giant && !(flags & (STAR_FLAG_FEEDING | STAR_FLAG_NEUTRON | STAR_FLAG_GAS))) {
      const rows = giantRows(sphere, slot, viewDir, bands, { time: rec.moment });
      giantOff = arena.append(rows);
      flags |= STAR_FLAG_GIANT;
    }

    if (rec.traits.photosphere && !(flags & (STAR_FLAG_FEEDING | STAR_FLAG_NEUTRON | STAR_FLAG_GAS | STAR_FLAG_GIANT))) {
      const meanSphere = { ...sphere, radiusM: rec.meanRadiusM, temperatureK: rec.meanTemperatureK };
      const beat = rec.temperatureK / rec.meanTemperatureK, laid = input.laid ?? unspotted(meanSphere);
      const now = beat === 1 ? laid : { ...laid, t0: laid.t0 * beat };
      sunNowBuilt = now;
      const table = cache.sunTableFor(meanSphere, rec.temperatureK, bands, immediate);
      let combedHAlpha = false;
      if (input.laid && isHAlpha && !threadPass && radiusPx >= 8) {
        const eyeRadii: Vector3 = [posStarCam[0] / rec.radiusM, posStarCam[1] / rec.radiusM, posStarCam[2] / rec.radiusM];
        const builtPass = packHAlphaThreadPass(
          sphere,
          now,
          rec.moment,
          eyeRadii,
          viewDir,
          width,
          height,
          focalPx,
          (key, ask) => cache.hAlphaCurvesFor(key, ask, immediate),
        );
        if (builtPass) {
          threadPass = builtPass;
          combedHAlpha = true;
          flags |= STAR_FLAG_THREADS;
        }
      }
      const rows = sunRows(sphere, now, rec.moment, slot, viewDir, table.asks, table.light, bands, combedHAlpha);
      sunOff = arena.append(rows);
      flags |= STAR_FLAG_SUN;
      if (isHAlpha) flags |= STAR_FLAG_HALPHA;

      if (isEuv) {
        const coRows = packEuvCoronaRows(sphere, now, rec.moment, slot, viewDir, bands);
        coronaOff = arena.append(coRows);
        flags |= STAR_FLAG_CORONA_EUV;
        if (input.laid && !threadPass && radiusPx >= 4) {
          const eyeRadii: Vector3 = [posStarCam[0] / rec.radiusM, posStarCam[1] / rec.radiusM, posStarCam[2] / rec.radiusM];
          const builtPass = packEuvThreadPass(
            sphere,
            now,
            rec.moment,
            eyeRadii,
            viewDir,
            bands,
            width,
            height,
            focalPx,
            ask => cache.euvThreadsFor(ask, immediate),
          );
          if (builtPass) {
            threadPass = builtPass;
            flags |= STAR_FLAG_THREADS;
          }
        }
      } else if (!isHAlpha && (input.occulter || rec.traits.photosphere.look.mask || rec.traits.photosphere.look.thrown || radiusPx >= 12)) {
        const lines = input.laid && cache.whiteCoronaLines(rec.address, now, immediate);
        if (lines) {
          const eruptions = starEruptions(sphere, now, rec.moment);
          const coRows = packWhiteCoronaRows(
            sphere,
            now,
            rec.moment,
            slot,
            viewDir,
            centerGlowNmgy,
            lines,
            eruptions,
            input.occulter ?? rec.traits.photosphere.look.mask ?? [0, 0],
          );
          coronaOff = arena.append(coRows);
          flags |= STAR_FLAG_CORONA_WHITE;
          if (!threadPass && eruptions.length > 0) {
            const eyeRadii: Vector3 = [posStarCam[0] / rec.radiusM, posStarCam[1] / rec.radiusM, posStarCam[2] / rec.radiusM];
            const builtPass = packCmeThreadPass(sphere, eruptions, eyeRadii, viewDir, width, height, focalPx,
              ask => cache.ropeFor(rec.address, ask, immediate));
            if (builtPass) {
              threadPass = builtPass;
              flags |= STAR_FLAG_THREADS;
            }
          }
        } else {
          flags |= STAR_FLAG_SIMPLE_CORONA;
        }
      } else if (!isHAlpha) {
        flags |= STAR_FLAG_SIMPLE_CORONA;
      }
    }

    if (rec.traits.shell && !threadPass) {
      const shellPx = (shellRadius(rec.traits.shell) / Math.max(distM, 1)) * focalPx;
      if (shellPx >= 2) {
        const made = cache.novaShellFor(rec.traits.shell.seed, immediate);
        if (made) {
          threadPass = packNovaThreadPass(rec.traits.shell, posStarCam, viewDir, bands, width, height, focalPx, made);
          flags |= STAR_FLAG_NOVA_SHELL | STAR_FLAG_THREADS;
        }
      }
    }

    if (rec.traits.pulsarWeb) {
      const web = rec.traits.pulsarWeb;
      webRadiusM = web.radiusPc * parsecM;
      webReach = 1.45 * Math.sqrt(1.35);
      const webPx = (webRadiusM * webReach / Math.max(distM, 1)) * focalPx;
      if (webPx >= 2) {
        let hasWebThreads = false;
        if (!threadPass && webPx >= 12) {
          const made = cache.pulsarWebThreadsFor(web.seed, web.stretch, immediate);
          if (made) {
            const builtPass = packPulsarWebThreadPass(web, rec.axes, posStarCam, viewDir, bands, width, height, focalPx, made, starLogShift);
            if (builtPass) {
              threadPass = builtPass;
              hasWebThreads = true;
              flags |= STAR_FLAG_THREADS;
            }
          }
        }
        const rows = packPulsarWebRows(web, bands, rec.moment, hasWebThreads, starLogShift);
        webOff = arena.append(rows);
        flags |= STAR_FLAG_PULSAR_WEB;
        if (!webSeeds) {
          webSeeds = pulsarWebSeedBuffer(web);
          webKey = `${web.seed}:${web.count}:${web.split}:${web.ageKy.toFixed(3)}`;
        }
      }
    }

    let slMatSeed: number = MAT.seed;
    let slCut = 9e9;
    let slSoft: number = MAT.soft;
    let slDays = 0;
    let slRot = 0;
    let slCoverMean = 0;
    let slSuperSize = 0.043;
    let petR = 0;
    let petG = 0;
    let petB = 0;
    let warmR = 0;
    let warmG = 0;
    let warmB = 0;
    let slTakeR = 1;
    let slTakeG = 1;
    let slTakeB = 1;
    if (rec.traits.starLife && rec.traits.starLife.coverMean > 0) {
      const sl = rec.traits.starLife;
      const terms = starLifeBandTerms(sl.petrovaPowerW, rec.radiusM, bands);
      flags |= STAR_FLAG_STAR_LIFE;
      slRot = sl.stage === 'collapse' ? 1 : 0;
      slSoft = softAt(slRot);
      slDays = (sl.ageYears * 365.25) % 1000;
      slMatSeed = sl.patternSeed ? (sl.patternSeed % 65536) : MAT.seed;
      slCoverMean = sl.coverMean;
      slSuperSize = sunNowBuilt?.laws.super ?? 0.043;
      const matStar: MatStar = {
        field: sunNowBuilt ? { m: sunNowBuilt.m, rss: SOURCE, poles: sunNowBuilt.poles } : { m: [0, 0, 0], rss: SOURCE, poles: [] },
        seed: (rec.seed >>> 0) % 4096,
        super: slSuperSize,
        hours: sunNowBuilt ? (slDays * 24) % 65536 : 0,
      };
      const matForm: MatForm = { seed: slMatSeed, days: slDays, rot: slRot };
      slCut = cache.starLifeCutFor(matStar, matForm, sl.coverMean, slSoft, immediate);
      petR = terms.petrovaNmgy[0];
      petG = terms.petrovaNmgy[1];
      petB = terms.petrovaNmgy[2];
      warmR = terms.warmthNmgy[0];
      warmG = terms.warmthNmgy[1];
      warmB = terms.warmthNmgy[2];
      slTakeR = terms.taken[0];
      slTakeG = terms.taken[1];
      slTakeB = terms.taken[2];
      if (!threadPass && sunNowBuilt && sl.petrovaPowerW > 0 && sl.quarryOrbitAu) {
        const eyeRadii: Vector3 = [posStarCam[0] / rec.radiusM, posStarCam[1] / rec.radiusM, posStarCam[2] / rec.radiusM];
        const builtArc = packPetrovaThreadPass(
          sphere,
          sunNowBuilt,
          sl,
          rec.moment,
          eyeRadii,
          viewDir,
          bands,
          width,
          height,
          focalPx,
          ask => cache.petrovaArcFor(ask, immediate),
        );
        if (builtArc) {
          threadPass = builtArc;
          flags |= STAR_FLAG_THREADS;
        }
      }
    }

    const logGain = starLogShift > 0 ? Math.exp(starLogShift) : 1;
    const starWm2: Vec3 = each(c => channels.wm2PerNmgy[c]! * logGain);

    everyFlag |= flags;
    const base = slot * STAR_HEADER_VEC4S * 4;
    headers.set([dirStarCam[0], dirStarCam[1], dirStarCam[2], distM], base + 0);
    headers.set([rec.radiusM, rec.reachRadii, limb, u32Bits(input.emitterId)], base + 4);
    headers.set([centerGlowNmgy[0], centerGlowNmgy[1], centerGlowNmgy[2], u32Bits(flags)], base + 8);
    headers.set([ax0[0], ax0[1], ax0[2], (rec.seed >>> 0) % 65536], base + 12);
    headers.set([ax1[0], ax1[1], ax1[2], radiusPx], base + 16);
    headers.set([ax2[0], ax2[1], ax2[2], atX], base + 20);
    headers.set([atY, ahead ? 1 : 0, u32Bits(sunOff), u32Bits(coronaOff)], base + 24);
    headers.set([u32Bits(giantOff), u32Bits(gasOff), u32Bits(neutronOff), u32Bits(feedingOff)], base + 28);
    headers.set([u32Bits(webOff), u32Bits(slMatSeed), slCut, slSoft], base + 32);
    headers.set([petR, petG, petB, warmR], base + 36);
    headers.set([warmG, warmB, slDays, slRot], base + 40);
    headers.set([starWm2[0], starWm2[1], starWm2[2], slCoverMean], base + 44);
    headers.set([slSuperSize, slTakeR, slTakeG, slTakeB], base + 48);
    headers.set([webAx0[0], webAx0[1], webAx0[2], webRadiusM], base + 52);
    headers.set([webAx1[0], webAx1[1], webAx1[2], webReach], base + 56);
    headers.set([webAx2[0], webAx2[1], webAx2[2], 0], base + 60);
  }

  return succeeded({
    width,
    height,
    focalPx,
    starCount: chosen.length,
    wm2PerNmgy: channels.wm2PerNmgy,
    addresses: chosen.map(item => item.input.record.address),
    flags: everyFlag,
    comesShare: immediate ? 0 : cache.takeOver.share,
    told: immediate ? '' : cache.takeOver.told,
    ways: bodies.flatMap(({ input: { record: { axes } }, posStarCam, starCam }) => [unitVec(posStarCam), ...[0, 3, 6].map(at => starCam([axes[at]!, axes[at + 1]!, axes[at + 2]!]))].flat()),
    distancesM: bodies.map(({ distM }) => distM),
    emitterIds: bodies.map(({ input }) => input.emitterId),
    headers,
    tables: arena.finish(),
    ...(threadPass && { threadPass }),
    ...(webSeeds && { webSeeds, webKey }),
  });
}

export interface StarRays { readonly round: number; readonly rounds: number; readonly firstRow: number; readonly firstColumn: number }
export function starComposeUniformWords(packed: PackedStars, { round, rounds, firstRow, firstColumn }: StarRays = { round: 0, rounds: 1, firstRow: 0, firstColumn: 0 }): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(16);
  const floats = new Float32Array(words.buffer);
  words[0] = packed.width;
  words[1] = packed.height;
  words[2] = packed.starCount;
  words[3] = packed.threadPass ? 1 : 0;
  floats[4] = packed.focalPx;
  floats[5] = packed.wm2PerNmgy[0];
  floats[6] = packed.wm2PerNmgy[1];
  floats[7] = packed.wm2PerNmgy[2];
  words.set([firstRow, round, rounds, firstColumn], 8);
  floats[12] = packed.comesShare;
  return words;
}

export function addStarLampsAndFallback(
  inputs: readonly StarInput[],
  scene: LightScene,
  channels: Channels,
): void {
  const { focalPx } = scene.view;
  const drawn = new Set([...scene.hitEmitters, ...[...scene.points, ...scene.framePoints].map(point => point.emitterId)]);
  for (const input of inputs) {
    const rec = input.record;
    const centreM = input.sight.camera(sub(rec.positionM, input.sight.eye));
    const distM = len(centreM);
    if (!(distM > 0)) continue;
    const meanWm2Sr = meanDiscWm2Sr(rec.temperatureK, channels);
    const areaM2 = 4 * Math.PI * rec.radiusM * rec.radiusM;
    const powerW: Vec3 = each(c => Math.PI * areaM2 * meanWm2Sr[c]!);
    scene.addLamp({
      address: rec.address,
      emitterId: input.emitterId,
      positionM: centreM,
      powerW,
    });
    if (drawn.has(input.emitterId)) continue;
    const ratio = Math.min(0.999999, rec.radiusM / distM);
    const radiusPx = focalPx * (rec.radiusM / distM) / Math.sqrt(Math.max(1e-12, 1 - ratio * ratio));
    if (radiusPx < RESOLVED_DISC_PX) continue;
    // source: OURS, the even disc stands in the frame of its system, so that a table made for another view has it where it belongs
    scene.add({ kind: 'frame-point', address: rec.address, emitterId: input.emitterId, frame: input.frame, position: scale(rec.positionM, 1 / input.unitM), unitM: input.unitM, radiusM: rec.radiusM, powerW });
  }
}
