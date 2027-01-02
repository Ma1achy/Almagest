import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../../universe/address/faces';

import type { FrontAsk } from './regions/front/ask';
import type { Shell } from '../remnant/shells';
import type { NebulaChildKind, NebulaChildRecord } from '../../laws/types';
import type { StarNear } from '../../subsystems/stars/gives';

export type NebulaKind = 'cloud' | 'ionised' | 'planetary' | 'remnant' | 'reflection' | 'dark';
export interface NebulaNear { readonly address: string; readonly kind: NebulaKind; readonly atPc: Vec3; readonly radiusPc: number;
  readonly form: NebulaChildKind;
  readonly bornKpc?: NebulaChildRecord['positionKpc'];
  readonly source?: StarNear;
  readonly ageMyr?: number;
  readonly hAlphaErgPerS?: number;
  readonly ionisingPhotonsPerS?: number;
  readonly progenitorMassMsun?: number;
  readonly seed: number;
  readonly oxygenOh12?: number;
  readonly densityHCm3?: number;
  readonly massMsun?: number;
  readonly oIii5007ErgPerS?: number;
  readonly nIi6584ErgPerS?: number;
  readonly sIi6725ErgPerS?: number;
  readonly mix?: { readonly o3: number; readonly n2: number; readonly s2: number };
  readonly shell?: Shell;
  readonly hot?: { readonly temperatureK: number; readonly emissionCm3: number; readonly oxygenOh12: number };
  readonly synchrotronErgPerSHz?: number;
}
export type NebulaPlace = Pick<NebulaNear, 'atPc' | 'radiusPc'>;

export interface GasPlace {
  readonly gasMsunPc3: number;
  readonly atomicCm3: number; readonly molecularCm3: number; readonly ionisedCm3: number; readonly temperatureK: number; readonly dustPerGas: number; readonly flowKmS: Vec3;
  readonly verySmallDustMsunPc3: number;
  readonly smallDustMsunPc3: number;
  readonly largeDustMsunPc3: number;
  readonly darkMsunPc3: number;
  readonly starsPerPc3: number;
  readonly lightLsunPc3: number;
  readonly magneticMicroG: number;
  readonly cosmicEvCm3: number;
}
export interface GasLevels {
  gas(atPc: Vec3, cellPc: number): Answer<GasPlace>;
}

export interface Nebulae extends GasLevels {
  readonly children: readonly NebulaNear[];
  birthGas(address: string): Promise<FrontAsk | undefined>;
  near(middlePc: Vec3, radiusPc: number, most: number): readonly NebulaNear[];
}

declare module '../../../../../universe/address/faces' {
  interface Faces { readonly nebulae: Face<Nebulae>; readonly 'gas-levels': Face<GasLevels>; readonly 'nebula-location': Face<NebulaPlace> }
}
