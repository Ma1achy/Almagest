import { len, scale, unit, type Vector3 } from '../../../../../core/math/vec';
import { equatorRadiusM } from '../../../../../core/physics/dynamics/figure';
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
  readonly planet?: { readonly flattening?: number };
}

export const figureRiseM = (datum: Datum | undefined, meanRadiusM: number, direction: Vector3): number => datum ? datumRadiusM(datum, direction) - meanRadiusM : 0;

// source: OURS, lengths along the axes of a figure times these turn its ellipsoid into the ball of its mean radius, horizons and straight rays kept; a pair of touching lobes has no such ball
export function toBall({ radiusM, land, planet }: Figured): Vector3 | undefined {
  const figure = land?.datum?.figure;
  if (figure) return figure.lobeSeparationM ? undefined : [radiusM / figure.axisXM, radiusM / figure.axisYM, radiusM / figure.axisZM];
  if (!planet?.flattening) return undefined;
  const wide = radiusM / equatorRadiusM(radiusM, planet.flattening);
  return [wide, wide, wide / (1 - planet.flattening)];
}

export const alongAxes = ([x, y, z]: Vector3, by: Vector3 | undefined): Vector3 => by ? [x * by[0], y * by[1], z * by[2]] : [x, y, z];

// source: OURS, what toBall adds to a length as the six numbers of a symmetric tensor, xx yy zz yz zx xy, so that it holds on axes turned against the figure
export type Swell = readonly [number, number, number, number, number, number];
export function swellOf(toBall: Readonly<Vector3>, turned: (axis: Vector3) => Vector3 = axis => axis): Swell {
  const axes = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vector3[]).map(turned), along = (i: number, j: number) => axes.reduce((sum, axis, k) => sum + (toBall[k]! - 1) * axis[i]! * axis[j]!, 0);
  return [along(0, 0), along(1, 1), along(2, 2), along(1, 2), along(2, 0), along(0, 1)];
}

// source: OURS, the normal of the figure, square to its horizon; a pair of touching lobes keeps the way from its middle
export function levelUp(world: Figured, direction: Vector3): Vector3 {
  const ball = toBall(world);
  return ball ? unit(alongAxes(alongAxes(direction, ball), ball)) : direction;
}

export const placedOver = (world: Figured, direction: Vector3, heightM: number): Vector3 =>
  scale(direction, world.radiusM + figureRiseM(world.land?.datum, world.radiusM, direction) + heightM);

export const altitudeOver = (world: Figured, atM: Vector3): number =>
  len(atM) - world.radiusM - figureRiseM(world.land?.datum, world.radiusM, unit(atM));

export const equatorM = (world: Figured): number => world.radiusM / (toBall(world)?.[0] ?? 1);
export function equatorOverPole(world: Figured): number {
  const ball = toBall(world);
  return ball ? ball[2] / ball[0] : 1;
}
