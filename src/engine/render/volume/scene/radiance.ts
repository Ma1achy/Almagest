import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Nebulae, NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { GalaxyPart } from '../galaxies/part-colour';
import type { FlatSpace } from '../../debug-picture/scene';
import type { StarHome } from '../../star-life/level';

export interface GalaxyLight {
  readonly address: string;
  readonly watts: Vec3;
  readonly regions: readonly NebulaNear[];
  parts: readonly GalaxyPart[];
}

export interface LuminousSpace extends FlatSpace { light?: GalaxyLight }

export interface EmittingHome extends StarHome {
  field?: Nebulae;
  light: GalaxyLight;
}
