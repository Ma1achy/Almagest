import { ShellParticles } from '../../shell-particles';
import { randF32 } from '../../../../../core/random/rng';
import { Stream } from './streams';
import {
  detectRungsCpu,
  shellRungs,
  shellSteps,
  type ShellArc,
} from '../../shells';

export {
  detectRungsCpu,
  limbAlphas,
  radialHalfPeriod,
  shellCurves,
  shellRungs,
  type LimbGroup,
} from '../../shells';

const f = Math.fround;

export class CpuShells extends ShellParticles {
  arcs: ShellArc[] = [];

  run(): void {
    this.init();
    this.integrate(0, shellSteps(this.p));
    this.arcs = detectRungsCpu(this.xs, this.n, shellRungs(this.p));
  }
}

export function shellDots(sim: CpuShells, dotPool: readonly number[]): { at: [number, number, number]; tile: number; rot: number }[] {
  const ax = (sim.p.shellAxis * Math.PI) / 180, ca = f(Math.cos(ax)), sn = f(Math.sin(ax));
  return Array.from({ length: sim.n }, (_, i) => { const x = sim.xs[i * 4]!, y = sim.xs[i * 4 + 1]!; return { at: [f(f(x * ca) - f(y * sn)), f(f(x * sn) + f(y * ca)), sim.xs[i * 4 + 2]!], tile: dotPool[Math.floor(f(randF32(sim.key, Stream.shells, i, 20) * dotPool.length))] ?? 0, rot: f(randF32(sim.key, Stream.shells, i, 21) * f(6.28)) }; });
}
