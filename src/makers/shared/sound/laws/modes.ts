import type { RingingShape, SoundSolid } from '../making';
import { impedance, type SoundMedium } from '../wave/medium';
import { TWO_PI } from '../time';

export interface Body { readonly solid: SoundSolid; readonly shape: RingingShape; readonly sizeM: number; readonly thicknessM: number; readonly tensionNm: number; readonly beddingLoss: number; readonly warmthK?: number; readonly heldNsM?: number }
export interface Mode { readonly freqHz: number; readonly decayPerS: number; readonly pressurePerPush: number; readonly movingKg: number }

// source: Blevins, Formulas for Natural Frequency and Mode Shape, table 8-1, free bar.
const BAR = [4.73004074, 7.85320462, 10.9956078, 14.1371655, 17.2787597, 20.4203522, 23.5619449, 26.7035376];
// source: free round plate of Poisson ratio 0.3, roots of the free-edge equation (Itao and Crandall 1979), worked out again for this file.
const PLATE = [5.3583, 9.0031, 12.439, 20.4746, 21.8352, 33.4949, 35.2601, 38.4432];
// source: Lamb 1882, swings of a free ball of Poisson ratio 0.25 that move its surface in and out, 2 pi f R / shear speed, worked out again for this file.
const BALL = [2.64, 3.425, 3.916, 4.44, 4.865, 5.009, 6.033, 6.454];
// source: zeros of the Bessel functions (Fletcher and Rossing, table 3.1).
const DRUM = [2.4048, 3.8317, 5.1356, 5.5201, 6.3802, 7.0156, 7.5883, 8.4172];
export const MOST_MODES = 8;
// source: mean over the body of the square of a swing's shape, over the square of its greatest, about a quarter for bars and plates.
const SHAPE_SQUARE = 0.25;

export const shearPa = (s: SoundSolid): number => s.youngPa / (2 * (1 + s.poisson));
const shearSpeed = (s: SoundSolid) => Math.sqrt(shearPa(s) / s.densityKgM3);
const massOf = ({ solid, shape, sizeM: size, thicknessM: thick }: Body): number =>
  solid.densityKgM3 * (shape === 'bar' ? size * thick * thick : shape === 'sphere' ? 4 / 3 * Math.PI * size ** 3 : Math.PI * size * size * thick);
const faceOf = ({ shape, sizeM: size, thicknessM: thick }: Body): number =>
  shape === 'bar' ? 4 * size * thick : shape === 'sphere' ? 4 * Math.PI * size * size : 2 * Math.PI * size * size;

// source: Kirchhoff plate dispersion coefficient, sqrt(flexural rigidity / surface density).
export const bendingM2S = (solid: SoundSolid, thicknessM: number) =>
  thicknessM * Math.sqrt(solid.youngPa / (12 * solid.densityKgM3 * (1 - solid.poisson ** 2)));

function pitchInEmptiness({ solid, shape, sizeM: size, thicknessM: thick, tensionNm }: Body, k: number): number {
  switch (shape) {
    // source: Euler and Bernoulli, f = beta^2 h sqrt(E / rho) / (4 pi sqrt(3) L^2).
    case 'bar': return BAR[k]! ** 2 * thick * Math.sqrt(solid.youngPa / solid.densityKgM3) / (4 * Math.PI * Math.sqrt(3) * size * size);
    // source: Kirchhoff, f = lambda^2 h sqrt(E / (12 rho (1 - nu^2))) / (2 pi R^2).
    case 'plate': return PLATE[k]! * bendingM2S(solid, thick) / (TWO_PI * size * size);
    case 'sphere': return BALL[k]! * shearSpeed(solid) / (TWO_PI * size);
    case 'membrane': return DRUM[k]! * Math.sqrt(tensionNm / (solid.densityKgM3 * thick)) / (TWO_PI * size);
  }
}
export function tunedTo(freqHz: number, body: Body): Body {
  const tooHigh = pitchInEmptiness(body, 0) / freqHz;
  return { ...body, sizeM: body.sizeM * (body.shape === 'bar' || body.shape === 'plate' ? Math.sqrt(tooHigh) : tooHigh) };
}
function mediumCarried({ solid, shape, sizeM: size, thicknessM: thick }: Body, medium: SoundMedium, k: number): number {
  const lighter = medium.densityKgM3 / solid.densityKgM3;
  // source: Blevins, table 14-1, medium moved by a square bar, 1.51 pi (h / 2)^2 for each metre.
  if (shape === 'bar') return 1.51 * Math.PI / 4 * lighter;
  if (shape === 'sphere') return 0;
  // source: Fahy and Gardonio, Sound and Structural Vibration: rho / k on each side of a sheet that bends with wavenumber k.
  return 2 * lighter * size / ((shape === 'plate' ? Math.sqrt(PLATE[k]!) : DRUM[k]!) * thick);
}

// source: Kinsler and others, Fundamentals of Acoustics, chapter 7: a skin on a closed drum sends as a small breathing ball, x^2 / (1 + x^2); what moves out on one side and in on the other as a swinging one, x^4 / (4 + x^4).
const radiatesAt = (around: number, shape: RingingShape): number => shape === 'membrane' ? around ** 2 / (1 + around ** 2) : around ** 4 / (4 + around ** 4);

// source: Zener 1937, Phys. Rev. 52, 230, and Lifshitz and Roukes 2000, Phys. Rev. B 61, 5600: heat flowing across a bending body of thickness h takes D w t / (1 + (w t)^2) of the swing's energy each radian, D = E a^2 T / (rho c) (for a plate times (1 + nu) / (1 - nu)), t = h^2 / (pi^2 k / (rho c)).
export function heatLoss({ solid, shape, thicknessM, warmthK }: Body, medium: SoundMedium, freqHz: number): number {
  const { youngPa, poisson, densityKgM3, heat: { heldJKgK, ledWMK, expansionPerK } } = solid;
  if (expansionPerK === undefined || (shape !== 'bar' && shape !== 'plate')) return 0;
  const heldPerM3 = densityKgM3 * heldJKgK, strength = youngPa * expansionPerK ** 2 * (warmthK ?? medium.temperatureK) / heldPerM3 * (shape === 'plate' ? (1 + poisson) / (1 - poisson) : 1);
  const turns = TWO_PI * freqHz * thicknessM ** 2 * heldPerM3 / (Math.PI ** 2 * ledWMK);
  return strength * turns / (1 + turns * turns);
}

export function modesOf(body: Body, medium: SoundMedium, count: number): Mode[] {
  const out: Mode[] = [], mass = massOf(body), face = faceOf(body), resists = impedance(medium);
  for (let k = 0; k < Math.min(MOST_MODES, count); k++) {
    const freqHz = pitchInEmptiness(body, k) / Math.sqrt(1 + mediumCarried(body, medium, k));
    const radiates = radiatesAt(TWO_PI * freqHz * body.sizeM / medium.soundMps, body.shape);
    // source: what holds the body is a resistance at a place of the swing as strong as the mean of its shape (finger pads 2 to 6 N s/m, Hajian and Howe 1997, from memory): its decay is R / (2 m).
    const inside = Math.PI * freqHz * (body.solid.lossFactor + heatLoss(body, medium, freqHz) + body.beddingLoss) + (body.heldNsM ?? 0) / (2 * mass), sent = 0.5 * resists * radiates * face / mass;
    // source: speed of a swing from a push over its moving mass, then power rho c sigma S <v^2> spread over a ball of 1 m.
    out.push({ freqHz, decayPerS: inside + sent, pressurePerPush: resists * Math.sqrt(radiates * face * SHAPE_SQUARE / (4 * Math.PI)) / (SHAPE_SQUARE * mass), movingKg: SHAPE_SQUARE * mass });
  }
  return out;
}
