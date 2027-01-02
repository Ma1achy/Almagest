import { catalogueOf } from '../../../../universe/catalogue/shared';
import { BoundedMap } from '../../../../core/memory/cache';
import { nextTurn } from '../../../../core/workers/turn';
import { cross, dot, len, unit, type Vector3 } from '../../../../core/math/vec';
import { lightSpeedUmS, parsecM, planckJs } from '../../../../core/physics/constants';
import { defaultCosmology } from '../../../../core/physics/cosmology';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { NOW, placeOf, type Sky } from '../../../../universe/catalogue/index';
import { KNOTS, type Vec3 } from '../../../../universe/interface';
import { readEntries, unresolved, type Seen } from '../../../../universe/sky/index';
import type { LightScene } from '../../../../engine/render/picture/contract';
import { CLUMPY_BY_KIND, fluxOf } from './beam';
import { writeRadianceGrid } from './grid';
import { DEEP, WEIGHT } from '../deep';
import { clumps } from '../gas/young/stars';
import { earlyHash } from '../gas/young/noise.twin';
import { applyGlareRgba, blurBandSeparable, EARLY_GLARE_RECORD } from '../shaders/glare';

// source: 1 nJy = 1e-35 W m^-2 Hz^-1; 1 rad = 206264.806247 arcsec; FWHM / sigma = 2 * sqrt(2 ln 2) = 2.35482.
const ARCSEC_PER_RAD = 206264.806247;
const W_M2_HZ_PER_NJY = 1e-35;
const FWHM_OVER_SIGMA = 2.35482;
const CONE_SLICE_CACHE = new BoundedMap<string, readonly Seen[]>(128);

export interface TelescopeExposureRecord {
  readonly exposureS: number;
  readonly apertureAreaM2: number;
  readonly throughput: readonly [number, number, number];
  readonly wavelengthsUm: readonly [number, number, number];
  readonly bandwidthFraction: readonly [number, number, number];
  readonly readNoiseE: number;
  readonly zodiBackgroundNJyArcsec2: readonly [number, number, number];
  readonly psfFwhmArcsec: readonly [number, number, number];
  readonly glareShare: number;
  readonly fovArcsec: number;
  readonly faintFluxLimit: number;
  readonly maxRedshift: number;
  readonly nearMpc: number;
  readonly sliceMpc: number;
  readonly filmExposure: number;
  readonly saturation: number;
}

// source: Rigby et al. (2023) JWST NIRCam F444W / F200W / F090W+F115W and cloud/early-universe scenes.py (_deep), 600 s (10-minute) space telescope deep field.
export const SPACE_TELESCOPE_10MIN: TelescopeExposureRecord = {
  exposureS: 600,
  apertureAreaM2: 25.4,
  throughput: [0.38, 0.42, 0.36],
  wavelengthsUm: [4.44, 2.0, 1.025],
  bandwidthFraction: [0.23, 0.23, 0.22],
  readNoiseE: 12,
  zodiBackgroundNJyArcsec2: [48, 34, 22],
  psfFwhmArcsec: [0.145, 0.075, 0.05],
  glareShare: 0.02,
  fovArcsec: DEEP.arcsec,
  faintFluxLimit: DEEP.faint,
  maxRedshift: DEEP.z,
  nearMpc: DEEP.near,
  sliceMpc: DEEP.piece,
  filmExposure: 0.3,
  saturation: 1.45,
};

export interface DeepFieldAsk {
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly apexMpc?: Vector3;
  readonly axis?: Vector3;
  readonly telescope?: TelescopeExposureRecord;
  readonly hiddenAddresses?: ReadonlySet<string>;
  readonly chiRange?: readonly [number, number];
  readonly maxSlices?: number;
  readonly resolvedOnlyInGrid?: boolean;
  readonly meanTable?: Float32Array;
}

export interface DeepFieldGalaxy {
  readonly address: string;
  readonly redshift: number;
  readonly distanceMpc: number;
  readonly px: number;
  readonly py: number;
  readonly radiusPx: number;
  readonly axisRatio: number;
  readonly rollRad: number;
  readonly fluxNJy: readonly [number, number, number];
  readonly irradianceWm2: readonly [number, number, number];
}

export interface DeepFieldPicture {
  readonly width: number;
  readonly height: number;
  readonly exposureS: number;
  readonly galaxies: readonly DeepFieldGalaxy[];
  readonly maxRedshift: number;
  readonly highZCount: number;
  readonly unresolvedWm2Sr: Vector3;
  readonly noiseSigmaNJy: readonly [number, number, number];
  readonly radianceNJyPerPx: Float32Array;
  readonly radianceWm2Sr: Float32Array;
  readonly filmLinearRgba: Float32Array<ArrayBuffer>;
}

function seededNormal(x: number, y: number, band: number, seed: number): number {
  const u1 = Math.max(1e-7, (earlyHash(x, y, 2 * band + 1, seed) + 0.5) / 4294967296);
  const u2 = (earlyHash(x, y, 2 * band + 2, seed) + 0.5) / 4294967296;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function basisForAxis(axis: Vector3): [Vector3, Vector3, Vector3] {
  const ahead = unit(axis);
  const ref: Vector3 = Math.abs(ahead[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  const right = unit(cross(ref, ahead));
  const up = unit(cross(ahead, right));
  return [right, up, ahead];
}

function bandPhotonsPerNJy(telescope: TelescopeExposureRecord, band: number): number {
  const um = telescope.wavelengthsUm[band]!;
  const nuHz = lightSpeedUmS / um;
  const dNuHz = nuHz * telescope.bandwidthFraction[band]!;
  const photonEnergyJ = planckJs * nuHz;
  return (W_M2_HZ_PER_NJY * dNuHz * telescope.apertureAreaM2 * telescope.throughput[band]! * telescope.exposureS) / photonEnergyJ;
}

function bandWm2PerNJy(telescope: TelescopeExposureRecord, band: number): number {
  const um = telescope.wavelengthsUm[band]!;
  const dNuHz = (lightSpeedUmS / um) * telescope.bandwidthFraction[band]!;
  return W_M2_HZ_PER_NJY * dNuHz;
}

function drawDisc(
  buffer: Float32Array,
  width: number,
  height: number,
  px: number,
  py: number,
  radiusPx: number,
  axisRatio: number,
  rollRad: number,
  fluxR: number,
  fluxG: number,
  fluxB: number,
): void {
  const s = Math.max(radiusPx, 0.45);
  const q = Math.max(axisRatio, Math.min(0.5 / s, 1));
  const reach = Math.min(Math.trunc(5 * s) + 2, 240);
  const ix0 = Math.floor(px) - reach;
  const ix1 = Math.floor(px) + reach;
  const iy0 = Math.floor(py) - reach;
  const iy1 = Math.floor(py) + reach;
  const x0 = Math.max(0, ix0);
  const x1 = Math.min(width - 1, ix1);
  const y0 = Math.max(0, iy0);
  const y1 = Math.min(height - 1, iy1);
  if (x0 > x1 || y0 > y1) return;
  const c = Math.cos(rollRad);
  const n = Math.sin(rollRad);
  const invS2 = 1 / (s * s);
  const invQ2 = 1 / (q * q);
  let norm = 0;
  for (let y = iy0; y <= iy1; y++) {
    const dy = y + 0.5 - py;
    for (let x = ix0; x <= ix1; x++) {
      const dx = x + 0.5 - px;
      const u = dx * c + dy * n;
      const v = -dx * n + dy * c;
      norm += Math.exp(-1.68 * Math.sqrt((u * u + v * v * invQ2) * invS2 + 0.12));
    }
  }
  if (!(norm > 0)) return;
  const scaleFlux = 1 / norm;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - py;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - px;
      const u = dx * c + dy * n;
      const v = -dx * n + dy * c;
      const w = Math.exp(-1.68 * Math.sqrt((u * u + v * v * invQ2) * invS2 + 0.12)) * scaleFlux;
      const o = 3 * (y * width + x);
      buffer[o]! += fluxR * w;
      buffer[o + 1]! += fluxG * w;
      buffer[o + 2]! += fluxB * w;
    }
  }
}

function deepFieldPlan(ask: DeepFieldAsk) {
  const telescope = ask.telescope ?? SPACE_TELESCOPE_10MIN;
  const cosmology = defaultCosmology();
  const apexMpc: Vector3 = ask.apexMpc ?? [0, 0, 0];
  const basis = basisForAxis(ask.axis ?? [1, 0, 0]);
  const aspect = ask.height / ask.width;
  const halfAngleRad = 0.5 * telescope.fovArcsec * Math.hypot(1, aspect) * 1.04 / ARCSEC_PER_RAD;
  const cosHalf = Math.cos(halfAngleRad);
  const farMpc = Math.min(cosmology.comovingMpc(telescope.maxRedshift), ask.chiRange?.[1] ?? Infinity);
  const nearMpc = Math.max(telescope.nearMpc, ask.chiRange?.[0] ?? telescope.nearMpc);
  const totalSlices = Math.max(1, Math.ceil((farMpc - nearMpc) / telescope.sliceMpc));
  const sliceCount = Math.min(totalSlices, ask.maxSlices ?? totalSlices);
  const apex = placeOf(apexMpc as Vec3);
  const ahead = basis[2];
  const sliceKey = (fromMpc: number, toMpc: number) =>
    `${ask.seed}|${apexMpc[0].toFixed(3)},${apexMpc[1].toFixed(3)},${apexMpc[2].toFixed(3)}|${ahead[0].toFixed(5)},${ahead[1].toFixed(5)},${ahead[2].toFixed(5)}|${cosHalf.toFixed(10)}|${fromMpc.toFixed(2)}|${toMpc.toFixed(2)}|${telescope.faintFluxLimit}`;
  return { telescope, cosmology, basis, aspect, cosHalf, farMpc, nearMpc, sliceCount, apex, sliceKey };
}

export async function warmDeepFieldSlices(ask: DeepFieldAsk, sky: Sky = catalogueOf(ask.seed)): Promise<void> {
  const { telescope, basis: [, , ahead], cosHalf, farMpc, nearMpc, sliceCount, apex, sliceKey } = deepFieldPlan(ask);
  for (let slice = 0; slice < sliceCount; slice++) {
    const fromMpc = nearMpc + slice * telescope.sliceMpc;
    const toMpc = Math.min(farMpc, fromMpc + telescope.sliceMpc);
    const key = sliceKey(fromMpc, toMpc);
    if (CONE_SLICE_CACHE.get(key)) continue;
    const list: Seen[] = [];
    for (const entries of sky.stream({
      ...NOW, s: 1, apex, axis: ahead as Vec3, cosHalf, chi: [fromMpc, toMpc], cut: { flux: telescope.faintFluxLimit },
    })) {
      if (entries.count) list.push(...readEntries(entries, apex, 1e5));
      await nextTurn();
    }
    CONE_SLICE_CACHE.set(key, list);
  }
}

export function deepFieldFromCatalogue(ask: DeepFieldAsk, sky: Sky = catalogueOf(ask.seed)): Result<DeepFieldPicture, AnswerFault> {
  const { width, height, seed } = ask;
  if (!(width > 0 && height > 0)) {
    return failed({ kind: 'outside-law', law: 'deep-field', says: 'Supply positive image dimensions.' });
  }
  const telescope = ask.telescope ?? SPACE_TELESCOPE_10MIN;
  if (!(telescope.exposureS > 0 && telescope.apertureAreaM2 > 0 && telescope.fovArcsec > 0)) {
    return failed({ kind: 'outside-law', law: 'deep-field', says: 'Supply positive exposure time, aperture area and field of view.' });
  }
  const { cosmology, basis: [right, up, ahead], aspect, cosHalf, farMpc, nearMpc, sliceCount, apex, sliceKey } = deepFieldPlan(ask);
  const fovWidthArcsec = telescope.fovArcsec;
  const fovHeightArcsec = fovWidthArcsec * aspect;
  const pxArcsec = fovWidthArcsec / width;

  const radianceNJyPerPx = new Float32Array(3 * width * height);
  const galaxies: DeepFieldGalaxy[] = [];
  let maxRedshift = 0;
  let highZCount = 0;
  const wm2PerNJy: [number, number, number] = [
    bandWm2PerNJy(telescope, 0),
    bandWm2PerNJy(telescope, 1),
    bandWm2PerNJy(telescope, 2),
  ];

  for (let slice = 0; slice < sliceCount; slice++) {
    const fromMpc = nearMpc + slice * telescope.sliceMpc;
    const toMpc = Math.min(farMpc, fromMpc + telescope.sliceMpc);
    const key = sliceKey(fromMpc, toMpc);
    const list = CONE_SLICE_CACHE.getOrMake(key, () => {
      const entries = sky.look({
        ...NOW,
        s: 1,
        apex,
        axis: ahead as Vec3,
        cosHalf,
        chi: [fromMpc, toMpc],
        cut: { flux: telescope.faintFluxLimit },
      });
      return readEntries(entries, apex, 1e5);
    });
    for (const seen of list) {
      if (ask.hiddenAddresses?.has(seen.key)) continue;
      const along = dot(seen.at, ahead);
      if (!(along > 0)) continue;
      const mpc = len(seen.at);
      const ux = dot(seen.at, right) / along;
      const uy = dot(seen.at, up) / along;
      const uNorm = 0.5 + ux * ARCSEC_PER_RAD / fovWidthArcsec;
      const vNorm = 0.5 - uy * ARCSEC_PER_RAD / fovHeightArcsec;
      if (uNorm < -0.05 || uNorm > 1.05 || vNorm < -0.05 || vNorm > 1.05) continue;
      const px = uNorm * width;
      const py = vNorm * height;
      const fR = fluxOf(seen, mpc, telescope.wavelengthsUm[0]) * WEIGHT[0];
      const fG = fluxOf(seen, mpc, telescope.wavelengthsUm[1]) * WEIGHT[1];
      const fB = 0.5 * (fluxOf(seen, mpc, 0.9) + fluxOf(seen, mpc, 1.15)) * WEIGHT[2];
      if (!(fR + fG + fB > 0)) continue;
      const halfKpc = Math.max(seen.discKpc * (1 - seen.ball[4]!) + seen.ballKpc * seen.ball[4]!, 1e-3);
      const sizePx = halfKpc * 1e-3 * (1 + seen.z) / mpc * ARCSEC_PER_RAD / pxArcsec;
      const dirToObj = unit(seen.at);
      const face = Math.abs(dot(seen.axis, dirToObj));
      const flat = seen.kind === 3 ? Math.max(0.5, seen.round) : Math.max(0.12, seen.flat);
      const axisRatio = Math.sqrt(flat * flat + (1 - flat * flat) * face * face);
      const rollRad = Math.atan2(dot(seen.axis, right), dot(seen.axis, up));
      const resolved = sizePx > 2.2;
      const clumpy = CLUMPY_BY_KIND[seen.kind] ?? 0.1;
      const clumpShare = resolved ? 0.1 + 0.55 * clumpy : 0;

      if (!ask.resolvedOnlyInGrid || sizePx > 1.2) {
        drawDisc(
          radianceNJyPerPx,
          width,
          height,
          px,
          py,
          sizePx,
          axisRatio,
          rollRad,
          fR * (1 - clumpShare),
          fG * (1 - clumpShare),
          fB * (1 - clumpShare),
        );
      }

      if (resolved && clumpShare > 0) {
        const knotList = clumps({
          id: String((BigInt(seen.name[0] >>> 0) << 32n) | BigInt(seen.name[1] >>> 0)),
          z: seen.z,
          t: cosmology.ageGyr(seen.z),
          re: halfKpc,
          vrot: 150,
          clumpy,
          thick: flat,
          quiet: 0,
          Ms: 0,
          sfr: 0,
          mu: 0,
          settled: 0,
          auv: 0,
          lagn: 0,
          red: 0,
          bar: 0,
          arms: 0,
        });
        const totalWeight = knotList.reduce((acc, row) => acc + row[4]!, 0);
        if (totalWeight > 0) {
          const ca = Math.cos(rollRad);
          const sa = Math.sin(rollRad);
          for (const knot of knotList) {
            const ku = knot[0]! / halfKpc * sizePx;
            const kv = knot[1]! / halfKpc * sizePx * axisRatio;
            const share = (knot[4]! / totalWeight) * clumpShare;
            drawDisc(
              radianceNJyPerPx,
              width,
              height,
              px + ku * ca - kv * sa,
              py + ku * sa + kv * ca,
              Math.max(knot[3]! / halfKpc * sizePx, 0.5),
              1,
              0,
              fR * share * 0.7,
              fG * share,
              fB * share * 1.35,
            );
          }
        }
      }

      if (seen.z > maxRedshift) maxRedshift = seen.z;
      if (seen.z >= 6) highZCount++;
      galaxies.push({
        address: seen.key,
        redshift: seen.z,
        distanceMpc: mpc,
        px,
        py,
        radiusPx: Math.max(sizePx, 0.45),
        axisRatio,
        rollRad,
        fluxNJy: [fR, fG, fB],
        irradianceWm2: [fR * wm2PerNJy[0], fG * wm2PerNJy[1], fB * wm2PerNJy[2]],
      });
    }
  }

  // source: cloud/early-universe scenes.py (_deep) per-band Gaussian telescope PSF convolution.
  blurBandSeparable(radianceNJyPerPx, width, height, [
    telescope.psfFwhmArcsec[0] / FWHM_OVER_SIGMA / pxArcsec,
    telescope.psfFwhmArcsec[1] / FWHM_OVER_SIGMA / pxArcsec,
    telescope.psfFwhmArcsec[2] / FWHM_OVER_SIGMA / pxArcsec,
  ]);

  const pixelAreaArcsec2 = pxArcsec * pxArcsec;
  const pixelSolidAngleSr = (pxArcsec / ARCSEC_PER_RAD) ** 2;
  const surfaceScale = (width / DEEP.wide) ** 2;
  const noiseSigmaNJy: [number, number, number] = [0, 0, 0];
  const photonsPerNJy: [number, number, number] = [
    bandPhotonsPerNJy(telescope, 0),
    bandPhotonsPerNJy(telescope, 1),
    bandPhotonsPerNJy(telescope, 2),
  ];
  for (let b = 0; b < 3; b++) {
    const bgNJy = telescope.zodiBackgroundNJyArcsec2[b]! * pixelAreaArcsec2;
    const bgElectrons = bgNJy * photonsPerNJy[b]!;
    const sigmaElectrons = Math.sqrt(bgElectrons + telescope.readNoiseE * telescope.readNoiseE);
    noiseSigmaNJy[b] = (sigmaElectrons / Math.max(1e-6, photonsPerNJy[b]!)) * WEIGHT[b]!;
  }

  const rawFilmRgba = new Float32Array(4 * width * height);
  const radianceWm2Sr = new Float32Array(3 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      for (let b = 0; b < 3; b++) {
        const signalNJy = radianceNJyPerPx[3 * idx + b]!;
        const shotSigmaNJy = Math.sqrt(Math.max(0, signalNJy) / Math.max(1e-6, photonsPerNJy[b]!));
        const totalSigma = Math.hypot(noiseSigmaNJy[b]!, shotSigmaNJy);
        const noisySurfaceNJy = Math.max(0, (signalNJy + totalSigma * seededNormal(x, y, b, seed)) * surfaceScale + 0.02);
        rawFilmRgba[4 * idx + b] = noisySurfaceNJy;
        radianceWm2Sr[3 * idx + b] = (signalNJy * wm2PerNJy[b]!) / pixelSolidAngleSr;
      }
      rawFilmRgba[4 * idx + 3] = 1;
    }
  }
  const filmLinearRgba = telescope.glareShare > 0
    ? applyGlareRgba(rawFilmRgba, width, height, EARLY_GLARE_RECORD, telescope.glareShare)
    : rawFilmRgba;

  const unresolvedWm2Sr: Vector3 = [0, 0, 0];
  if (ask.meanTable) {
    const eblNmgyArcsec2 = unresolved(ask.meanTable, KNOTS, telescope.wavelengthsUm);
    const arcsec2PerSr = ARCSEC_PER_RAD * ARCSEC_PER_RAD;
    unresolvedWm2Sr[0] = eblNmgyArcsec2[0]! * W_M2_HZ_PER_NMGY * (lightSpeedUmS / telescope.wavelengthsUm[0]) * telescope.bandwidthFraction[0] * arcsec2PerSr;
    unresolvedWm2Sr[1] = eblNmgyArcsec2[1]! * W_M2_HZ_PER_NMGY * (lightSpeedUmS / telescope.wavelengthsUm[1]) * telescope.bandwidthFraction[1] * arcsec2PerSr;
    unresolvedWm2Sr[2] = eblNmgyArcsec2[2]! * W_M2_HZ_PER_NMGY * (lightSpeedUmS / telescope.wavelengthsUm[2]) * telescope.bandwidthFraction[2] * arcsec2PerSr;
  }

  return succeeded({
    width,
    height,
    exposureS: telescope.exposureS,
    galaxies,
    maxRedshift,
    highZCount,
    unresolvedWm2Sr,
    noiseSigmaNJy,
    radianceNJyPerPx,
    radianceWm2Sr,
    filmLinearRgba,
  });
}

const MEAN_CACHE = new WeakMap<Sky, Map<number, Float32Array>>();

export async function loadDeepFieldBackground(
  sky: Sky,
  faintFluxLimit = SPACE_TELESCOPE_10MIN.faintFluxLimit,
): Promise<Float32Array> {
  let byCut = MEAN_CACHE.get(sky);
  if (!byCut) {
    byCut = new Map();
    MEAN_CACHE.set(sky, byCut);
  }
  const hit = byCut.get(faintFluxLimit);
  if (hit) return hit;
  const made = await sky.mean({ flux: faintFluxLimit });
  byCut.set(faintFluxLimit, made);
  return made;
}

export function addDeepFieldToScene(
  scene: LightScene,
  ask: Omit<DeepFieldAsk, 'width' | 'height'>,
  sky: Sky = catalogueOf(ask.seed),
): Answer<DeepFieldPicture> {
  const { width, height } = scene.view;
  const built = deepFieldFromCatalogue({ ...ask, width, height, resolvedOnlyInGrid: true }, sky);
  if (!built.ok) return built;
  const result = built.value;

  if (result.unresolvedWm2Sr[0] > 0 || result.unresolvedWm2Sr[1] > 0 || result.unresolvedWm2Sr[2] > 0) {
    scene.add({
      kind: 'far',
      address: 'primordial/deep-field-ebl',
      radianceWm2Sr: [result.unresolvedWm2Sr[0], result.unresolvedWm2Sr[1], result.unresolvedWm2Sr[2]],
    });
  }

  const depthM = Math.max(1e24, (ask.telescope?.nearMpc ?? DEEP.near) * parsecM * 1e6);
  writeRadianceGrid(scene, 'primordial/deep-field', depthM, result.radianceWm2Sr, { defaultTransmission: 1 });

  for (const g of result.galaxies) {
    if (g.radiusPx <= 1.2) {
      const distM = g.distanceMpc * parsecM * 1e6;
      const sx = (g.px - 0.5 * width) / scene.view.focalPx;
      const sy = (g.py - 0.5 * height) / scene.view.focalPx;
      const dir = unit([sx, sy, 1]);
      scene.add({
        kind: 'point',
        address: g.address,
        emitterId: scene.emitterId(g.address),
        centreM: [dir[0] * distM, dir[1] * distM, dir[2] * distM],
        radiusM: 0,
        irradianceWm2: [g.irradianceWm2[0], g.irradianceWm2[1], g.irradianceWm2[2]],
        transparent: true,
      });
    }
  }
  return succeeded(result);
}
