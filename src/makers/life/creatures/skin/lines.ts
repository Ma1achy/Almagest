import type { BoneSegment, CoatSpec, Vec3 } from '../growth/types';

export interface Bone { readonly joint: number }
export interface Line {
  readonly role: BoneSegment['role'];
  readonly on: number;
  readonly bones: readonly Bone[];
  readonly pointsM: readonly Vec3[];
  readonly wideM: readonly number[];
  readonly deepM: readonly number[];
}
export interface Shape {
  readonly id: string;
  readonly longM: number;
  readonly lines: readonly Line[];
  readonly flesh?: { readonly base: string; readonly scale: number; readonly joints: readonly (readonly [id: string, index: number, restM: Vec3])[] };
  readonly eyes: readonly { readonly on: number; readonly share: number; readonly roundDeg: number; readonly radiusM: number; readonly pair: boolean }[];
  readonly coat: Pick<CoatSpec, 'word' | 'pattern' | 'thicknessM' | 'gloss' | 'translucency'> & { readonly back: Vec3; readonly belly: Vec3 };
}
