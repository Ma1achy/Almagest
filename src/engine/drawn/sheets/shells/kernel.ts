/**
 * Shell galaxies on the CPU engine (ADR 0011): the twin of src/shaders/compute/shells.wgsl, function
 * for function. Reference: `shellSprites` (app23.js:L711–748). A cold satellite released far out
 * falls almost straight into a logarithmic potential; its stars' semi-implicit Euler steps are f32
 * here, as on the GPU. The detection of the shells is `detectArcsCpu` (src/sim/shells.ts).
 */
import { cosF, randGaussF, sinF } from '../../lines/f32math';
import { randF32 } from '../../../../core/random/rng';
import { Stream } from '../../lines/galaxy/streams';
import {
  SHELL_AUTO_ENVELOPE,
  SHELL_AUTO_HALF,
  SHELL_AUTO_MID,
  SHELL_AUTO_SIGMA,
  SHELL_DT,
  SHELL_RC2,
  detectArcsCpu,
  shellRungs,
  shellSteps,
  type ShellArc,
  type ShellParams,
} from './sim';
import { rotationOf, type Camera } from '../../lines/camera';
import { INSTANCE_WORDS } from '../marks/project-kernel';

const f = Math.fround;

/** The satellite's stars on the CPU. */
export class CpuShells {
  readonly n: number;
  readonly xs: Float32Array;
  readonly vs: Float32Array;
  arcs: ShellArc[] = [];

  constructor(
    readonly p: ShellParams,
    /** the counter RNG's key: the seed, or another when the goldens re-key */
    readonly key = p.seed >>> 0,
  ) {
    this.n = p.shellStars;
    this.xs = new Float32Array(this.n * 4);
    this.vs = new Float32Array(this.n * 4);
  }

  /** `init_shell` for every star (app23.js:L716–719). */
  init(): void {
    const g = (i: number, d: number) => randGaussF(this.key, Stream.shells, i, d);
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      // `dynAuto`: the satellite's core as v21's, and an envelope (30%) on a wide bell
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
      // the start radius stays in the fourth word: the supply of a shell (ADR 0128)
      if (this.p.auto) this.xs[o + 3] = this.xs[o];
      this.xs[o + 1] = f(g(i, 2) * f(0.02));
      this.xs[o + 2] = f(g(i, 4) * f(0.02));
      this.vs[o] = f(f(-0.1) + f(g(i, 6) * f(0.05)));
      this.vs[o + 1] = f(g(i, 8) * f(0.012));
      this.vs[o + 2] = f(g(i, 10) * f(0.012));
    }
  }

  /** `integrate`: steps `st0 … st1 − 1`. */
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

  /** The whole simulation, then the detection. */
  run(): void {
    this.init();
    const steps = shellSteps(this.p);
    this.integrate(0, steps);
    this.arcs = detectArcsCpu(
      this.xs,
      this.n,
      !!this.p.auto,
      this.p.auto ? shellRungs(this.p) : undefined,
    );
  }

  /**
   * `dots`: every star as a dots instance (8 words), from x and y only, turned by the infall axis
   * and placed with `scale` plate px per unit (app23.js:L741–747).
   */
  dots(
    pool: ArrayLike<number>,
    dotBase: ArrayLike<number>,
    scale: number,
    cam?: Camera,
  ): Float32Array {
    const R = cam ? rotationOf(cam) : null;
    const out = new Float32Array(this.n * INSTANCE_WORDS);
    const u = new Uint32Array(out.buffer);
    const ax = (this.p.shellAxis * Math.PI) / 180;
    const ca = f(Math.cos(ax));
    const sn = f(Math.sin(ax));
    const nPool = pool.length - 24;
    for (let i = 0; i < this.n; i++) {
      const x = this.xs[i * 4] as number;
      const y = this.xs[i * 4 + 1] as number;
      const t = pool[24 + Math.floor(f(randF32(this.key, Stream.shells, i, 20) * nPool))] as number;
      const size = f((dotBase[t] as number) * f(0.85));
      const rot = f(randF32(this.key, Stream.shells, i, 21) * f(6.28));
      const c = cosF(rot);
      const s = sinF(rot);
      const o = i * INSTANCE_WORDS;
      if (R) {
        // in the scene: turned by the infall axis about z, then the galaxy's own camera
        const z = this.xs[i * 4 + 2] as number;
        const gx = f(f(x * ca) - f(y * sn));
        const gy = f(f(x * sn) + f(y * ca));
        const X = f(f(gx * f(R.cz)) - f(gy * f(R.sz)));
        const ya = f(f(gx * f(R.sz)) + f(gy * f(R.cz)));
        const Y = f(f(ya * f(R.ci)) - f(z * f(R.si)));
        out[o] = f(400 + f(f(f(X * f(R.cp)) - f(Y * f(R.sp))) * f(scale)));
        out[o + 1] = f(400 + f(f(f(X * f(R.sp)) + f(Y * f(R.cp))) * f(scale)));
      } else {
        out[o] = f(400 + f(f(f(x * ca) - f(y * sn)) * f(scale)));
        out[o + 1] = f(400 + f(f(f(x * sn) + f(y * ca)) * f(scale)));
      }
      u[o + 2] = t;
      out[o + 3] = 1;
      out[o + 4] = f(c * size);
      out[o + 5] = f(s * size);
      out[o + 6] = f(-f(s * size));
      out[o + 7] = f(c * size);
    }
    return out;
  }
}
