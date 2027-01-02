import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Moment } from '../../../universe/time/clock';

export type JetDomain = 'young-star' | 'galactic-heart';
export type JetRadiationKind = 'shock-lines' | 'synchrotron';

export interface TubeNode {
  readonly position: Vec3;
  readonly tangent: Vec3;
  readonly normal: Vec3;
  readonly radius: number;
  readonly radiusSlope: number;
  readonly arcLength: number;
  readonly twistRad: number;
  readonly twistRateRad: number;
  readonly stretchCoord: number;
  readonly stretchRate: number;
  readonly amplitude: number;
  readonly ageMyr: number;
  readonly spineSpeedC: number;
  readonly sheathSpeedC: number;
  readonly poloidalField: number;
  readonly toroidalField: number;
  readonly edgeSoftness: number;
  readonly patternSpeed: number;
  readonly inverseComptonShare: number;
}

export interface FlowShock {
  readonly arcLength: number;
  readonly strength: number;
  readonly coneSlope: number;
  readonly decayUp: number;
  readonly decayDown: number;
  readonly innerRadiusShare: number;
  readonly wobble: number;
  readonly coolingSkinShare: number;
  readonly coolingLayerShare: number;
  readonly lateralOffset: readonly [number, number];
}

export interface FlowTube {
  readonly label: string;
  readonly radiation: JetRadiationKind;
  readonly seed: number;
  readonly nodes: readonly TubeNode[];
  readonly shocks: readonly FlowShock[];
  readonly frequencyScale: number;
  readonly warpStrength: number;
  readonly edgeNoise: number;
  readonly edgeFieldBoost: number;
  readonly edgeTangential: number;
  readonly sheathFieldBoost: number;
  readonly threadScales: readonly [number, number, number];
  readonly stepFraction: number;
  readonly tubeLevel: number;
  readonly tubeWidth: number;
  readonly tubeSpread: number;
  readonly patchLife: number;
  readonly spectralIndex: number;
  readonly breakBaseGHz: number;
  readonly magneticMicroG: number;
  readonly clumpStrength: number;
  readonly hollowShare: number;
  readonly fieldCap: number;
  readonly flatFieldShare: number;
  readonly shockYieldBase: number;
}

export interface DustRingRecord {
  readonly seed: number;
  readonly sublimationRadiusPc: number;
  readonly opticalDepthV: number;
  readonly openHalfAngleRad: number;
  readonly windShare: number;
  readonly roughness: number;
  readonly luminosityW: number;
  readonly outerRadiusPc: number;
  readonly axis: Vec3;
  readonly broadLineShare: number;
  readonly ionisingPhotonsPerS: number;
  readonly torusCover: number;
}

export interface OutflowCavityRecord {
  readonly kind: 'protostellar-bowl' | 'cluster-cavity';
  readonly seed: number;
  readonly axis: Vec3;
  readonly lengthUnit: number;
  readonly widthUnit: number;
  readonly discScaleUnit: number;
  readonly discOpticalDepthV: number;
  readonly envelopeOpticalDepthV: number;
  readonly coreRadiusUnit: number;
  readonly starLuminosityW: number;
  readonly starTemperatureK: number;
  readonly shockDensityJump: number;
  readonly ambientHydrogenCm3: number;
  readonly ambientTemperatureK: number;
}

export interface JetBaseRecord {
  readonly gravityRadiusM: number;
  readonly bendRg: number;
  readonly scaleRg: number;
  readonly winding: number;
  readonly spinRate: number;
  readonly spineShare: number;
  readonly radialFalloff: number;
  readonly lorentzGain: number;
  readonly hotFlowScale: number;
  readonly hotFlowSlope: number;
  readonly selfAbsorptionDepth: number;
  readonly spectralIndex: number;
}

export interface StoredFlowPlacement {
  readonly piece: 'young-star' | 'young-star-root';
  readonly spectrum: 'shock' | 'radio';
  readonly seed: number;
  readonly centreUnit: Vec3;
  readonly axis: Vec3;
  readonly lengthUnit: number;
  readonly lineLuminosityW: number;
  readonly dustScale: number;
  readonly starLuminosityW: number;
  readonly starTemperatureK: number;
}

export interface JetPointPacket {
  readonly positionUnit: Vec3;
  readonly radiation: JetRadiationKind;
  readonly shares: readonly [number, number, number];
  readonly totalWatts: number;
  readonly magneticMicroG: number;
  readonly breakGHz: number;
  readonly spectralIndex: number;
}

export interface JetCauses {
  readonly sourceKind: string;
  readonly powerW: number;
  readonly luminosityW: number;
  readonly speedKmS: number;
  readonly ageMyr: number;
  readonly redshiftZ: number;
  readonly magneticMicroG: number;
  readonly breakHeadGHz: number;
  readonly breakCoreGHz: number;
  readonly ramPressurePa: number;
  readonly bendRadiusKpc: number;
  readonly ambientVelocityKmS: Vec3;
  readonly fanaroffRileyIndex: number;
  readonly restarted: boolean;
  readonly notes: readonly string[];
}

export interface JetSystemRecord {
  readonly address: string;
  readonly seed: number;
  readonly moment: Moment;
  readonly domain: JetDomain;
  readonly unitName: 'au' | 'pc' | 'kpc';
  readonly unitMetres: number;
  readonly axis: Vec3;
  readonly reachUnit: number;
  readonly totalPowerW: number;
  readonly tubes: readonly FlowTube[];
  readonly storedFlow?: StoredFlowPlacement;
  readonly dustRing?: DustRingRecord;
  readonly cavity?: OutflowCavityRecord;
  readonly jetBase?: JetBaseRecord;
  readonly points: readonly JetPointPacket[];
  readonly causes: JetCauses;
}

export interface JetFault {
  readonly kind: 'invalid-jet-parameter' | 'corrupt-flow-piece';
  readonly what: string;
  readonly says: string;
}
