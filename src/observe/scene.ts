import { succeeded } from '../core/result';
import type { Answer, PlaceAsked, Take } from '../universe/address/faces';
import {
  DEFAULT_VISIBLE_BANDS,
  nmgyArcsec2ToWm2Sr,
  type AtmosphereConditions,
  type LightBand,
  type LightPointSource,
  type LinearLightPicture,
} from '../engine/render/camera/capture/input';
import { LENS_DESIGNS } from '../engine/render/camera/capture/presets';
import { ESTIMATED_SENSOR_SOURCES } from '../engine/render/camera/capture/sensor-sources';
import type { InstrumentRecord, LensDesignRecord } from '../engine/render/camera/capture/records';
import type { Gear } from './gear';
import { area, fNumber } from './gear';
import { dex, kelvinOf } from './light';
import { frequencyWeight } from '../core/physics/light/planck';

export function instrumentFromGear(gear: Gear, exposureS = 30, stackCount = 1): InstrumentRecord {
  const f = fNumber(gear.optics);
  const focalMm = gear.optics.focalM * 1000;
  const isSpace = gear.mount.kind === 'space';
  const isEye = gear.name === 'eye';
  const isReflector = (gear.optics.obstruction ?? 0) > 0 || !!gear.optics.vanes;
  const baseLens = Math.abs(focalMm - 6.9) < 2
    ? LENS_DESIGNS['phone-wide-7']!
    : Math.abs(focalMm - 50) < 5
      ? LENS_DESIGNS['double-gauss-50']!
      : Math.abs(focalMm - 24) < 5
        ? LENS_DESIGNS['retrofocus-24']!
        : LENS_DESIGNS.ideal!;

  const lens: LensDesignRecord = {
    ...baseLens,
    id: `gear:${gear.name}`,
    name: gear.name,
    focalLengthMm: focalMm,
    fNumberRange: [f, Math.max(f, isReflector ? f : 16)],
    transmission: typeof gear.optics.transmission === 'number' ? gear.optics.transmission : 0.85,
    blades: gear.optics.blades
      ? { count: gear.optics.blades.count, curvature: 0.15, turnDeg: gear.optics.blades.turnDeg ?? 0 }
      : isReflector
        ? undefined
        : baseLens.blades,
    vignettingStops: gear.optics.cornerStops ?? 0,
  };

  const gain = gear.sensor.gains[0];
  const qeByBand = gear.sensor.qe.map(channel => {
    let peak = 0;
    for (let i = 0; i < channel.length; i++) if (channel[i]! > peak) peak = channel[i]!;
    return Math.max(0.05, peak);
  });

  const vanes = gear.optics.vanes
    ? Array.from({ length: Math.max(1, Math.floor(gear.optics.vanes.count / 2)) }, (_, i) => ({
        angleDeg: (gear.optics.vanes!.turnDeg ?? 0) + (180 * i) / Math.max(1, Math.floor(gear.optics.vanes!.count / 2)),
        widthFrac: gear.optics.vanes!.widthM / Math.max(1e-4, gear.optics.apertureM),
      }))
    : [];

  return {
    id: `gear:${gear.name}`,
    name: gear.name,
    family: isEye ? 'eye' : isReflector ? 'telescope' : 'camera',
    lens,
    pupil: isReflector
      ? {
          apertureDiameterM: gear.optics.apertureM,
          focalLengthM: gear.optics.focalM,
          apertureShape: 'circular',
          centralObstructionRatio: gear.optics.obstruction ?? 0,
          spiderVanes: vanes,
          mirrorPadCount: 0,
          wavefrontRmsNm: 60,
          seeingFwhmArcsec: isSpace ? 0 : 1.8,
          aureoleEnergyFrac: 0.03,
          aureoleCorePx: 2.0,
          aureoleBeta: 2.45,
          filterFracBandwidth: 0.22,
          collectingAreaM2: area(gear.optics),
        }
      : undefined,
    focus: { focusDistanceM: Infinity, fNumber: f },
    mount: {
      kind: gear.mount.kind,
      errorArcsec: gear.mount.errorArcsec,
      driftArcsecPerMin: gear.mount.driftArcsecPerMin,
    },
    exposure: {
      program: 'M',
      metering: 'matrix',
      exposureS: Math.min(exposureS, gear.longestS),
      fNumber: f,
      iso: 100,
      stackCount,
    },
    medium: isEye
      ? {
          kind: 'eye',
          minPupilMm: 2,
          maxPupilMm: 7,
          coronaStrength: 0.75,
          lashStrength: 0.3,
          squint: 0.15,
          lashTiltDeg: 0,
          stilesCrawford: true,
          rodSensitivityBoost: 3,
          darkAdaptation: 1,
        }
      : {
          kind: 'digital',
          architecture: isSpace ? 'ccd' : 'cmos_abg',
          widthPx: gear.sensor.width,
          heightPx: gear.sensor.height,
          pixelSizeUm: gear.sensor.pixelUm,
          qeByBand: qeByBand.length === 1 ? [qeByBand[0]!, qeByBand[0]!, qeByBand[0]!] : qeByBand,
          fullWellElectrons: gain.fullE,
          readNoiseElectrons: gain.readE,
          darkCurrentEPerSec: gear.sensor.darkE,
          darkRefC: gear.sensor.darkAtC,
          darkDoublesC: gear.sensor.darkDoublesC,
          cooledC: gear.sensor.cooledC,
          gainEPerAdu: gain.ePerStep,
          bits: gear.sensor.bits,
          offsetAdu: gear.sensor.offset,
          prnu: gear.sensor.uneven ?? 0,
          enableBleed: isSpace,
          bleedStrength: isSpace ? 1 : 0,
          cosmicRatePerCm2S: isSpace ? 1.5 : 0.025,
          chipGaps: isSpace ? [{ orientation: 'horizontal', positionFrac: 0.5, widthPx: 2 }] : [],
          sources: ESTIMATED_SENSOR_SOURCES,
        },
    tone: isEye
      ? { kind: 'eye-vision', photopicWhiteKelvin: 5600, scotopicTint: [0.84, 0.94, 1.0], mesopicLowCdM2: 0.003, mesopicHighCdM2: 3.0, contrastFloor: 0.015 }
      : isReflector
        ? { kind: 'survey', name: gear.name, luptonQ: 5.5, stretch: 1.0, blackPercentile: 0.02, whitePercentile: 0.995, saturation: 1.0 }
        : { kind: 'natural', whiteKelvin: 5772, keyLuminance: 0.18, contrast: 1.08, shoulder: 3.5, saturation: 1.0 },
  };
}

export interface CalibratedStarSpec {
  readonly id?: string;
  readonly xPx: number;
  readonly yPx: number;
  readonly vMag: number;
  readonly bv?: number;
  readonly depthM?: number;
}

export interface CalibratedFieldSpec {
  readonly width: number;
  readonly height: number;
  readonly pixelScaleArcsec: number;
  readonly skyMagArcsec2: number;
  readonly bands?: readonly LightBand[];
  readonly stars: readonly CalibratedStarSpec[];
  readonly nebula?: {
    readonly cxPx: number;
    readonly cyPx: number;
    readonly radiusPx: number;
    readonly peakMagArcsec2: number;
    readonly colour?: readonly [number, number, number];
  };
  readonly atmosphere?: AtmosphereConditions;
  readonly seed?: number;
}

export function makeCalibratedField(spec: CalibratedFieldSpec): LinearLightPicture {
  const bands = spec.bands ?? DEFAULT_VISIBLE_BANDS;
  const bandCount = bands.length;
  const pixelCount = spec.width * spec.height;
  const radiance = new Float32Array(pixelCount * bandCount);
  const depthM = new Float32Array(pixelCount).fill(Infinity);
  const skyNmgy = dex(0.4 * (22.5 - spec.skyMagArcsec2));
  const skyByBand = bands.map(band => nmgyArcsec2ToWm2Sr(skyNmgy, band));

  for (let i = 0; i < pixelCount; i++) {
    for (let b = 0; b < bandCount; b++) radiance[i * bandCount + b] = skyByBand[b]!;
  }

  if (spec.nebula) {
    const neb = spec.nebula;
    const peakNmgy = dex(0.4 * (22.5 - neb.peakMagArcsec2));
    const tint = neb.colour ?? [1.3, 0.7, 0.9];
    for (let y = 0; y < spec.height; y++) {
      for (let x = 0; x < spec.width; x++) {
        const r2 = ((x - neb.cxPx) ** 2 + (y - neb.cyPx) ** 2) / Math.max(1, neb.radiusPx ** 2);
        const profile = Math.exp(-0.5 * r2);
        if (profile < 1e-4) continue;
        const base = (y * spec.width + x) * bandCount;
        for (let b = 0; b < bandCount; b++) {
          radiance[base + b]! += nmgyArcsec2ToWm2Sr(peakNmgy * profile * (tint[b % tint.length] ?? 1), bands[b]!);
        }
      }
    }
  }

  const pixelAreaArcsec2 = spec.pixelScaleArcsec * spec.pixelScaleArcsec;
  const points: LightPointSource[] = [];
  for (const star of spec.stars) {
    const kelvin = kelvinOf(star.bv ?? 0.65);
    const vWeight = frequencyWeight(0.545, kelvin);
    const totalNmgy = dex(0.4 * (22.5 - star.vMag));
    const fluxByBand = bands.map(band => {
      const colourScale = frequencyWeight(band.wavelengthUm, kelvin) / Math.max(1e-12, vWeight);
      const surfaceNmgy = (totalNmgy * colourScale) / pixelAreaArcsec2;
      return nmgyArcsec2ToWm2Sr(surfaceNmgy, band) * (pixelAreaArcsec2 * (Math.PI / 648000) ** 2);
    });
    points.push({
      id: star.id,
      xPx: star.xPx,
      yPx: star.yPx,
      fluxByBand,
      depthM: star.depthM ?? Infinity,
    });
  }

  return {
    width: spec.width,
    height: spec.height,
    bands,
    radiance,
    unit: 'W/(m^2*sr)',
    depthM,
    pixelScaleArcsec: spec.pixelScaleArcsec,
    points,
    atmosphere: spec.atmosphere,
    seed: spec.seed ?? 42,
  };
}

export interface NearbyTreeStars {
  readonly count: number;
  readonly stars: readonly { readonly address: string; readonly distancePc: number; readonly vMag: number }[];
}

export async function sampleStarsFromTree(
  take: Take,
  asked: PlaceAsked,
  middlePc: readonly [number, number, number],
  radiusPc: number,
  most = 32,
): Promise<Answer<NearbyTreeStars>> {
  const face = await take('star-tree');
  if (!face.ok) return face;
  const tree = await face.value.of(asked);
  if (!tree.ok) return tree;
  const near = tree.value.near([middlePc[0], middlePc[1], middlePc[2]], radiusPc, most);
  const stars = near.map(star => {
    const dx = star.atPc[0] - middlePc[0];
    const dy = star.atPc[1] - middlePc[1];
    const dz = star.atPc[2] - middlePc[2];
    const distancePc = Math.max(1e-3, Math.hypot(dx, dy, dz));
    const lumSun = Math.max(1e-4, star.lightLsunR ?? Math.pow(Math.max(0.08, star.massSun), 3.5));
    const absMag = 4.83 - 2.5 * Math.log10(lumSun);
    const vMag = absMag + 5 * Math.log10(distancePc / 10);
    return { address: star.address, distancePc, vMag };
  });
  return succeeded({ count: stars.length, stars });
}
