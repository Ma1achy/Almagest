import type { CraftKey, MoverKey } from '../settlements/records';
import type {
  Kelvin,
  LocalPoint2,
  Metres,
  Moment,
  PopulationCount,
  Ratio,
  UnitDir3,
  Watts,
  WattsPerSquareMetre,
  Years,
} from '../settlements/units';
import type { NetStage } from './stages';

export type {
  Kelvin,
  LocalPoint2,
  Metres,
  Moment,
  PopulationCount,
  Ratio,
  UnitDir3,
  Watts,
  WattsPerSquareMetre,
  Years,
};

export type Seconds = number;
export type KilogramsPerSecond = number;
export type CubicMetresPerSecond = number;
export type LitresPerSecond = number;
export type BitsPerSecond = number;
export type Point3M = readonly [xM: Metres, yM: Metres, zM: Metres];

export type NetKindId =
  | 'water'
  | 'waste'
  | 'heat'
  | 'power'
  | 'fuel'
  | 'messages'
  | 'ways'
  | 'walls'
  | 'keeping'
  | 'air'
  | 'sound'
  | 'light';

export type NetScale = 'house' | 'street' | 'town' | 'region' | 'world' | 'system' | 'stars';

export type NetNodeRole = 'source' | 'user' | 'store' | 'change' | 'junction';

export type KeeperKind = 'household' | 'guild' | 'civic' | 'crown' | 'automated' | 'abandoned' | 'reclaimed';

export type LifecycleState = 'working' | 'strained' | 'failed' | 'ruined' | 'reused';

export type CorridorAlignment =
  | 'spring-slope'
  | 'river'
  | 'ridge'
  | 'street'
  | 'older-line'
  | 'least-cost-way'
  | 'sea-bed'
  | 'wall-ring'
  | 'orbit-line'
  | 'star-line';

export interface NetPartSpec {
  readonly subkind: string;
  readonly role: NetNodeRole | 'link';
  readonly needs?: readonly NetStage[];
  readonly label: string;
  readonly minCraftKey?: CraftKey;
  readonly minCraftValue: number;
  readonly baseCapacity: number;
  readonly lossPerKm: Ratio;
  readonly bestSpanYears: Years;
  readonly ruinAfterYears: Years;
  readonly stoneDurable: boolean;
  readonly buriedDepthM: Metres;
  readonly overheadHeightM: Metres;
  readonly capabilityTag: string;
}

export interface NetConversionRule {
  readonly fromNet: NetKindId;
  readonly ratioInPerOut: number;
  readonly forUphillHeadOnly: boolean;
}

export interface NetKindRecord {
  readonly id: NetKindId;
  readonly name: string;
  readonly unit: string;
  readonly debugColour: number;
  readonly gravityDriven: boolean;
  readonly gravitySign?: 1 | -1;
  readonly fluidDensityKgM3: number;
  readonly pumpEfficiency: Ratio;
  readonly signalSpeedMs: number;
  readonly eveningPeakFactor: number;
  readonly winterPeakFactor: number;
  readonly harvestPeakFactor: number;
  readonly tideSensitivity: Ratio;
  readonly conversion?: NetConversionRule;
  readonly parts: readonly NetPartSpec[];
}

export interface AgedElementState {
  readonly keeper: KeeperKind;
  readonly builtYear: Years;
  readonly bestYears: readonly [Years, Years];
  readonly ruinedYear: Years | null;
  readonly reusedYear: Years | null;
  readonly condition: Ratio;
  readonly state: LifecycleState;
}

export interface NetNode extends AgedElementState {
  readonly id: string;
  readonly netKind: NetKindId;
  readonly scale: NetScale;
  readonly role: NetNodeRole;
  readonly subkind: string;
  readonly designBaseId: string;
  readonly at: LocalPoint2;
  readonly spaceAtM?: Point3M;
  readonly elevationM: Metres;
  readonly headM: Metres;
  readonly capacity: number;
  readonly demandBase: number;
  readonly storeCapacity: number;
  readonly storeLevel: number;
  readonly treatmentShare: Ratio;
  readonly priority: number;
  readonly stillTurning: boolean;
  readonly childScopeAddress?: string;
  readonly coupledPowerNodeId?: string;
  readonly coupledFuelNodeId?: string;
  readonly why: string;
}

export interface NetLink extends AgedElementState {
  readonly id: string;
  readonly netKind: NetKindId;
  readonly scale: NetScale;
  readonly subkind: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly bidirectional: boolean;
  readonly points: readonly LocalPoint2[];
  readonly elevationsM: readonly Metres[];
  readonly spaceEndsM?: readonly [Point3M, Point3M];
  readonly lengthM: Metres;
  readonly widthM: Metres;
  readonly bearsNew: number;
  readonly bearsNow: number;
  readonly lossPerKm: Ratio;
  readonly mendAtMoment: Moment | null;
  readonly redundantCorridor: boolean;
  readonly follows: CorridorAlignment;
  readonly mover?: MoverKey;
  readonly why: string;
}

export interface Net {
  readonly id: string;
  readonly kind: NetKindId;
  readonly unit: string;
  readonly scale: NetScale;
  readonly scopeAddress: string;
  readonly moment: Moment;
  readonly ageYears: Years;
  readonly nodes: readonly NetNode[];
  readonly links: readonly NetLink[];
  readonly reasons: readonly string[];
}

export interface NodeFlowReading {
  readonly nodeId: string;
  readonly role: NetNodeRole;
  readonly subkind: string;
  readonly requestedDemand: number;
  readonly sourceSupplied: number;
  readonly storeDischarged: number;
  readonly storeCharged: number;
  readonly delivered: number;
  readonly shortfall: number;
  readonly satisfied: boolean;
  readonly powerUsedForPumpW: Watts;
  readonly contaminationShare: Ratio;
  readonly sicknessRate: Ratio;
  readonly state: LifecycleState;
  readonly givenUpReason: string | null;
}

export interface LinkFlowReading {
  readonly linkId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly bearsNow: number;
  readonly flowIn: number;
  readonly loss: number;
  readonly flowOut: number;
  readonly forwardFlowOut: number;
  readonly reverseFlowOut: number;
  readonly loadShare: Ratio;
  readonly uphillLiftM: Metres;
  readonly pumpPowerUsedW: Watts;
  readonly latencyS: Seconds;
  readonly state: LifecycleState;
}

export interface SicknessIncident {
  readonly wasteNodeId: string;
  readonly waterNodeId: string;
  readonly distanceM: Metres;
  readonly dropM: Metres;
  readonly affectedUserIds: readonly string[];
  readonly contaminationShare: Ratio;
  readonly why: string;
}

export interface SolvedNet {
  readonly net: Net;
  readonly nodeFlows: Readonly<Record<string, NodeFlowReading>>;
  readonly linkFlows: Readonly<Record<string, LinkFlowReading>>;
  readonly totalSourceIn: number;
  readonly totalStoreDischarged: number;
  readonly totalUserDelivered: number;
  readonly totalStoreCharged: number;
  readonly totalLosses: number;
  readonly totalDemand: number;
  readonly totalShortfall: number;
  readonly totalPumpPowerUsedW: Watts;
  readonly maxLatencyS: Seconds;
  readonly failedNodeIds: readonly string[];
  readonly overloadedLinkIds: readonly string[];
  readonly sickness: readonly SicknessIncident[];
}

export interface InfrastructureSlot {
  readonly id: string;
  readonly address: string;
  readonly scale: NetScale;
  readonly netKind: NetKindId;
  readonly workKind: string;
  readonly designBaseId: string;
  readonly at: LocalPoint2;
  readonly spaceAtM?: Point3M;
  readonly elevationM: Metres;
  readonly spanM: Metres;
  readonly capacity: number;
  readonly powerW: Watts;
  readonly heatW: Watts;
  readonly builtYear: Years;
  readonly state: LifecycleState;
  readonly active: boolean;
  readonly stillTurning: boolean;
  readonly why: string;
}

export interface MissingHouseNet {
  readonly kind: NetKindId;
  readonly reason: string;
}

export interface HouseServiceReading {
  readonly plotId: string;
  readonly streetId: string;
  readonly houseTier: 0 | 1 | 2 | 3;
  readonly requiredNets: readonly NetKindId[];
  readonly servedNets: readonly NetKindId[];
  readonly missingNets: readonly MissingHouseNet[];
  readonly waterLps: LitresPerSecond;
  readonly wasteLps: LitresPerSecond;
  readonly powerW: Watts;
  readonly heatW: Watts;
  readonly fuelW: Watts;
  readonly messagesBps: BitsPerSecond;
  readonly airLps: LitresPerSecond;
  readonly lightW: Watts;
  readonly soundRate: number;
  readonly sheltered: boolean;
  readonly kept: boolean;
  readonly sicknessRate: Ratio;
  readonly compliant: boolean;
}

export interface TownGrowthLimit {
  readonly maxSupportedHeads: PopulationCount;
  readonly maxStoreysSupported: number;
  readonly limitingNet: NetKindId;
  readonly byNetHeads: Readonly<Partial<Record<NetKindId, PopulationCount>>>;
  readonly why: string;
}

export interface WorldEnvironmentImpact {
  readonly nightLightPowerW: Watts;
  readonly wasteHeatPowerW: Watts;
  readonly thermalHeatFluxWm2: WattsPerSquareMetre;
  readonly smokeFluxKgS: KilogramsPerSecond;
  readonly riverWithdrawalM3S: CubicMetresPerSecond;
  readonly canalDiversionM3S: CubicMetresPerSecond;
  readonly returnFlowM3S: CubicMetresPerSecond;
  readonly untreatedEffluentM3S: CubicMetresPerSecond;
  readonly damStorageM3: number;
  readonly habitatFragmentationShare: Ratio;
  readonly waterQualityShare: Ratio;
  readonly nightSkyGlowWm2: WattsPerSquareMetre;
}

export type InfrastructureFault =
  | { readonly kind: 'peoples-off' }
  | { readonly kind: 'absent-on-world'; readonly bodyAddress: string; readonly why: string }
  | { readonly kind: 'unknown-address'; readonly address: string }
  | { readonly kind: 'unknown-net-kind'; readonly netKind: string }
  | { readonly kind: 'unknown-node'; readonly nodeId: string; readonly netId: string }
  | { readonly kind: 'unknown-link'; readonly linkId: string; readonly netId: string }
  | { readonly kind: 'invalid-action'; readonly action: string };
