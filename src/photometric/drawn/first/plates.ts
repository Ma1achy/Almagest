/**
 * The first engine's slipped plates (render/plates.ts, palette.ts): three process inks printed a little out of register under the key ink. Offsets are in units of a page of 800, so they
 * belong to the plate: no zoom and no turn moves them. Its colour plate, each population in its own ink, is what `colour` does (paper.ts has its fifteen inks).
 */
export const SLIPPED = [
  { ink: [0, .55, .69], off: [-3.6, -1.2], gain: .32 },
  { ink: [.81, .06, .4], off: [3.4, 1], gain: .3 },
  { ink: [.89, .77, 0], off: [.6, 3.8], gain: .42 },
] as const;
