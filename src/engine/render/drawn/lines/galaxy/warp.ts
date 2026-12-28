// source: app23.js L162–171, L831 and L1194, screen map SM.
import { NoiseSalt, vnoise, type NoiseField } from '../noise';

const f = Math.fround;

export const WOBBLE_SCALE = 0.011;
export const WOBBLE_AMPLITUDE = 26;

export const WOBBLE_KEY = 0;

export const WOBBLE_GAIN = 0.4;

export function wobbleAmplitude(distort: number): number {
  return distort > 0 ? f(distort * WOBBLE_AMPLITUDE * WOBBLE_GAIN) : 0;
}

export function smWarp(
  x: number,
  y: number,
  d0: number,
  field?: NoiseField | null,
): [number, number] {
  if (!(d0 > 0)) return [x, y];
  const s0 = f(WOBBLE_SCALE);
  const xs = f(x * s0);
  const ys = f(y * s0);
  const nx = f(
    vnoise(f(xs + f(3.1)), f(ys + f(7.7)), WOBBLE_KEY, NoiseSalt.wobbleX, field) - f(0.5),
  );
  const ny = f(
    vnoise(f(xs + f(11.3)), f(ys - f(2.9)), WOBBLE_KEY, NoiseSalt.wobbleY, field) - f(0.5),
  );
  return [f(x + f(d0 * nx)), f(y + f(d0 * ny))];
}
