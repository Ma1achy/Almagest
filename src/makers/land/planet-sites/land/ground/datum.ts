import { scale, unit, type Vector3 } from '../../../../../core/math/vec';
import type { ShapeSpec } from '../../../../cosmos/strange/record';
import { figureBoundsM } from '../../../../cosmos/strange/radius';
import { effectiveGravityVecMS2, solveFigure } from '../../../../cosmos/strange/shape';
import { datumRadiusM, type Datum } from './datum-radius';

export { datumRadiusM, figureRiseM, type Datum } from './datum-radius';

export function datumOf(shape: ShapeSpec): Datum | undefined {
  return shape.kind === 'sphere' ? undefined : { shape, figure: solveFigure(shape) };
}

export function plumbUp(datum: Datum | undefined, direction: Vector3): Vector3 {
  if (!datum) return direction;
  const positionM = scale(direction, datumRadiusM(datum, direction));
  return unit(scale(effectiveGravityVecMS2(datum.shape, datum.figure, positionM), -1));
}

export const datumBoundsM = ({ figure }: Datum) => figureBoundsM(figure);
