import * as det from '../../../core/math/det';
import { gravityM3KgS2 } from '../../../core/physics/orbits/period';
import { AU } from '../record';

// source: arXiv:astro-ph/0605139 (Arce & Sargent 2006, section 5.1, their own sources with those of the literature), log(full angle / deg) = .7 + .26 log(years); arXiv:2408.12788 (Dunham et al. 2024, abstract), it widens no more than to some 90 degrees, 20 either way
const AT_A_YEAR_DEG = 5.0119, GROWS = .26, WIDEST_DEG = 90;
export const cavityHalfRad = (years: number): number => Math.min(WIDEST_DEG, AT_A_YEAR_DEG * det.pow(Math.max(years, 1), GROWS)) * Math.PI / 360;
// source: OURS, that angle is seen from the star to the wall as high up as the beams of those maps are wide
const SEEN_AU = 1000;
export const wallLean = (halfRad: number): number => det.sin(halfRad) / det.cos(halfRad);
// source: src/kinds/cosmos/birth-disc/rust/src/field.rs, the wall as z = k R^1.5 in au
export const wallPower = (halfRad: number): number => SEEN_AU / det.pow(SEEN_AU * wallLean(halfRad), 1.5);

// source: Ulrich 1976, gas that falls in at a rate M' is M' / (4 pi sqrt(G M r^3)) dense, and a hundredth is dust
export const fallingDustKgM3 = (kgPerS: number, hostKg: number, au: number): number => .01 * kgPerS / (4 * Math.PI * Math.sqrt(gravityM3KgS2 * hostKg * det.whole(au * AU, 3)));
