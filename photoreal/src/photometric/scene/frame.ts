import type { Mat3, Vec3 } from './deformation';

/**
 * U1 CPU world placement. Store each displacement in its parent frame in pc (JS numbers,
 * f64), with a dimensionless row-major local-to-parent rotation. Compose camera and node
 * paths only up to their lowest common ancestor. A root-absolute subtraction loses precision.
 */
export interface NodeFrame {
  readonly originInParentPc: Readonly<Vec3>;
  readonly rotation: Mat3;
}
