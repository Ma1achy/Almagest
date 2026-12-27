/** Where small plants grow: how many to a square metre at best, and the wetness, light and warmth they like with how far they bear from it (the old maker's: ../places/place.ts, herbs.ts). `patch`: width of their groups, m. */
import type { Want } from './index';
import { WANTS as ALL } from '../places/place';

const { fern: _fern, ...others } = ALL;
export const WANTS: Record<string, Want> = others;
export const RIVER: Readonly<Record<string, number>> = { reed: 1.7, cattail: 1.4, iris: 5, 'water-lily': 0.7, sedge: 3, 'marsh-marigold': 2, loosestrife: 4, meadowsweet: 2, horsetail: 1, nettle: 1.4, sward: 1.4, meadow: 1, buttercup: 1, parsley: 1 };
export const APART: ReadonlySet<string> = new Set(['dusk-fern', 'float-bladder', 'gale-mat', 'needles', 'cones', 'twigs']);
export const SALT: ReadonlySet<string> = new Set(['samphire', 'thrift', 'sea-holly', 'marram']);
