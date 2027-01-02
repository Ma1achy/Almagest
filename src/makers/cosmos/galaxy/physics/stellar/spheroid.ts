import { ciottiSersicBn } from '../../subsystems/stars/diffuse/profile';

// source: Prugniel and Simien, Sersic profile deprojection.
export function spheroidFit(index: number, edge = Infinity) {
  const bn = ciottiSersicBn(index);
  const slope = 1 - .6097 / index + .05463 / (index * index);
  const shape = (logR: number) => Math.exp(-slope * logR - bn * Math.exp(logR / index));
  const top = Math.min(Math.log(edge), 512 / 24 - 13);
  const floor = Number.isFinite(edge) ? shape(Math.log(edge)) : 0;

  const step = (top + 13) / 512;
  let integral = 0;
  for (let i = 0; i < 512; i++) {
    const logR = (i + .5) * step - 13;
    integral += Math.exp(3 * logR) * (shape(logR) - floor);
  }
  const norm = 1 / (4 * Math.PI * integral * step);
  return [bn, slope, norm, floor * norm] as const;
}
