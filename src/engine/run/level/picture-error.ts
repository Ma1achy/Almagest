import { dot, type Vector3 } from '../../../core/math/vec';

export interface PictureNow {
  readonly whiteWm2Sr: number;
  readonly solids: readonly { readonly way: Vector3; readonly halfRad: number }[];
}
export const DARK: PictureNow = { whiteWm2Sr: 0, solids: [] };

export const shareOfWhite = (radianceWm2Sr: number, { whiteWm2Sr }: PictureNow) => whiteWm2Sr > 0 ? Math.min(1, radianceWm2Sr / whiteWm2Sr) : 1;

export const behindSolid = (way: Vector3, halfRad: number, { solids }: PictureNow) =>
  solids.some(solid => Math.acos(Math.min(1, Math.max(-1, dot(way, solid.way)))) + halfRad < solid.halfRad);

// source: src/engine/render/picture/visibility.wgsl PIC_UNSEEN_SHARE, a light so much dimmer than white that the picture leaves it out
const UNSEEN_SHARE = 1e-3;
export const unseenBeside = (share: number): boolean => share < UNSEEN_SHARE;

export const pictureErrorPx = (offPx: number, share: number) => offPx * share;
