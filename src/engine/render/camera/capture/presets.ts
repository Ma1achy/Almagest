import { PHYSICAL_CAMERA_PRESETS } from '../../../run/config/physical-cameras.gen';
import type { PhysicalCameraConfig } from '../../../run/config/camera';
import type { PhysicalCameraPresetId, SurveyPresetId } from '../../../../makers/cosmos/galaxy/spectrum/instrument-ids.gen';
import { SURVEY_PRESETS } from '../../../../makers/cosmos/galaxy/spectrum/survey-presets.gen';
import type { FilmId } from '../../../../makers/cosmos/galaxy/spectrum/film-device';
import { FILM } from '../../picture/camera';
import { CLEAN_LENS_CONDITION, LENS_DESIGNS } from './lenses';
import { PRESS_RELEASES } from './press-records';
import {
  ESTIMATED_SENSOR_SOURCES,
  IDEAL_SENSOR_SOURCES,
  PRESET_SENSOR_SOURCES,
  RADIO_VLA_SENSOR_SOURCES,
  XRAY_CHANDRA_SENSOR_SOURCES,
} from './sensor-sources';
import type {
  ChipGapSpec,
  FilmMediumRecord,
  InstrumentRecord,
  LensDesignRecord,
  TelescopePupilRecord,
} from './records';

export { LENS_DESIGNS };

function chipGapsForCamera(cam: PhysicalCameraConfig): readonly ChipGapSpec[] {
  // source: STScI ACS WFC 2-chip gap (50 px / 4096 px); JWST NIRCam & Rubin LSST multi-chip focal planes
  if (cam.presetId === 'hst_acs' || cam.presetId === 'hst_wfc3_uvis') {
    return [{ orientation: 'horizontal', positionFrac: 0.5, widthPx: 2 }];
  }
  if (cam.presetId === 'jwst_nircam' || cam.presetId === 'euclid_vis' || cam.presetId === 'decals_decam' || cam.presetId === 'rubin_lsstcam') {
    return [
      { orientation: 'horizontal', positionFrac: 0.5, widthPx: 2 },
      { orientation: 'vertical', positionFrac: 0.5, widthPx: 2 },
    ];
  }
  return [];
}

function cosmicRateForCamera(cam: PhysicalCameraConfig): number {
  if (cam.detectorType === 'ideal' || cam.detectorType === 'retina' || cam.detectorType === 'mcp' || cam.detectorType === 'bolometer') return 0;
  // source: STScI ACS IHB §4.3.7 (~1.5 cosmic rays/cm^2/s in LEO, ~4 in L2, ~0.025 at sea level)
  if (cam.seeingFwhmArcsec > 0) return 0.025;
  if (['h2rg', 'h4rg_10', 'hgcdte', 'insb', 'si_as'].includes(cam.detectorType)) return 4.0;
  return 1.5;
}

export function pupilFromPhysicalCamera(cam: PhysicalCameraConfig): TelescopePupilRecord {
  return {
    presetId: cam.presetId,
    apertureDiameterM: cam.apertureDiameterM,
    focalLengthM: cam.focalLengthM,
    apertureShape: cam.apertureShape,
    centralObstructionRatio: cam.centralObstructionRatio,
    outerPupilRatio: cam.outerPupilRatio,
    spiderVanes: cam.spiderVanes,
    mirrorPadCount: cam.mirrorPadCount,
    wavefrontRmsNm: cam.wavefrontRmsNm,
    seeingFwhmArcsec: cam.seeingFwhmArcsec,
    aureoleEnergyFrac: cam.aureoleEnergyFrac,
    aureoleCorePx: cam.aureoleCorePx,
    aureoleBeta: cam.aureoleBeta ?? 2.45,
    aureoleOuterArcsec: cam.aureoleOuterArcsec,
    filterFracBandwidth: cam.filterFracBandwidth,
    pixelResponse: cam.pixelResponse,
    collectingAreaM2: cam.collectingAreaM2,
  };
}

export function instrumentFromCameraPreset(id: PhysicalCameraPresetId, surveyId?: SurveyPresetId): InstrumentRecord {
  const cam = PHYSICAL_CAMERA_PRESETS[id];
  const survey = surveyId && surveyId !== 'custom_bands' && surveyId !== 'custom_lambda' ? SURVEY_PRESETS[surveyId] : undefined;
  const fRatio = cam.focalLengthM / Math.max(cam.apertureDiameterM, 1e-5);
  const isEye = cam.detectorType === 'retina';
  const isIdeal = cam.detectorType === 'ideal';
  const lens: LensDesignRecord = isIdeal
    ? { ...LENS_DESIGNS.ideal!, focalLengthMm: cam.focalLengthM * 1000, fNumberRange: [fRatio, fRatio] }
    : {
        id: cam.presetId,
        name: cam.label,
        focalLengthMm: cam.focalLengthM * 1000,
        fNumberRange: cam.lens?.fNumberRange ?? [fRatio, fRatio],
        transmission: 1,
        surfaces: [],
        breathing: 0,
        swirl: 0,
        vignettingStops: cam.vignetting
          ? -Math.log2(Math.max(0.1, (1 - cam.vignetting.edge) / Math.max(0.05, 1 - cam.vignetting.centre)))
          : 0,
        condition: CLEAN_LENS_CONDITION,
      };
  return {
    id: survey ? `${id}:${survey.id}` : id,
    name: survey ? `${cam.label} (${survey.label})` : cam.label,
    family: isEye ? 'eye' : survey ? 'survey' : cam.lens ? 'camera' : 'telescope',
    lens,
    pupil: isIdeal ? undefined : pupilFromPhysicalCamera(cam),
    focus: { focusDistanceM: Infinity, fNumber: fRatio },
    mount: { kind: cam.seeingFwhmArcsec > 0 ? 'tracked' : 'space', errorArcsec: cam.seeingFwhmArcsec > 0 ? 0.25 : 0.004 },
    exposure: {
      program: isIdeal ? 'Auto' : 'M',
      metering: 'matrix',
      exposureS: cam.exposureTimeSec,
      fNumber: fRatio,
      iso: cam.lens?.exposureIndex ?? 100,
      stackCount: survey?.stackCount ?? cam.stackCount,
    },
    medium: isEye
      ? {
          kind: 'eye',
          coronaStrength: 0.75,
          lashStrength: 0.35,
          squint: 0,
          lashTiltDeg: 0,
          adaptationSpeed: 1,
        }
      : {
          kind: 'digital',
          architecture: cam.detectorType,
          widthPx: 4096,
          heightPx: 4096,
          pixelSizeUm: cam.pixelSizeUm,
          qeByBand: [...cam.qeBands],
          fullWellElectrons: cam.fullWellElectrons,
          readNoiseElectrons: cam.readNoiseElectrons,
          darkCurrentEPerSec: cam.darkCurrentEPerSec,
          darkRefC: -80,
          darkDoublesC: 6,
          cooledC: cam.seeingFwhmArcsec > 0 ? -10 : -80,
          gainEPerAdu: cam.gainEPerAdu,
          bits: 16,
          offsetAdu: 500,
          prnu: isIdeal ? 0 : 0.003,
          enableBleed: cam.enableSaturationBleed && cam.detectorType === 'ccd',
          bleedStrength: cam.enableSaturationBleed && cam.detectorType === 'ccd' ? 1 : 0,
          cosmicRatePerCm2S: cosmicRateForCamera(cam),
          chipGaps: chipGapsForCamera(cam),
          timing: cam.timing,
          skyMagArcsec2: cam.skyMagArcsec2,
          sources: id === 'human_eye' ? ESTIMATED_SENSOR_SOURCES : PRESET_SENSOR_SOURCES[id],
        },
    tone: isEye
      ? {
          kind: 'eye-vision',
          photopicWhiteKelvin: 5600,
          scotopicTint: [0.84, 0.94, 1.0],
          mesopicLowCdM2: 0.003,
          mesopicHighCdM2: 3.0,
          contrastFloor: 0.004,
        }
      : survey
        ? {
            kind: 'survey',
            name: survey.label,
            luptonQ: survey.luptonQ ?? 6.2,
            stretch: 1.0,
            blackPercentile: 0.02,
            whitePercentile: 0.995,
            saturation: 1.0,
          }
        : {
            kind: 'natural',
            whiteKelvin: 5772,
            keyLuminance: 0.18,
            contrast: 1.0,
            shoulder: 3.0,
            saturation: 1.0,
          },
    survey: survey?.id,
    bandWavelengthsUm: survey ? [...survey.wavelengthsUm] : undefined,
    bandLabels: survey ? [...survey.bandLabels] : undefined,
  };
}

export function instrumentFromSurveyPreset(id: Exclude<SurveyPresetId, 'custom_bands' | 'custom_lambda'>): InstrumentRecord {
  const survey = SURVEY_PRESETS[id];
  return instrumentFromCameraPreset(survey.camera, id);
}

function instrumentFromPressRelease(id: string, surveyId: Exclude<SurveyPresetId, 'custom_bands' | 'custom_lambda'>): InstrumentRecord {
  const release = PRESS_RELEASES.find(r => r.survey === surveyId)!;
  const base = instrumentFromSurveyPreset(surveyId);
  return {
    ...base,
    id,
    name: release.name,
    family: 'press',
    exposure: { ...base.exposure, exposureS: release.seconds, stackCount: 16 },
    tone: {
      kind: 'press',
      name: release.name,
      balance: release.balance,
      shoulder: release.shoulder,
      detail: 0.55,
      saturation: release.saturation,
      longCompression: release.longCompression ?? 0,
      visWeight: release.vis ?? 0,
    },
  };
}

interface FilmPointerSpec {
  readonly id: string;
  readonly stockId: FilmId;
  readonly name: string;
  readonly stockLabel: string;
  readonly process: FilmMediumRecord['process'];
  readonly iso: number;
  readonly kelvin: number;
  readonly formatMm: readonly [number, number];
  readonly lens?: LensDesignRecord;
  readonly fNumber?: number;
  readonly exposureS?: number;
  readonly developmentMin?: number;
  readonly temperatureC?: number;
  readonly ageYears?: number;
  readonly storageC?: number;
  readonly dust?: number;
  readonly scratches?: number;
  readonly presentation?: FilmMediumRecord['presentation'];
}

function filmPointerRecord(spec: FilmPointerSpec): InstrumentRecord {
  const lens = spec.lens ?? LENS_DESIGNS['double-gauss-50']!;
  const fNumber = spec.fNumber ?? lens.fNumberRange[0];
  return {
    id: spec.id,
    name: spec.name,
    family: spec.process === 'instant' ? 'instant' : spec.process === 'plate' ? 'plate' : 'film',
    lens,
    focus: { focusDistanceM: Infinity, fNumber },
    mount: { kind: 'fixed' },
    exposure: {
      program: spec.exposureS !== undefined ? 'M' : 'Auto',
      metering: 'centre',
      exposureS: spec.exposureS ?? 1 / 60,
      fNumber,
      iso: spec.iso,
      stackCount: 1,
    },
    medium: {
      kind: 'film',
      stockId: spec.stockId,
      name: spec.stockLabel,
      process: spec.process,
      iso: spec.iso,
      formatMm: spec.formatMm,
      kelvin: spec.kelvin,
      developmentMin: spec.developmentMin,
      temperatureC: spec.temperatureC ?? 21,
      ageYears: spec.ageYears ?? 0,
      storageC: spec.storageC ?? 20,
      dust: spec.dust ?? 0,
      hair: 0,
      scratches: spec.scratches ?? 0,
      lightLeak: 0,
      presentation: spec.presentation ?? (spec.process === 'instant' ? 'print' : 'image'),
    },
    tone: { kind: 'film-pass' },
  };
}

export function builtInInstrumentRecords(): Readonly<Record<string, InstrumentRecord>> {
  const idealLens: InstrumentRecord = {
    id: 'ideal',
    name: 'Ideal camera',
    family: 'camera',
    lens: LENS_DESIGNS.ideal!,
    focus: { focusDistanceM: Infinity, fNumber: 2.8 },
    mount: { kind: 'space' },
    exposure: { program: 'Auto', metering: 'matrix', exposureS: 1 / 60, fNumber: 2.8, iso: 100, stackCount: 1, freezeNoise: true },
    medium: {
      kind: 'digital',
      architecture: 'ideal',
      widthPx: 4096,
      heightPx: 4096,
      pixelSizeUm: 5.93,
      qeByBand: [1, 1, 1],
      fullWellElectrons: 1e12,
      readNoiseElectrons: 0,
      darkCurrentEPerSec: 0,
      darkRefC: 20,
      darkDoublesC: 6,
      gainEPerAdu: 1,
      bits: 16,
      offsetAdu: 0,
      prnu: 0,
      enableBleed: false,
      bleedStrength: 0,
      cosmicRatePerCm2S: 0,
      chipGaps: [],
      sources: IDEAL_SENSOR_SOURCES,
    },
    tone: { kind: 'natural', whiteKelvin: 5772, keyLuminance: 0.18, contrast: 1.0, shoulder: 6.0, saturation: 1.0 },
  };

  const eye: InstrumentRecord = instrumentFromCameraPreset('human_eye');

  // source: ESTIMATE, modern smartphone main camera (6.9 mm f/1.8, 2.44 um quad-bayer photosite, 4-frame computational stack)
  const phone: InstrumentRecord = {
    id: 'phone',
    name: 'Phone, main camera',
    family: 'camera',
    lens: LENS_DESIGNS['phone-wide-7']!,
    focus: { focusDistanceM: Infinity, fNumber: 1.8, auto: true, nearestM: 0.12 },
    mount: { kind: 'fixed', handHeldJitterArcsec: 4 },
    exposure: { program: 'Auto', metering: 'matrix', exposureS: 1 / 60, fNumber: 1.8, iso: 100, stackCount: 4 },
    medium: {
      kind: 'digital',
      architecture: 'cmos_abg',
      widthPx: 4032,
      heightPx: 3024,
      pixelSizeUm: 2.44,
      qeByBand: [0.58, 0.7, 0.62],
      fullWellElectrons: 12000,
      readNoiseElectrons: 1.5,
      darkCurrentEPerSec: 0.15,
      darkRefC: 20,
      darkDoublesC: 6,
      gainEPerAdu: 3.0,
      bits: 12,
      offsetAdu: 64,
      prnu: 0.008,
      enableBleed: false,
      bleedStrength: 0,
      cosmicRatePerCm2S: 0.025,
      chipGaps: [],
      sources: ESTIMATED_SENSOR_SOURCES,
    },
    tone: { kind: 'natural', whiteKelvin: 5600, keyLuminance: 0.18, contrast: FILM.contrast, shoulder: 3.5, saturation: 1.08 },
  };

  const camera50: InstrumentRecord = {
    id: 'camera50',
    name: 'Full-frame 50 mm f/1.8',
    family: 'camera',
    lens: LENS_DESIGNS['double-gauss-50']!,
    focus: { focusDistanceM: Infinity, fNumber: 2.0 },
    mount: { kind: 'fixed' },
    exposure: { program: 'Auto', metering: 'matrix', exposureS: 1 / 125, fNumber: 2.0, iso: 100, stackCount: 1 },
    medium: {
      kind: 'digital',
      architecture: 'cmos_abg',
      widthPx: 6000,
      heightPx: 4000,
      pixelSizeUm: 5.93,
      qeByBand: [0.54, 0.62, 0.56],
      fullWellElectrons: 95000,
      readNoiseElectrons: 1.6,
      darkCurrentEPerSec: 0.06,
      darkRefC: 20,
      darkDoublesC: 6,
      gainEPerAdu: 6.0,
      bits: 14,
      offsetAdu: 512,
      prnu: 0.005,
      enableBleed: false,
      bleedStrength: 0,
      cosmicRatePerCm2S: 0.025,
      chipGaps: [],
      sources: ESTIMATED_SENSOR_SOURCES,
    },
    tone: { kind: 'natural', whiteKelvin: 5772, keyLuminance: 0.18, contrast: FILM.contrast, shoulder: 3.5, saturation: 1.02 },
  };

  // source: OURS, a Petzval of 1840 as portraits were taken with it, wide open and set to a sitter; what is far lies in turning discs
  const petzval85: InstrumentRecord = {
    ...camera50, id: 'petzval85', name: 'Petzval 85 mm f/1.8, set near',
    lens: LENS_DESIGNS['petzval-85']!, focus: { focusDistanceM: 12, fNumber: 1.8 },
    exposure: { ...camera50.exposure, fNumber: 1.8 },
  };

  const portra400 = filmPointerRecord({ id: 'portra400', stockId: 'portra', name: 'Canon AE-1 · Portra 400', stockLabel: 'Kodak Portra 400', process: 'negative', iso: 400, kelvin: 5500, formatMm: [36, 24] });
  const cinestill800t = filmPointerRecord({ id: 'cinestill800t', stockId: 'cinestill', name: 'Canon AE-1 · CineStill 800T', stockLabel: 'CineStill 800T', process: 'negative', iso: 800, kelvin: 3200, formatMm: [36, 24] });
  const ektar100 = filmPointerRecord({ id: 'ektar100', stockId: 'ektar', name: 'Canon AE-1 · Ektar 100', stockLabel: 'Kodak Ektar 100', process: 'negative', iso: 100, kelvin: 5500, formatMm: [36, 24] });
  const trix400 = filmPointerRecord({ id: 'trix400', stockId: 'trix', name: 'Canon AE-1 · Tri-X 400', stockLabel: 'Kodak Tri-X 400', process: 'bw', iso: 400, kelvin: 5500, formatMm: [36, 24] });
  const velvia50 = filmPointerRecord({ id: 'velvia50', stockId: 'velvia_50', name: 'Canon AE-1 · Velvia 50', stockLabel: 'Fujichrome Velvia 50', process: 'reversal', iso: 50, kelvin: 5500, formatMm: [36, 24] });
  const provia100f = filmPointerRecord({ id: 'provia100f', stockId: 'provia_100f', name: 'Canon AE-1 · Provia 100F', stockLabel: 'Fujichrome Provia 100F', process: 'reversal', iso: 100, kelvin: 5500, formatMm: [36, 24] });
  const polaroidSx70 = filmPointerRecord({
    id: 'sx70',
    stockId: 'instant',
    name: 'Polaroid SX-70',
    stockLabel: 'Polaroid SX-70 Integral',
    process: 'instant',
    iso: 160,
    kelvin: 5500,
    formatMm: [79, 79],
    lens: { ...LENS_DESIGNS['cooke-triplet-50']!, id: 'sx116', name: 'SX-70 116 mm f/8', focalLengthMm: 116, fNumberRange: [8, 8], transmission: 0.75, vignettingStops: 0.55 },
    fNumber: 8,
    developmentMin: 15,
    presentation: 'print',
  });

  const plateBase = filmPointerRecord({
    id: 'plate-iiia-j',
    stockId: 'iiia_j',
    name: 'Schmidt · Kodak IIIa-J Glass Plate',
    stockLabel: 'Kodak IIIa-J Glass Plate',
    process: 'plate',
    iso: 60,
    kelvin: 6500,
    formatMm: [356, 356],
    fNumber: 2.5,
    exposureS: 1800,
    temperatureC: 10,
    ageYears: 15,
    storageC: 18,
    dust: 0.05,
    scratches: 0.05,
    presentation: 'image',
  });
  const glassPlate: InstrumentRecord = {
    ...plateBase,
    lens: {
      id: 'schmidt-plate',
      name: '1.2 m Schmidt Corrector',
      focalLengthMm: 3070,
      fNumberRange: [2.5, 2.5],
      transmission: 0.78,
      surfaces: [],
      breathing: 0,
      swirl: 0,
      vignettingStops: 0.35,
      condition: CLEAN_LENS_CONDITION,
    },
    pupil: {
      apertureDiameterM: 1.24,
      focalLengthM: 3.07,
      apertureShape: 'circular',
      centralObstructionRatio: 0.34,
      spiderVanes: [{ angleDeg: 45, widthFrac: 0.012 }, { angleDeg: 135, widthFrac: 0.012 }],
      mirrorPadCount: 0,
      wavefrontRmsNm: 90,
      seeingFwhmArcsec: 1.5,
      aureoleEnergyFrac: 0.04,
      aureoleCorePx: 2.5,
      aureoleBeta: 2.4,
      filterFracBandwidth: 0.28,
    },
    mount: { kind: 'tracked', errorArcsec: 0.4 },
  };

  const gardenNewton: InstrumentRecord = {
    id: 'garden-newton',
    name: '150 mm f/5 Newton Reflector, cooled CMOS',
    family: 'telescope',
    lens: {
      id: 'newton-150',
      name: '150 mm f/5 Parabolic Mirror',
      focalLengthMm: 750,
      fNumberRange: [5, 5],
      transmission: 0.8,
      surfaces: [],
      breathing: 0,
      swirl: 0,
      vignettingStops: 0.3,
      condition: CLEAN_LENS_CONDITION,
    },
    pupil: {
      apertureDiameterM: 0.15,
      focalLengthM: 0.75,
      apertureShape: 'circular',
      centralObstructionRatio: 0.33,
      spiderVanes: [
        { angleDeg: 0, widthFrac: 0.014 },
        { angleDeg: 90, widthFrac: 0.014 },
      ],
      mirrorPadCount: 0,
      wavefrontRmsNm: 70,
      seeingFwhmArcsec: 2.2,
      aureoleEnergyFrac: 0.03,
      aureoleCorePx: 2.0,
      aureoleBeta: 2.45,
      filterFracBandwidth: 0.22,
    },
    focus: { focusDistanceM: Infinity, fNumber: 5 },
    mount: { kind: 'tracked', errorArcsec: 0.8 },
    exposure: { program: 'M', metering: 'matrix', exposureS: 60, fNumber: 5, iso: 100, stackCount: 1 },
    medium: {
      kind: 'digital',
      architecture: 'cmos_abg',
      widthPx: 6248,
      heightPx: 4176,
      pixelSizeUm: 3.76,
      qeByBand: [0.72, 0.8, 0.68],
      fullWellElectrons: 19000,
      readNoiseElectrons: 1.5,
      darkCurrentEPerSec: 0.0005,
      darkRefC: -10,
      darkDoublesC: 6,
      cooledC: -10,
      gainEPerAdu: 0.29,
      bits: 16,
      offsetAdu: 500,
      prnu: 0.003,
      enableBleed: false,
      bleedStrength: 0,
      cosmicRatePerCm2S: 0.025,
      chipGaps: [],
      sources: ESTIMATED_SENSOR_SOURCES,
    },
    tone: { kind: 'survey', name: 'Garden reflector', luptonQ: 5.0, stretch: 1.0, blackPercentile: 0.02, whitePercentile: 0.995, saturation: 1.0 },
  };

  const hubble: InstrumentRecord = instrumentFromSurveyPreset('hst_true_halpha');
  const webb: InstrumentRecord = instrumentFromSurveyPreset('jwst_nircam');
  const rubin: InstrumentRecord = instrumentFromSurveyPreset('lsst_gri');
  const sdss: InstrumentRecord = instrumentFromSurveyPreset('sdss_opt');

  const hubblePress = instrumentFromPressRelease('hubble-press', 'hst_acs_bvi');
  const webbPress = instrumentFromPressRelease('webb-press', 'jwst_nircam');
  const euclidPress = instrumentFromPressRelease('euclid-press', 'euclid_ero');
  const romanPress = instrumentFromPressRelease('roman-press', 'roman_fornax_rgb');

  // source: NRAO VLA B-configuration 27 x 25 m dishes, 10 km baseline (~4.4 arcsec beam at 21 cm)
  const radioVla: InstrumentRecord = {
    id: 'radio-vla',
    name: 'VLA 1.4 GHz Continuum',
    family: 'radio',
    lens: { id: 'vla-beam', name: 'VLA 27×25 m Array', focalLengthMm: 25000, fNumberRange: [1, 1], transmission: 0.65, surfaces: [], breathing: 0, swirl: 0, vignettingStops: 0, condition: CLEAN_LENS_CONDITION },
    pupil: {
      apertureDiameterM: 10000,
      focalLengthM: 25,
      apertureShape: 'circular',
      centralObstructionRatio: 0.05,
      spiderVanes: [],
      mirrorPadCount: 0,
      wavefrontRmsNm: 0,
      seeingFwhmArcsec: 0,
      aureoleEnergyFrac: 0,
      aureoleCorePx: 1,
      aureoleBeta: 2.5,
      filterFracBandwidth: 0.15,
      collectingAreaM2: 27 * Math.PI * 12.5 * 12.5 * 0.65,
    },
    focus: { focusDistanceM: Infinity, fNumber: 1 },
    mount: { kind: 'tracked', errorArcsec: 0.5 },
    exposure: { program: 'M', metering: 'matrix', exposureS: 600, fNumber: 1, iso: 100, stackCount: 1 },
    medium: {
      kind: 'digital',
      architecture: 'bolometer',
      widthPx: 2048,
      heightPx: 2048,
      pixelSizeUm: 100,
      qeByBand: [0.85, 0.85, 0.85],
      fullWellElectrons: 1e12,
      readNoiseElectrons: 0.5,
      darkCurrentEPerSec: 0,
      darkRefC: -260,
      darkDoublesC: 10,
      cooledC: -260,
      gainEPerAdu: 1,
      bits: 16,
      offsetAdu: 0,
      prnu: 0.002,
      enableBleed: false,
      bleedStrength: 0,
      cosmicRatePerCm2S: 0,
      chipGaps: [],
      sources: RADIO_VLA_SENSOR_SOURCES,
    },
    tone: { kind: 'radio', name: 'VLA Brightness Temperature', ramp: 'radio-amber', minBrightnessK: 1, maxBrightnessK: 1e5, logScale: true },
    bandWavelengthsUm: [2.14e5, 2.14e5, 2.14e5],
    bandLabels: ['21 cm (1.4 GHz)', '21 cm (1.4 GHz)', '21 cm (1.4 GHz)'],
  };

  const xrayChandra: InstrumentRecord = {
    id: 'xray-chandra',
    name: 'Chandra ACIS-I (0.5–7 keV)',
    family: 'xray',
    lens: { id: 'chandra-hrma', name: 'Chandra HRMA Wolter-I', focalLengthMm: 10070, fNumberRange: [8.4, 8.4], transmission: 0.4, surfaces: [], breathing: 0, swirl: 0, vignettingStops: 0.4, condition: CLEAN_LENS_CONDITION },
    pupil: {
      apertureDiameterM: 1.2,
      focalLengthM: 10.07,
      apertureShape: 'circular',
      centralObstructionRatio: 0.65,
      spiderVanes: [],
      mirrorPadCount: 0,
      wavefrontRmsNm: 0,
      seeingFwhmArcsec: 0,
      aureoleEnergyFrac: 0.04,
      aureoleCorePx: 1.5,
      aureoleBeta: 2.2,
      filterFracBandwidth: 0.5,
    },
    focus: { focusDistanceM: Infinity, fNumber: 8.4 },
    mount: { kind: 'space', errorArcsec: 0.1 },
    exposure: { program: 'M', metering: 'matrix', exposureS: 10000, fNumber: 8.4, iso: 100, stackCount: 1 },
    medium: {
      kind: 'digital',
      architecture: 'ccd',
      widthPx: 2048,
      heightPx: 2048,
      pixelSizeUm: 24,
      qeByBand: [0.65, 0.85, 0.55],
      fullWellElectrons: 1e6,
      readNoiseElectrons: 2.0,
      darkCurrentEPerSec: 1e-4,
      darkRefC: -120,
      darkDoublesC: 6,
      cooledC: -120,
      gainEPerAdu: 1,
      bits: 16,
      offsetAdu: 0,
      prnu: 0.004,
      enableBleed: false,
      bleedStrength: 0,
      cosmicRatePerCm2S: 0.3,
      chipGaps: [
        { orientation: 'horizontal', positionFrac: 0.5, widthPx: 2 },
        { orientation: 'vertical', positionFrac: 0.5, widthPx: 2 },
      ],
      sources: XRAY_CHANDRA_SENSOR_SOURCES,
    },
    // source: Chandra X-ray Observatory standard 3-colour energy bands (0.5-1.2, 1.2-2.0, 2.0-7.0 keV)
    tone: {
      kind: 'xray',
      name: 'Chandra Soft/Medium/Hard RGB',
      softWeight: [1.0, 0.12, 0.0],
      mediumWeight: [0.1, 1.0, 0.1],
      hardWeight: [0.0, 0.15, 1.0],
      asinhStretch: 8.0,
    },
    bandWavelengthsUm: [0.00145, 0.00078, 0.00031],
    bandLabels: ['0.5–1.2 keV', '1.2–2.0 keV', '2.0–7.0 keV'],
  };

  return {
    ideal: idealLens,
    eye,
    phone,
    camera50,
    petzval85,
    portra400,
    cinestill800t,
    ektar100,
    trix400,
    velvia50,
    provia100f,
    sx70: polaroidSx70,
    'plate-iiia-j': glassPlate,
    'garden-newton': gardenNewton,
    hubble,
    webb,
    rubin,
    sdss,
    'hubble-press': hubblePress,
    'webb-press': webbPress,
    'euclid-press': euclidPress,
    'roman-press': romanPress,
    'radio-vla': radioVla,
    'xray-chandra': xrayChandra,
  };
}

export function resolveInstrumentRecord(asked: string): InstrumentRecord | undefined {
  const builtIn = builtInInstrumentRecords(), [camera, survey] = asked.split(':') as [string, string?], id = survey ?? camera;
  if (Object.hasOwn(builtIn, id)) return builtIn[id];
  if (!survey && Object.hasOwn(PHYSICAL_CAMERA_PRESETS, id)) {
    return instrumentFromCameraPreset(id as PhysicalCameraPresetId);
  }
  if (Object.hasOwn(SURVEY_PRESETS, id) && id !== 'custom_bands' && id !== 'custom_lambda') {
    return instrumentFromSurveyPreset(id as Exclude<SurveyPresetId, 'custom_bands' | 'custom_lambda'>);
  }
  return undefined;
}

export interface InstrumentListing {
  readonly id: string;
  readonly name: string;
  readonly family: InstrumentRecord['family'];
  readonly medium: InstrumentRecord['medium']['kind'];
  readonly tone: InstrumentRecord['tone']['kind'];
}

export function listInstrumentRecords(): readonly InstrumentListing[] {
  const seen = new Set<string>();
  const rows: InstrumentListing[] = [];
  const push = (record: InstrumentRecord) => {
    if (seen.has(record.id)) return;
    seen.add(record.id);
    rows.push({ id: record.id, name: record.name, family: record.family, medium: record.medium.kind, tone: record.tone.kind });
  };
  for (const record of Object.values(builtInInstrumentRecords())) push(record);
  for (const presetId of Object.keys(PHYSICAL_CAMERA_PRESETS) as PhysicalCameraPresetId[]) push(instrumentFromCameraPreset(presetId));
  for (const surveyId of Object.keys(SURVEY_PRESETS) as SurveyPresetId[]) {
    if (surveyId === 'custom_bands' || surveyId === 'custom_lambda') continue;
    push(instrumentFromSurveyPreset(surveyId));
  }
  return rows;
}
