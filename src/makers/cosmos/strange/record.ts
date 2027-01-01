import type { Ring } from '../../../universe/systems/record';
import type { Vector3 } from '../../../core/math/vec';

export type StrangeChemistry =
  | 'silicate'
  | 'carbon'
  | 'iron'
  | 'sulphur'
  | 'ammonia'
  | 'salt'
  | 'glass-rain'
  | 'rock-vapour'
  | 'steam'
  | 'deep-ice'
  | 'methane'
  | 'gypsum';

export type FigureKind = 'sphere' | 'oblate' | 'tidal-egg' | 'contact-binary';

export type OrbitKind =
  | 'single'
  | 'locked-red'
  | 'double-planet'
  | 'ringed-moon'
  | 'submoon'
  | 'co-orbital'
  | 'sideways'
  | 'eccentric'
  | 'binary-suns'
  | 'dead-star'
  | 'rogue';

export type StoryKind =
  | 'quiet'
  | 'struck'
  | 'stripped-core'
  | 'crumbling-tail'
  | 'drowned'
  | 'frozen-thawed'
  | 'tectonic-rift'
  | 'volcanic-tide';

export type WeatherKind =
  | 'temperate'
  | 'permanent-storm'
  | 'day-night-wind'
  | 'metal-frost'
  | 'virga-rain'
  | 'glass-squall'
  | 'rock-vapour-wind'
  | 'steam-fog'
  | 'methane-haze'
  | 'vacuum-plume'
  | 'hydrogen-blanket';

export type SolventKind = 'none' | 'water' | 'brine' | 'ammonia' | 'methane' | 'magma' | 'hydrocarbon';

export type LandformKind =
  | 'plains'
  | 'buttes'
  | 'karst-towers'
  | 'salt-stairs'
  | 'ice-cliff'
  | 'tidal-flats'
  | 'lava-crust'
  | 'paterae'
  | 'cratered-iron'
  | 'diamond-scarps'
  | 'cryo-ridges'
  | 'steam-crags'
  | 'floating-isles';

export interface StarInput {
  readonly azimuthDeg: number;
  readonly elevationDeg: number;
  readonly temperatureK: number;
  readonly angularRadiusDeg: number;
  readonly fluxWm2: number;
  readonly massSun: number;
  readonly semiMajorAxisM: number;
}

export interface CompanionSpec {
  readonly ringIce?: number;
  readonly ring?: Ring;
  readonly bodyId?: string;
  readonly name: string;
  readonly massKg: number;
  readonly radiusM: number;
  readonly distanceM: number;
  readonly azimuthDeg?: number;
  readonly elevationDeg?: number;
  readonly albedo?: number;
  readonly hasRings: boolean;
  readonly ringInnerRadius: number;
  readonly ringOuterRadius: number;
  readonly ringTint?: readonly [number, number, number];
  readonly bandTintA?: readonly [number, number, number];
  readonly bandTintB?: readonly [number, number, number];
  readonly glowK?: number;
}

export interface ShapeSpec {
  readonly kind: FigureKind;
  readonly meanRadiusM: number;
  readonly massKg: number;
  readonly spinPeriodS: number;
  readonly momentOfInertiaFactor: number;
  readonly evenShare?: number;
  readonly companionMassKg: number;
  readonly companionDistanceM: number;
  readonly secondLobeRadiusM: number;
  readonly lobeSeparationM: number;
  readonly yieldStrengthPa: number;
}

export interface GasMix {
  readonly n2?: number;
  readonly o2?: number;
  readonly co2?: number;
  readonly ch4?: number;
  readonly nh3?: number;
  readonly h2?: number;
  readonly he?: number;
  readonly h2o?: number;
  readonly so2?: number;
  readonly s2?: number;
  readonly sio?: number;
  readonly co?: number;
}

export interface AerosolSpec {
  readonly opticalDepth550: number;
  readonly scaleHeightM: number;
  readonly angstromSlope: number;
  readonly singleScatterAlbedo: readonly [number, number, number];
  readonly asymmetryG: number;
  readonly fogDeckTopM: number;
  readonly fogExtinctionPerM: number;
}

export interface AtmosphereSpec {
  readonly pressurePa: number;
  readonly surfaceTempK: number;
  readonly tempSwingK: number;
  readonly lapseRateKM: number;
  readonly topAltitudeM: number;
  readonly ozoneDu: number;
  readonly gases: GasMix;
  readonly aerosol: AerosolSpec;
  readonly cloudCover: number;
  readonly cloudAltitudeM: number;
  readonly cloudStreak: number;
  readonly cloudTint: readonly [number, number, number];
  readonly permanentStormStrength: number;
}

export interface SurfaceSpec {
  readonly dustSource?: import('../../../core/physics/matter/vapour').VapourRecord;
  readonly chemistry: StrangeChemistry;
  readonly solvent: SolventKind;
  readonly seaCover: number;
  readonly seaLevelM: number;
  readonly seaAbsorptionPerM: readonly [number, number, number];
  readonly seaRoughness: number;
  readonly albedoLow: readonly [number, number, number];
  readonly albedoHigh: readonly [number, number, number];
  readonly albedoAccent: readonly [number, number, number];
  readonly specularMetallic: number;
  readonly roughness: number;
  readonly reliefM: number;
  readonly craterDensity: number;
  readonly internalHeatWm2: number;
  readonly substellarTempK: number;
  readonly meltSolidusK: number;
  readonly thermalEmissionGain: number;
  readonly metalFrostCondenseK: number;
  readonly metalFrostTint: readonly [number, number, number];
  readonly virgaDropRadiusM: number;
  readonly relativeHumidity: number;
}

export interface LandformSpec {
  readonly kind: LandformKind;
  readonly solidScaleM: number;
  readonly solidHeightRatio: number;
  readonly bedThicknessM: number;
  readonly terraceSizeM: number;
  readonly hotSpringTempK: number;
  readonly iceWallOffsetM: number;
  readonly duneWavelengthM: number;
  readonly plumeHeightM: number;
  readonly ringInnerRatio: number;
  readonly ringOuterRatio: number;
  readonly ringIce?: number;
  readonly ringTempK: number;
  readonly tailStrength: number;
  readonly microReliefDepth: number;
  readonly cameraEyeM: readonly [number, number, number];
  readonly cameraAzimuthDeg: number;
  readonly cameraElevationDeg: number;
  readonly cameraFovDeg: number;
  readonly orbitDistanceRadii: number;
  readonly orbitLatDeg: number;
  readonly orbitLonDeg: number;
  readonly orbitSunDir: readonly [number, number, number];
  readonly exposureStops: number;
}

export interface StrangeWorldRecord {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly seed: number;
  readonly cause: string;
  readonly chemistry: StrangeChemistry;
  readonly orbitKind: OrbitKind;
  readonly story: StoryKind;
  readonly weather: WeatherKind;
  readonly locked: boolean;
  readonly obliquityDeg: number;
  readonly eccentricity: number;
  readonly ageGyr: number;
  readonly magneticFieldEarth: number;
  readonly imagined: boolean;
  readonly imaginedFieldThreshold: number;
  readonly shape: ShapeSpec;
  readonly stars: readonly StarInput[];
  readonly ring?: Ring;
  readonly companion: CompanionSpec | null;
  readonly secondMoon: { readonly radiusM: number; readonly distanceM: number; readonly massKg: number } | null;
  readonly atmosphere: AtmosphereSpec;
  readonly surface: SurfaceSpec;
  readonly landforms: LandformSpec;
}

export interface FigureSolution {
  readonly kind: FigureKind;
  readonly meanRadiusM: number;
  readonly axisXM: number;
  readonly axisYM: number;
  readonly axisZM: number;
  readonly flattening: number;
  readonly loveNumberH: number;
  readonly rotationalQ: number;
  readonly tidalQ: number;
  readonly lobeSeparationM: number;
  readonly secondLobeRadiusM: number;
  readonly neckRadiusM: number;
  readonly sharesEnvelope: boolean;
}

export interface SurfaceSpotReading {
  readonly direction: Vector3;
  readonly positionM: Vector3;
  readonly radiusM: number;
  readonly geometricNormal: Vector3;
  readonly plumbUp: Vector3;
  readonly effectiveGravityMS2: number;
  readonly plumbTiltDeg: number;
  readonly potentialM2S2: number;
  readonly seaLevelOffsetM: number;
  readonly underSea: boolean;
  readonly localPressurePa: number;
  readonly localScaleHeightM: number;
  readonly localTempK: number;
}

export interface WalkStep {
  readonly step: number;
  readonly distanceM: number;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly radiusM: number;
  readonly effectiveGravityMS2: number;
  readonly plumbTiltDeg: number;
  readonly walkingGradePct: number;
  readonly seaLevelOffsetM: number;
  readonly localPressurePa: number;
  readonly localTempK: number;
  readonly underSea: boolean;
}

export interface WalkProof {
  readonly worldId: string;
  readonly shapeKind: FigureKind;
  readonly totalDistanceM: number;
  readonly minGravityMS2: number;
  readonly maxGravityMS2: number;
  readonly maxPlumbTiltDeg: number;
  readonly maxRadiusDeltaM: number;
  readonly steps: readonly WalkStep[];
}

export type StrangeFault =
  | { readonly kind: 'unknown-world'; readonly id: string }
  | { readonly kind: 'imagined-disabled'; readonly id: string; readonly setting: string }
  | { readonly kind: 'invalid-direction'; readonly direction: readonly [number, number, number] }
  | { readonly kind: 'invalid-parameter'; readonly field: string; readonly value: number; readonly says: string }
  | { readonly kind: 'part-not-in-yet'; readonly what: string };

export interface StrangeWorldReading {
  readonly address: string | null;
  readonly record: StrangeWorldRecord;
  readonly tail?: ReturnType<typeof import('./escape').silicateTail>;
  readonly orbits: ReturnType<typeof import('./neighbours').orbitParts>;
  readonly figure: FigureSolution;
  readonly meanGravityMS2: number;
  readonly escapeSpeedMS: number;
  readonly airDensityKgM3: number;
  readonly scaleHeightM: number;
  readonly dayNightWindMS: number;
  readonly metalFrostAltitudeM: number | null;
  readonly virgaFloorM: number | null;
  readonly crumblingRateKgS: number;
  readonly submoonCanLast: boolean | null;
  readonly coOrbitalIsStable: boolean | null;
  readonly why: readonly [string, string, string];
  readonly facesUsed: readonly string[];
  readonly missing: readonly { readonly kind: 'part-not-in-yet'; readonly what: string }[];
}
