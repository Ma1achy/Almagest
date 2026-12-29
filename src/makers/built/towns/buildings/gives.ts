import type { Answer, Spot } from '../../../../universe/address/faces';
import type { LaidScene } from '../../../shared/laid/scene';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { TownPlot } from '../../settlements/town';
import type { ContactSolid } from '../../../life/creatures/growth/builders';

export interface Room { readonly id: string; readonly use: string; readonly floor: number; readonly doors: readonly string[]; readonly areaM2: number; readonly centreM: Vec3; readonly widthM: number; readonly depthM: number; readonly heightM: number }
export interface RoomDoor { readonly id: string; readonly from: string; readonly to: string; readonly atM: Vec3; readonly widthM: number; readonly heightM: number }
export interface RoomStair { readonly id: string; readonly from: string; readonly to: string; readonly widthM: number; readonly stepRiseM: number; readonly points: readonly Vec3[] }
export interface PlotFrame { readonly originM: Vec3; readonly along: readonly [east: number, north: number] }
export interface BuildingSite {
  readonly centreDir: Vec3;
  readonly radiusM: number;
}
export type BuildingStage = 'building' | 'use' | 'repair' | 'ruin' | 'rebuilding';
export interface Building {
  readonly plot: TownPlot;
  readonly placement: PlotFrame;
  readonly site?: BuildingSite;
  readonly stage: BuildingStage;
  readonly maintained: string;
  readonly reasons: readonly string[];
  readonly design: string;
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
  readonly losses: { readonly cover: number; readonly timber: number; readonly floor: number };
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly buildings: Face<Building> }
}
