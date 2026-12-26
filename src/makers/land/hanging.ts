/** Rock that hangs over: no page of heights can hold it, so it stands on the page as a thing (src/kinds/hanging-rock). On the place's plane, m, z as `height` has it. */
export interface HangingRock {
  /** Below 0 inside it. `scale`: what a true distance comes out as, or less. */
  gap(x: number, y: number, z: number, fp: number): number; scale: number;
  /** Between which heights any can be at a place. */
  range(x: number, y: number): readonly [low: number, high: number];
  /** Its size, m: the plane's own origin on the world's, and its radius. */
  R: number; from: readonly [x: number, y: number];
  /** Width of the columns it is cut in, m; 16 where nothing is said. Those of a close scene are small, and seen near by only. */
  side?: number;
  /** How its plane lies on the world: seen from above, or, `gnomonic`, from the world's middle. */
  lies?: 'gnomonic';
}
/** Of the land kinds and the close rock (makers/land/land-kinds/place.ts). */
const SOLID = /^(kind-(slot-canyon|tafoni|toadstools|column-coast|chalk-coast)|rock-(?!balls|clip).+)$/;
/** Of cloud/faults-and-fire (makers/land/faults/place.ts, faultHangs). */
const FAULTS = /^fault-(ridge-(stand|down)|columns|rope|rope-close|scarp|slip-stand|ice|io|mud|wrinkle|skylight|lake|ladder-[34]|neck|shield-rim|maar)$/;
/** Places that have such rock, told without making them. */
export const hasHanging = (id: string): boolean => id === 'arch' || id === 'hoodoos' || id === 'water-arch' || SOLID.test(id) || FAULTS.test(id) || id.startsWith('crag-');
/** Pages with texels this wide or wider, m, hold the tops of hanging rock; finer ones the ground under it, for there the rock itself stands. */
export const HOLDS_TOPS = 1;
