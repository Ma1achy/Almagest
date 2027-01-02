import { DRAWING_WORDS, type PackedVectors } from '../../lines/vector';

export const WarpKind = {
  none: 0,
  rewind: 1,
  post: 2,
  tide: 3,
  tideScreen: 4,
  lens: 5,
  lensCounter: 6,
} as const;

function slotsOf(lib: PackedVectors, d: number, warp: number) {
  const o = d * DRAWING_WORDS;
  return {
    caps: (warp !== WarpKind.none ? lib.table[o + 7] : lib.table[o + 1]) ?? 0,
    dots: lib.table[o + 3] ?? 0,
    blobs: lib.table[o + 5] ?? 0,
  };
}

export function vectorSlots(library: PackedVectors) {
  const drawings: number[] = [];
  const warps: number[] = [];
  const capFirst: number[] = [];
  const dotFirst: number[] = [];
  const blobFirst: number[] = [];
  let nCapSlots = 0, nDots = 0, nBlobs = 0;
  return {
    add(drawing: number, warp: number) {
      drawings.push(drawing);
      warps.push(warp);
      capFirst.push(nCapSlots);
      dotFirst.push(nDots);
      blobFirst.push(nBlobs);
      const { caps, dots, blobs } = slotsOf(library, drawing, warp);
      nCapSlots += caps;
      nDots += dots;
      nBlobs += blobs;
    },
    packed() {
      return { drawings, warps, capFirst, dotFirst, blobFirst, nInst: drawings.length, nCapSlots, nDots, nBlobs };
    },
  };
}
