import type { Moment } from '../../../universe/time/clock';

export type Vector3M = readonly [number, number, number];
export type Vector3Mps = readonly [number, number, number];
export type Vector3Mps2 = readonly [number, number, number];
export type RangePair = readonly [min: number, max: number];

export type ParticleMarkShape = 'disc' | 'square' | 'diamond' | 'cross' | 'pin';

export interface ParticleEmissionPart {
  readonly spawnShape: 'box' | 'disc';
  readonly halfExtentM: Vector3M;
  readonly initialVelocityMps: Vector3Mps;
  readonly velocitySpreadMps: number;
  readonly ratePerM2PerS: number;
  readonly baseRatePerS: number;
  readonly maxLifeS: number;
  readonly lifeJitter: number;
}

export interface ParticleBodyPart {
  readonly diameterRangeM: RangePair;
  readonly particleDensityKgM3: number;
  readonly defaultFluidDensityKgM3: number;
  readonly terminalSpeedMps: number;
  readonly quadraticDrag: boolean;
  readonly flatPlate: boolean;
  readonly flutterAmplitudeM: number;
  readonly flutterHz: number;
  readonly settlesOnGround: boolean;
  readonly meltsAboveK: number | null;
  readonly packedBedDensityKgM3: number;
  readonly resuspensionThresholdMps: number;
}

export interface ParticleForcesPart {
  readonly defaultGravityMps2: Vector3Mps2;
  readonly lightAccelerationMps2: Vector3Mps2;
  readonly thermalLiftMps: number;
  readonly thermalLiftScaleM: number;
  readonly orbitRadPerS: number;
  readonly vortexCoreRadiusM: number;
  readonly vortexSpinMps: number;
  readonly gridSteps: number;
}

export interface ParticleOpticalPart {
  readonly colourRgba: number;
  readonly markShape: ParticleMarkShape;
  readonly initialTemperatureK: number;
  readonly thermalCooling: boolean;
  readonly periodicFlash: boolean;
  readonly flashPeriodS: number;
  readonly emissivePowerW: number;
  readonly emissionWavelengthUm: number;
  readonly wayShutterS: number;
}

export interface ParticleTerminationPart {
  readonly endsAtGround: boolean;
  readonly endsAtWater: boolean;
  readonly underwater: boolean;
  readonly makesSplash: boolean;
}

export interface ParticleParts {
  readonly emission: ParticleEmissionPart;
  readonly body: ParticleBodyPart;
  readonly forces: ParticleForcesPart;
  readonly optical: ParticleOpticalPart;
  readonly termination: ParticleTerminationPart;
}

export interface ParticleRanges {
  readonly diameterMinM: RangePair;
  readonly diameterMaxM: RangePair;
  readonly particleDensityKgM3: RangePair;
  readonly terminalSpeedMps: RangePair;
  readonly velocitySpreadMps: RangePair;
  readonly maxLifeS: RangePair;
  readonly flutterAmplitudeM: RangePair;
  readonly thermalLiftMps: RangePair;
  readonly vortexSpinMps: RangePair;
  readonly emissivePowerW: RangePair;
}

export type ParticleBirth = 'drops' | 'flakes' | 'whirl' | 'spume' | 'foam' | 'vent' | 'strike' | 'outgassing' | 'saltation';

export interface ParticleCauses {
  readonly birth?: ParticleBirth;
  readonly domain: 'sheet' | 'spot';
  readonly minFluidDensityKgM3?: number;
  readonly maxFluidDensityKgM3?: number;
  readonly minRainMmPerHour?: number;
  readonly minTemperatureK?: number;
  readonly maxTemperatureK?: number;
  readonly minSurfaceExcessK?: number;
  readonly minWindSpeedMps?: number;
  readonly maxWindSpeedMps?: number;
  readonly minWindFrictionMps?: number;
  readonly maxRelativeHumidity?: number;
  readonly minRelativeHumidity?: number;
  readonly minLavaTemperatureK?: number;
  readonly requiresWater?: boolean;
  readonly requiresDryGround?: boolean;
  readonly requiresLooseDustOrSand?: boolean;
  readonly requiresVegetation?: boolean;
  readonly requiresDaylight?: boolean;
  readonly requiresNight?: boolean;
  readonly requiresOrbitRing?: boolean;
  readonly requiresCometIce?: boolean;
  readonly requiresThrustPlume?: boolean;
  readonly requiresMeteorEntry?: boolean;
  readonly requiresImpactOrVent?: boolean;
  readonly requiresImaginedLife?: boolean;
  readonly minCo2ColumnKgM2?: number;
}

export interface ParticleDesign {
  readonly id: string;
  readonly label: string;
  readonly derivedFrom?: string;
  readonly credit?: string;
  readonly parts: ParticleParts;
  readonly ranges: ParticleRanges;
  readonly causes: ParticleCauses;
}

export interface ParticleWindField {
  readonly frictionSpeedMS?: number;
  readonly referenceWindMps: Vector3Mps;
  readonly gustAmplitudeMps: number;
  readonly roughnessLengthM: number;
}

export interface ParticleSurfacePatch {
  readonly groundHeightAtOriginM: number;
  readonly groundSlopeX: number;
  readonly groundSlopeY: number;
  readonly waterLevelM: number | null;
}

export interface ParticleSourceRecord {
  readonly address: string;
  readonly seed: number;
  readonly designId: string;
  readonly epoch: Moment;
  readonly durationS: number | null;
  readonly peakRatePerS: number;
  readonly activeRateShare: number;
  readonly originM: Vector3M;
  readonly fluidDensityKgM3: number;
  readonly gravityMps2: Vector3Mps2;
  readonly parts: ParticleParts;
  readonly wind: ParticleWindField;
  readonly surface: ParticleSurfacePatch;
  readonly frameIndex?: number;
  readonly anchor?: { readonly direction: Vector3M; readonly radiusM: number };
}

export interface ParticlePlaceCauses {
  readonly fluidDensityKgM3: number;
  readonly gravityMps2: Vector3Mps2;
  readonly temperatureK: number;
  readonly rainMmPerHour: number;
  readonly relativeHumidity: number;
  readonly windMps: Vector3Mps;
  readonly surfaceExcessK: number;
  readonly waterDepthM: number;
  readonly brokenGroundShare: number;
  readonly canopyShare: number;
  readonly daylight: boolean;
  readonly lavaTemperatureK?: number;
  readonly orbitRadPerS?: number;
  readonly cometOutgassing?: boolean;
  readonly thrustActive?: boolean;
  readonly meteorFlux?: boolean;
  readonly impactOrVentActive?: boolean;
  readonly imaginedLife?: boolean;
  readonly co2ColumnKgM2?: number;
}
