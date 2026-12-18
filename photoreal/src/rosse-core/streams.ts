/**
 * Upstream provenance: Ma1achy/Rosse main @ b06d21d6f0b946285b2f0af657aa45530b617ca8
 *
 * Bidirectional port-back invariant: Rosse ink streams 0..63 are permanently reserved.
 * All photometric catalogue, dust-volume, hierarchy, variation, noise, and foreground-star
 * streams start at >= 64.
 */

import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_DUST, STREAM_PHOTO_KNOTS, STREAM_PHOTO_LOD, STREAM_PHOTO_VARIATION, STREAM_PHOTO_NOISE, STREAM_PHOTO_FGSTARS } from '../photometric/generated/abi';
export { ROSSE_RESERVED_STREAM_LIMIT, STREAM_PHOTO_STELLAR, STREAM_PHOTO_DUST, STREAM_PHOTO_KNOTS, STREAM_PHOTO_LOD, STREAM_PHOTO_VARIATION, STREAM_PHOTO_NOISE, STREAM_PHOTO_FGSTARS } from '../photometric/generated/abi';

export const PhotoStream = {
  stellar: STREAM_PHOTO_STELLAR,
  dust: STREAM_PHOTO_DUST,
  knots: STREAM_PHOTO_KNOTS,
  lod: STREAM_PHOTO_LOD,
  variation: STREAM_PHOTO_VARIATION,
  noise: STREAM_PHOTO_NOISE,
  fgstars: STREAM_PHOTO_FGSTARS,
} as const;

export type PhotoStreamName = keyof typeof PhotoStream;
