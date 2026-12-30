import { randGaussF } from './lines/f32math';
import { randF32 } from '../../../core/random/rng';
import { Stream } from './lines/galaxy/streams';
import {
  SHELL_AUTO_ENVELOPE, SHELL_AUTO_HALF, SHELL_AUTO_MID, SHELL_AUTO_SIGMA,
  SHELL_DT, SHELL_RC2, type ShellParams,
} from './shells';

const f = Math.fround;

export class ShellParticles {
  readonly n: number;
  readonly xs: Float32Array;
  readonly vs: Float32Array;

  constructor(
    readonly p: ShellParams,
    readonly key = p.seed >>> 0,
  ) {
    this.n = p.shellStars;
    this.xs = new Float32Array(this.n * 4);
    this.vs = new Float32Array(this.n * 4);
  }

  init(): void {
    const g = (i: number, d: number) => randGaussF(this.key, Stream.shells, i, d);
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      const wide = this.p.auto && randF32(this.key, Stream.shells, i, 14) < f(SHELL_AUTO_ENVELOPE);
      this.xs[o] = wide
        ? f(
            f(SHELL_AUTO_MID) +
              f(
                f(SHELL_AUTO_HALF) *
                  f(Math.tanh(f(f(g(i, 12) * f(SHELL_AUTO_SIGMA)) / f(SHELL_AUTO_HALF)))),
              ),
          )
        : f(3 + f(g(i, 0) * f(0.5)));
      if (this.p.auto) this.xs[o + 3] = this.xs[o];
      this.xs[o + 1] = f(g(i, 2) * f(0.02));
      this.xs[o + 2] = f(g(i, 4) * f(0.02));
      this.vs[o] = f(f(-0.1) + f(g(i, 6) * f(0.05)));
      this.vs[o + 1] = f(g(i, 8) * f(0.012));
      this.vs[o + 2] = f(g(i, 10) * f(0.012));
    }
  }

  integrate(st0: number, st1: number): void {
    const dt = f(SHELL_DT);
    const rc2 = f(SHELL_RC2);
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      let x = this.xs[o] as number;
      let y = this.xs[o + 1] as number;
      let z = this.xs[o + 2] as number;
      let vx = this.vs[o] as number;
      let vy = this.vs[o + 1] as number;
      let vz = this.vs[o + 2] as number;
      for (let st = st0; st < st1; st++) {
        const fo = f(-1 / f(f(f(f(x * x) + f(y * y)) + f(z * z)) + rc2));
        vx = f(vx + f(f(fo * x) * dt));
        vy = f(vy + f(f(fo * y) * dt));
        vz = f(vz + f(f(fo * z) * dt));
        x = f(x + f(vx * dt));
        y = f(y + f(vy * dt));
        z = f(z + f(vz * dt));
      }
      this.xs[o] = x;
      this.xs[o + 1] = y;
      this.xs[o + 2] = z;
      this.vs[o] = vx;
      this.vs[o + 1] = vy;
      this.vs[o + 2] = vz;
    }
  }
}
