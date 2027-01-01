import { type Figured } from '../../../land/planet-sites/land/ground/datum-radius';
import type { Answer, AnswerFault, Spot } from '../../../../universe/address/faces';
import type { LaidScene } from '../../../shared/laid/scene';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { TownPlot, TownWork } from '../../settlements/town';
import type { Backyard } from './backyard';
import type { ContactSolid } from '../../../life/creatures/growth/builders';

export interface Room { readonly id: string; readonly use: string; readonly floor: number; readonly doors: readonly string[]; readonly areaM2: number; readonly centreM: Vec3; readonly widthM: number; readonly depthM: number; readonly heightM: number }
export interface RoomDoor { readonly id: string; readonly from: string; readonly to: string; readonly atM: Vec3; readonly widthM: number; readonly heightM: number }
export interface RoomStair { readonly id: string; readonly from: string; readonly to: string; readonly widthM: number; readonly stepRiseM: number; readonly points: readonly Vec3[] }
export interface PlotFrame { readonly originM: Vec3; readonly along: readonly [east: number, north: number] }
export interface BuildingSite {
  readonly centreDir: Vec3;
  readonly radiusM: number;
  readonly land?: Figured['land'];
}
export type BuildingStage = 'building' | 'use' | 'repair' | 'ruin' | 'rebuilding';
export interface Regrowth {
  readonly coverShare: number;
  readonly heightM: number;
  readonly producers: readonly { id: string; densityPerM2: number }[];
}
export interface Building {
  readonly yard?: Backyard;
  readonly regrowth?: Answer<Regrowth>;
  readonly plot: TownPlot;
  readonly placement: PlotFrame;
  readonly site?: BuildingSite;
  readonly stage: BuildingStage;
  readonly maintained: string;
  readonly reasons: readonly string[];
  readonly design: string;
  readonly interiorFault?: AnswerFault;
  readonly rooms: readonly Room[];
  readonly solids: readonly ContactSolid[];
  readonly repairShare: number;
  at(spot: Spot): Answer<LaidScene>;
  readonly stairs: readonly RoomStair[];
  readonly doors: readonly RoomDoor[];
  readonly entrance?: readonly Vec3[];
  readonly seed: number;
  readonly built: string;
  readonly abandoned: string | null;
  readonly occupiedYears: number;
  readonly abandonedYears: number;
  readonly wallStressPa: number;
  readonly wallStuff: string;
  readonly wet: number;
  readonly fallenStones: number;
  readonly losses: { readonly cover: number; readonly timber: number; readonly floor: number };
}

export interface WorkMesh {
  readonly work: TownWork;
  readonly placement: PlotFrame;
  readonly site: BuildingSite;
  readonly built: string;
  readonly occupied: boolean;
  readonly berths: readonly Answer<{
    design: string; atM: Vec3; draughtM: number; clearanceM: number;
  }>[];
  at(spot: Spot): Answer<LaidScene>;
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly buildings: Face<Building>; readonly 'town-works': Face<WorkMesh> }
}
