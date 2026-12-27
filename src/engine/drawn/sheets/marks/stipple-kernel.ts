/**
 * Stipple sampling, CPU twin of src/shaders/compute/stipple.wgsl (ADR 0011, 0014): one call per
 * candidate sample, the same per-element function, the same random draws (Stream.stipple, index =
 * sample, draw = a counter local to the sample), f32 arithmetic through `Math.fround`.
 *
 * Reference: the proposal loop of `generate` (app23.js:L221–273). Each sample picks a component by
 * weight (bulge, halo, bar, ring, disc, or the Sérsic profile of a smooth galaxy), runs its bounded
 * rejection loop on its own draws, and is classified as a dot (old, disc or young population), a
 * knot, a sparkle star or a drawn star (`rstar`: its drawing, size and spin are drawn here, on the
 * sample's own counter; the view tier scales it with the zoom, compute/project.wgsl). A sample the
 * model rejects is class NONE. Nothing here depends on the camera: the dust
 * optical depth is a view cull (./project.ts), which reads the uniform stored here in `u_tau`, so
 * orbiting never re-rolls the stipple (ADR 0004, 0010).
 *
 * The dust lanes and the dust-carving pen lines (app23.js:L264–265) are view culls too: a sample
 * carries flags saying which apply to it (`lane` for the disc, `carve` for the disc, bar and ring),
 * and ./project.ts filters it on per-sample uniforms of the `stippleCull` stream.
 *
 * After the proposals come the marks of the ring knots and clumps (app23.js:L282–297, groups
 * described in src/model/clumps.ts): `sampleExtra`, the twin of stipple.wgsl's `extra` entry point.
 *
 * The breathing room round the bright drawn stars (app23.js:L275–281) is a pure view filter on
 * these samples (./breathe.ts).
 */
import { cosF, randGaussF, sinF, tanF } from '../../lines/f32math';
import { BAR_HOOK_U, BAR_TIP_PHASE, BAR_TIP_Y } from '../../lines/params';
import { randF32 } from '../../../../core/random/rng';
import { NoiseSalt, vnoise } from '../../lines/noise';
import { Stream } from '../../lines/galaxy/streams';
import {
  GROUP_WORDS,
  GalaxyFlag,
  KNOT_POOL,
  SHAPE,
  STAR_ASTERISK,
  sampleCount,
  type GalaxyDesc,
} from '../galaxy';
import { CORE_GAMMA, coreSeries } from '../sky/bulge';
import { GROUP_STRIDE, GroupKind } from '../sky/clumps';
import type { StructLayout } from '../../lines/galaxy/instance';
import { CLASS_COUNT, Cls, SampleFlag, TINT_SHIFT } from '../../lines/classes';

const f = Math.fround;
const PI = f(Math.PI);
const TAU = f(2 * Math.PI);

export { Cls, CLASS_COUNT, SampleFlag };

/** One sample, as written by the kernel. */
export const SAMPLE_LAYOUT: StructLayout = {
  name: 'Sample',
  size: 32,
  align: 16,
  fields: [
    { name: 'pos', type: 'vec3<f32>', offset: 0, size: 12 },
    { name: 'cls', type: 'u32', offset: 12, size: 4 },
    { name: 'tile', type: 'u32', offset: 16, size: 4 },
    { name: 'size', type: 'f32', offset: 20, size: 4 },
    { name: 'rot', type: 'f32', offset: 24, size: 4 },
    { name: 'u_tau', type: 'f32', offset: 28, size: 4 },
  ],
};
export const SAMPLE_WORDS = SAMPLE_LAYOUT.size / 4;

/** The draws of one sample. */
export class Rng {
  d = 0;
  constructor(
    readonly seed: number,
    readonly i: number,
    readonly stream: number = Stream.stipple,
  ) {}
  next(): number {
    return randF32(this.seed, this.stream, this.i, this.d++);
  }
  gauss(): number {
    const g = randGaussF(this.seed, this.stream, this.i, this.d);
    this.d += 2;
    return g;
  }
}

const cos = cosF;
const sin = sinF;
const log = (x: number) => f(Math.log(x));
const exp = (x: number) => f(Math.exp(x));
const sqrt = (x: number) => f(Math.sqrt(x));
const pow = (x: number, y: number) => f(Math.pow(x, y));
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const DEG = f(Math.PI / 180);

/** `wrapPi` (app23.js:L131): an angle into [−π, π). */
export function wrapPi(a: number): number {
  let x = f(f(a + PI) - f(TAU * Math.floor(f(f(a + PI) / TAU))));
  if (x >= TAU) x = f(x - TAU);
  return f(x - PI);
}

function shapeAt(G: GalaxyDesc, entry: number, c: number): number {
  return G.shape[entry * 4 + c] ?? 0;
}

/** `barEnds`: how much of its pitch an arm starts with, and the ln-radius it takes to reach all of it (ADR 0121). */
export const BAR_ARM_M = 0.5;
export const BAR_ARM_U = 0.5;
/**
 * `barEnds`: the share of the disc's stars set on the roots of the arms where they leave the bar,
 * their e-folding length along the arm and width across it, in bar lengths (ADR 0129).
 */
export const BAR_ROOT = 0.12;
export const BAR_ROOT_L = 0.15;
export const BAR_ROOT_W = 0.05;

/**
 * `barEnds`: the winding of an arm of pitch `p` (radians) at ln-radius `u` past its start (ADR 0121):
 * the pitch grows from half of itself (a quarter before ADR 0129) over the first 0.5 of ln R, so the arm leaves the bar
 * square to it; the integral of cot over a linear pitch is ln sin / slope. Spurs use it too, with
 * their own pitch, so a spur winds as the arm it branches from does (ADR 0125).
 */
export function barWinding(p: number, u: number): number {
  const p0 = f(BAR_ARM_M * p);
  const b = f(f(p * f(1 - BAR_ARM_M)) / BAR_ARM_U);
  const uc = Math.min(u, BAR_ARM_U);
  return f(f(f(log(sin(f(p0 + f(b * uc)))) - log(sin(p0))) / b) + f(f(u - uc) / tanF(p)));
}

/** `armPhase(R, k)` (app23.js:L127). */
export function armPhase(G: GalaxyDesc, R: number, k: number): number {
  const g = G.g;
  const r0 = g.arm_r0;
  const a = (k % g.n_var_arms) * 2 + SHAPE.arms;
  const pitch = f(g.pitch * shapeAt(G, a, 0));
  let ph = f(log(f(Math.max(R, r0) / r0)) / tanF(f(clamp(pitch, 4, 60) * DEG)));
  if (g.flags & GalaxyFlag.barArms) {
    // the arm leaves the hooked tip of the bar (ADR 0129): the tip is `BAR_TIP_PHASE` round from its axis
    ph = f(
      barWinding(f(f(clamp(pitch, 4, 60)) * DEG), log(f(Math.max(R, r0) / r0))) + f(BAR_TIP_PHASE),
    );
  }
  const wig = shapeAt(G, a + 1, 0);
  const wf = shapeAt(G, a + 1, 1);
  const wp = shapeAt(G, a + 1, 2);
  // an arm's own phase and wiggle grow in over the first 0.6 past the bar's tip, so it joins the bar
  // where the bar ends instead of a wobble's distance from it (ADR 0129)
  const ramp = g.flags & GalaxyFlag.barArms ? ss(r0, f(r0 + f(0.6)), R) : f(1);
  ph = f(f(ph + f(shapeAt(G, a, 2) * ramp)) + f(f(wig * sin(f(f(R * wf) + wp))) * ramp));
  return ph;
}

/** How far past its end an arm takes to fade out: v21's 0.4, or with `discAuto` a whole scale length (ADR 0108). */
const armTaper = (flags: number) => (flags & GalaxyFlag.discAuto ? f(1) : f(0.4));
/** `discAuto`: the disc's stars thin out smoothly between these radii (scale lengths), as real discs truncate. */
const DISC_TRUNC0 = 3.5;
const DISC_TRUNC1 = 5;

/**
 * The arm density averaged over the angle at radius R (`discAuto`, ADR 0108): each arm is a bump
 * of integral `w √π · half`, so its mean over the circle is `amp · fade · w √π / (2 · arms)`. The
 * disc sampler divides its acceptance by this, so the radial profile stays exponential where the
 * arms end instead of dropping by the arms' share of the stars (spurs and flocculence not counted;
 * the bumps' overlap makes it an upper bound for wide arms).
 */
export function armMean(G: GalaxyDesc, R: number): number {
  const g = G.g;
  const arms = g.arms;
  if (arms < 1) return 0;
  const taper = armTaper(g.flags);
  let sum = 0;
  for (let k = 0; k < arms; k++) {
    const a = (k % g.n_var_arms) * 2 + SHAPE.arms;
    const rmax = shapeAt(G, a, 3);
    const fade = R <= rmax ? 1 : Math.max(0, f(1 - f(f(R - rmax) / taper)));
    sum = f(sum + f(f(shapeAt(G, a, 1) * fade) * f(f(g.arm_width * f(1.7724539)) / f(2 * arms))));
  }
  return Math.min(sum, f(0.95));
}

/** `armProfile(R, θ)` (app23.js:L132–144): the arm density, with spurs and flocculence. */
export function armProfile(G: GalaxyDesc, R: number, th: number): number {
  const g = G.g;
  const arms = g.arms;
  if (arms < 1) return 0;
  const per = f(TAU / arms);
  const half = f(per / 2);
  const w = g.arm_width;
  const w2 = f(w * w);
  const taper = armTaper(g.flags);
  let fv = 0;
  for (let k = 0; k < arms; k++) {
    const a = (k % g.n_var_arms) * 2 + SHAPE.arms;
    const rmax = shapeAt(G, a, 3);
    if (R > f(rmax + taper)) continue;
    const d = wrapPi(f(f(th - armPhase(G, R, k)) - f(per * k)));
    const x = f(d / half);
    let gk = f(exp(f(-f(x * x) / w2)) * shapeAt(G, a, 1));
    if (R > rmax) gk = f(gk * Math.max(0, f(1 - f(f(R - rmax) / taper))));
    if (gk > fv) fv = gk;
  }
  for (let i = 0; i < g.n_spurs; i++) {
    const e = SHAPE.spurs + i;
    const sk = shapeAt(G, e, 0);
    const R0 = shapeAt(G, e, 1);
    const len = shapeAt(G, e, 2);
    const pk = shapeAt(G, e, 3);
    if (R < R0 || R > f(R0 + len)) continue;
    const base = f(armPhase(G, R0, sk) + f(per * sk));
    const sp = f(clamp(f(g.pitch * pk), 10, 70) * DEG);
    const adv =
      g.flags & GalaxyFlag.barArms
        ? f(
            barWinding(sp, log(f(Math.max(R, g.arm_r0) / g.arm_r0))) -
              barWinding(sp, log(f(Math.max(R0, g.arm_r0) / g.arm_r0))),
          )
        : f(log(f(R / R0)) / tanF(sp));
    const want = f(base + adv);
    const ds = f(wrapPi(f(th - want)) / half);
    const gs = f(f(f(0.8) * exp(f(-f(ds * ds) / f(f(0.5) * w2)))) * f(1 - f(f(R - R0) / len)));
    if (gs > fv) fv = gs;
  }
  const flocc = g.flocc;
  if (flocc > 0) {
    const n = vnoise(
      f(f(R * f(2.2)) + 11),
      f(f(th - armPhase(G, R, 0)) * f(1.6)),
      g.seed,
      NoiseSalt.flocc,
      G.noise,
    );
    fv = f(fv * f(f(1 - flocc) + f(flocc * Math.max(0, f(f(n - f(0.35)) * f(2.2))))));
  }
  const inner = g.arm_inner;
  if (R < inner) fv = f(fv * f(R / inner));
  return fv;
}

/** smoothstep as the polynomial on f32 steps, the twin of `ss` in stipple.wgsl */
function ss(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, f(f(x - e0) / f(e1 - e0))));
  return f(f(t * t) * f(3 - f(2 * t)));
}

/**
 * Marsaglia and Tsang's gamma sampler (`gammaS`, app23.js:L76), bounded at 64 tries (the
 * acceptance rate is above 95%, so the bound is never reached in practice; if it were, the mode
 * would be returned).
 */
export function gammaS(k: number, r: Rng): number {
  let boost = 1;
  let kk = k;
  if (kk < 1) {
    // gammaS(k) = gammaS(k + 1) · u^(1/k); the u is drawn first here
    boost = pow(r.next(), f(1 / kk));
    kk = f(kk + 1);
  }
  const d = f(kk - f(1 / 3));
  const c = f(1 / sqrt(f(9 * d)));
  for (let t = 0; t < 64; t++) {
    const x = r.gauss();
    const b = f(1 + f(c * x));
    const v = f(f(b * b) * b);
    if (v <= 0) continue;
    const u = r.next();
    if (log(u) < f(f(f(f(f(f(0.5) * x) * x) + d) - f(d * v)) + f(d * log(v))))
      return f(f(d * v) * boost);
  }
  return f(d * boost);
}

/**
 * A drawn star's drawing, size and spin (`rstar`, app23.js:L184–190), on the sample's own draws.
 * `young` raises the chance of a bright one (0.18 against 0.05) unless `forced`. The size is before
 * the zoom's growth (ZL), which the view tier applies.
 */
export function drawStar(
  r: Rng,
  G: GalaxyDesc,
  young: boolean,
  forced: boolean,
  pBright: number = young ? f(0.18) : f(0.05),
): { tile: number; size: number; rot: number; bright: boolean } {
  const g = G.g;
  const ns = g.n_ss_small;
  const nb = g.n_ss_bright;
  // without an `sstars` sheet the star is classified (and counted) but has nothing to draw
  if (ns === 0) return { tile: 0, size: 0, rot: 0, bright: false };
  let br = forced;
  if (!br) br = r.next() < pBright;
  const off = KNOT_POOL + g.n_dot_pool;
  let tile: number;
  let asterisk = false;
  if (br && nb > 0) {
    tile = G.pool[off + ns + Math.min(nb - 1, Math.floor(f(r.next() * nb)))] ?? 0;
  } else {
    const e = G.pool[off + Math.min(ns - 1, Math.floor(f(r.next() * ns)))] ?? 0;
    asterisk = (e & STAR_ASTERISK) !== 0;
    tile = e & 0x7fffffff;
  }
  const pd = g.pen_dot;
  // stellar populations (ADR 0090): a wider spread of faint sizes and a steeper tail of bright ones
  const pop = (g.flags & GalaxyFlag.popAuto) !== 0;
  const size = br
    ? f(f(f(9) + f(f(pop ? 12 : 9) * pow(r.next(), pop ? f(3) : f(2.4)))) * pd)
    : f(exp(f(log(f(4.6)) + f(f(pop ? 0.55 : 0.38) * r.gauss()))) * pd);
  const sd = br ? f(0.1) : asterisk ? f(0.35) : f(0.2);
  const rot = f(g.spike + f(r.gauss() * sd));
  return { tile, size, rot, bright: br };
}

/** `jitter` that no fused multiply-add can round differently: fract(fract(x k) + o). GPU twin: exact_jitter. */
const exactJitter = (x: number, k: number, o: number): number => {
  const a = f(x * k);
  const v = f(f(a - Math.floor(a)) + o);
  return f(v - Math.floor(v));
};

/** A hash of a number into 0 to 1 that costs no draw (the tints' scatter). */
const jitter = (x: number, k: number = f(91.7), o: number = 0): number => {
  const v = f(f(x * k) + o);
  return f(v - Math.floor(v));
};

/**
 * The tint of a dot for the colour plate (ADR 0091): which of the palette's fifteen inks it is
 * printed in, 0 being the population's own. The ramp runs along the stars' temperature, 1 to 11:
 * dust-reddened, red-orange, orange, amber, gold, pale yellow, cream, ice, sky, blue, periwinkle,
 * then the nebulae, 12 to 15: rose, coral, lilac, teal. Where a dot falls on it follows the
 * galaxy: a bulge is orange at its core and goldens outward, the disc bluer with radius, the arms'
 * young stars blue, the arms' trailing edge reddened by its dust lane, knots rose, and the
 * clumps' noise `cn` lets neighbouring stars share a hue, patch by patch; `j1`, `j2` (0 to 1,
 * from the sample's own roll) scatter each star about its place on the ramp.
 */
export function tintOf(
  cls: number,
  comp: number,
  thick: boolean,
  Rg: number,
  arm: number,
  cn: number,
  j1: number,
  j2: number,
): number {
  const sc = f(f(j1 + j2) - 1);
  const patch = f(f(cn - f(0.5)) * 2);
  const at = (T: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, Math.floor(f(T + f(0.5)))));
  if (cls === Cls.knot) return j1 < f(0.2) ? 13 : j2 < f(0.12) ? 14 : 12;
  if (cls === Cls.star) return at(f(9 + f(sc * f(1.2))), 8, 10);
  if (cls === Cls.young) return at(f(f(f(9.2) + f(f(1.3) * patch)) + f(f(1.2) * sc)), 7, 11);
  if (cls === Cls.old) {
    if (comp === 1) return at(f(f(6.3) + f(f(1.3) * sc)), 3, 8);
    if (thick) return at(f(5 + f(f(1.3) * sc)), 3, 8);
    return at(f(f(f(3.1) + f(f(2.7) * ss(0, f(1.6), Rg))) + f(f(1.1) * sc)), 2, 8);
  }
  let T = f(f(5 + f(f(2.8) * ss(f(0.3), 3, Rg))) + f(f(1) * patch));
  T = f(T + f(f(0.9) * sc));
  if (comp === 3) T = f(T + f(2.5));
  else if (comp === 2) T = f(T - f(0.5));
  // the arms' trailing edge is dusty: its stars are reddened
  if (arm > f(0.3) && arm < f(0.55)) {
    const w = f(1 - f(Math.abs(f(arm - f(0.425))) / f(0.125)));
    if (w > 0) T = f(T - f(f(2.4) * w));
  }
  return at(T, 1, 9);
}

/**
 * `mergerLit` (ADR 0131): an elliptical's old stars redden toward the centre by Δ(g−r)/Δlog r =
 * −0.071 mag a dex (La Barbera & de Carvalho 2009): at about 0.08 mag of g−r a ramp step
 * (`RAMP_MAG_PER_STEP`), 0.89 steps a dex of radius, amber (3.6) at the half-light radius `re`,
 * from 0.01 to 10 `re`, with the same scatter as `tintOf`'s old stars. GPU twin: elliptical_tint.
 */
export const RAMP_MAG_PER_STEP = 0.08;

export const E_GRAD_STEPS = 0.071 / RAMP_MAG_PER_STEP;
export function ellipticalTint(rad: number, re: number, j1: number, j2: number): number {
  const sc = f(f(j1 + j2) - 1);
  const lg = Math.min(1, Math.max(-2, f(log(Math.max(f(rad / re), f(1e-6))) * f(0.4342945))));
  const T = f(f(f(3.6) + f(f(E_GRAD_STEPS) * lg)) + f(f(1.1) * sc));
  return Math.min(8, Math.max(2, Math.floor(f(T + f(0.5)))));
}

/** Writes sample `i` into `out` (SAMPLE_WORDS per sample) as stipple.wgsl's `main` does. */
export function sampleStipple(i: number, G: GalaxyDesc, fo: Float32Array, uo: Uint32Array): void {
  const g = G.g;
  const o = i * SAMPLE_WORDS;
  const put = (
    x: number,
    y: number,
    z: number,
    cls: number,
    tile: number,
    size: number,
    rot: number,
    uTau: number,
  ) => {
    fo[o] = x;
    fo[o + 1] = y;
    fo[o + 2] = z;
    uo[o + 3] = cls >>> 0;
    uo[o + 4] = tile >>> 0;
    fo[o + 5] = size;
    fo[o + 6] = rot;
    fo[o + 7] = uTau;
  };
  const none = () => {
    put(0, 0, 0, Cls.none, 0, 0, 0, 0);
  };
  const r = new Rng(g.key, i);
  const rmax = g.rmax;
  const flags = g.flags;
  // an elliptical's old stars are uniformly red, with a gradient of a tenth of a magnitude: with
  // `typeAuto` the radius that sets their tint is compressed (ADR 0110)
  const eRg = flags & GalaxyFlag.typeAuto && g.c_bulge > f(0.9 * g.tot) ? f(0.3) : f(1);
  const dotTile = (): number => {
    const n = g.n_dot_pool;
    return G.pool[KNOT_POOL + Math.min(n - 1, Math.floor(f(r.next() * n)))] ?? 0;
  };
  const dotSize = (t: number, k: number) => f((G.dotBase[t] ?? 0) * k);

  const u = f(r.next() * g.tot);
  // components: 0 bulge, 1 halo, 2 bar, 3 ring, 4 disc
  let comp: number;
  if (u < g.c_bulge) comp = 0;
  else if (u < g.c_halo) comp = 1;
  else if (u < g.c_bar) comp = 2;
  else if (u < g.c_ring) comp = 3;
  else comp = 4;

  if (comp === 0 && flags & GalaxyFlag.sersic) {
    // a smooth galaxy: an exact Sérsic radius, in 2D (v21 parity: app23.js:L223–233)
    const nS = g.sersic_n;
    const rS = f(g.re * pow(f(gammaS(f(2 * nS), r) / g.sersic_b), nS));
    if (rS > f(rmax + f(0.8))) {
      none();
      return;
    }
    const uTh = r.next();
    const thS = f(uTh * f(6.28));
    const xS = f(rS * cos(thS));
    const yS = f(f(rS * sin(thS)) * g.bulge_flat);
    const dust = g.dust;
    const re = g.re;
    if (
      dust > f(0.25) &&
      Math.abs(f(yS - f(f(0.08) * xS))) < f(f(0.09) * dust) &&
      Math.abs(xS) < f(f(f(2.2) * re) + f(0.4)) &&
      r.next() < f(0.85)
    ) {
      none();
      return;
    }
    if (
      dust > f(0.3) &&
      Math.abs(f(yS + f(0.04))) < f(f(0.05) + f(f(0.03) * dust)) &&
      Math.abs(xS) < f(f(f(1.8) * re) + f(0.6)) &&
      r.next() < f(f(0.85) * dust)
    ) {
      none();
      return;
    }
    const starMix = g.star_mix;
    if (starMix > f(0.01) && rS < f(f(2.2) * re) && r.next() < f(f(0.09) * starMix)) {
      const st = drawStar(r, G, false, false);
      put(
        xS,
        yS,
        0,
        Cls.rstar | SampleFlag.sersic2d | (st.bright ? SampleFlag.bright : 0),
        st.tile,
        st.size,
        st.rot,
        0,
      );
      return;
    }
    const t = dotTile();
    const size = dotSize(t, f(0.9));
    const tintS =
      flags & GalaxyFlag.popAuto
        ? tintOf(
            Cls.old,
            0,
            false,
            f(rS * eRg),
            0,
            f(0.5),
            // the scatter hashes the angle's draw, exact on both engines, with a fract between the
            // product and the offset so no fused multiply-add can round it otherwise; v21's hash of
            // the radius (a pow of a gamma, unequal in its last bits) turned about one star in two
            // thousand a tint step apart between the engines (ADR 0131)
            exactJitter(uTh, f(91.7), 0),
            exactJitter(uTh, f(347.3), f(0.61)),
          ) << TINT_SHIFT
        : 0;
    put(xS, yS, 0, Cls.old | SampleFlag.sersic2d | tintS, t, size, f(r.next() * f(6.28)), 0);
    return;
  }

  let px: number;
  let py: number;
  let pz: number;
  let arm = 0;
  // where young stars and knots are judged (ADR 0130): the arm a little inside this star
  let armY = 0;
  // a thick-disc star (ADR 0090): faint, old, high above the plane
  let thickStar = false;
  // the clumps' noise where this star is, for the colour plate's patches (ADR 0091)
  let cnLoc = f(0.5);
  if (comp === 0) {
    const a = g.bulge_a;
    let rr: number;
    if (flags & GalaxyFlag.bulgeSersic) {
      // a deprojected Sérsic bulge (ADR 0076): the mass inside r is a gamma of shape n (3 − p)
      const nB = g.sersic_n;
      const pB = f(f(f(1 - f(f(0.6097) / nB)) + f(f(0.05463) / f(nB * nB))));
      const re3 = f(f(1.788) * a);
      const k = f(nB * f(3 - pB));
      const cut = flags & GalaxyFlag.thinDisc ? f(8) : f(20);
      const gv = gammaS(k, r);
      rr = f(re3 * pow(f(gv / g.sersic_b), nB));
      // `mergerLit` (ADR 0131): a giant's core. A star inside the break (its gamma deviate under the
      // break's, `core_g`) keeps its share u of the mass inside the break, set down where a core of
      // density r^−γ holds that share: r_b u^(1/(3 − γ)). u is the ratio of the incomplete gammas,
      // P(k, x) ∝ x^k e^−x S(x) with S the series Σ x^j / ((k+1)…(k+j)); no draw.
      if (g.core_rb > 0 && gv < g.core_g) {
        const lnU = f(
          f(f(k * log(f(gv / g.core_g))) + f(g.core_g - gv)) +
            f(log(coreSeries(gv, k)) - g.core_ls),
        );
        rr = f(g.core_rb * exp(f(lnU / f(3 - f(CORE_GAMMA)))));
      }
      if (flags & GalaxyFlag.thinDisc) {
        // a star past the cut is left out, not set down on it: clamping piled a ring at the cut
        if (rr > f(cut * a)) {
          none();
          return;
        }
      } else rr = Math.min(rr, f(cut * a));
    } else {
      const sq = sqrt(Math.min(r.next(), f(0.985)));
      rr = f(f(a * sq) / f(1 - sq));
    }
    const cz = f(f(2 * r.next()) - 1);
    const ph = f(TAU * r.next());
    const sz = sqrt(f(1 - f(cz * cz)));
    // `mergerLit`: boxy or disky isophotes, r (1 + a4 cos 4θ) with θ from the long axis
    let iso = f(1);
    if (g.iso_a4 !== 0) {
      const cx = f(sz * cos(ph));
      const c2 = f(cx * cx);
      iso = f(1 + f(g.iso_a4 * f(f(f(f(8) * f(c2 * c2)) - f(f(8) * c2)) + 1)));
    }
    rr = f(rr * iso);
    px = f(f(rr * sz) * cos(ph));
    py = f(f(rr * sz) * sin(ph));
    pz = f(f(rr * cz) * g.bulge_flat);
    // a smooth galaxy is a cigar, not a disc: both short axes are the flat ones (ADR 0094)
    if (flags & GalaxyFlag.prolate) py = f(py * g.bulge_flat);
    if (flags & GalaxyFlag.bulgePeanut) {
      // the bulge of a barred galaxy is boxy-peanut (ADR 0076): longer along the bar, thinner across
      // it, and taller either side of the centre than at it
      const t = Math.min(f(Math.abs(px) / f(f(1.1) * g.bar_len)), 1);
      const w = f(1 - t);
      px = f(px * f(1 + f(f(0.4) * w)));
      py = f(py * f(1 - f(f(0.25) * w)));
      pz = f(pz * f(1 + f(f(f(3.6) * t) * w)));
    }
  } else if (comp === 1) {
    // −1.4 ln(1 − u) rather than −1.4 ln(u): the same distribution, finite at u = 0
    const rh = f(f(-1.4) * log(f(1 - r.next())));
    const cz = f(f(2 * r.next()) - 1);
    const ph = f(TAU * r.next());
    const s2 = sqrt(f(1 - f(cz * cz)));
    if (rh > f(rmax + f(0.5))) {
      none();
      return;
    }
    px = f(f(rh * s2) * cos(ph));
    py = f(f(rh * s2) * sin(ph));
    pz = f(f(rh * cz) * f(0.7));
    if (flags & GalaxyFlag.popAuto && g.n_stream > 0 && r.next() < f(0.22)) {
      // a star of a stellar stream (ADR 0090): the halo's stars gather along the arc the stream's
      // strokes draw, a narrow band at the progenitor that fans out along the orbit
      const q = g.n_stream > 1 && r.next() < f(0.5) ? 1 : 0;
      const sR = q ? g.s1_r : g.s0_r;
      const sSpan = q ? g.s1_span : g.s0_span;
      const sA = q ? g.s1_a : g.s0_a;
      const sTilt = q ? g.s1_tilt : g.s0_tilt;
      const sW = q ? g.s1_w : g.s0_w;
      const sO = q ? g.s1_o : g.s0_o;
      let t = r.next();
      let width = f(f(0.03) + f(f(0.3) * f(t * t)));
      let R0 = f(sR * f(1 - f(f(0.25) * t)));
      if (sW > 0) {
        // `mergerLit` (ADR 0131): both arms (t < 0 leads), a constant width from the tidal radius,
        // the leading arm inside the orbit and the trailing arm outside. GPU twin: stipple.wgsl.
        t = f(f(2 * t) - 1);
        width = sW;
        R0 = f(sR + f(f(Math.sign(t) * Math.min(1, f(Math.abs(t) / f(0.1)))) * sO));
      }
      const ang = f(sA + f(sSpan * t));
      const R = f(R0 + f(f(f(0.45) * r.gauss()) * width));
      const yy = f(R * sin(ang));
      const z0 = f(f(f(0.35) * r.gauss()) * width);
      px = f(R * cos(ang));
      py = f(f(yy * cos(sTilt)) - f(z0 * sin(sTilt)));
      pz = f(f(yy * sin(sTilt)) + f(z0 * cos(sTilt)));
    } else if (flags & GalaxyFlag.popAuto && r.next() < f(0.14)) {
      // a globular cluster (ADR 0090): a tight round swarm at one of six places in the halo
      const k = Math.min(5, Math.floor(f(r.next() * 6)));
      const cr = new Rng(g.key, (0xffff0000 + k) >>> 0);
      const cu = f(f(2 * cr.next()) - 1);
      const ct = f(TAU * cr.next());
      const cq = sqrt(f(1 - f(cu * cu)));
      const cd = f(f(0.9) + f(f(1.7) * cr.next()));
      px = f(f(f(cd * cq) * cos(ct)) + f(f(0.07) * r.gauss()));
      py = f(f(f(cd * cq) * sin(ct)) + f(f(0.07) * r.gauss()));
      pz = f(f(f(cd * cu) * f(0.7)) + f(f(0.07) * r.gauss()));
    }
  } else if (comp === 2) {
    const bl = g.bar_len;
    let x = f(f(r.next() * 2) - 1);
    x = f(f(Math.sign(x) * pow(Math.abs(x), f(0.8))) * bl);
    px = x;
    py = f(f(r.gauss() * f(0.1)) * bl);
    pz = f(r.gauss() * f(0.04));
    if (flags & GalaxyFlag.barEnds && r.next() < f(0.22)) {
      // an ansa (ADR 0117): a tight bright knot at each end of the bar, a little past its edge
      const s = x < 0 ? f(-1) : f(1);
      px = f(f(s * f(bl * f(0.96))) + f(f(0.05 * bl) * r.gauss()));
      py = f(f(0.06 * bl) * r.gauss());
    }
    if (flags & GalaxyFlag.barArms) {
      // the bar's end hooks toward the arm it feeds (ADR 0129): a quartic past 0.7 of its length,
      // on the side the arm winds to (+y at the +x end, −y at the other)
      const uh = f(f(Math.abs(px) / bl) - f(BAR_HOOK_U));
      if (uh > 0) {
        const t = f(uh / f(1 - f(BAR_HOOK_U)));
        const t2 = f(t * t);
        py = f(py + f(f(Math.sign(px) * f(f(BAR_TIP_Y * f(t2 * t2)) * bl))));
      }
    }
  } else if (comp === 3) {
    // a clumpy ring: the angle accepted against noise, up to 6 tries (app23.js:L243–245)
    let th: number;
    let rt = 0;
    for (;;) {
      th = f(TAU * r.next());
      rt++;
      if (rt >= 6) break;
      const nz = vnoise(f(cos(th) * f(2.2)), f(sin(th) * f(2.2)), g.seed, NoiseSalt.ring, G.noise);
      if (!(r.next() > f(f(0.45) + f(f(0.55) * nz)))) break;
    }
    // `spiralLit` (ADR 0130): 45% of a barred ringed galaxy's ring stars make its outer ring, at
    // 2.19 times the inner one (Buta & Combes 1996), wider, and elongated across the bar (R1) or
    // along it (R2) by the seed's low bit
    const outer = (flags & GalaxyFlag.outerRing) !== 0 && r.next() < f(0.45);
    const R0 = outer ? Math.min(f(g.ring_r * f(2.19)), f(3.2)) : g.ring_r;
    const R = f(R0 * f(1 + f(r.gauss() * (outer ? f(0.06) : f(0.035)))));
    const across = (g.seed & 1) === 0;
    px = f(f(R * cos(th)) * (outer && across ? f(0.82) : f(1)));
    py = f(f(R * sin(th)) * (outer && !across ? f(0.82) : f(1)));
    pz = f(f(r.gauss() * g.thick) * f(0.5));
  } else {
    let R2 = 0;
    let th2 = 0;
    const patchy = g.patchy;
    const armsOn = (flags & GalaxyFlag.armsOn) !== 0;
    const disc = (flags & GalaxyFlag.discAuto) !== 0;
    const as =
      flags & GalaxyFlag.thinDisc ? Math.min(f(g.arm_strength * f(1.25)), f(0.95)) : g.arm_strength;
    // the root of an arm where it leaves the bar (ADR 0129): a share of the disc's stars set along
    // the arm's first 0.3 of the bar's length, fading outward, so the arm starts as bright as the
    // bar's end instead of a step down from it
    let rooted = false;
    if (flags & GalaxyFlag.barArms && g.arms >= 1 && r.next() < f(BAR_ROOT)) {
      const arms = g.arms;
      const k = r.next() < f(0.5) ? 0 : Math.floor(arms / 2) % arms;
      const bl = g.bar_len;
      // the arm leaves the tip near tangent, so its length runs ahead of its radius by the stretch
      // ds/dR the arm's own winding gives there; the root's e-folding is set along the arm's length
      const r0 = g.arm_r0;
      const dr = f(f(0.05) * bl);
      const grad = f(f(armPhase(G, f(r0 + dr), k) - armPhase(G, r0, k)) / dr);
      const stretch = sqrt(f(f(1) + f(f(r0 * grad) * f(r0 * grad))));
      R2 = f(r0 + f(f(f(BAR_ROOT_L * bl) / stretch) * f(-log(f(1 - f(f(0.92) * r.next()))))));
      th2 = f(
        f(armPhase(G, R2, k) + f(f(TAU / arms) * k)) + f(f(f(BAR_ROOT_W * bl) * r.gauss()) / R2),
      );
      arm = armsOn ? armProfile(G, R2, th2) : 0;
      rooted = true;
    }
    for (let tries = 0; !rooted && tries < 30;) {
      const u1 = r.next();
      const u2 = r.next();
      R2 = f(-log(f(f(u1 * u2) + f(1e-9))));
      th2 = f(TAU * r.next());
      tries++;
      if (R2 > rmax) continue;
      // a natural disc thins out smoothly past its truncation (ADR 0108)
      if (disc && R2 > DISC_TRUNC0 && r.next() > f(1 - ss(DISC_TRUNC0, DISC_TRUNC1, R2))) continue;
      if (patchy > 0) {
        const nz = vnoise(
          f(f(R2 * cos(th2)) * f(1.4)),
          f(f(R2 * sin(th2)) * f(1.4)),
          g.seed,
          NoiseSalt.patchy,
          G.noise,
        );
        if (r.next() > f(f(1 - patchy) + f(f(patchy * pow(nz, f(2.2))) * f(2.2)))) continue;
      }
      if (!armsOn) break;
      arm = armProfile(G, R2, th2);
      // the share of stars the arms take is held constant with radius (ADR 0108)
      const norm = disc ? f(f(1 - as) / f(f(1 - as) + f(as * armMean(G, R2)))) : 1;
      if (r.next() < f(f(f(1 - as) + f(as * arm)) * norm)) break;
    }
    if (R2 > rmax) {
      none();
      return;
    }
    // spiralLit (ADR 0130): in a grand-design spiral the young stars and HII regions lie downstream
    // of the arm's dust lane, on its outer (convex) side (Egusa et al. 2009): they are judged by the
    // arm 5% inside their radius, so they sit about that far outside its centre
    armY = arm > 0 && flags & GalaxyFlag.youngDown ? armProfile(G, f(R2 * f(0.95)), th2) : arm;
    if (flags & GalaxyFlag.popAuto) {
      // clustering (ADR 0090): stars gather in clumps, thinning between them, most in the arms
      const cn = vnoise(
        f(f(R2 * cos(th2)) * f(4.5)),
        f(f(R2 * sin(th2)) * f(4.5)),
        g.seed,
        NoiseSalt.pop,
        G.noise,
      );
      cnLoc = cn;
      const keep = f(f(0.3) + f(f(0.7) * ss(f(0.3), f(0.7), cn)));
      if (r.next() > f(f(1) - f(f(arm > f(0.4) ? f(0.8) : f(0.45)) * f(1 - keep)))) {
        none();
        return;
      }
    }
    const irr = g.irr;
    if (irr > 0) {
      const nz = vnoise(
        f(f(R2 * cos(th2)) * f(1.3)),
        f(f(R2 * sin(th2)) * f(1.3)),
        g.seed,
        NoiseSalt.irr,
        G.noise,
      );
      if (r.next() > f(f(0.5) + f(f(1.1) * Math.max(0, f(nz - f(0.3)))))) {
        none();
        return;
      }
    }
    const uz = r.next();
    let z = f(f(-g.thick) * log(f(1 - uz)));
    if (flags & GalaxyFlag.thinDisc) {
      // 85% in a sharp layer, 15% in a thicker one, from the one draw
      const sharp = uz < f(0.85);
      const uu = sharp ? f(uz / f(0.85)) : f(f(uz - f(0.85)) / f(0.15));
      const sc = sharp ? (flags & GalaxyFlag.typeAuto ? f(0.75) : f(0.4)) : f(1.5);
      z = f(f(-f(f(g.thick * sc) * f(f(1) + f(f(0.15) * R2)))) * log(f(f(1) - f(f(0.97) * uu))));
    }
    if (flags & GalaxyFlag.popAuto && r.next() < f(0.1)) {
      z = f(z * f(3.5));
      thickStar = true;
    }
    if (r.next() < f(0.5)) z = f(-z);
    const warp = g.warp;
    if (warp > 0 && R2 > f(1.8)) {
      const dr = f(R2 - f(1.8));
      z = f(z + f(f(f(warp * dr) * dr) * sin(f(th2 - g.warp_a))));
    }
    const lop = g.lop;
    const lopA = g.lop_a;
    px = f(f(R2 * cos(th2)) + f(f(f(lop * R2) * cos(lopA)) * f(0.35)));
    py = f(f(R2 * sin(th2)) + f(f(f(lop * R2) * sin(lopA)) * f(0.35)));
    pz = z;
    for (let d = 0; d < g.n_dust; d++) {
      const e = SHAPE.dust + d;
      const DR = shapeAt(G, e, 0);
      const Dth = shapeAt(G, e, 1);
      const Ds = shapeAt(G, e, 2);
      const dx = f(px - f(DR * cos(Dth)));
      const dy = f(py - f(DR * sin(Dth)));
      if (sqrt(f(f(dx * dx) + f(dy * dy))) < Ds && r.next() < f(0.8)) {
        none();
        return;
      }
    }
  }

  // spacing (ADR 0090): a star is likelier to stay near its cell's jittered anchor, so the stipple
  // falls on a jittered grid, with no clumps of random coincidence and no lattice to see
  if (flags & GalaxyFlag.popAuto && (comp === 0 || comp >= 3)) {
    const h = f(0.045);
    const cx = Math.floor(f(px / h));
    const cy = Math.floor(f(py / h));
    const cell = ((cx + 4096) * 8192 + (cy + 4096)) >>> 0;
    const ax = f(f(cx + randF32(g.key, Stream.clumps, cell, 0)) * h);
    const ay = f(f(cy + randF32(g.key, Stream.clumps, cell, 1)) * h);
    const d2 = f(f(f(px - ax) * f(px - ax)) + f(f(py - ay) * f(py - ay)));
    const sg = f(f(0.35) * h);
    const kp = exp(f(-f(d2 / f(f(2 * sg) * sg))));
    if (!(r.next() < f(f(0.3) + f(f(0.7) * kp)))) {
      none();
      return;
    }
  }

  // the bar's two dust lanes are a thin slit through the bar and the disc, not the bulge (`barArms`,
  // ADR 0125): a sample in a band 0.02 of the bar's length wide along either lane, in the plane, is
  // dropped with a probability of at most 0.6 that falls off across it
  // a star that survives beside the gap is seen through its dust: the colour plate reddens it
  let laneRed = false;
  if (flags & GalaxyFlag.barArms && (comp === 2 || comp === 4)) {
    const bl = g.bar_len;
    const u = f(Math.abs(px) / bl);
    if (u >= f(0.1) && u <= f(0.92) && Math.abs(pz) < f(f(0.15) * bl)) {
      const s = px < 0 ? f(-1) : f(1);
      let yl = f(f(-s * bl) * f(f(0.07) + f(f(0.08) * f(u * u))));
      // the lane follows the bar's hooked end, as its drawn lane does (ADR 0129)
      const uh = f(u - f(BAR_HOOK_U));
      if (uh > 0) {
        const t = f(uh / f(1 - f(BAR_HOOK_U)));
        const t2 = f(t * t);
        yl = f(yl + f(s * f(f(f(BAR_TIP_Y) * f(t2 * t2)) * bl)));
      }
      const d = Math.abs(f(py - yl));
      // a flat core (the slit) of 0.01 of the bar's length each side, then a Gaussian shoulder
      const c = f(f(0.015) * bl);
      const w = f(f(0.008) * bl);
      const dd = Math.max(f(d - c), f(0));
      if (d < f(c + f(3 * w)) && r.next() < f(f(0.6) * exp(f(-f(f(dd * dd) / f(f(2 * w) * w)))))) {
        none();
        return;
      }
      // the stars within 0.1 of the bar's length of the lane are seen through its dust
      if (d < f(f(0.1) * bl)) laneRed = true;
    }
  }

  // the view culls of the dust lanes (disc) and the carving lines (disc, bar, ring)
  // (`barEnds`: the bar's stars too, so its two dust lanes read as gaps in it, ADR 0125)
  let flagsOut = comp === 4 ? SampleFlag.lane | SampleFlag.carve : comp >= 2 ? SampleFlag.carve : 0;
  if (comp === 2 && flags & GalaxyFlag.barArms) flagsOut |= SampleFlag.lane;
  // `spiralLit`: the view tier dims the bulge by the screen law and everything else (halo, bar,
  // ring, disc) by the slab law, with inclination (ADR 0130)
  if (flags & GalaxyFlag.inclDim) flagsOut |= comp === 0 ? SampleFlag.dimBulge : SampleFlag.dimDisc;
  let uTau = 0;
  if (g.dust > 0 && comp !== 1) {
    // the extinction cull's random number, stored for the view tier (app23.js:L262)
    uTau = r.next();
    flagsOut |= SampleFlag.tau;
  }
  const roll = r.next();
  const starMix = g.star_mix;
  if (starMix > f(0.01) && comp !== 1) {
    const Rg = sqrt(f(f(px * px) + f(py * py)));
    let kc = comp === 0 ? f(0.4) : comp === 3 ? f(1.6) : arm > f(0.55) ? f(1.35) : f(0.85);
    // ADR 0077: the arms' share of the stars, and of the bright ones, rises smoothly with the arm
    // profile, and the outer fall-off is a taper rather than two steps
    const smooth = (flags & GalaxyFlag.starsSmooth) !== 0;
    let outer = Rg > f(2.1) ? f(0.55) : 1;
    let yw = 0;
    if (smooth) {
      if (comp === 3) yw = 1;
      else if (comp === 4) {
        yw = ss(f(0.3), f(0.8), arm);
        kc = f(f(0.85) + f(f(0.5) * yw));
      }
      outer = f(f(1 - f(f(0.45) * ss(f(1.7), f(2.5), Rg))) * f(1 - ss(f(2.5), f(3), Rg)));
    }
    if ((smooth || Rg < f(2.7)) && r.next() < f(f(f(f(0.34) * starMix) * kc) * outer)) {
      const st = smooth
        ? drawStar(
            r,
            G,
            false,
            false,
            f(f(0.05) + f(f(flags & GalaxyFlag.popAuto ? 0.2 : 0.13) * yw)),
          )
        : drawStar(r, G, comp === 3 || (comp === 4 && arm > f(0.55)), false);
      put(
        px,
        py,
        pz,
        Cls.rstar | flagsOut | (st.bright ? SampleFlag.bright : 0),
        st.tile,
        st.size,
        st.rot,
        uTau,
      );
      return;
    }
  }
  if (comp === 4 && armY > f(0.55) && roll < f(f(g.knots * f(0.12)) * armY)) {
    const tile = G.pool[Math.min(KNOT_POOL - 1, Math.floor(f(r.next() * KNOT_POOL)))] ?? 0;
    const size = f(f(5 + f(6 * r.next())) * g.pen_dot);
    const tk =
      flags & GalaxyFlag.popAuto
        ? tintOf(
            Cls.knot,
            comp,
            false,
            0,
            0,
            f(0.5),
            jitter(roll),
            jitter(roll, f(347.3), f(0.61)),
          ) << TINT_SHIFT
        : 0;
    put(px, py, pz, Cls.knot | flagsOut | tk, tile, size, f(r.next() * f(6.28)), uTau);
    return;
  }
  if ((comp === 4 || comp === 3) && roll > f(1 - f(f(g.sparkle * f(0.012)) * f(f(0.4) + arm)))) {
    const n = g.n_star_tiles;
    const tile = Math.min(n - 1, Math.floor(f(r.next() * n)));
    const size = f(10 + f(13 * r.next()));
    const ts =
      flags & GalaxyFlag.popAuto
        ? tintOf(
            Cls.star,
            comp,
            false,
            0,
            0,
            f(0.5),
            jitter(roll),
            jitter(roll, f(347.3), f(0.61)),
          ) << TINT_SHIFT
        : 0;
    put(px, py, pz, Cls.star | flagsOut | ts, tile, size, f(r.next() * f(6.28)), uTau);
    return;
  }
  const t = dotTile();
  const cls =
    comp === 0 || comp === 1 || thickStar ? Cls.old : armY > f(0.55) ? Cls.young : Cls.disc;
  let kd = comp === 0 ? f(0.85) : f(1);
  if (flags & GalaxyFlag.popAuto && thickStar) kd = f(0.62);
  else if (flags & GalaxyFlag.popAuto) {
    // mark character by population (ADR 0090): old stars fine, young ones large and crisp
    kd = cls === Cls.old ? f(kd * f(0.78)) : cls === Cls.young ? f(1.3) : f(1);
  }
  const size = dotSize(t, kd);
  const tint =
    flags & GalaxyFlag.popAuto && laneRed
      ? // the lane's reddened flank (`barEnds`, ADR 0125): dust-reddened or red-orange, whatever the population
        (1 + Math.floor(f(jitter(roll) * 2))) << TINT_SHIFT
      : flags & GalaxyFlag.popAuto && comp === 0 && g.grad_re > 0
        ? ellipticalTint(
            f(sqrt(f(f(f(px * px) + f(py * py)) + f(pz * pz)))),
            g.grad_re,
            jitter(roll),
            jitter(roll, f(347.3), f(0.61)),
          ) << TINT_SHIFT
        : flags & GalaxyFlag.popAuto
          ? tintOf(
              cls,
              comp,
              thickStar,
              f(sqrt(f(f(px * px) + f(py * py))) * eRg),
              arm,
              cnLoc,
              jitter(roll),
              jitter(roll, f(347.3), f(0.61)),
            ) << TINT_SHIFT
          : 0;
  put(px, py, pz, cls | flagsOut | tint, t, size, f(r.next() * f(6.28)), uTau);
}

/**
 * Writes extra sample `j` (a ring knot's or a clump's mark, app23.js:L282–297) at index `n + j`, as
 * stipple.wgsl's `extra` entry point does. Its group is found by binary search on the groups'
 * first sample; its draws are on the group's stream (ring knots or clumps), index
 * `id · GROUP_STRIDE + local`, keyed by the placement key.
 */
export function sampleExtra(
  j: number,
  G: GalaxyDesc,
  fo: Float32Array,
  uo: Uint32Array,
  gu: Uint32Array = new Uint32Array(G.groups),
  gf: Float32Array = new Float32Array(G.groups),
): void {
  const g = G.g;
  const o = (g.n + j) * SAMPLE_WORDS;
  const ng = g.n_groups;
  // the last group whose first sample is at or before j
  let lo = 0;
  let hi = ng;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if ((gu[mid * GROUP_WORDS + 4] ?? 0) <= j) lo = mid;
    else hi = mid;
  }
  const go = lo * GROUP_WORDS;
  const cx = gf[go] ?? 0;
  const cy = gf[go + 1] ?? 0;
  const cz = gf[go + 2] ?? 0;
  const s = gf[go + 3] ?? 0;
  const local = j - (gu[go + 4] ?? 0);
  const count = gu[go + 5] ?? 0;
  const tag = gu[go + 7] ?? 0;
  const kind = tag & 0xff;
  const ring = kind === GroupKind.ringKnots;
  const r = new Rng(
    g.key,
    ((tag >>> 8) * GROUP_STRIDE + local) >>> 0,
    ring ? Stream.ringKnots : Stream.clumps,
  );
  // `spiralLit`: knots, clump marks and their drawn stars sit in the disc and dim with it (ADR 0130)
  const dim = g.flags & GalaxyFlag.inclDim ? SampleFlag.dimDisc : 0;
  const put = (
    x: number,
    y: number,
    z: number,
    cls: number,
    tile: number,
    size: number,
    rot: number,
  ) => {
    fo[o] = x;
    fo[o + 1] = y;
    fo[o + 2] = z;
    uo[o + 3] = (cls | dim) >>> 0;
    uo[o + 4] = tile >>> 0;
    fo[o + 5] = size;
    fo[o + 6] = rot;
    fo[o + 7] = 0;
  };
  if (local >= count) {
    // a drawn star: at the ring knot's centre (bright with probability 0.6), or scattered over the
    // clump (the first bright with probability 0.55), always `young` (app23.js:L288, L296)
    let x = cx;
    let y = cy;
    let z = cz;
    let forced: boolean;
    if (ring) forced = r.next() < f(0.6);
    else {
      const ss = f(s * f(1.3));
      x = f(cx + f(r.gauss() * ss));
      y = f(cy + f(r.gauss() * ss));
      z = 0;
      forced = local - count === 0 && r.next() < f(0.55);
    }
    const st = drawStar(r, G, true, forced);
    put(x, y, z, Cls.rstar | (st.bright ? SampleFlag.bright : 0), st.tile, st.size, st.rot);
    return;
  }
  const x = f(cx + f(r.gauss() * s));
  const y = f(cy + f(r.gauss() * s));
  const z = ring ? cz : f(cz + f(r.gauss() * f(0.02)));
  if (r.next() < (ring ? f(0.5) : f(0.25))) {
    const tile = G.pool[Math.min(KNOT_POOL - 1, Math.floor(f(r.next() * KNOT_POOL)))] ?? 0;
    const size = f(f(3 + f(4 * r.next())) * g.pen_dot);
    put(x, y, z, Cls.knot, tile, size, f(r.next() * f(6.28)));
    return;
  }
  const n = g.n_dot_pool;
  const t = G.pool[KNOT_POOL + Math.min(n - 1, Math.floor(f(r.next() * n)))] ?? 0;
  const k = f((ring ? f(0.9) : f(0.8)) + f(f(0.5) * r.next()));
  const size = f((G.dotBase[t] ?? 0) * k);
  put(x, y, z, Cls.young, t, size, f(r.next() * f(6.28)));
}

/**
 * Runs the kernel over every sample: the model tier's output, SAMPLE_WORDS words per sample. The
 * proposals come first, then the ring knots' and clumps' marks.
 */
export function runStipple(G: GalaxyDesc): { f32: Float32Array; u32: Uint32Array; n: number } {
  const n0 = G.g.n;
  const n = sampleCount(G);
  const buf = new ArrayBuffer(Math.max(1, n) * SAMPLE_LAYOUT.size);
  const fo = new Float32Array(buf);
  const uo = new Uint32Array(buf);
  for (let i = 0; i < n0; i++) sampleStipple(i, G, fo, uo);
  const gu = new Uint32Array(G.groups);
  const gf = new Float32Array(G.groups);
  for (let j = 0; j < n - n0; j++) sampleExtra(j, G, fo, uo, gu, gf);
  return { f32: fo, u32: uo, n };
}
