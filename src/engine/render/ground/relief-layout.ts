import { CELLS, STORE } from '../../../core/math/geometry/cube';

export const BLOCK_SIDE = 8;
export const BLOCK_CELLS = CELLS / BLOCK_SIDE;
export const BLOCKS_PER_PAGE = BLOCK_SIDE * BLOCK_SIDE;
export const TEXELS_PER_PAGE = STORE * STORE;
export const BOUNDS_WORDS = 4 + 4 * BLOCKS_PER_PAGE;
export const COVER_AT = BOUNDS_WORDS + TEXELS_PER_PAGE;
export const FIELDS_AT = COVER_AT + TEXELS_PER_PAGE;
// source: OURS, every second texel, for these change slower than the height
export const FIELD_SIDE = CELLS / 2 + 1;
export const PAINTED_AT = FIELDS_AT + FIELD_SIDE ** 2;
export const HEAT_AT = PAINTED_AT + 1;
export const HEAT_WORDS = Math.ceil(TEXELS_PER_PAGE / 4);
// source: WGSL 14.4.1, a structure that holds a vec4f is a whole number of 16 bytes long
export const TONE_AT = HEAT_AT + HEAT_WORDS;
export const RELIEF_WORDS = 4 * Math.ceil((TONE_AT + HEAT_WORDS) / 4);
