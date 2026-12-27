import type { Numbers } from '../making';
import { impedance, type SoundMedium } from './medium';
import { TWO_PI } from '../time';

// source: BIPM, standard gravity, rounded; for whoever does not say where it is heard.
export const STANDARD_GRAVITY_MS2 = 9.81;
// source: PRIOR: the share of the work against friction that leaves as sound, for dry faces that do not ring of themselves; nobody's measurement is taken for it.
export const FRICTION_SOUND_SHARE = 1e-6;
// source: PRIOR: friction coefficient of two dry faces.
export const GRIP = 0.5;

// source: mean of p^2 / (rho c) over a ball of 1 m is the power over 4 pi.
export const pascalAt1m = (powerW: number, medium: SoundMedium): number => Math.sqrt(powerW * impedance(medium) / (4 * Math.PI));
export const joulesPerPa2S = (medium: SoundMedium): number => 4 * Math.PI / impedance(medium);

export const loadInN = ({ loadN, loadKg, gravityMs2 = STANDARD_GRAVITY_MS2 }: Numbers, otherwiseN: number): number => loadN ?? (loadKg === undefined ? otherwiseN : loadKg * gravityMs2);
export function powerInW(numbers: Numbers, rubs = false): number | undefined {
  const { heatKw, fallKgS, fallMs = 0, speedMs = 0.3, grip = GRIP } = numbers;
  if (rubs) return grip * loadInN(numbers, 10) * speedMs;
  if (heatKw !== undefined) return 1000 * heatKw;
  return fallKgS === undefined ? undefined : 0.5 * fallKgS * fallMs * fallMs;
}

// source: Lighthill 1952 and Curle 1955, a compact dipole: W = w^2 F^2 / (12 pi rho c^3). A flapper's lift rises and falls twice a beat by its weight; its drag, about as large as the lift (Dickinson, Lehmann and Sane 1999, Science 284, 1954, from memory: PRIOR), turns once a beat. Mean square root of each is m g / sqrt(2).
export function wingPowerW(liftKg: number, beatHz: number, medium: SoundMedium, gravityMs2 = STANDARD_GRAVITY_MS2): number {
  const force = liftKg * gravityMs2 / Math.SQRT2, turns = TWO_PI * beatHz * force;
  return (turns ** 2 + (2 * turns) ** 2) / (12 * Math.PI * medium.densityKgM3 * medium.soundMps ** 3);
}
