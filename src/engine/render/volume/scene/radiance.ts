import type { UnitInterval } from '../../../../core/units';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Nebulae } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { GalaxyPart } from '../galaxies/part-colour';
import type { DrawnNebulae } from '../nebulae/contract';
import type { NebulaPoints } from '../nebulae/points';
import type { FlatSpace } from '../../debug-picture/scene';
import type { StarHome } from '../../star-life/level';

export interface GalaxyLight {
  readonly address: string;
  readonly bands?: string;
  readonly watts: Vec3;
  // source: OURS, a galaxy opens out of its own dot: the share of its light that its map carries, the rest still shines as the dot, with the dot's own power
  readonly own?: number;
  readonly dotW?: Vec3;
  regions: NebulaPoints;
  nebulae?: DrawnNebulae;
  parts: readonly GalaxyPart[];
  older?: readonly GalaxyPart[];
  shown?: UnitInterval;
}

export interface LuminousSpace extends FlatSpace { light?: GalaxyLight }

export interface EmittingHome extends StarHome {
  field?: Pick<Nebulae, 'children'>;
  light: GalaxyLight;
}
