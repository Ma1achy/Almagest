import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { StarPlace } from '../../../../../universe/address';
import type { Answer } from '../../../../../universe/address/faces';

export interface StarNear { readonly address: string; readonly place: StarPlace; readonly atPc: Vec3; readonly massSun: number; readonly ageGyr: number }
export interface StarTree {
  near(middlePc: Vec3, radiusPc: number, most: number): readonly StarNear[];
  starsPerPc3(atPc: Vec3, cellPc: number): Answer<number>;
}

declare module '../../../../../universe/address/faces' {
  interface Faces { readonly 'star-tree': Face<StarTree> }
}
