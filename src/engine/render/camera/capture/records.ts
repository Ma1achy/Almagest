import type { ApertureShape, DetectorArchitecture, ExposureMeteringMode, ExposureTiming, PixelResponseTable, SpiderVaneSpec } from '../../../run/config/camera';
import type { OldFilm } from '../../../run/config/films';
import type { PhysicalCameraPresetId } from '../../../../makers/cosmos/galaxy/spectrum/instrument-ids.gen';
import type { FilmId, Presentation } from '../../../../makers/cosmos/galaxy/spectrum/film-device';
import type { Degrees, Kelvin, Metres, Millimetres, Seconds, UnitInterval } from '../../../../core/units';

export type CoatingKind = 'ideal' | 'uncoated' | 'single-mgf2' | 'multi-coat';

export interface OpticalSurface {
  readonly radiusMm: number;
  readonly thicknessMm: number;
  readonly glassIndex: number;
  readonly abbeNumber: number;
  readonly semiDiameterMm: number;
  readonly coating: CoatingKind;
  readonly referenceNm?: number;
}

export interface ApertureBlades {
  readonly count: number;
  readonly curvature: UnitInterval;
  readonly turnDeg: Degrees;
}

export interface CatEyeGeometry {
  readonly frontOffsetRatio: number;
  readonly frontRadiusRatio: number;
  readonly rearOffsetRatio: number;
  readonly rearRadiusRatio: number;
}

export interface LensCondition {
  readonly dirt: UnitInterval;
  readonly scratches: UnitInterval;
  readonly dustSeed?: number;
}

export interface LensDesignRecord {
  readonly id: string;
  readonly name: string;
  readonly focalLengthMm: Millimetres;
  readonly fNumberRange: readonly [wideOpen: number, minimum: number];
  readonly transmission: UnitInterval;
  readonly blades?: ApertureBlades;
  readonly surfaces: readonly OpticalSurface[];
  readonly breathing: number;
  readonly catEye?: CatEyeGeometry;
  readonly swirl: number;
  readonly vignettingStops: number;
  readonly lateralChromaticUm?: number;
  readonly aberrationUm?: number;
  readonly condition: LensCondition;
}

export interface TelescopePupilRecord {
  readonly presetId?: PhysicalCameraPresetId;
  readonly apertureDiameterM: Metres;
  readonly focalLengthM: Metres;
  readonly apertureShape: ApertureShape;
  readonly centralObstructionRatio: UnitInterval;
  readonly outerPupilRatio?: number;
  readonly spiderVanes: readonly SpiderVaneSpec[];
  readonly mirrorPadCount: number;
  readonly wavefrontRmsNm: number;
  readonly seeingFwhmArcsec: number;
  readonly aureoleEnergyFrac: UnitInterval;
  readonly aureoleCorePx: number;
  readonly aureoleBeta: number;
  readonly aureoleOuterArcsec?: number;
  readonly filterFracBandwidth: number;
  readonly pixelResponse?: PixelResponseTable;
  readonly collectingAreaM2?: number;
}

export interface FocusSettings {
  readonly focusDistanceM: Metres;
  readonly fNumber?: number;
  readonly enableBreathing?: boolean;
  readonly maxBokehRadiusPx?: number;
}

export interface FlashRecord {
  readonly enabled: boolean;
  readonly guideNumberM: Metres;
  readonly power: UnitInterval;
  readonly kelvin: Kelvin;
  readonly beamHalfAngleDeg: Degrees;
  readonly bounce: UnitInterval;
  readonly syncMaxS?: Seconds;
}

export interface MountRecord {
  readonly kind: 'fixed' | 'tracked' | 'space';
  readonly errorArcsec?: number;
  readonly driftArcsecPerMin?: number;
  readonly handHeldJitterArcsec?: number;
  readonly skyRotationDegPerS?: number;
}

export interface ChipGapSpec {
  readonly orientation: 'horizontal' | 'vertical';
  readonly positionFrac: UnitInterval;
  readonly widthPx: number;
}

export interface SensorProvenance {
  readonly readNoise: string;
  readonly fullWell: string;
  readonly qe: string;
  readonly filters: string;
}

export interface DetectorRecord {
  readonly kind: 'digital';
  readonly architecture: DetectorArchitecture;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly pixelSizeUm: number;
  readonly qeByBand: readonly number[];
  readonly fullWellElectrons: number;
  readonly readNoiseElectrons: number;
  readonly darkCurrentEPerSec: number;
  readonly darkRefC: number;
  readonly darkDoublesC: number;
  readonly cooledC?: number;
  readonly gainEPerAdu: number;
  readonly bits: number;
  readonly offsetAdu: number;
  readonly prnu: UnitInterval;
  readonly enableBleed: boolean;
  readonly bleedStrength: number;
  readonly cosmicRatePerCm2S: number;
  readonly chipGaps: readonly ChipGapSpec[];
  readonly hotPixelRate?: number;
  readonly persistenceFrac?: number;
  readonly satelliteTrailFluxWm2Sr?: number;
  readonly timing?: ExposureTiming;
  readonly skyMagArcsec2?: number;
  readonly sources: SensorProvenance;
}

export interface FilmMediumRecord {
  readonly kind: 'film';
  readonly stockId: FilmId;
  readonly name: string;
  readonly process: 'negative' | 'reversal' | 'bw' | 'instant' | 'plate';
  readonly iso: number;
  readonly formatMm: readonly [widthMm: number, heightMm: number];
  readonly kelvin: Kelvin;
  readonly developmentMin?: number;
  readonly temperatureC: number;
  readonly ageYears: number;
  readonly storageC: number;
  readonly dust: UnitInterval;
  readonly hair: UnitInterval;
  readonly scratches: UnitInterval;
  readonly lightLeak: UnitInterval;
  readonly leakStyle?: string;
  readonly shield?: number;
  readonly pocket?: boolean;
  readonly spread?: number;
  readonly frameEdition?: string;
  readonly crop?: number;
  readonly presentation: Presentation;
  readonly oldFilm?: OldFilm;
}

export interface EyeMediumRecord {
  readonly kind: 'eye';
  readonly minPupilMm: Millimetres;
  readonly maxPupilMm: Millimetres;
  readonly coronaStrength: UnitInterval;
  readonly lashStrength: UnitInterval;
  readonly squint: UnitInterval;
  readonly lashTiltDeg: Degrees;
  readonly stilesCrawford: boolean;
  readonly rodSensitivityBoost: number;
  readonly darkAdaptation: UnitInterval;
}

export type MediumRecord = DetectorRecord | FilmMediumRecord | EyeMediumRecord;

export type ExposureProgram = 'Auto' | 'P' | 'Av' | 'Tv' | 'M' | 'replay';

export interface ExposureControlRecord {
  readonly program: ExposureProgram;
  readonly metering: ExposureMeteringMode;
  readonly exposureS: Seconds;
  readonly fNumber: number;
  readonly iso: number;
  readonly stackCount: number;
  readonly compensationEv?: number;
  readonly freezeNoise?: boolean;
}

export type ColourRampId = 'viridis' | 'inferno' | 'radio-amber' | 'xray-chandra';

export type ToneRecipeRecord =
  | {
      readonly kind: 'natural';
      readonly whiteKelvin: Kelvin;
      readonly keyLuminance: number;
      readonly contrast: number;
      readonly shoulder: number;
      readonly saturation: number;
      readonly oldFilm?: OldFilm;
    }
  | {
      readonly kind: 'survey';
      readonly name: string;
      readonly luptonQ: number;
      readonly stretch: number;
      readonly blackPercentile: number;
      readonly whitePercentile: number;
      readonly bandMatrix?: readonly (readonly number[])[];
      readonly saturation: number;
    }
  | {
      readonly kind: 'press';
      readonly name: string;
      readonly balance: readonly [number, number, number];
      readonly shoulder: number;
      readonly detail: number;
      readonly saturation: number;
      readonly longCompression: number;
      readonly visWeight: number;
    }
  | {
      readonly kind: 'look';
      readonly name: string;
      readonly whiteKelvin: Kelvin;
      readonly glare: number;
      readonly black: number;
      readonly margin: number;
      readonly key: number;
      readonly stretch: readonly [number, number];
      readonly contrast: number;
      readonly shoulder: number;
      readonly detail: number;
      readonly chroma: number;
      readonly chromaLimit: number;
      readonly whiten: number;
      readonly oldFilm?: OldFilm;
    }
  | {
      readonly kind: 'film-pass';
    }
  | {
      readonly kind: 'eye-vision';
      readonly photopicWhiteKelvin: Kelvin;
      readonly scotopicTint: readonly [number, number, number];
      readonly mesopicLowCdM2: number;
      readonly mesopicHighCdM2: number;
      readonly contrastFloor: number;
    }
  | {
      readonly kind: 'radio';
      readonly name: string;
      readonly ramp: ColourRampId;
      readonly minBrightnessK: number;
      readonly maxBrightnessK: number;
      readonly logScale: boolean;
    }
  | {
      readonly kind: 'xray';
      readonly name: string;
      readonly softWeight: readonly [number, number, number];
      readonly mediumWeight: readonly [number, number, number];
      readonly hardWeight: readonly [number, number, number];
      readonly asinhStretch: number;
    };

export interface CameraStageSwitches {
  readonly air?: boolean;
  readonly lensAndStars?: boolean;
  readonly focus?: boolean;
  readonly movement?: boolean;
  readonly flash?: boolean;
  readonly medium?: boolean;
  readonly development?: boolean;
  readonly output?: boolean;
}

export interface InstrumentRecord {
  readonly id: string;
  readonly name: string;
  readonly family: 'eye' | 'camera' | 'film' | 'instant' | 'plate' | 'telescope' | 'survey' | 'press' | 'look' | 'radio' | 'xray';
  readonly lens: LensDesignRecord;
  readonly pupil?: TelescopePupilRecord;
  readonly focus: FocusSettings;
  readonly flash?: FlashRecord;
  readonly mount: MountRecord;
  readonly exposure: ExposureControlRecord;
  readonly medium: MediumRecord;
  readonly tone: ToneRecipeRecord;
  readonly bandWavelengthsUm?: readonly number[];
  readonly bandLabels?: readonly string[];
}
