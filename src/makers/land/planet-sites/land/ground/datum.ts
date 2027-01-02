import { len, scale, type Vector3 } from '../../../../../core/math/vec';
import type { ShapeSpec } from '../../../../cosmos/strange/record';
import { figureBoundsM } from '../../../../cosmos/strange/radius';
import { effectiveGravityVecMS2, solveFigure } from '../../../../cosmos/strange/shape';
import { datumRadiusM, figureRiseM, levelUp, type Datum, type Figured } from './datum-radius';

export { altitudeOver, datumRadiusM, figureRiseM, placedOver, type Datum, type Figured } from './datum-radius';

export function datumOf(shape: ShapeSpec): Datum | undefined {
  return shape.kind === 'sphere' ? undefined : { shape, figure: solveFigure(shape) };
}

export function plumbAt(datum: Datum, direction: Vector3): { readonly up: Vector3; readonly gravityMS2: number } {
  const pull = effectiveGravityVecMS2(datum.shape, datum.figure, scale(direction, datumRadiusM(datum, direction))), gravityMS2 = len(pull);
  // source: a fluid body's surface is level (Murray & Dermott 1999 sec. 4.6), so the line hangs square to the figure; the pull's own series of J2 and J4 misses that by degrees for a world near breaking up
  const up = datum.figure.kind === 'oblate' ? levelUp({ radiusM: datum.figure.meanRadiusM, land: { datum } }, direction) : scale(pull, -1 / gravityMS2);
  return { up, gravityMS2 };
}

export const plumbUp = (datum: Datum | undefined, direction: Vector3): Vector3 => datum ? plumbAt(datum, direction).up : direction;

export const datumBoundsM = ({ figure }: Datum) => figureBoundsM(figure);

export function standingOn({ radiusM, land }: Figured) {
  const datum = land?.datum;
  if (!datum) return;
  const { low, high } = datumBoundsM(datum);
  return { leastM: low - radiusM, mostM: high - radiusM, riseM: (direction: Vector3) => figureRiseM(datum, radiusM, direction), plumb: (direction: Vector3) => plumbAt(datum, direction) };
}
