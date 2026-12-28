// source: app23.js L711–760, shellSprites and shellArcs (ADR 0003, 0009).
import type { Params } from '../../lines/params';
import {
  detectRungsCpu,
  OPEN_MAX_AUTO,
  OPEN_MIN_AUTO,
  OPEN_PCT_AUTO,
  SHELL_RMAX,
  type ShellArc,
  type ShellParams,
  type ShellRungs,
} from '../../shells';

export {
  detectRungsCpu,
  limbAlphas,
  radialHalfPeriod,
  SHELL_AUTO_ENVELOPE,
  SHELL_AUTO_HALF,
  SHELL_AUTO_MID,
  SHELL_AUTO_SIGMA,
  SHELL_DT,
  SHELL_RC2,
  shellCurves,
  shellRungs,
  shellSteps,
  type LimbGroup,
  type ShellArc,
  type ShellParams,
} from '../../shells';

// source: app23.js:L725
export const SHELL_BINS = 64;
export const SHELL_AXIS_DEFAULT = 30;

export function shellParamsOf(P: Params | ShellParams): ShellParams {
  const auto = 'dynAuto' in P ? (P.dynAuto > 0 ? 1 : 0) : (P.auto ?? 0);
  const axis =
    'dynAuto' in P && auto
      ? P.shellAxis - SHELL_AXIS_DEFAULT + (P.shellAuto > 0 ? 0 : P.pa)
      : P.shellAxis;
  return {
    seed: P.seed,
    shellTime: P.shellTime,
    shellStars: P.shellStars,
    shellAxis: axis,
    ...(auto ? { auto } : {}),
  };
}

export function detectArcsCpu(
  xs: ArrayLike<number>,
  n: number,
  auto = false,
  rungs?: ShellRungs,
): ShellArc[] {
  if (auto && rungs) return detectRungsCpu(xs, n, rungs);
  const most = auto ? 8 : 3;
  const dmin = auto ? 30 : 45;
  const nfac = auto ? 400 : 250;
  const f = Math.fround;
  const rr = new Float32Array(n);
  const th = new Float32Array(n);
  const hist = new Uint32Array(2 * SHELL_BINS);
  for (let i = 0; i < n; i++) {
    const x = xs[i * 4] as number;
    const y = xs[i * 4 + 1] as number;
    const z = xs[i * 4 + 2] as number;
    const r = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + f(z * z))));
    rr[i] = r;
    th[i] = f(Math.atan2(f(Math.sqrt(f(f(y * y) + f(z * z)))), Math.abs(x)));
    if (r < f(0.6) || r > f(SHELL_RMAX) || x === 0) continue;
    const bin = Math.floor(f(f(r / f(SHELL_RMAX)) * SHELL_BINS));
    if (bin >= SHELL_BINS) continue;
    const h = (x < 0 ? SHELL_BINS : 0) + bin;
    hist[h] = (hist[h] as number) + 1;
  }
  const arcs: ShellArc[] = [];
  for (const side of [1, -1] as const) {
    const o = side > 0 ? 0 : SHELL_BINS;
    const sm = new Float32Array(SHELL_BINS);
    for (let b = 1; b < SHELL_BINS - 1; b++)
      sm[b] = f(
        f(
          f((hist[o + b - 1] as number) + 2 * (hist[o + b] as number)) +
            (hist[o + b + 1] as number),
        ) / 4,
      );
    const found: { drop: number; b: number }[] = [];
    for (let b = 3; b < SHELL_BINS - 2; b++) {
      const sb = sm[b] as number;
      const drop = f(sb - (sm[b + 2] as number));
      if (
        sb >= (sm[b - 1] as number) &&
        sb >= (sm[b + 1] as number) &&
        f(drop * 100) > f(dmin * sb) &&
        f(sb * nfac) > n
      )
        found.push({ drop, b });
    }
    found.sort((p, q) => q.drop - p.drop || p.b - q.b);
    for (const fd of found.slice(0, most)) {
      const R = f(f(f(fd.b + f(0.8)) / SHELL_BINS) * f(SHELL_RMAX));
      const angs: number[] = [];
      for (let i = 0; i < n; i++) {
        const x = xs[i * 4] as number;
        if (Math.abs(f((rr[i] as number) - R)) < f(0.12) && x * side > 0)
          angs.push(th[i] as number);
      }
      angs.sort((p, q) => p - q);
      const open = angs.length
        ? (angs[Math.floor(angs.length * (auto ? OPEN_PCT_AUTO : 0.85))] as number)
        : 0.6;
      arcs.push({
        R,
        side,
        open: Math.min(auto ? OPEN_MAX_AUTO : 1.3, Math.max(auto ? OPEN_MIN_AUTO : 0.35, open)),
      });
    }
  }
  return arcs;
}
