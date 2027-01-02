import { exp } from '../../../../../core/math/det';

// source: planet-sites land and living ground cover bins, diameters in metres
export const stoneDiametersM = [2, .5, .125] as const;

// source: Golombek and Rapp (1997), cumulative fractional rock coverage
export function stoneBands(cover: number): [number, number, number, number] {
  if (cover === 0) return [0, 0, 0, 0];
  const over = (diameterM: number) => cover * exp(-(1.79 + .152 / cover) * diameterM);
  const large = over(stoneDiametersM[0]), middle = over(stoneDiametersM[1]), fine = over(stoneDiametersM[2]);
  return [large, middle - large, fine - middle, cover - fine];
}
