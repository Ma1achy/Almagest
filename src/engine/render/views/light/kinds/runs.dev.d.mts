export const KINDS: readonly string[];
export const SKY: 0, GROUND: 1, WATER: 2, THING: 3, THIN: 4, SUNLIT: 5;
export function runsOf(kinds: ArrayLike<number>): number[];
export function kindsOf(runs: readonly number[], pixels: number): Uint8Array | undefined;
export const kindNumbers: string;
