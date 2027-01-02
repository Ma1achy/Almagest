import type { CatalogueStar } from '../../../../../universe/ages/gives';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { StarPlace } from '../../../../../universe/address';
import type { Answer } from '../../../../../universe/address/faces';

export type StarNear = Pick<CatalogueStar, 'address' | 'place' | 'atPc' | 'massSun' | 'ageGyr'> & Partial<Pick<CatalogueStar, 'lightLsunR' | 'ironDex' | 'progenitorMassSun'>>;

export type TreeStar = CatalogueStar;

export interface StellarSum {
  readonly count: number;
  readonly massSun: number;
  readonly lightLsunR: number;
}

export interface StarCell extends StellarSum {
  readonly level: number;
  readonly cell: Vec3;
  readonly atPc: Vec3;
  readonly edgePc: number;
  drifter(slot: number): Answer<DrifterNear>;
  children(): readonly StarCell[];
  stars(): readonly TreeStar[];
  resolved(): readonly TreeStar[];
}

export interface GlowingRegion {
  readonly address: string;
  readonly source: string;
  readonly atPc: Vec3;
  readonly radiusPc: number;
  readonly ageMyr: number;
  readonly hAlphaErgPerS: number;
  readonly stars: StellarSum;
  readonly clusters: readonly string[];
}

export interface StarCluster extends StellarSum {
  readonly address: string;
  readonly ageGyr: number;
  readonly kind: 'young-cluster' | 'globular-cluster';
  readonly first: StarPlace;
  readonly atPc: Vec3;
  readonly radiusPc: number;
  member(index: number): Answer<TreeStar>;
}

export interface DrifterNear {
  readonly address: string;
  readonly atPc: Vec3;
  readonly massKg: number;
  readonly ageGyr: number;
}

export interface StarBlock extends StellarSum {
  readonly stars: readonly TreeStar[];
}

export interface StellarBranches extends StellarSum {
  block(level: number, x: number, y: number, z: number): Answer<StarBlock>;
  readonly cells: readonly StarCell[];
  readonly clusters: readonly StarCluster[];
  regions(): Answer<readonly GlowingRegion[]>;
  star(address: string): Answer<TreeStar>;
  drifter(address: string): Answer<DrifterNear>;
}

export interface StarTree {
  readonly branches?: StellarBranches;
  near(middlePc: Vec3, radiusPc: number, most: number): readonly StarNear[];
  starsPerPc3(atPc: Vec3, cellPc: number): Answer<number>;
}

export interface StarsNearAsk { readonly points: readonly Vec3[]; readonly withinPc: number; readonly most: number }
export interface StarAround {
  readonly star: TreeStar;
  near(ask: StarsNearAsk): Promise<Answer<readonly (readonly StarNear[])[]>>;
}

declare module '../../../../../universe/address/faces' {
  interface Faces { readonly 'star-tree': Face<StarTree>; readonly 'star-around': Face<StarAround> }
}
