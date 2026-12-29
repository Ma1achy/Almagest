import type { Size } from './sizes';
/** The animals of the creature generator's sheets, seeds 1 to 64 of three worlds, and the parts of its places (spots.ts): as sizes.ts. Made by tools/fauna/bred.ts. */
export const BRED: Readonly<Record<string, Size>> = {};
/** Cameras of the places: from and to. */
export const BRED_VIEWS: Readonly<Record<string, readonly [readonly number[], readonly number[]]>> = {};
