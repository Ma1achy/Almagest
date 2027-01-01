import type { Vector3 } from '../../../../../core/math/vec';
import { broken } from '../../../../../core/result';
import { surfaceRadiusAlong } from '../../../../cosmos/strange/radius';
import type { FigureSolution, ShapeSpec } from '../../../../cosmos/strange/record';

export interface Datum {
  readonly shape: ShapeSpec;
  readonly figure: FigureSolution;
}

export function datumRadiusM({ figure }: Datum, direction: Vector3): number {
  const radius = surfaceRadiusAlong(figure, direction);
  return radius.ok ? radius.value : broken('Give the body a finite nonzero cube direction.');
}

export const figureRiseM = (datum: Datum | undefined, meanRadiusM: number, direction: Vector3): number => datum ? datumRadiusM(datum, direction) - meanRadiusM : 0;
