import { pile } from '../../../../../core/physics/matter/substances/pile';
import type { Millimetres } from '../../../../../core/units';
import type { Rgb } from './record';

export interface SkinNumbers {
  readonly index: number;
  readonly scatterPerM: Rgb;
  readonly lossPerM: Rgb;
}

// source: diffusion through a slab lit evenly, extrapolated boundaries: Contini, Martelli & Zaccanti (1997), Applied Optics 36(19):4587; inner reflection -1.44/n^2 + .71/n + .668 + .0636 n, Groenhuis et al. (1983)
function slabPasses(index: number, scatterPerMm: number, lossPerMm: number, thicknessMm: Millimetres): number {
  const back = -1.44 / index ** 2 + 0.71 / index + 0.668 + 0.0636 * index;
  const reach = 1 / (scatterPerMm + lossPerMm);
  const beyond = (2 / 3) * reach * ((1 + back) / (1 - back));
  const fall = Math.sqrt((3 * lossPerMm) / reach);
  if (fall * thicknessMm < 1e-4) return (reach + beyond) / (thicknessMm + 2 * beyond);
  return Math.sinh(fall * (reach + beyond)) / Math.sinh(fall * (thicknessMm + 2 * beyond));
}

export function lightThroughLid(skin: SkinNumbers, thicknessMm: Millimetres): Rgb {
  const band = (c: 0 | 1 | 2) => slabPasses(skin.index, skin.scatterPerM[c] * 1e-3, skin.lossPerM[c] * 1e-3, thicknessMm);
  return [band(0), band(1), band(2)];
}

// source: Kubelka & Munk (1931), light sent back by a thick layer, with K = 2 loss and S = 3/4 reduced scattering
export function lightSentBack(skin: SkinNumbers): Rgb {
  const band = (c: 0 | 1 | 2) => pile(1 + (2 * skin.lossPerM[c]) / (0.75 * skin.scatterPerM[c]));
  return [band(0), band(1), band(2)];
}
