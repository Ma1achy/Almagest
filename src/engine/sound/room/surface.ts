import type { RoughSolid } from '../../simulate/matter/surface/solid';
import type { Metres } from './faces';
import { impedance, type SoundMedium } from '../../../makers/shared/sound/wave/medium';

export interface Surface { densityKgM3: number; soundMps: number; reliefM: Metres; hurst: number; flowResistivityPaSM2?: number; swallows?: number }
// source: bumps fall as their length to the 0.8 as on broken rock (engine/simulate/matter/laws.ts, `bumps`).
const HURST = 0.8;
export function surfaceOf({ densityKgM3, youngPa, poisson, reliefM, flowResistivityPaSM2 }: RoughSolid): Surface {
  // source: speed of a push in a wide body, sqrt(E (1 - nu) / ((1 + nu) (1 - 2 nu) rho)) (Kinsler and others, appendix).
  const soundMps = Math.sqrt(youngPa * (1 - poisson) / ((1 + poisson) * (1 - 2 * poisson) * densityKgM3));
  return { densityKgM3, soundMps, reliefM, hurst: HURST, flowResistivityPaSM2 };
}
// source: PRIOR: ripples of 5 mm on water under a light wind.
export const faceOf = ({ densityKgM3, soundMps }: SoundMedium): Surface => ({ densityKgM3, soundMps, reliefM: 0.005, hurst: HURST });

interface Complex { readonly re: number; readonly im: number }
const over = (a: Complex, b: Complex): Complex => { const d = b.re ** 2 + b.im ** 2; return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d }; };
const size2 = (a: Complex) => a.re ** 2 + a.im ** 2;

// source: Delany and Bazley 1970, Applied Acoustics 3, 105: impedance of a deep porous layer over that of the air, by rho f / sigma.
function porousImpedance(medium: SoundMedium, flowResistivityPaSM2: number, freqHz: number): Complex {
  const x = Math.min(1, medium.densityKgM3 * freqHz / flowResistivityPaSM2);
  return { re: 1 + 0.0571 * x ** -0.754, im: -0.087 * x ** -0.732 };
}

export function reflection(medium: SoundMedium, face: Surface, freqHz: number, cos: number): Complex {
  if (face.swallows !== undefined) return { re: Math.sqrt(1 - face.swallows), im: 0 };
  if (face.flowResistivityPaSM2 && medium.kind === 'gas') {
    const z = porousImpedance(medium, face.flowResistivityPaSM2, freqHz);
    return over({ re: z.re * cos - 1, im: z.im * cos }, { re: z.re * cos + 1, im: z.im * cos });
  }
  // source: Pierce 1981, Acoustics, eq. 3-6.7, with Snell's law; past the critical angle all comes back, turned in phase.
  const own = impedance(medium), other = face.densityKgM3 * face.soundMps, sine2 = (face.soundMps / medium.soundMps) ** 2 * (1 - cos * cos), root = Math.sqrt(Math.abs(1 - sine2));
  return sine2 > 1 ? over({ re: other * cos, im: -own * root }, { re: other * cos, im: own * root }) : { re: (other * cos - own * root) / (other * cos + own * root || 1), im: 0 };
}
export const thrownBack = (medium: SoundMedium, face: Surface, freqHz: number, cos: number): number => Math.min(1, size2(reflection(medium, face, freqHz, cos)));

// source: Rayleigh's roughness and Ogilvy 1991, Theory of Wave Scattering from Random Rough Surfaces: share that keeps the mirror way, exp(-(2 k h cos)^2), h the bumps of up to a wave.
export function mirrored({ reliefM, hurst }: Surface, waveM: Metres, cos: number): number {
  return Math.exp(-((4 * Math.PI * reliefM * Math.min(1, waveM) ** hurst * cos / waveM) ** 2));
}

// source: Pierce 1981, eq. 3-7.6: a wall that only has mass.
export function letThrough(from: SoundMedium, to: SoundMedium, face: Surface, thickM: Metres, freqHz: number, cos: number): number {
  const a = impedance(from) / cos, b = impedance(to) / cos, push = 2 * Math.PI * freqHz * face.densityKgM3 * thickM;
  return 4 * a * b / ((a + b) ** 2 + push * push);
}

export interface Shares { readonly mirrored: number; readonly scattered: number; readonly through: number; readonly swallowed: number }
export function sharesOf(medium: SoundMedium, face: Surface, freqHz: number, cos: number, thickM = Infinity): Shares {
  const back = thrownBack(medium, face, freqHz, cos), kept = mirrored(face, medium.soundMps / freqHz, cos), through = Math.min(1 - back, letThrough(medium, medium, face, thickM, freqHz, cos));
  return { mirrored: back * kept, scattered: back * (1 - kept), through, swallowed: 1 - back - through };
}
// source: Paris 1928: sound from all sides, the mean of the swallowed share over cos dOmega.
const SIDES = 32;
export function swallowedFromAllSides(medium: SoundMedium, face: Surface, freqHz: number): number {
  let sum = 0;
  for (let i = 0; i < SIDES; i++) { const cos = (i + 0.5) / SIDES; sum += 2 * cos * (1 - thrownBack(medium, face, freqHz, cos)) / SIDES; }
  return sum;
}

// source: Chien and Soroka 1975, J. Sound Vib. 43, 9, Q = r + (1 - r) F(w); F by the first two terms of its large-w and small-w forms joined, 1 / (1 + 2 w): PRIOR, off by up to some 30 % near w = 1.
export function overGround(medium: SoundMedium, face: Surface, freqHz: number, wayM: Metres, cos: number): Complex {
  const r = reflection(medium, face, freqHz, cos);
  if (!face.flowResistivityPaSM2 || face.swallows !== undefined) return r;
  const lets = over({ re: 1, im: 0 }, porousImpedance(medium, face.flowResistivityPaSM2, freqHz)), turns = 2 * Math.PI * freqHz * wayM / medium.soundMps, grazes = cos + lets.re;
  const w = { re: turns * grazes * lets.im, im: -0.5 * turns * (grazes ** 2 - lets.im ** 2) }, f = over({ re: 1, im: 0 }, { re: 1 + 2 * w.re, im: 2 * w.im });
  const q = { re: r.re + (1 - r.re) * f.re + r.im * f.im, im: r.im + (1 - r.re) * f.im - r.im * f.re }, much = Math.sqrt(size2(q));
  return much > 1 ? { re: q.re / much, im: q.im / much } : q;
}
