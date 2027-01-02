import { dot, scale, sub, unit } from '../../../../core/math/vec';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';

export interface PageSeen { readonly address: string; readonly level: number; readonly relief?: boolean }
export interface GroundPicture {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly focalPx: number;
  readonly pages: readonly PageSeen[];
  readonly page: Int32Array;
  readonly awayM: Float32Array;
  readonly normal: Float32Array;
}
export const NO_PAGE = -1;

export function rayOf({ widthPx, heightPx, focalPx }: Pick<GroundPicture, 'widthPx' | 'heightPx' | 'focalPx'>, pixel: number): Vec3 {
  return unit([(pixel % widthPx + .5 - widthPx / 2) / focalPx, (Math.floor(pixel / widthPx) + .5 - heightPx / 2) / focalPx, -1]);
}
export const normalOf = ({ normal }: GroundPicture, pixel: number): Vec3 => [normal[3 * pixel]!, normal[3 * pixel + 1]!, normal[3 * pixel + 2]!];

export function slopeAt(picture: GroundPicture, from: number, to: number) {
  const n = normalOf(picture, from), here = rayOf(picture, from), there = rayOf(picture, to), facing = -dot(n, here), ahead = -dot(n, there);
  const awayM = picture.awayM[from]! * facing / ahead;
  return { awayM, facing: Math.min(facing, ahead), pixelM: awayM / picture.focalPx / ahead };
}
export function placeOf(picture: GroundPicture, pixel: number): Vec3 { return scale(rayOf(picture, pixel), picture.awayM[pixel]!); }
export function offSlopeM(picture: GroundPicture, from: number, to: number) {
  return dot(sub(placeOf(picture, to), placeOf(picture, from)), normalOf(picture, from));
}
