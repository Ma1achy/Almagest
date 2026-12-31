import { dot, type Vector3 } from '../../../core/math/vec';

/** What the picture shows now, as every asker of work sees it. White 0: nothing in it is brighter than what is asked for. */
export interface PictureNow {
  readonly whiteWm2Sr: number;
  readonly solids: readonly { readonly way: Vector3; readonly halfRad: number }[];
}
export const DARK: PictureNow = { whiteWm2Sr: 0, solids: [] };

/** How much of the picture's white a light makes that is not there yet: ground in daylight all of it, a galaxy beside it next to nothing. */
export const shareOfWhite = (radianceWm2Sr: number, { whiteWm2Sr }: PictureNow) => whiteWm2Sr > 0 ? Math.min(1, radianceWm2Sr / whiteWm2Sr) : 1;

export const behindSolid = (way: Vector3, halfRad: number, { solids }: PictureNow) =>
  solids.some(solid => Math.acos(Math.min(1, Math.max(-1, dot(way, solid.way)))) + halfRad < solid.halfRad);

/** How wrong the picture is without a piece of work: the pixels its light stands off by, times its share of white. All who ask for work say this. */
export const pictureErrorPx = (offPx: number, share: number) => offPx * share;
