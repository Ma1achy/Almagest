import { len, scale, unit, type Vector3 } from '../../../../../core/math/vec';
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

export interface Figured {
  readonly radiusM: number;
  readonly land?: { readonly datum?: Datum };
}

export const figureRiseM = (datum: Datum | undefined, meanRadiusM: number, direction: Vector3): number => datum ? datumRadiusM(datum, direction) - meanRadiusM : 0;

// source: OURS, lengths along the axes of a figure times these turn its ellipsoid into the ball of its mean radius, horizons and straight rays kept; a pair of touching lobes has no such ball
export function toBall({ radiusM, land }: Figured): Vector3 | undefined {
  const figure = land?.datum?.figure;
  return figure && !figure.lobeSeparationM ? [radiusM / figure.axisXM, radiusM / figure.axisYM, radiusM / figure.axisZM] : undefined;
}

export const alongAxes = ([x, y, z]: Vector3, by: Vector3 | undefined): Vector3 => by ? [x * by[0], y * by[1], z * by[2]] : [x, y, z];

// source: OURS, the normal of the figure, square to its horizon; a pair of touching lobes keeps the way from its middle
export function levelUp(world: Figured, direction: Vector3): Vector3 {
  const ball = toBall(world);
  return ball ? unit(alongAxes(alongAxes(direction, ball), ball)) : direction;
}

export const placedOver = (world: Figured, direction: Vector3, heightM: number): Vector3 =>
  scale(direction, world.radiusM + figureRiseM(world.land?.datum, world.radiusM, direction) + heightM);

export const altitudeOver = (world: Figured, atM: Vector3): number =>
  len(atM) - world.radiusM - figureRiseM(world.land?.datum, world.radiusM, unit(atM));
