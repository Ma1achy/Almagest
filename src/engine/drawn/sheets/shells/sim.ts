/**
 * Shell galaxies: a cold satellite falling radially into a logarithmic potential, phase-wrapping
 * into interleaved shells (ADR 0003, 0009). Reference: `shellSprites`, `shellArcs`
 * (app23.js:L711–760).
 *
 * The CPU half, shared by both engines: the description (steps, the key of the counter RNG), the
 * shell arcs a detection found as curves, and a reference detection in TypeScript
 * (`detectArcsCpu`, the twin of compute/shells.wgsl `polar_hist` and `detect`). The stars are
 * integrated by compute/shells.wgsl, or by src/fallback/kernels/shells.ts.
 *
 * v21 parity (Q13, reference notes 20.14): the shells are a fixed 2D image: they follow neither
 * `incl`, `az` nor `pa`, only `shellAxis`, and they ignore the zoom's centre. The truncation at
 * `RMAX + 0.4` never fires (RMAX is 240 at run time, reference notes 20.7).
 */
import type { Params } from '../../lines/params';
import { Draws } from '../../lines/rng';
import { Stream } from '../../lines/galaxy/streams';
import { strokeIndex, strokePools, type StrokesMeta } from '../../lines/strokes';
import type { Curve } from '../../lines/curves';

// source: app23.js:L714, L722
export const SHELL_DT = 0.02;
export const SHELL_RC2 = 0.3;
// source: app23.js:L725
export const SHELL_BINS = 64;
export const SHELL_RMAX = 4.2;
export const SHELL_AUTO_MID = 3;
export const SHELL_AUTO_HALF = 1.5;
export const SHELL_AUTO_SIGMA = 1;
export const SHELL_AUTO_ENVELOPE = 0.3;
export const SHELL_AXIS_DEFAULT = 30;

export interface ShellParams {
  seed: number;
  shellTime: number;
  shellStars: number;
  shellAxis: number;
  auto?: number;
}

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

/**
 * The rung detection (`dynAuto`, ADR 0128), the twin of `detect_rungs` in shells.wgsl: each rung, on
 * its side, is a shell if the stars that started within SUPPLY_W of its radius (kept in the fourth
 * word of each position) are at least SUPPLY_PCT per cent of the n; its opening is the 95th
 * percentile of the polar angles of the stars within RUNG_OPEN_WIN of the rung's radius on that side.
 */
export function detectRungsCpu(xs: ArrayLike<number>, n: number, rungs: ShellRungs): ShellArc[] {
  const f = Math.fround;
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
