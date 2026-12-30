import { scale, unit, type Vector3 } from '../../../../../core/math/vec';
import { broken } from '../../../../../core/result';
import type { FigureSolution, ShapeSpec } from '../../../../cosmos/strange/record';
import { figureBoundsM, effectiveGravityVecMS2, solveFigure, surfaceRadiusAlong } from '../../../../cosmos/strange/shape';

export interface Datum {
  readonly shape: ShapeSpec;
  readonly figure: FigureSolution;
}

export function datumOf(shape: ShapeSpec): Datum | undefined {
  return shape.kind === 'sphere' ? undefined : { shape, figure: solveFigure(shape) };
}

export function datumRadiusM({ figure }: Datum, direction: Vector3): number {
  const radius = surfaceRadiusAlong(figure, direction);
  return radius.ok ? radius.value : broken('Give the body a finite nonzero cube direction.');
}

export function plumbUp(datum: Datum | undefined, direction: Vector3): Vector3 {
  if (!datum) return direction;
  const positionM = scale(direction, datumRadiusM(datum, direction));
  return unit(scale(effectiveGravityVecMS2(datum.shape, datum.figure, positionM), -1));
}

export const datumBoundsM = ({ figure }: Datum) => figureBoundsM(figure);
