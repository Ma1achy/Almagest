import type { Pigment } from '../../../core/physics/light/colour/pigment';
import type { Gases } from '../../../universe/systems/air/sea';
import type { ProceduralGalaxyParams } from '../../cosmos/galaxy/types';
import type { Material } from '../../land/surfaces/materials';

export type Vec3 = readonly [number, number, number];

export interface StarCoronaRecord {
  readonly kind: 'stars-and-corona';
  readonly address: string;
  readonly seed: number;
  readonly massKg: number;
  readonly radiusM: number;
  readonly temperatureK: number;
  readonly rotationDayS: number;
  readonly ageGyr: number;
  readonly metalsDex: number;
}

export interface DeadStarRecord {
  readonly kind: 'dead-stars';
  readonly address: string;
  readonly seed: number;
  readonly remnantKind: 'white dwarf' | 'neutron star';
  readonly massKg: number;
  readonly radiusM: number;
  readonly temperatureK: number;
  readonly rotationDayS: number;
  readonly ageGyr: number;
  readonly magneticFieldG?: number;
  readonly accretingKgS?: number;
  readonly novaShellYears?: number;
}

export interface HoleJetRecord {
  readonly kind: 'holes-and-jets';
  readonly address: string;
  readonly seed: number;
  readonly massSun: number;
  readonly eddington: number;
  readonly spin?: number;
  readonly outerRg?: number;
  readonly jetPowerW?: number;
  readonly jetStrength?: number;
  readonly jetAxis?: Vec3;
  readonly jetHalfAngleRad?: number;
  readonly dustyTorusCover?: number;
}

export type GasPhaseKind = 'cold-atomic' | 'molecular' | 'ionised' | 'shocked' | 'hot-halo';

export interface GasCloudRecord {
  readonly kind: 'gas-by-kind';
  readonly address: string;
  readonly gasKind: GasPhaseKind;
  readonly areaM2: number;
  readonly thicknessM: number;
  readonly hydrogenDensityCm3: number;
  readonly electronDensityCm3?: number;
  readonly temperatureK: number;
  readonly oxygenOh?: number;
  readonly velocityDispersionKmS?: number;
  readonly shockSpeedKmS?: number;
  readonly cosmicRayScale?: number;
  readonly magneticFieldG?: number;
}

export interface DustCloudRecord {
  readonly kind: 'dust';
  readonly address: string;
  readonly areaM2: number;
  readonly tauV: number;
  readonly heatingU: number;
  readonly rV?: number;
  readonly uvIlluminated?: boolean;
}

export interface Illuminant {
  readonly starTemperatureK: number;
  readonly starRadiusM: number;
  readonly starDistanceM: number;
}

export interface WorldDayNightRecord extends Illuminant {
  readonly kind: 'worlds-day-night';
  readonly address: string;
  readonly seed: number;
  readonly worldMake: 'rock' | 'cloud' | 'sea' | 'ice' | 'neptune' | 'giant' | 'soot';
  readonly massKg: number;
  readonly radiusM: number;
  readonly warmthK: number;
  readonly pressurePa: number;
  readonly rotationDayS: number;
  readonly ageGyr: number;
  readonly traceReflections?: boolean;
  readonly otherSuns?: readonly Illuminant[];
  readonly starAgeGyr?: number;
  readonly tidalHeatWm2?: number;
  readonly gases?: Gases;
  readonly surfaceMaterial?: Material;
  readonly nightCityPowerW?: number;
  readonly cometActive?: boolean;
}

export interface AirWindowsRecord {
  readonly kind: 'air-windows';
  readonly address: string;
  readonly areaM2: number;
  readonly surfacePressurePa: number;
  readonly observerAltitudeM: number;
  readonly gravityMS2: number;
  readonly temperatureK: number;
  readonly gases: Gases;
  readonly wetSurface: boolean;
  readonly dustDepthV?: number;
  readonly cloudOpticalDepthV?: number;
  readonly daytimeIonosphere?: boolean;
  readonly zenithCosine?: number;
}

export interface SeaColumnRecord {
  readonly kind: 'seas';
  readonly address: string;
  readonly areaM2: number;
  readonly depthM: number;
  readonly temperatureK: number;
  readonly liquid: 'water' | 'methane' | 'lava';
  readonly chlorophyllMgM3?: number;
  readonly cdomPerM?: number;
  readonly siltGM3?: number;
  readonly chalkPerM?: number;
  readonly salinityPsu?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
}

export interface GroundPatchRecord {
  readonly kind: 'ground';
  readonly address: string;
  readonly areaM2: number;
  readonly material: Material | 'iron-metal' | 'aluminium-metal' | 'gold-metal';
  readonly temperatureK: number;
  readonly wetness?: number;
  readonly roughness?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
  readonly radioactiveCrust?: boolean;
}

export interface LivingBodyRecord {
  readonly kind: 'living-bodies';
  readonly address: string;
  readonly organism: 'plant-canopy' | 'warm-animal' | 'ectotherm' | 'bioluminescent';
  readonly areaM2: number;
  readonly massKg?: number;
  readonly temperatureK: number;
  readonly leafPigment?: Pigment;
  readonly leafLayers?: number;
  readonly coatReflectanceVis?: number;
  readonly bioluminescenceW?: number;
  readonly bioluminescenceUm?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
}

export interface TownRecord {
  readonly kind: 'towns';
  readonly address: string;
  readonly areaM2: number;
  readonly population: number;
  readonly powerPerPersonW?: number;
  readonly ambientTemperatureK: number;
  readonly nightLightingShare?: number;
  readonly lampTemperatureK?: number;
  readonly radioLeakageShare?: number;
  readonly beaconWatts?: number;
  readonly beaconAxis?: Vec3;
  readonly roofMaterial?: Material;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
}

export interface FireRecord {
  readonly kind: 'fires';
  readonly address: string;
  readonly fireKind: 'wildfire' | 'hearth' | 'lava-fissure';
  readonly areaM2: number;
  readonly flameTemperatureK: number;
  readonly emberTemperatureK?: number;
  readonly sootOpticalDepthV: number;
  readonly smokeColumnTauV?: number;
}

export interface ShipRecord {
  readonly kind: 'ships';
  readonly address: string;
  readonly hullAreaM2: number;
  readonly hullMaterial: 'aluminium' | 'gold' | 'white-paint' | 'carbon' | 'solar-cell';
  readonly hullTemperatureK: number;
  readonly reactorPowerW: number;
  readonly radiatorTemperatureK: number;
  readonly driveKind?: 'none' | 'chemical' | 'fusion' | 'pion';
  readonly thrustPowerW?: number;
  readonly driveAxis?: Vec3;
  readonly searchlightLumens?: number;
  readonly radarWatts?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
}

export interface SwarmRecord {
  readonly kind: 'swarms';
  readonly address: string;
  readonly coverageFraction: number;
  readonly orbitRadiusM: number;
  readonly starTemperatureK: number;
  readonly starRadiusM: number;
  readonly panelReflectanceVis?: number;
  readonly panelEmissivityIr?: number;
  readonly beaconWatts?: number;
}

export interface WebRegionRecord {
  readonly kind: 'the-web';
  readonly address: string;
  readonly target: 'galaxy' | 'cluster' | 'filament' | 'void';
  readonly galaxyParams?: ProceduralGalaxyParams;
  readonly stellarMassMsun?: number;
  readonly haloMassMsun?: number;
  readonly sfrMsunYr?: number;
  readonly activeNucleusErgS?: number;
  readonly nucleus?: HoleJetRecord;
  readonly jetStrength?: number;
  readonly redshiftZ?: number;
  readonly volumeMpc3?: number;
  readonly overdensity?: number;
}

export interface FirstLightRecord {
  readonly kind: 'first-light';
  readonly address: string;
  readonly areaM2: number;
  readonly redshiftZ?: number;
  readonly observerBeta?: number;
  readonly dipoleCosine?: number;
  readonly clusterComptonY?: number;
  readonly insideVisibilitySlab?: boolean;
}

export type PhysicalLightRecord =
  | StarCoronaRecord
  | DeadStarRecord
  | HoleJetRecord
  | GasCloudRecord
  | DustCloudRecord
  | WorldDayNightRecord
  | AirWindowsRecord
  | SeaColumnRecord
  | GroundPatchRecord
  | LivingBodyRecord
  | TownRecord
  | FireRecord
  | ShipRecord
  | SwarmRecord
  | WebRegionRecord
  | FirstLightRecord;

export type LightAddress = string | PhysicalLightRecord;
