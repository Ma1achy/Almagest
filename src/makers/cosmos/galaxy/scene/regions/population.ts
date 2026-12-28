import type { PressureKPerCm3, KmPerSecond, HydrogenPerCm3, HydrogenPc3PerCm3, MillionSolarLuminosities } from '../../laws/types';
import type { Vec3 as V3 } from '../../../../../core/physics/frames/coordinates';
import type { Gather } from '../../physics/gas/gather';

export interface Cluster { elements?: import('../../../../../universe/elements').Inventory; centre: V3; massMsun: number; ageMyr: number; key: number;   drawn?: number }
export interface HiiCluster extends Cluster {
  gather?: Gather;
  gathers?: Gather[];
  bornIn?: [densityPerCm3: number, widthPc: number];
  pressure?: PressureKPerCm3;
  eddy: KmPerSecond;
  id: string;
  centre: V3;
  massMsun: number; ageMyr: number;
  q: number;
  logZ: number;
  nPeak: HydrogenPerCm3; sigmaPc: number;
  cloudAt: V3; cloudPc: number;
  key: number;
  others: Cluster[];
  cloudGas?: HydrogenPc3PerCm3;
  lines?: LineMix;
  around?: MillionSolarLuminosities;
}

export interface LineMix { high: number; low: number; rim: number; edge: number; mean: number; meanLow: number; log10U: number; n: number; o3: number; n2: number; s2: number; hot: number }
// source: Byler+2017; ESTIMATE He I follows [O III]
export interface HiiPopulation { clusters: HiiCluster[]; q: number; smoothQ: number; smoothUsed: number;   smoothLeaked: number; usedQ: number; diffuseQ: number; mass: number; massShare: number }
// source: fit to 100 front maps (pc)
