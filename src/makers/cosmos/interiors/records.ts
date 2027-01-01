import type { SeaClimate } from '../../../universe/systems/air/climate/open-sea';
import type { TidalOrbitInput } from '../../../core/physics/orbits/tides';
import type { RadialGrid, ShapeSolution } from '../../../core/physics/dynamics/hydrostatic';
import type { Kept } from '../magnetism/star/poles';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import type { Inventory } from '../../../universe/elements';

export type InsideFault =
  | { readonly kind: 'non-positive-mass'; readonly massKg: number }
  | { readonly kind: 'non-positive-radius'; readonly radiusM: number }
  | { readonly kind: 'negative-age'; readonly ageGyr: number }
  | { readonly kind: 'negative-insolation'; readonly insolationWm2: number }
  | { readonly kind: 'invalid-direction'; readonly direction: Readonly<Vector3> }
  | { readonly kind: 'material-not-in-yet'; readonly material: 'carbon' }
  | { readonly kind: 'depth-outside-body'; readonly depthM: number; readonly radiusM: number }
  | { readonly kind: 'non-finite-input'; readonly parameter: string; readonly value: number };

export type BodyClass =
  | 'rocky'
  | 'icy'
  | 'sub-neptune'
  | 'gas-giant'
  | 'brown-dwarf'
  | 'main-sequence'
  | 'giant-star'
  | 'white-dwarf'
  | 'neutron-star'
  | 'black-hole';

export type MatterKind =
  | 'iron'
  | 'iron-nickel'
  | 'iron-alloy'
  | 'silicate-perovskite'
  | 'silicate-rock'
  | 'basalt-granite'
  | 'water-ocean'
  | 'ice-ih'
  | 'high-pressure-ice'
  | 'metallic-hydrogen'
  | 'molecular-hydrogen'
  | 'cloud-deck'
  | 'hydrogen-plasma'
  | 'helium-core'
  | 'carbon-oxygen-degenerate'
  | 'neutron-crust'
  | 'nuclear-pasta'
  | 'neutron-superfluid'
  | 'vacuum-horizon';

export type Mineral =
  | 'ice-iii-v'
  | 'ice-vi'
  | 'ice-vii'
  | 'ice-x'
  | 'superionic-ice'
  | 'ionic-water'
  | 'silicon-carbide'
  | 'diamond'
  | 'graphite';

export type PhaseState =
  | 'solid'
  | 'liquid'
  | 'gas'
  | 'supercritical'
  | 'metallic-fluid'
  | 'plasma'
  | 'degenerate'
  | 'superfluid'
  | 'vacuum';

export type ConvectionState =
  | 'stagnant'
  | 'conductive'
  | 'convective'
  | 'radiative'
  | 'advective-jet';

export type NuclearReaction =
  | 'none'
  | 'deuterium'
  | 'pp-chain'
  | 'cno-cycle'
  | 'triple-alpha'
  | 'carbon-oxygen-shell';

export type TectonicRegime =
  | 'mobile-lid'
  | 'episodic'
  | 'stagnant-lid'
  | 'pipe-heat'
  | 'none';

export type { TidalOrbitInput };

export interface RemnantInput {
  readonly kind: 'white dwarf' | 'neutron star' | 'black hole';
  readonly progenitorMassSun: number;
  readonly coolingAgeGyr: number;
}

export interface LayerInventories {
  readonly core: Inventory;
  readonly mantle: Inventory;
  readonly crust: Inventory;
  readonly sea: Inventory;
  readonly air: Inventory;
}

export interface InsideBodyInput {
  readonly id: string;
  readonly seed: number;
  readonly faceSeed?: number;
  readonly kept?: Kept;
  readonly massKg: number;
  readonly radiusM?: number;
  readonly ageGyr: number;
  readonly spinPeriodS: number;
  readonly surfaceWarmthK: number;
  readonly surfacePressurePa: number;
  readonly insolationWm2: number;
  readonly belts?: Pick<SeaClimate, 'tiltRad' | 'locked' | 'starK' | 'gases'>;
  readonly ironShare: number;
  readonly waterShare: number;
  readonly gasShare: number;
  readonly elements?: Inventory;
  readonly layerInventories?: LayerInventories;
  readonly tidalOrbit?: TidalOrbitInput;
  readonly tidalPowerW?: number;
  readonly isStar?: boolean;
  readonly starTemperatureK?: number;
  readonly metallicityDex?: number;
  readonly remnant?: RemnantInput;
}

export interface ShellZone {
  readonly name: string;
  readonly innerRadiusM: number;
  readonly outerRadiusM: number;
  readonly massShare: number;
  readonly matter: MatterKind;
  readonly mineral?: Mineral;
  readonly phase: PhaseState;
  readonly convection: ConvectionState;
  readonly burning: NuclearReaction;
  readonly meanDensityKgM3: number;
  readonly electricalConductivitySm: number;
  readonly elements: Inventory;
}

export interface HeatBudget {
  readonly radiogenicW: number;
  readonly primordialCoolingW: number;
  readonly tidalW: number;
  readonly nuclearW: number;
  readonly coreOutflowW: number;
  readonly coreAdiabaticW: number;
  readonly coreBuoyancyFluxWm2: number;
  readonly surfaceOutflowW: number;
  readonly surfaceFluxWm2: number;
  readonly tectonicRegime: TectonicRegime;
  readonly plateSpeedMmYr: number;
  readonly volcanicFluxKm3Yr: number;
}

export interface DynamoRegion {
  readonly active: boolean;
  readonly ancientActive: boolean;
  readonly shellKind:
    | 'none'
    | 'iron-core'
    | 'metallic-hydrogen'
    | 'ionic-water'
    | 'stellar-convection'
    | 'degenerate-fossil'
    | 'neutron-crust';
  readonly innerRadiusM: number;
  readonly outerRadiusM: number;
  readonly meanDensityKgM3: number;
  readonly convectivePowerW: number;
  readonly convectiveVelocityMs: number;
  readonly rossbyNumber: number;
}

export interface InsideProfile {
  readonly id: string;
  readonly seed: number;
  readonly faceSeed: number;
  readonly kept?: Kept;
  readonly bodyClass: BodyClass;
  readonly massKg: number;
  readonly ageGyr: number;
  readonly spinPeriodS: number;
  readonly surfaceWarmthK: number;
  readonly surfacePressurePa: number;
  readonly shape: ShapeSolution;
  readonly heat: HeatBudget;
  readonly dynamo: DynamoRegion;
  readonly zones: readonly ShellZone[];
  readonly grid: RadialGrid;
}

export type DepthQueryOptions = { readonly moment?: Moment } & (
  | { readonly datum?: 'mean-shell'; readonly direction?: Readonly<Vector3> }
  | { readonly datum: 'local-surface'; readonly direction: Readonly<Vector3> }
);

interface DepthPlace {
  readonly depthM: number;
  readonly radiusFromCenterM: number;
  readonly zoneName: string;
  readonly matter: MatterKind;
  readonly mineral?: Mineral;
  readonly convection: ConvectionState;
  readonly flowMs: number;
  readonly sameAllRound: boolean;
  readonly elements: Inventory;
  readonly burning: NuclearReaction;
  readonly nuclearPowerWKg: number;
  readonly electricalConductivitySm: number;
}

export type DepthReading = DepthPlace & (
  | {
    readonly phase: PhaseState;
    readonly pressurePa: number;
    readonly warmthK: number;
    readonly densityKgM3: number;
    readonly pullMs2: number;
    readonly spacetime?: never;
  }
  | {
    readonly phase: 'vacuum' | null;
    readonly pressurePa: 0 | null;
    readonly warmthK: null;
    readonly densityKgM3: 0 | null;
    readonly pullMs2: null;
    readonly spacetime:
      | { readonly kind: 'schwarzschild-vacuum'; readonly massParameterKg: number; readonly curvaturePerM4: number }
      | { readonly kind: 'schwarzschild-singularity'; readonly massParameterKg: number };
  }
);
