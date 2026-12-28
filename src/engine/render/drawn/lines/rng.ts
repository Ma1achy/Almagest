import { randF32, randU32 } from '../../../../core/random/rng';

const f = Math.fround;

const TWO_PI = f(2 * Math.PI);
const PI = f(Math.PI);
const PI_BELOW = f(3.1415925);

export function randGauss(seed: number, stream: number, index: number, draw: number): number {
  const u1 = randF32(seed, stream, index, draw);
  const u2 = randF32(seed, stream, index, (draw + 1) >>> 0);
  const r = f(Math.sqrt(f(f(-2) * f(Math.log(f(1 - u1))))));
  const arg = Math.min(Math.max(f(f(TWO_PI * u2) - PI), -PI_BELOW), PI_BELOW);
  return f(r * f(-Math.cos(arg)));
}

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
