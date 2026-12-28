import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import type { PhysicalCameraPresetId } from '../../../makers/cosmos/galaxy/spectrum/instrument-ids.gen';
import type { DiffractionSpikeMode } from '../../../makers/cosmos/galaxy/types';

export type ApertureShape = 'circular' | 'hexagonal_18' | 'megaprime' | 'gaia_rectangular';
export type DetectorArchitecture = 'ideal' | 'ccd' | 'h2rg' | 'cmos_abg' | 'retina' | 'mcp' | 'si_as' | 'h4rg_10' | 'hgcdte' | 'insb' | 'bolometer';
export type ExposureMeteringMode = NonNullable<ObsState['meteringMode']>;

export interface SpiderVaneSpec {
  angleDeg: number;
  widthFrac: number;
  offsetFrac?: number;
  halfChord?: boolean;
}

export interface PixelResponseTable {
  um: readonly number[];
  side: readonly number[];
  vertical?: readonly number[];
  corner: readonly number[];
}

export interface ExposureTiming {
  frameSec?: number;
  minSec?: number;
  maxSec?: number;
  overheadSec?: number;
  allowedSec?: readonly number[];
  forbiddenSec?: number;
  programmable?: boolean;
  maxStack?: number;
}

export interface LensBody {
  fNumberRange: readonly [number, number];
  exposureIndex: number;
  exposureIndexRange: readonly [number, number];
}

export interface PhysicalCameraConfig {
  presetId: PhysicalCameraPresetId;
  instrument: string | null;
  group: string;
  spikeMode: DiffractionSpikeMode;
  label: string;
  apertureShape: ApertureShape;
  detectorType: DetectorArchitecture;
  apertureDiameterM: number;
  focalLengthM: number;
  finder?: number;
  primaryFocalLengthM?: number;
  pixelSizeUm: number;
  centralObstructionRatio: number;
  rotatingSpider?: boolean;
  collectingAreaM2?: number;
  vignetting?: { centre: number; edge: number; radiusDeg: number };
  pulseResponse?: Readonly<Record<string, { first: number; widths: readonly number[]; control: 'pulseFuv' | 'pulseNuv' }>>;
  pulseFuv?: number;
  pulseNuv?: number;
  chargeShiftPerElectron?: readonly [number, number];
  spiderVanes: readonly SpiderVaneSpec[];
  mirrorPadCount: number;
  outerPupilRatio?: number;
  stpsf?: 'WFI' | 'NIRCam' | 'MIRI';
  companionInstrument?: string;
  wfiSca?: number;
  wfiFilterUm?: number;
  wfiGrism?: 'GRISM0' | 'GRISM1';
  nircamModule?: 'A' | 'B';
  wavefrontRmsNm: number;
  seeingFwhmArcsec: number;
  /** Wide-angle mirror microroughness / optical scatter aureole energy fraction (Racine 1996 / Sandin 2014). */
  aureoleEnergyFrac: number;
  aureoleCorePx: number;
  exposureTimeSec: number;
  stackCount: number;
  qeBands: [number, number, number];
  gainEPerAdu: number;
  fullWellElectrons: number;
  readNoiseElectrons: number;
  darkCurrentEPerSec: number;
  skyMagArcsec2: number;
  filterFracBandwidth: number;
  enableRealisticOptics: boolean;
  enableSaturationBleed: boolean;
  virtualCamera?: boolean;
  aureoleBeta?: number;
  aureoleOuterArcsec?: number;
  pixelResponse?: PixelResponseTable;
  timing?: ExposureTiming;
  thermal?: { kelvin: number; emissivity: number };
  selectableGain?: { adcMax: number };
  lens?: LensBody;
}

export interface AutoExposureConfig {
  enabled: boolean;
  meteringMode: ExposureMeteringMode;
  lowPercentile: number;
  highPercentile: number;
  targetKeyLuminance: number;
  minExposureMult: number;
  maxExposureMult: number;
  manualExposureMult: number;
}
