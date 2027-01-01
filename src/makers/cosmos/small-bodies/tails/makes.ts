import { draw } from '../../../../core/random/chain';

export interface GrainMake { readonly falls: number; readonly fallsFar?: number; readonly peakM: number; readonly fractal: number }
// source: arXiv:2309.15288 table 3, as fitted to 32 comets seen by Spitzer: the power by which the numbers of large grains fall, the commonest grain in um, and the fractal dimension, one seen of each comet
const SEEN: readonly (readonly [number, number, number])[] = [
  [4.2, .8, 2.727], [3.4, .3, 2.857], [3.6, .5, 2.857], [3.6, .3, 2.857], [4.2, .7, 2.727], [3.3, .2, 2.857], [3.9, .6, 2.727], [3.4, .4, 3],
  [3.8, .7, 2.727], [3.3, .4, 3], [3.3, .4, 3], [3.7, 1.1, 3], [3.7, .8, 2.727], [3.7, .6, 2.727], [4.3, .7, 2.727], [3.8, .7, 3],
  [3.4, .7, 3], [3.3, .4, 3], [3.3, .6, 3], [3.3, .4, 3], [3.3, 1.1, 2.609], [3.3, .4, 2.727], [3.3, .5, 3], [3.6, .7, 2.727],
  [3.5, 1, 2.857], [3.6, .9, 3], [3.5, 1, 2.727], [4.3, 1.5, 2.727], [3.6, .9, 2.727], [3.5, .9, 3], [4, 1, 2.727], [3.6, .6, 2.857],
];
export function grainMake(seed: number): GrainMake {
  const [falls, peakUm, fractal] = SEEN[Math.floor(draw(seed, 'small.grains') * SEEN.length)]!;
  return { falls, peakM: peakUm * 1e-6, fractal };
}
// source: Harker et al. 2002 as in arXiv:1703.00928, the numbers of Hale-Bopp's grains fell with the 3.4th power of their size near 3 au and with the 3.7th within three months of its perihelion; Harker, AAS 195 (2000) 58.03 for the other two
export const HALE_BOPP: GrainMake = { falls: 3.7, fallsFar: 3.4, peakM: 2e-7, fractal: 2.5 };
