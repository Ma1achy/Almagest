import { ShellParticles } from '../../shell-particles';
// source: app23.js L711–748, shellSprites (ADR 0011).
import { cosF, sinF } from '../../lines/f32math';
import { randF32 } from '../../../../../core/random/rng';
import { Stream } from '../../lines/galaxy/streams';
import {
  detectArcsCpu,
  shellRungs,
  shellSteps,
  type ShellArc,
} from './sim';
import { rotationOf, type Camera } from '../../lines/camera';
import { INSTANCE_WORDS } from '../marks/project-kernel';

const f = Math.fround;

export class CpuShells extends ShellParticles {
  arcs: ShellArc[] = [];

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
