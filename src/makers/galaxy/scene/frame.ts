import type { Mat3, Vec3 } from './deformation';

export interface NodeFrame {
  readonly originInParentPc: Readonly<Vec3>;
  readonly rotation: Mat3;
}
