import { octDecode, octEncode, octWrap } from '../octa';
import { buildFrontMap, MSUN_PC3_PER_H, type FrontMap, type GasDensity } from './index';
export { MSUN_PC3_PER_H };

export interface FrontAsk {
  readonly photonsPerS: number;
  readonly ageMyr: number;
  readonly farPc: number;
  readonly leastPc: number;
  readonly dustToGas: number;
  readonly directions: number;
  readonly radii: number;
  readonly edge: number;
  readonly mean: number;
  readonly meanLow: number;
  readonly ln: Float32Array;
}

export const octDirection = (i: number, j: number, n: number) => octDecode((i + .5) / n, (j + .5) / n);

function densityOf({ directions: n, radii, leastPc, farPc, ln }: FrontAsk): GasDensity {
  return (d, r) => {
    const [u, v] = octEncode(d), x = u * n - .5, y = v * n - .5, i = Math.floor(x), j = Math.floor(y);
    const z = Math.min(radii - 1, Math.max(0, Math.log(r / leastPc) / Math.log(farPc / leastPc) * radii - .5)), k = Math.min(radii - 2, Math.floor(z));
    let sum = 0;
    for (let q = 0; q < 8; q++) {
      const [a, b] = octWrap(i + (q & 1), j + (q >> 1 & 1), n);
      sum += (q & 1 ? x - i : 1 - x + i) * (q & 2 ? y - j : 1 - y + j) * (q & 4 ? z - k : 1 - z + k) * ln[a + n * (b + n * (k + (q >> 2)))]!;
    }
    return Math.exp(sum);
  };
}

export function frontOf(ask: FrontAsk, n: number): FrontMap {
  return buildFrontMap({ q: ask.photonsPerS, ageMyr: ask.ageMyr, rMax: ask.farPc, dustToGas: ask.dustToGas, spread: 1 }, densityOf(ask), n);
}
