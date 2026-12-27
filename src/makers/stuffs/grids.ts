export const THREE_GRID_UM: readonly number[] = [0.38, 0.46, 0.55, 0.61, 2.2, 8];
export const CRAFT_GRID_UM: readonly number[] = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6];
export const METAL_8_GRID_UM: readonly number[] = [0.35, 0.45, 0.55, 0.65, 0.85, 1.65, 2.2, 10.6];
export const METAL_7_GRID_UM: readonly number[] = [0.45, 0.55, 0.65, 0.86, 1.25, 2.2, 10.6];
export const ROCK_GRID_UM: readonly number[] = [0.35, 0.45, 0.55, 0.65, 0.86, 1.25, 1.65, 2.2, 10.6];
export const BEAST_GRID_UM: readonly number[] = [0.46, 0.55, 0.64, 1.2, 1.9, 8];

// source: PRIOR, the red one held on to 2.2 um; beyond 8 um few such things send anything back.
export const threeBandSent = (r: number, g: number, b: number): readonly number[] => [0.8 * b, b, g, r, r, 0.06];
