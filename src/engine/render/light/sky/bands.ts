import { xyzToRgb } from '../../../../core/physics/light/cie';

// source: sky-light/inputs.py, four-band fit to the CIE observer in planet-air §5.
export const skyBandsUm = [0.429, 0.473, 0.561, 0.627] as const;
export const skyRgb = [[9.39, -2.98, 33.8], [2.05, 14.29, 38.3], [30.38, 47, 1.01], [30.97, 13.86, 0.04]].map(xyzToRgb);

// source: planet-air/air.py, quadratic spacing about the forward peak.
export const phaseAnglesRad = Float64Array.from({ length: 1024 }, (_, i) => Math.PI * (i / 1023) ** 2);
