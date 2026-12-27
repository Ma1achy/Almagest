import { randF32, randU32 } from '../../../core/random/rng';

const f = Math.fround;

/** 2π in f32. */
const TWO_PI = f(2 * Math.PI);
/** π in f32. */
const PI = f(Math.PI);
/** The largest f32 not above π: the cos argument is clamped to ±this, inside WGSL's bounded range. */
const PI_BELOW = f(3.1415925);

/**
 * A standard normal f32 from draws `draw` and `draw + 1` (Box–Muller, cosine branch).
 * `1 - u1` lies in (0, 1], so the logarithm is finite. cos(2π u2) is computed as
 * −cos(2π u2 − π), with the argument clamped to [−π, π], where WGSL bounds `cos`'s error.
 */
export function randGauss(seed: number, stream: number, index: number, draw: number): number {
  const u1 = randF32(seed, stream, index, draw);
  const u2 = randF32(seed, stream, index, (draw + 1) >>> 0);
  const r = f(Math.sqrt(f(f(-2) * f(Math.log(f(1 - u1))))));
  const arg = Math.min(Math.max(f(f(TWO_PI * u2) - PI), -PI_BELOW), PI_BELOW);
  return f(r * f(-Math.cos(arg)));
}

/**
 * A key fixes (seed, stream, index); `next()` walks the draw counter. A convenience for CPU code
 * that takes several draws per sample; the GPU twin keeps the counter in a local variable.
 */
export class Draws {
  draw = 0;
  constructor(
    readonly seed: number,
    readonly stream: number,
    readonly index: number,
  ) {}

  u32(): number {
    return randU32(this.seed, this.stream, this.index, this.draw++);
  }

  f32(): number {
    return randF32(this.seed, this.stream, this.index, this.draw++);
  }

  gauss(): number {
    const g = randGauss(this.seed, this.stream, this.index, this.draw);
    this.draw += 2;
    return g;
  }
}
