import type { Bands } from '../../../../core/physics/light/emission/bands';

export const inBand = (b: Bands, c: number, f: (um: number) => number) => {
  let sum = 0, all = 0;
  for (const [um, w] of b.channels[c]!) { sum += w * f(um / (1 + b.z)); all += w; }
  return all ? sum / all : f(b.channels[c]![0]![0] / (1 + b.z));
};
