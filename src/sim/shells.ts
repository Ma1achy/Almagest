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
import type { Params } from '../core/params';
import { Draws } from '../core/rng';
import { Stream } from '../core/streams';
import { strokeIndex, strokePools, type StrokesMeta } from '../marks/strokes';
import type { Curve } from '../model/curves';

/** The integrator's step and the potential's core (`dt`, `rc2`, app23.js:L714, L722). */
export const SHELL_DT = 0.02;
export const SHELL_RC2 = 0.3;
/** The radial histogram: 64 bins to 4.2 (L725). */
export const SHELL_BINS = 64;
export const SHELL_RMAX = 4.2;
/** Steps per submit on the GPU. */
export const SHELL_CHUNK = 1000;
/**
 * `dynAuto` (ADR 0123): the satellite's stars start at v21's 3 ± 0.5 (the core) except SHELL_AUTO_ENVELOPE
 * of them, an envelope on 3 + 1.5 tanh(g / 1.5), a bell of σ 1 held inside 1.5–4.5. A star's wraps by time t
 * number t/T(R), so the shells stand where that is a half-integer: a geometric ladder, R_k ∝ 1/(k + ½), of
 * which the energies decide how many rungs are filled: the core makes the crisp ones, the envelope the rest.
 */
export const SHELL_AUTO_MID = 3;
export const SHELL_AUTO_HALF = 1.5;
export const SHELL_AUTO_SIGMA = 1;
export const SHELL_AUTO_ENVELOPE = 0.3;
/** `shellAxis`'s default (v21's), the zero of its offset under `dynAuto` */
export const SHELL_AXIS_DEFAULT = 30;

export interface ShellParams {
  seed: number;
  shellTime: number;
  shellStars: number;
  shellAxis: number;
  /** `dynAuto`: the spread of start radii above */
  auto?: number;
}

export function shellParamsOf(P: Params | ShellParams): ShellParams {
  // `dynAuto`: the infall axis lies along the host's major axis unless `shellAxis` moves it, as a
  // radial minor merger's shells do: `shellAxis` is read as an offset from its default (30°). The
  // scene's camera already turns the disc by `pa` (ADR 0095); v21's flat image does not, so there
  // the position angle is added.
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

/** The steps: `ceil(shellTime / dt)` (L722). */
export function shellSteps(p: ShellParams): number {
  return Math.ceil(p.shellTime / SHELL_DT);
}

/** The model tier's key (v21's `SCACHE` key, app23.js:L710: seed, time and star count). */
export function shellKey(p: ShellParams): string {
  return [p.seed, p.shellTime, p.shellStars, ...(p.auto ? ['auto'] : [])].join('|');
}

/**
 * `dynAuto` (ADR 0127, 0128): the ladder from the physics. A star released at rest at radius a turns
 * round at a, at the half-period `P(a) = 2 ∫₀ᵃ dr / √(ln((a² + rc2) / (r² + rc2)))` in the potential
 * ½ ln(r² + rc2); a shell stands at the apocentre a_m of the stars whose t = m · P(a_m), the m-th turning
 * point, on the side x < 0 for odd m and x > 0 for even m (the stars start on +x). So the radii are
 * known from the time alone, a geometric-ish ladder R_m ∝ 1/m: the detection tests these radii for a
 * crest and does not look for histogram peaks, which the bins (0.066) cannot resolve below r ≈ 2.
 */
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

/** the rungs the detection tests: sixteen consecutive turning points, outermost first */
export const SHELL_RUNGS = 16;
/**
 * A rung is a shell when enough stars supply it: those that start (and so turn) within SUPPLY_W of its
 * radius, at least SUPPLY_PCT per cent of all of them. The starts are the counter RNG's, the same bits
 * on both engines, so the list of shells cannot flip with the f32 drift of the integration, as a test
 * on the final positions' counts in a narrow window did; the opening is still read from the final
 * positions of the stars within RUNG_OPEN_WIN of the rung (wide enough that the percentile is stable).
 */
export const SUPPLY_W = 0.1;
export const SUPPLY_PCT = 3;
export const RUNG_OPEN_WIN = 0.12;

export interface ShellRungs {
  /** the first turning point's number; the side of rung i is x < 0 when m0 + i is odd */
  m0: number;
  /** the apocentres, f32 */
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
  // the first turning point inside the histogram's range
  let m0 = 1;
  while (m0 < 400 && at(m0) > SHELL_RMAX - 0.05) m0++;
  const r = new Float32Array(SHELL_RUNGS);
  for (let i = 0; i < SHELL_RUNGS; i++) r[i] = at(m0 + i);
  const out = { m0, r };
  RUNG_CACHE.set(steps, out);
  return out;
}

/** A shell found: the radius, which side (the sign of x) and the opening half-angle (L737). */
export interface ShellArc {
  R: number;
  side: 1 | -1;
  open: number;
}

/**
 * The detection's arcs from the GPU's `arcs` buffer (16 vec4, eight slots a side: radius, side,
 * opening, valid), in v21's order: the side with x > 0 first, each side's biggest drop first.
 */
/** `dynAuto` (ADR 0127): the share of polar angles inside a shell's opening, and its clamp (rad) */
export const OPEN_PCT_AUTO = 0.95;
export const OPEN_MIN_AUTO = 0.6;
export const OPEN_MAX_AUTO = 1.5;

/** the `arcs` buffer's slots: eight a side (v21 reports three; `dynAuto` up to eight) */
export const SHELL_ARC_SLOTS = 16;

export function arcsOf(buf: ArrayLike<number>): ShellArc[] {
  const out: ShellArc[] = [];
  for (let k = 0; k < SHELL_ARC_SLOTS; k++) {
    if ((buf[k * 4 + 3] as number) < 0.5) continue;
    out.push({
      R: buf[k * 4] as number,
      side: (buf[k * 4 + 1] as number) > 0 ? 1 : -1,
      open: buf[k * 4 + 2] as number,
    });
  }
  return out;
}

/** `dynAuto` (ADR 0128): the limb's pieces, as shares of the arc, and their widths and alphas */
export const LIMB_CORE_LO = 0.25;
export const LIMB_CORE_HI = 0.75;
export const LIMB_CORE_W = 1.2;
export const LIMB_CORE_A = 0.65;

/**
 * `dynAuto` (ADR 0127): the limb of one view. In the scene a shell's meridian carries three overlay
 * windows of 21 of its 41 points (starting at 0, 10 and 20), whose alphas the view tier sets from the
 * camera: a thin shell is brightest where the line of sight grazes its surface, so the ink peaks at
 * the point where the meridian crosses the great circle perpendicular to the line of sight.
 */
export const LIMB_WIN_STARTS = [0, 10, 20] as const;
export const LIMB_WIN_LEN = 21;
/** the limb's peak alpha, and the softening of its 1/sqrt edge (the surface seen at cos γ = 0) */
export const LIMB_A_MAX = 1;
export const LIMB_EPS = 0.08;

/** A meridian's points and the index of its first overlay window among the shells' curves. */
export interface LimbGroup {
  pts: [number, number, number][];
  /** index of window 0 among the curves `shellCurves` returned */
  first: number;
}

/**
 * The three windows' alphas for a line of sight `los` (a unit vector in the galaxy frame): the
 * meridian's limb index j* (where n·los changes sign, else its smallest |n·los|), a tent over the
 * windows' centres, and the softened path-length 1/sqrt(|n·los| + ε) at that point, peak 1.
 */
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
      // the crossing: closest to the middle of the arc if there are two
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

/**
 * `shellArcs()` (app23.js:L750–760): each shell as 41 points of an arc round the infall axis, in the
 * plate's frame (`pts2d`: no projection), a `faint` stroke of width 0.7. A curve's points are
 * (x, y, 0) in galaxy units: drawn through a face-on camera (incl, az and pa 0), as v21 draws them.
 *
 * `picks`: v21's stroke rows (replayed from `mulberry32(seed · 5 + 17)`), or the engine's own draws.
 */
export function shellCurves(
  arcs: readonly ShellArc[],
  p: ShellParams,
  strokes: StrokesMeta | undefined,
  picks?: readonly number[],
  /** ADR 0095: the shells as caps of spheres in the scene, for a camera that turns round them */
  scene3d = false,
  /** `dynAuto` in the scene: collects each meridian's overlay windows, for the view tier */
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
  /**
   * `dynAuto` (ADR 0128): the limb. A thin shell is brightest where its surface is seen edge-on, which
   * from a side is near the cap's tip on the axis and falls toward its opening, so each stroke gets
   * an overlay on its middle half, broader and nearly as full (LIMB_*), of the same row. (Cutting the
   * stroke into a broad middle and thin ends instead drew the shells almost out: each piece restarts
   * the stroke's pattern, and a short piece lays little ink.)
   */
  const limb = (pts: [number, number, number][], k: number): Curve[] => {
    const n = pts.length - 1;
    const a = Math.round(n * LIMB_CORE_LO);
    const b = Math.round(n * LIMB_CORE_HI);
    return [curve(pts, k), curve(pts.slice(a, b + 1), k, LIMB_CORE_W, LIMB_CORE_A)];
  };
  const out: Curve[] = [];
  /** the scene's limb: the full stroke, then three windows whose alpha the view sets (0 for none) */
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
      // `dynAuto` (ADR 0127): the shell is a cap of a sphere, so its limb is drawn as two meridians
      // (±50° round the axis) rather than the one in the disc's plane, which an edge-on host turns
      // to a line, and not a rim, which a side view turns to a straight stroke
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
    // `dynAuto`: no rim. A shell fades out at its opening angle; it has no edge there, and a circle
    // seen from the side drew as a straight stroke across the arcs (ADR 0127)
    if (scene3d && !p.auto) {
      // the rim of the cap, a circle round the infall axis at the shell's opening angle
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
 * The reference's detection (app23.js:L724–739) on the final positions (4 words per star), in f32
 * as compute/shells.wgsl does it: the same histogram, smoothing and tests, and the 85th percentile
 * of the polar angles by sorting (the GPU bisects on their bits to the same value).
 */
export function detectArcsCpu(
  xs: ArrayLike<number>,
  n: number,
  auto = false,
  /** `dynAuto`: the analytic rungs to test instead of the histogram's peaks */
  rungs?: ShellRungs,
): ShellArc[] {
  if (auto && rungs) return detectRungsCpu(xs, n, rungs);
  const most = auto ? 8 : 3;
  // v21's test: a drop of 45% over two bins and 1/250 of the stars; `dynAuto` keeps a gentler rung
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
    // the biggest drops first, the earlier bin on a tie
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
      // odd turning points are on the side x < 0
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
