import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../../universe/address/faces';

export type NebulaKind = 'cloud' | 'ionised' | 'planetary' | 'remnant' | 'reflection' | 'dark';
export interface NebulaNear { readonly address: string; readonly kind: NebulaKind; readonly atPc: Vec3; readonly radiusPc: number }
export interface GasPlace { readonly atomicCm3: number; readonly molecularCm3: number; readonly ionisedCm3: number; readonly temperatureK: number; readonly dustPerGas: number; readonly flowKmS: Vec3 }
export interface Nebulae {
  near(middlePc: Vec3, radiusPc: number, most: number): readonly NebulaNear[];
  gas(atPc: Vec3, cellPc: number): Answer<GasPlace>;
}

declare module '../../../../../universe/address/faces' {
  interface Faces { readonly nebulae: Face<Nebulae> }
}
