import type { Boundary } from '../../../../../engine/render/volume/air/profile';
import type { SolveAsk } from '../../../../../universe/systems/air/gives';
import { mix } from '../../../../../core/random/mix';

// source: OURS, in the worst place between the steps the sky of an Earth is 0.6 percent off by the median and 1.5 at most with the sun 40 degrees up, 0.3 and 3.4 with it 1 degree up; its colours 0.2 and 1.5 at most
const PRESSURE_LN = 0.1, HEAT_K = 5, ALBEDO = 0.02, DUST_LN = 0.1, LEAST_DUST = 0.003, MIXED_M = 250, WIDE_LN = 0.02, INLAND = 0.25, OZONE = 0.1;
// source: OURS, where skyProfile changes its layers or its heights
const LAYERS_CHANGE_PA = [3e5, 5e5];

const near = (x: number, step: number) => Math.round(x / step) * step;
const nearRatio = (x: number, step: number) => x > 0 ? Math.exp(near(Math.log(x), step)) : 0;

export function pressuresAround(pressurePa: number): readonly { readonly pressurePa: number; readonly share: number }[] {
  const step = Math.floor(Math.log(pressurePa) / PRESSURE_LN);
  let lowPa = Math.exp(step * PRESSURE_LN), highPa = Math.exp((step + 1) * PRESSURE_LN);
  const [thinPa, thickPa] = LAYERS_CHANGE_PA as [number, number];
  if (pressurePa < thinPa) highPa = Math.min(highPa, thinPa * (1 - 1e-6));
  else lowPa = Math.max(lowPa, thinPa);
  if (pressurePa <= thickPa) highPa = Math.min(highPa, thickPa);
  else lowPa = Math.max(lowPa, thickPa * (1 + 1e-6));
  const share = highPa > lowPa ? Math.min(1, Math.max(0, Math.log(pressurePa / lowPa) / Math.log(highPa / lowPa))) : 0;
  return [{ pressurePa: lowPa, share: 1 - share }, { pressurePa: highPa, share }].filter(one => one.share > 0);
}

export const steppedK = (temperatureK: number): number => (Math.floor(temperatureK / HEAT_K) + 0.5) * HEAT_K;

export const steppedRad = (radiusRad: number): number => nearRatio(radiusRad, WIDE_LN);

export const steppedBoundary = (b: Boundary): Boundary => ({
  radiusM: b.radiusM, radiusRad: steppedRad(b.radiusRad), albedo: b.albedo.map(a => near(a, ALBEDO)), fluxWm2Um: b.fluxWm2Um.map(() => 1), oxygenCdM2: 0,
  ...b.inland !== undefined && { inland: near(b.inland, INLAND) },
  ...b.dry !== undefined && { dry: near(b.dry, INLAND) },
  ...b.ozone !== undefined && { ozone: near(b.ozone, OZONE) },
  ...b.dust && { dust: b.dust.opticalDepth > 0 && b.dust.mixedDepthM > 0
    ? { opticalDepth: Math.max(LEAST_DUST, nearRatio(b.dust.opticalDepth, DUST_LN)), mixedDepthM: Math.max(MIXED_M, near(b.dust.mixedDepthM, MIXED_M)) } : b.dust },
});

export const solveKey = ({ profile, radiusRad }: SolveAsk): string => {
  const words = new Int32Array(profile.buffer, profile.byteOffset, profile.length), every = (from: number) => mix(from, ...words);
  return [every(1), every(2), profile.length, radiusRad].join('/');
};
