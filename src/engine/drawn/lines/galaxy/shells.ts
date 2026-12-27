import type { Curve } from '../curves';
import { randGaussF } from '../f32math';
import { Draws } from '../rng';
import { randF32 } from '../../../../core/random/rng';
import { Stream } from './streams';
import { strokeIndex, strokePools, type StrokesMeta } from '../strokes';

const f = Math.fround;
export const SHELL_DT = 0.02;
export const SHELL_RC2 = 0.3;
export const SHELL_RMAX = 4.2;
export const SHELL_AUTO_MID = 3;
export const SHELL_AUTO_HALF = 1.5;
export const SHELL_AUTO_SIGMA = 1;
export const SHELL_AUTO_ENVELOPE = 0.3;
export interface ShellParams {
  seed: number;
  shellTime: number;
  shellStars: number;
  shellAxis: number;
  auto?: number;
}

export function shellSteps(p: ShellParams): number {
  return Math.ceil(p.shellTime / SHELL_DT);
}

export function radialHalfPeriod(a: number): number {
  const N = 600;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N;
    const r = a * (1 - (1 - u) * (1 - u));
    const dr = (a * 2 * (1 - u)) / N;
    s += dr / Math.sqrt(Math.max(Math.log((a * a + SHELL_RC2) / (r * r + SHELL_RC2)), 1e-9));
  }
  return 2 * s;
}

export const SHELL_RUNGS = 16;
export const SUPPLY_W = 0.1;
export const SUPPLY_PCT = 3;
export const RUNG_OPEN_WIN = 0.12;

export interface ShellRungs {
  m0: number;
  r: Float32Array;
}

const RUNG_CACHE = new Map<number, ShellRungs>();

export function shellRungs(p: ShellParams): ShellRungs {
  const steps = shellSteps(p);
  const hit = RUNG_CACHE.get(steps);
  if (hit) return hit;
  const t = steps * SHELL_DT;
  const at = (m: number) => {
    let lo = 0.2;
    let hi = 8;
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (radialHalfPeriod(mid) * m < t) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  let m0 = 1;
  while (m0 < 400 && at(m0) > SHELL_RMAX - 0.05) m0++;
  const r = new Float32Array(SHELL_RUNGS);
  for (let i = 0; i < SHELL_RUNGS; i++) r[i] = at(m0 + i);
  const out = { m0, r };
  RUNG_CACHE.set(steps, out);
  return out;
}

export interface ShellArc {
  R: number;
  side: 1 | -1;
  open: number;
}

/** `dynAuto` (ADR 0127): the share of polar angles inside a shell's opening, and its clamp (rad) */
export const OPEN_PCT_AUTO = 0.95;
export const OPEN_MIN_AUTO = 0.6;
export const OPEN_MAX_AUTO = 1.5;

export const LIMB_CORE_LO = 0.25;
export const LIMB_CORE_HI = 0.75;
export const LIMB_CORE_W = 1.2;
export const LIMB_CORE_A = 0.65;

export const LIMB_WIN_STARTS = [0, 10, 20] as const;
export const LIMB_WIN_LEN = 21;
export const LIMB_A_MAX = 1;
export const LIMB_EPS = 0.08;

export interface LimbGroup {
  pts: [number, number, number][];
  first: number;
}

export function limbAlphas(
  pts: readonly [number, number, number][],
  los: readonly number[],
): number[] {
  const c = pts.map((q) => {
    const r = Math.hypot(q[0], q[1], q[2]) || 1;
    return (q[0] * (los[0] ?? 0) + q[1] * (los[1] ?? 0) + q[2] * (los[2] ?? 0)) / r;
  });
  let jstar = 0;
  let smin = Infinity;
  for (let j = 0; j < c.length; j++) {
    const s = Math.abs(c[j] as number);
    if (s < smin) {
      smin = s;
      jstar = j;
    }
  }
  for (let j = 0; j + 1 < c.length; j++) {
    const a = c[j] as number;
    const b = c[j + 1] as number;
    if (a * b < 0) {
      const t = j + a / (a - b);
      if (smin > 0 && Math.abs(t - 20) < Math.abs(jstar - 20)) jstar = t;
      smin = 0;
    }
  }
  const mid = Math.min(30, Math.max(10, jstar));
  const peak = Math.sqrt(LIMB_EPS / (smin + LIMB_EPS));
  return LIMB_WIN_STARTS.map((st) => {
    const w = Math.max(0, 1 - Math.abs(mid - (st + 10)) / 10);
    return LIMB_A_MAX * peak * w;
  });
}

export function shellCurves(
  arcs: readonly ShellArc[],
  p: ShellParams,
  strokes: StrokesMeta | undefined,
  picks?: readonly number[],
  scene3d = false,
  groups?: LimbGroup[],
): Curve[] {
  const pools = strokePools(strokes?.kind ?? []);
  const ax = (p.shellAxis * Math.PI) / 180;
  const curve = (pts: [number, number, number][], k: number, w = 1, a = 1): Curve => ({
    pts,
    w: (p.auto ? 0.9 : 0.7) * w,
    k,
    a,
    taper: false,
    stretch: false,
    edgeAlpha: false,
    role: 'shell',
  });
  const limb = (pts: [number, number, number][], k: number): Curve[] => {
    const n = pts.length - 1;
    const a = Math.round(n * LIMB_CORE_LO);
    const b = Math.round(n * LIMB_CORE_HI);
    return [curve(pts, k), curve(pts.slice(a, b + 1), k, LIMB_CORE_W, LIMB_CORE_A)];
  };
  const out: Curve[] = [];
  const limbWin = (pts: [number, number, number][], k: number): Curve[] => {
    const base = [curve(pts, k)];
    const first = out.length + base.length;
    if (groups) groups.push({ pts, first });
    return [
      ...base,
      ...LIMB_WIN_STARTS.map((st, q) =>
        curve(pts.slice(st, st + LIMB_WIN_LEN), k, LIMB_CORE_W, q === 1 ? LIMB_CORE_A : 0),
      ),
    ];
  };
  arcs.forEach((a, i) => {
    const pts: [number, number, number][] = [];
    const c0 = a.side > 0 ? 0 : Math.PI;
    for (let j = 0; j <= 40; j++) {
      const t = c0 - a.open + (2 * a.open * j) / 40;
      pts.push([a.R * Math.cos(t + ax), a.R * Math.sin(t + ax), 0]);
    }
    const u = new Draws(p.seed >>> 0, Stream.shells, 1000 + i).f32();
    if (scene3d && p.auto) {
      [-1, 1].forEach((m, q) => {
        const ph = (m * 50 * Math.PI) / 180;
        const mer: [number, number, number][] = pts.map((_, j) => {
          const t = c0 - a.open + (2 * a.open * j) / 40;
          const lx = a.R * Math.cos(t);
          const ly = a.R * Math.sin(t) * Math.cos(ph);
          return [
            lx * Math.cos(ax) - ly * Math.sin(ax),
            lx * Math.sin(ax) + ly * Math.cos(ax),
            a.R * Math.sin(t) * Math.sin(ph),
          ];
        });
        const v = new Draws(p.seed >>> 0, Stream.shells, 1200 + 2 * i + q).f32();
        out.push(...limbWin(mer, picks?.[i] ?? strokeIndex('faint', pools, v)));
      });
      return;
    }
    const kk = picks?.[i] ?? strokeIndex('faint', pools, u);
    if (p.auto) out.push(...limb(pts, kk));
    else out.push(curve(pts, kk));
    if (scene3d && !p.auto) {
      const rim: [number, number, number][] = [];
      const x0 = (a.side > 0 ? 1 : -1) * a.R * Math.cos(a.open);
      const rr = a.R * Math.sin(a.open);
      for (let j = 0; j <= 48; j++) {
        const ph = (2 * Math.PI * j) / 48;
        const y = rr * Math.cos(ph);
        rim.push([
          x0 * Math.cos(ax) - y * Math.sin(ax),
          x0 * Math.sin(ax) + y * Math.cos(ax),
          rr * Math.sin(ph),
        ]);
      }
      const v = new Draws(p.seed >>> 0, Stream.shells, 1100 + i).f32();
      out.push(curve(rim, strokeIndex('faint', pools, v)));
    }
  });
  return out;
}

/**
 * The rung detection (`dynAuto`, ADR 0128), the twin of `detect_rungs` in shells.wgsl: each rung, on
 * its side, is a shell if the stars that started within SUPPLY_W of its radius (kept in the fourth
 * word of each position) are at least SUPPLY_PCT per cent of the n; its opening is the 95th
 * percentile of the polar angles of the stars within RUNG_OPEN_WIN of the rung's radius on that side.
 */
export function detectRungsCpu(xs: ArrayLike<number>, n: number, rungs: ShellRungs): ShellArc[] {
  const rr = new Float32Array(n);
  const th = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = xs[i * 4] as number;
    const y = xs[i * 4 + 1] as number;
    const z = xs[i * 4 + 2] as number;
    rr[i] = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + f(z * z))));
    th[i] = f(Math.atan2(f(Math.sqrt(f(f(y * y) + f(z * z)))), Math.abs(x)));
  }
  const arcs: ShellArc[] = [];
  for (const side of [1, -1] as const) {
    for (let k = 0; k < SHELL_RUNGS; k++) {
      if (((rungs.m0 + k) & 1 ? -1 : 1) !== side) continue;
      const R = rungs.r[k] as number;
      let supply = 0;
      for (let i = 0; i < n; i++)
        if (Math.abs(f((xs[i * 4 + 3] as number) - R)) < f(SUPPLY_W)) supply++;
      if (supply * 100 < SUPPLY_PCT * n) continue;
      const angs: number[] = [];
      for (let i = 0; i < n; i++) {
        const x = xs[i * 4] as number;
        if (Math.abs(f((rr[i] as number) - R)) < f(RUNG_OPEN_WIN) && x * side > 0)
          angs.push(th[i] as number);
      }
      angs.sort((p, q) => p - q);
      const open = angs.length ? (angs[Math.floor(angs.length * OPEN_PCT_AUTO)] as number) : 0.6;
      arcs.push({ R, side, open: Math.min(OPEN_MAX_AUTO, Math.max(OPEN_MIN_AUTO, open)) });
    }
  }
  return arcs;
}

export class CpuShells {
  readonly n: number;
  readonly xs: Float32Array;
  readonly vs: Float32Array;
  arcs: ShellArc[] = [];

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
