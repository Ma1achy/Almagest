/**
 * The hand wobble (`distort`): the reference's screen map `SM` (app23.js:L162–168), the twin of
 * `sm_warp` in src/shaders/common/warp.wgsl. Every mark goes through it: a bitmap mark's centre
 * (inst, app23.js:L171), a ribbon's vertices (buildCurves, L831) and a vector drawing's points
 * (expandVector, L1194). It moves a point by up to ±13 plate px per unit of `distort`, along a
 * smooth noise field in plate coordinates (so a galaxy slides through it when orbited or zoomed,
 * as in v21, reference notes 20.15).
 *
 * The field is the lattice noise of src/universe/stream/noise.ts (deliberate divergence 5) at v21's scale and
 * offsets, with a fixed lattice key: like v21's, it is the same field for every seed. f32 through
 * `Math.fround`, so both engines move a point by the same amount.
 *
 * v21's log-polar `unwrap` branch is dead code (reference notes 20.5) and is not reproduced.
 */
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
