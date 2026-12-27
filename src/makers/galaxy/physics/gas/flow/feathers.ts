// Feathers and spurs: gas lanes that leave the arms downstream. Their shape
// follows from the flow and has no free angle. A lump in the arm keeps the
// gas's speed along the arm while the gas crosses it, so it slides along the
// arm at v cos(i), i the pitch angle, and sheds gas all the way; that gas
// then circles at its own radius. The curve leaves the arm at right angles,
// as in the simulations of Kim & Ostriker 2002 (astro-ph/0111398), and
// differential rotation trails it. Read by the gas maps (GPU: a list of
// crossings per ring), the clouds and the young stars.
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../core/stream/names';
import type { GalaxyPotential } from '../../potential';
import { evalSpiralKinematics, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext } from '../../../subsystems/disc-pattern';
import { armScatter } from './disc-structure';

/**
 * Spacing along an arm, kpc: Mandowara et al. (2022) table 4 (La Vigne et al.
 * 2006 remeasured) without this project's held-out galaxies: a least-squares
 * line through the other 12 galaxies' 46 spacings, 0.36 + 0.073 R (rms 0.32).
 */
const SPACING = .36, SPACING_R = .073;
/** Share of the way to the next arm that a feather reaches, and how far from the arm it goes at most, kpc. Assumed: from a stub to nearly across. */
const REACH = [.3, .95] as const, LONGEST = 3;
/** Peak column over the gas around it, just outside the arm. Assumed. */
const CONTRAST = [.8, 3.2] as const;
/** Thickness (1 sigma) over the arm's own scatter: 100 pc at the Sun. Assumed. */
const THICKNESS = .3;
const STEPS = 512, MAX_SITES = 512, turn = 2 * Math.PI;

interface Site { arm: number; at: number; r: number; reach: number; gain: number }
interface Table { sites: Site[]; lo: number; hi: number; time: Float64Array[]; omega: Float64Array; pattern: number; corotation: number; bins: Site[][]; span: number }
export interface Crossing {
  /** Azimuth in the arms' own (unwandered) frame, radians. */
  phi: number;
  /** Peak extra column over the mean. */
  gain: number;
  /** Radians of azimuth in 1 sigma. */
  width: number;
  /** dphi / dr (per kpc) along the feather, and its site's number. */
  slope: number; site: number;
}

/** Azimuth of an arm's dust front, scene radius. */
const armAngle = (ctx: GalaxyStructureContext, arm: number, r: number) => spiralArmAngleAtR(ctx, arm, r, evalSpiralKinematics(ctx, r).dustPhaseRad);

const cache = new WeakMap<GalaxyStructureContext, Table | null>();
function build(ctx: GalaxyStructureContext, m: GalaxyPotential): Table | null {
  const k = m.kpcPerUnit, arms = ctx.arms.length;
  if (!ctx.armsEff || !arms || ctx.params.scaffoldOnly) return null;
  const length = Math.max(.25, ctx.params.barLen), pitch = Math.atan(ctx.tanPitch);
  const lo = (.22 + ctx.wBar * (length - .22)) * k, hi = Math.max(lo * 1.5, Math.min(3.85, 1.8 * ctx.rCorotation) * k);
  const pattern = m.sample('omega', ctx.rCorotation * k), span = Math.log(hi / lo);
  // Time since shedding: dt = dr / (r (Omega - Omega_p) sin i cos i), summed over ln r; kept finite at corotation, where feathers fade.
  // Pitch of each arm from its own path: with a = r |dphi / dr| = 1 / tan i, sin i cos i = a / (1 + a^2).
  const omega = Float64Array.from({ length: STEPS + 1 }, (_, i) => m.sample('omega', lo * Math.exp(span * i / STEPS)));
  const time = ctx.arms.map((_, arm) => {
    const sum = new Float64Array(STEPS + 1), at = (i: number) => armAngle(ctx, arm, lo * Math.exp(span * i / STEPS) / k);
    let last = at(0);
    for (let i = 1; i <= STEPS; i++) {
      const next = at(i), a = Math.max(1, Math.abs(next - last) * STEPS / span), d = (omega[i]! + omega[i - 1]!) / 2 - pattern, e = .02 * pattern;
      sum[i] = sum[i - 1]! + d / (d * d + e * e) * (1 + a * a) / a * span / STEPS;
      last = next;
    }
    return sum;
  });
  const sites: Site[] = [];
  for (let arm = 0; arm < arms; arm++) {
    const u = (lane: number, i: number) => randF32(ctx.params.seed, STREAM_PHOTO_DUST, MAX_SITES * arm + i, lane);
    let rank = 0;
    for (let i = 0; i < MAX_SITES; i++) {
      // A renewal process leaves groups and gaps; ranks stay put while the galaxy is edited.
      rank += (i ? 1 : .5) * (.3 + 1.4 * u(64, i));
      const r = lo + (lo + SPACING / SPACING_R) * Math.expm1(SPACING_R * Math.sin(pitch) * rank);
      if (r >= hi) break;
      sites.push({ arm, at: sites.length, r, reach: REACH[0] + (REACH[1] - REACH[0]) * u(65, i), gain: CONTRAST[0] * (CONTRAST[1] / CONTRAST[0]) ** u(66, i) });
    }
  }
  const t: Table = { sites, lo, hi, time, omega, pattern, corotation: ctx.rCorotation * k, bins: Array.from({ length: 64 }, () => []), span };
  for (const s of sites) for (let b = 0; b < 64; b++) {
    if ([0, .25, .5, .75, 1].some((f) => { const l = lagAt(t, s, lo * Math.exp(span * (b + f) / 64)); return l > 0 && l < s.reach * turn / arms; }) ||
      Math.floor(64 * Math.log(s.r / lo) / span) === b) t.bins[b]!.push(s);
  }
  return t;
}
const read = (a: Float64Array, t: Table, r: number) => {
  const x = Math.min(STEPS - 1e-9, Math.max(0, Math.log(r / t.lo) / t.span * STEPS)), i = Math.floor(x);
  return a[i]! + (x - i) * (a[i + 1]! - a[i]!);
};
/** Azimuth downstream of the arm, positive: |Omega - Omega_p| times the time since the gas was shed; negative where the feather never was. */
function lagAt(t: Table, s: Site, r: number) {
  if ((s.r - t.corotation) * (r - t.corotation) <= 0) return -1;
  return Math.abs(read(t.omega, t, r) - t.pattern) * (read(t.time[s.arm]!, t, r) - read(t.time[s.arm]!, t, s.r));
}

/** Where the feathers cross the ring at r (kpc). `strength` is the arms' own strength there, `cell` the reader's cell in kpc. */
export function feathersAt(ctx: GalaxyStructureContext, m: GalaxyPotential, r: number, strength: number, cell = 0): Crossing[] {
  let t = cache.get(ctx);
  if (t === undefined) cache.set(ctx, t = build(ctx, m));
  // No gas crosses the pattern at corotation, so no feather does.
  if (!t || r <= t.lo || r >= t.hi || !(strength > 0)) return [];
  const k = m.kpcPerUnit, out: Crossing[] = [], arms = ctx.arms.length, sin = ctx.tanPitch / Math.hypot(1, ctx.tanPitch), d = read(t.omega, t, r) - t.pattern;
  // Shocks make feathers: none where the gas hardly moves through the arm (corotation).
  const kin = evalSpiralKinematics(ctx, r / k), live = strength * smoothstep01(.05, .3, kin.shockGate);
  if (!live) return out;
  const edge = Math.min(1, (r - t.lo) / (.1 * t.lo), (t.hi - r) / (.1 * t.hi)), h = .005 * r, sense = -ctx.winding * Math.sign(d);
  const angles = new Map<number, [number, number]>();
  for (const s of t.bins[Math.min(63, Math.floor(64 * Math.log(r / t.lo) / t.span))]!) {
    const lag = lagAt(t, s, r), full = s.reach * Math.min(turn / arms, LONGEST / (r * sin));
    if (!(lag > 0 && lag < full)) continue;
    let arm = angles.get(s.arm);
    if (!arm) {
      const at = (q: number) => armAngle(ctx, s.arm, q / k);
      angles.set(s.arm, arm = [at(r), (at(r + h) - at(r - h)) / (2 * h)]);
    }
    const slope = arm[1] + sense * (lagAt(t, s, r + h) - lagAt(t, s, r - h)) / (2 * h), lean = Math.hypot(1, r * slope);
    const u = lag / full, sigma = Math.hypot(THICKNESS * armScatter(r) * (1 + u), .5 * cell);
    const gain = live * edge * s.gain * (1 - smoothstep01(.5, 1, u)) * THICKNESS * armScatter(r) / sigma;
    if (gain > 1e-4) out.push({ phi: arm[0] + sense * lag, gain, width: sigma * lean / r, slope, site: s.at });
  }
  return out;
}
/** Extra column at an azimuth of the arms' frame. */
export function featherSum(list: readonly Crossing[], phi: number) {
  let sum = 0;
  for (const c of list) { const d = phi - c.phi, x = (d - turn * Math.round(d / turn)) / c.width; if (x * x < 20) sum += c.gain * Math.exp(-.5 * x * x); }
  return sum;
}
/** Each feather's path outside its arm, in the arms' frame: radius (kpc) and azimuth, from the arm outwards. */
export function featherPaths(ctx: GalaxyStructureContext, m: GalaxyPotential, step = .05) {
  const paths = new Map<number, { arm: number; points: { r: number; phi: number; slope: number }[] }>();
  feathersAt(ctx, m, 1, 1);
  const t = cache.get(ctx);
  if (!t) return paths;
  for (let r = t.lo; r < t.hi; r += step) for (const f of feathersAt(ctx, m, r, 1)) {
    let path = paths.get(f.site);
    if (!path) paths.set(f.site, path = { arm: t.sites[f.site]!.arm, points: [] });
    path.points.push({ r, phi: f.phi, slope: f.slope });
  }
  return paths;
}
