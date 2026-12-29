// @ts-nocheck
// Of the old makers' places.ts, in a file of its own so that no two files load each other.
import type { V3 } from './kit.ts';
/** Where the eye of the scene being made stands: set by `scene`. */
export const LAST: { eye: V3 } = { eye: [0, 0, 0] };
