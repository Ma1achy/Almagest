/**
 * The galaxy model, CPU side: turns parameters and the per-galaxy variation into the small
 * description the stipple kernel samples from (ADR 0003). It is shared, unchanged, by the WebGPU
 * engine (packed into buffers for src/shaders/compute/stipple.wgsl) and the CPU engine (read
 * directly by src/fallback/kernels/stipple.ts). Every number is rounded to f32 once, here.
 *
 * Reference: the set-up at the top of `generate` (app23.js:L175–181) and the globals it reads
 * (`P`, `VAR`, `PEN`, `RMAX`).
 */
import { litOffset, litWidth, streamCount, streamOrbit } from './stream-orbits';
import {
  BAR_TIP_R,
  armStrengthOf,
  barLenOf,
  discAspectOf,
  pitchOf,
  ringROf,
  outerRingOf,
  type Params,
} from '../core/params';
import type { StructLayout } from '../marks/instance';
import { dotSprite, penWeights, type DrawingsMeta, type Variation } from './variation';
import { GROUP_STRIDE, markGroups, type MarkGroup, type RingKnotPick } from './clumps';
import { packNoise, type NoiseField } from '../core/noise';
import {
  bulgeIndex,
  bulgeIsSersic,
  coreSeries,
  CORE_RB,
  ellipticalA4,
  ellipticalFlat,
  ellipticalHasCore,
  isLitElliptical,
  psB,
} from './bulge';
import { effectiveDust } from './dust';

const f = Math.fround;

/**
 * v21 parity: `RMAX` is declared twice in the reference, as 4.2 (app23.js:L121) and as 240
 * (app23.js:L857); at run time it is 240, so the truncations meant for 4.2 never fire
 * (reference notes 20.7, open question Q13). We reproduce the visible behaviour.
 */
export const RMAX = 240;

/** The most arms a galaxy has (the control's range, 0–6). */
export const MAX_ARMS = 6;
/** Spurs: round(vary · (2 + 4u) · min(1, arms)) ≤ 6, with room to spare. */
export const MAX_SPURS = 8;
/** Dust patches: round(5 · vary · u) ≤ 5. */
export const MAX_DUST = 5;
/** Knot tiles per galaxy (makeVariation, app23.js:L114). */
export const KNOT_POOL = 24;

/** Layout of the `shape` buffer (vec4<f32> entries), shared with stipple.wgsl. */
export const SHAPE = {
  /** arm k: [pitch, amp, phase, rmax] at 2k, [wig, wf, wp, 0] at 2k + 1 */
  arms: 0,
  spurs: 2 * MAX_ARMS,
  dust: 2 * MAX_ARMS + MAX_SPURS,
  size: 2 * MAX_ARMS + MAX_SPURS + MAX_DUST,
} as const;

/**
 * How thick the disc is by Hubble type, as a factor on `thick` (ADR 0110, `typeAuto`): real discs
 * run from h_z/h of about 0.05 for a late spiral (Sc) to 0.15 and more for an early one (Sa, S0),
 * which the bulge fraction stands for.
 */
export const thicknessByType = (bulge: number) => Math.min(1.8, Math.max(0.6, 0.6 + 2.5 * bulge));
/**
 * How large the bulge is by type, as a factor on `bulgeSize` (ADR 0110): a late spiral's is a tiny
 * pseudobulge (about 0.1 scale lengths), an early one's a classical bulge of 0.3–0.5.
 */
export const bulgeSizeByType = (bulge: number) => 0.5 + 2.5 * Math.sqrt(Math.max(0, bulge));

/** Galaxy flags. */
export const GalaxyFlag = {
  armsOn: 1,
  sersic: 2,
  bulgeSersic: 4,
  bulgePeanut: 8,
  starsSmooth: 16,
  thinDisc: 32,
  popAuto: 64,
  /** an elliptical (bulge ≥ 0.95) is a prolate spheroid: both short axes take `bulge_flat` (ADR 0094) */
  prolate: 128,
  /** a natural disc: arms fade out over a scale length, the acceptance keeps the radial profile, a smooth truncation (ADR 0108) */
  discAuto: 256,
  /** a thin layer of 0.75 of the thickness, not 0.4 (ADR 0110) */
  typeAuto: 512,
  /** ansae: a bright knot at each end of the bar (ADR 0117) */
  barEnds: 1024,
  /** the arms leave a bar's ends square to it, then wind on (ADR 0121) */
  barArms: 2048,
  /** young stars and knots sit just outside an arm's centre, downstream of its dust lane (ADR 0130) */
  youngDown: 4096,
  /** `spiralLit`: the disc and bulge dim with inclination, the bulge more (Driver et al. 2007, ADR 0130) */
  inclDim: 8192,
  /** `spiralLit`: a barred, ringed galaxy has an outer ring at 2.19 times the inner one (ADR 0130) */
  outerRing: 16384,
} as const;

/** The fields of the `Galaxy` uniform of stipple.wgsl, in order: scalars only. */
const GALAXY_FIELDS = [
  ['seed', 'u32'],
  ['n', 'u32'],
  ['arms', 'u32'],
  ['n_var_arms', 'u32'],
  ['n_spurs', 'u32'],
  ['n_dust', 'u32'],
  ['n_dot_pool', 'u32'],
  ['n_knot_pool', 'u32'],
  ['n_star_tiles', 'u32'],
  ['flags', 'u32'],
  ['key', 'u32'],
  ['n_groups', 'u32'],
  ['c_bulge', 'f32'],
  ['c_halo', 'f32'],
  ['c_bar', 'f32'],
  ['c_ring', 'f32'],
  ['tot', 'f32'],
  ['bulge_a', 'f32'],
  ['bulge_flat', 'f32'],
  ['bar_len', 'f32'],
  ['ring_r', 'f32'],
  ['thick', 'f32'],
  ['pitch', 'f32'],
  ['arm_strength', 'f32'],
  ['arm_width', 'f32'],
  ['flocc', 'f32'],
  ['arm_r0', 'f32'],
  ['arm_inner', 'f32'],
  ['patchy', 'f32'],
  ['irr', 'f32'],
  ['sersic_n', 'f32'],
  ['sersic_b', 'f32'],
  ['re', 'f32'],
  ['dust', 'f32'],
  ['star_mix', 'f32'],
  ['knots', 'f32'],
  ['sparkle', 'f32'],
  ['pen_dot', 'f32'],
  ['lop', 'f32'],
  ['lop_a', 'f32'],
  ['warp', 'f32'],
  ['warp_a', 'f32'],
  ['rmax', 'f32'],
  ['n_extra', 'u32'],
  // the drawn stars' pools (M7): small and bright `sstars` drawings after the dot pool, and the
  // variation's spike direction (app23.js:L189)
  ['n_ss_small', 'u32'],
  ['n_ss_bright', 'u32'],
  ['spike', 'f32'],
  // the stellar streams the halo stars trace (ADR 0090): a count, then radius, span, start angle and
  // tilt of each of two
  ['n_stream', 'u32'],
  ['s0_r', 'f32'],
  ['s0_span', 'f32'],
  ['s0_a', 'f32'],
  ['s0_tilt', 'f32'],
  ['s1_r', 'f32'],
  ['s1_span', 'f32'],
  ['s1_a', 'f32'],
  ['s1_tilt', 'f32'],
  // `mergerLit` (ADR 0131): each stream's width and its arms' offset from the orbit, set by its
  // tidal radius; 0 keeps v21's fanning band
  ['s0_w', 'f32'],
  ['s0_o', 'f32'],
  ['s1_w', 'f32'],
  ['s1_o', 'f32'],
  // `mergerLit` (ADR 0131), an elliptical's centre, shape and colour by its luminosity: the core's
  // break radius (0: a cusp, v21's profile), the gamma deviate at the break and the log of the
  // incomplete gamma's series there (`coreSeries`), so the kernel can find a star's share of it, the
  // isophotes' a4/a (0: ellipses), and the half-light radius the colour gradient is measured from
  // (0: v21's tint by radius)
  ['core_rb', 'f32'],
  ['core_g', 'f32'],
  ['core_ls', 'f32'],
  ['iso_a4', 'f32'],
  ['grad_re', 'f32'],
] as const;

export type GalaxyField = (typeof GALAXY_FIELDS)[number][0];

/** The `Galaxy` uniform of stipple.wgsl. */
export const GALAXY_LAYOUT: StructLayout = {
  name: 'Galaxy',
  size: GALAXY_FIELDS.length * 4,
  align: 4,
  fields: GALAXY_FIELDS.map(([name, type], i) => ({ name, type, offset: i * 4, size: 4 })),
};

/** The scalar part of the description, named as GALAXY_LAYOUT. */
export type GalaxyScalars = Record<GalaxyField, number>;

export interface GalaxyDesc {
  g: GalaxyScalars;
  /** SHAPE.size vec4s: arms, spurs, dust patches */
  shape: Float32Array<ArrayBuffer>;
  /**
   * knot pool (24), dot pool, then the drawn stars' pools (M7): the small `sstars` drawings and the
   * bright ones (outline kind) of `generate`'s `rstar`. A small drawing's high bit marks an
   * asterisk (its spin scatters more, app23.js:L189).
   */
  pool: Uint32Array<ArrayBuffer>;
  /** per dot tile: the quad size at k = 1 (dotSprite, app23.js:L81) */
  dotBase: Float32Array<ArrayBuffer>;
  /** ring knots and clumps (./clumps.ts), GROUP_LAYOUT; their marks follow the stipple's samples */
  groups: ArrayBuffer;
  /** the same, unpacked */
  groupList: MarkGroup[];
  /** the noise field (src/core/noise.ts): hashed for every salt unless a comparison gives tables */
  noise: NoiseField;
}

/** One ring-knot cluster or clump: the `Group` struct of stipple.wgsl. */
export const GROUP_LAYOUT: StructLayout = {
  name: 'Group',
  size: 32,
  align: 16,
  fields: [
    { name: 'c', type: 'vec3<f32>', offset: 0, size: 12 },
    { name: 's', type: 'f32', offset: 12, size: 4 },
    { name: 'first', type: 'u32', offset: 16, size: 4 },
    { name: 'count', type: 'u32', offset: 20, size: 4 },
    { name: 'rstars', type: 'u32', offset: 24, size: 4 },
    { name: 'tag', type: 'u32', offset: 28, size: 4 },
  ],
};
export const GROUP_WORDS = GROUP_LAYOUT.size / 4;

/** Packs the groups; `first` is each group's first extra sample. Returns the buffer and the total. */
/**
 * `mergerLit` (ADR 0131): a core's break radius (`CORE_RB` of the half-light radius `re`), the gamma
 * deviate of the deprojected Sérsic law there, and the log of the incomplete gamma's series at it,
 * in f32 as the kernel's `coreSeries` sums it. Zeros for a cusp.
 */
function coreFields(
  core: boolean,
  nB: number,
  a: number,
  re: number,
): { core_rb: number; core_g: number; core_ls: number } {
  if (!core) return { core_rb: 0, core_g: 0, core_ls: 0 };
  const rb = f(CORE_RB * re);
  const n = f(nB);
  const pB = f(f(f(1 - f(f(0.6097) / n)) + f(f(0.05463) / f(n * n))));
  const k = f(n * f(3 - pB));
  const re3 = f(f(1.788) * f(a));
  const gb = f(psB(nB) * Math.pow(rb / re3, 1 / nB));
  return { core_rb: rb, core_g: gb, core_ls: f(Math.log(coreSeries(gb, k))) };
}

export function packGroups(groups: readonly MarkGroup[]): { buf: ArrayBuffer; total: number } {
  const buf = new ArrayBuffer(Math.max(1, groups.length) * GROUP_LAYOUT.size);
  const fl = new Float32Array(buf);
  const u = new Uint32Array(buf);
  let first = 0;
  groups.forEach((g, i) => {
    const o = i * GROUP_WORDS;
    fl[o] = g.c[0];
    fl[o + 1] = g.c[1];
    fl[o + 2] = g.c[2];
    fl[o + 3] = g.s;
    u[o + 4] = first;
    u[o + 5] = Math.min(g.count, GROUP_STRIDE - 8);
    u[o + 6] = Math.min(g.rstars, 8);
    u[o + 7] = (g.kind & 0xff) | (g.id << 8);
    first += (u[o + 5] ?? 0) + (u[o + 6] ?? 0);
  });
  return { buf, total: first };
}

/**
 * An upper bound on the drawn stars (`rstar` samples) the proposals and the groups can make, with a
 * margin of 8 standard deviations: the capacity of the drawn stars' rows (src/model/dynvec.ts). A
 * star beyond it is dropped, in sample order, so the cut is deterministic.
 */
export function rstarBound(G: GalaxyDesc): number {
  const g = G.g;
  let extras = 0;
  for (const grp of G.groupList) extras += Math.min(grp.rstars, 8);
  if (!(g.star_mix > 0.01)) return extras;
  const sm = g.star_mix;
  const w = (a: number, b: number) => (g.tot > 0 ? Math.max(0, b - a) / g.tot : 0);
  const wBulge = w(0, g.c_bulge);
  const wBar = w(g.c_halo, g.c_bar);
  const wRing = w(g.c_bar, g.c_ring);
  const wDisc = w(g.c_ring, g.tot);
  const armsOn = (g.flags & GalaxyFlag.armsOn) !== 0;
  const sersic = (g.flags & GalaxyFlag.sersic) !== 0;
  let p = wBulge * (sersic ? 0.09 * sm : 0.34 * sm * 0.4);
  p += 0.34 * sm * (wBar * 0.85 + wRing * 1.6 + wDisc * (armsOn ? 1.35 : 0.85));
  p = Math.min(1, Math.max(0, p));
  const mean = g.n * p;
  return Math.min(g.n, Math.ceil(mean + 8 * Math.sqrt(mean) + 32)) + extras;
}

/** Every sample the stipple buffer holds: the proposals, then the ring knots' and clumps' marks. */
export function sampleCount(G: GalaxyDesc): number {
  return G.g.n + G.g.n_extra;
}

/** Number of stipple proposals: `round(stars · stipple · (1 + 0.28 · starMix))` (app23.js:L176). */
export function proposalCount(P: Params): number {
  const n = Math.round(P.stars * P.stipple * (1 + 0.28 * (P.starMix || 0)));
  // a thin disc draws half as many stars again: they are denser in the plane (ADR 0083)
  const more = (P.thinAuto > 0 ? 1.5 : 1) * (P.popAuto > 0 ? 1.7 : 1);
  return more === 1 ? n : Math.round(n * more);
}

/**
 * `opts.key`: the placement key (the seed by default), which keys the stipple's sampling and the
 * groups' own draws; `opts.ringKnots`: v21's ring-knot clusters (ADR 0018).
 */
export function describeGalaxy(
  P: Params,
  V: Variation,
  meta: DrawingsMeta,
  opts: { key?: number; ringKnots?: readonly RingKnotPick[] } = {},
): GalaxyDesc {
  const key = (opts.key ?? P.seed) >>> 0;
  // the streams the halo stars trace (ADR 0090): those the line-work draws as strokes (ADR 0089)
  const streams = P.popAuto > 0 && P.lineWorld > 0 ? streamCount(P) : 0;
  const so = Array.from({ length: streams }, (_, q) => streamOrbit(P.seed, q));
  const lit = P.mergerLit > 0;
  const wb = P.bulge;
  const wh = P.halo * 0.25;
  // a real bar holds 10–20% of the light, not v21's 28% (`barAuto`, ADR 0109)
  const wbar = P.bar * (P.barAuto > 0 ? 0.25 : 0.4) * (1 - P.bulge);
  const wring = P.ring * 0.34 * (1 - P.bulge);
  const wd = Math.max(0, 1 - wb - wh - wbar - wring);
  const armsOn = P.arms >= 1 && P.bulge < 0.98;
  const smooth = P.sersicN > 0 && P.bulge >= 0.95;
  // ADR 0094: with `bulgeAuto` a smooth galaxy (round, cigar-shaped) is a spheroid in the scene,
  // the deprojected Sérsic of the bulges, not v21's flat 2D draw that ignores the camera
  const smooth3d = smooth && P.bulgeAuto > 0;
  const sersic = smooth && !smooth3d;
  const bulgeSersic = bulgeIsSersic(P) || smooth3d;
  const nB = bulgeSersic ? bulgeIndex(P) : P.sersicN;
  // `mergerLit` (ADR 0131): an elliptical drawn as a 3D Sérsic spheroid takes the literature's
  // flattening, centre, isophotes and colour gradient; its projected half-light radius
  const litE = isLitElliptical(P) && bulgeSersic;
  const barred = P.bar > 0.05;
  const bulgeA = smooth3d
    ? (1.33 * P.re) / 1.788
    : Math.max(
        0.22 *
          P.bulgeSize *
          // spiralLit (ADR 0130): a bulge's effective radius is about 0.2 disc scale lengths at
          // every type (Graham & Worley 2008: 0.22 ± 0.09), so typeAuto's growth with type is left out
          (P.typeAuto > 0 && !(P.spiralLit > 0) ? bulgeSizeByType(P.bulge) : 1),
        // `barEnds` (ADR 0129): the bulge of a barred galaxy is a fifth or more of its bar, so the
        // bar springs from it rather than lying across a point
        P.barEnds > 0 && barred ? 0.2 * barLenOf(P) : 0,
      );
  const litRe = (1.788 * bulgeA) / 1.33;
  const penDot = penWeights(P.pen).dot;
  const nVar = Math.min(MAX_ARMS, V.arms.length);

  const g: GalaxyScalars = {
    seed: P.seed >>> 0,
    n: proposalCount(P),
    arms: Math.min(MAX_ARMS, Math.max(0, Math.floor(P.arms))),
    n_var_arms: nVar,
    n_spurs: Math.min(MAX_SPURS, V.spurs.length),
    n_dust: Math.min(MAX_DUST, V.dust.length),
    n_dot_pool: V.dotPool.length,
    n_knot_pool: KNOT_POOL,
    n_star_tiles: meta.stars.count,
    flags:
      (armsOn ? GalaxyFlag.armsOn : 0) |
      (sersic ? GalaxyFlag.sersic : 0) |
      (bulgeSersic ? GalaxyFlag.bulgeSersic : 0) |
      (bulgeSersic && barred && (P.peanut > 0 || P.barEnds > 0) ? GalaxyFlag.bulgePeanut : 0) |
      (P.bulgeAuto > 0 && P.bulge >= 0.95 ? GalaxyFlag.prolate : 0) |
      (P.starsAuto > 0 ? GalaxyFlag.starsSmooth : 0) |
      (P.thinAuto > 0 ? GalaxyFlag.thinDisc : 0) |
      (P.popAuto > 0 ? GalaxyFlag.popAuto : 0) |
      (P.discAuto > 0 ? GalaxyFlag.discAuto : 0) |
      (P.typeAuto > 0 ? GalaxyFlag.typeAuto : 0) |
      (P.barEnds > 0 ? GalaxyFlag.barEnds : 0) |
      (P.barEnds > 0 && barred ? GalaxyFlag.barArms : 0) |
      // only a grand-design spiral orders its dust, gas and young stars across an arm (Foyle 2011)
      (P.spiralLit > 0 && P.flocc < 0.3 ? GalaxyFlag.youngDown : 0) |
      (P.spiralLit > 0 && !sersic ? GalaxyFlag.inclDim : 0) |
      (outerRingOf(P) > 0 ? GalaxyFlag.outerRing : 0),
    key,
    n_groups: 0,
    c_bulge: f(wb),
    c_halo: f(wb + wh),
    c_bar: f(wb + wh + wbar),
    c_ring: f(wb + wh + wbar + wring),
    tot: f(wb + wh + wbar + wring + wd),
    // the spheroid's 3D half-mass radius is 1.33 of its effective radius; the kernel's is 1.788 a
    bulge_a: f(bulgeA),
    bulge_flat: f(litE ? ellipticalFlat(P) : P.bulgeFlat),
    bar_len: f(barLenOf(P)),
    ring_r: f(ringROf(P)),
    thick: f(
      P.spiralLit > 0
        ? // the default thickness (0.08) is taken to the type's aspect, the slider scales it (ADR 0130)
          (P.thick / 0.08) * (1 / discAspectOf(P.bulge))
        : P.thick * (P.typeAuto > 0 ? thicknessByType(P.bulge) : 1),
    ),
    pitch: f(pitchOf(P)),
    arm_strength: f(armStrengthOf(P)),
    arm_width: f(P.armWidth),
    flocc: f(P.flocc),
    // with `barEnds` the arms start at the hooked tip of the bar (ADR 0129)
    arm_r0: f(barred ? Math.max(0.2, barLenOf(P)) * (P.barEnds > 0 ? BAR_TIP_R : 1) : 0.25),
    arm_inner: f(barred ? barLenOf(P) : 0.3),
    patchy: f(P.patchy),
    irr: f(P.irr),
    sersic_n: f(nB),
    sersic_b: f(bulgeSersic ? psB(nB) : 2 * P.sersicN - 1 / 3),
    re: f(P.re),
    dust: f(effectiveDust(P)),
    star_mix: f(P.starMix || 0),
    knots: f(P.knots),
    sparkle: f(P.sparkle),
    pen_dot: f(penDot),
    lop: f(V.lop),
    lop_a: f(V.lopA),
    warp: f(V.warp),
    warp_a: f(V.warpA),
    rmax: f(RMAX),
    n_extra: 0,
    n_ss_small: 0,
    n_ss_bright: 0,
    spike: f(V.spike),
    n_stream: streams,
    s0_r: so[0]?.R0 ?? 0,
    s0_span: so[0]?.span ?? 0,
    s0_a: so[0]?.a0 ?? 0,
    s0_tilt: so[0]?.tilt ?? 0,
    s1_r: so[1]?.R0 ?? 0,
    s1_span: so[1]?.span ?? 0,
    s1_a: so[1]?.a0 ?? 0,
    s1_tilt: so[1]?.tilt ?? 0,
    s0_w: lit && so[0] ? f(litWidth(so[0])) : 0,
    s0_o: lit && so[0] ? f(litOffset(so[0])) : 0,
    s1_w: lit && so[1] ? f(litWidth(so[1])) : 0,
    s1_o: lit && so[1] ? f(litOffset(so[1])) : 0,
    ...coreFields(litE && ellipticalHasCore(P), nB, bulgeA, litRe),
    iso_a4: litE ? f(ellipticalA4(P)) : 0,
    grad_re: litE ? f(litRe) : 0,
  };
  const groupList = markGroups(P, V, key, opts.ringKnots);
  const packed = packGroups(groupList);
  g.n_groups = groupList.length;
  g.n_extra = packed.total;

  const shape = new Float32Array(SHAPE.size * 4);
  V.arms.slice(0, MAX_ARMS).forEach((a, k) => {
    shape.set([a.pitch, a.amp, a.phase, a.rmax, a.wig, a.wf, a.wp, 0], (SHAPE.arms + 2 * k) * 4);
  });
  V.spurs.slice(0, MAX_SPURS).forEach((s, i) => {
    shape.set([s.k, s.R0, s.len, s.pk], (SHAPE.spurs + i) * 4);
  });
  V.dust.slice(0, MAX_DUST).forEach((d, i) => {
    shape.set([d.R, d.th, d.s, 0], (SHAPE.dust + i) * 4);
  });

  const ss = starPools(meta, false);
  g.n_ss_small = ss.small.length;
  g.n_ss_bright = ss.bright.length;
  const pool = new Uint32Array(KNOT_POOL + V.dotPool.length + ss.small.length + ss.bright.length);
  pool.set(V.knotPool.slice(0, KNOT_POOL), 0);
  pool.set(V.dotPool, KNOT_POOL);
  pool.set(ss.small, KNOT_POOL + V.dotPool.length);
  pool.set(ss.bright, KNOT_POOL + V.dotPool.length + ss.small.length);

  const dotBase = new Float32Array(meta.dots.size.map((s) => dotSprite(s, penDot, 1)));
  return { g, shape, pool, dotBase, groups: packed.buf, groupList, noise: packNoise() };
}

/** High bit of a small drawn-star tile in the pool: an asterisk. */
export const STAR_ASTERISK = 0x80000000;

/**
 * The `sstars` drawings split into small and bright (generate, app23.js:L181–182: bright are the
 * `outline` kind; starSprites, L401: `outline` and `burst`). Entries are tile indices, a small
 * asterisk's with `STAR_ASTERISK`.
 */
export function starPools(
  meta: DrawingsMeta,
  sprites: boolean,
): { small: number[]; bright: number[] } {
  const kinds = meta.vectors?.sstars?.kind ?? [];
  const small: number[] = [];
  const bright: number[] = [];
  kinds.forEach((k, i) => {
    if (k === 'outline' || (sprites && k === 'burst')) bright.push(i);
    else small.push(k === 'asterisk' ? (i | STAR_ASTERISK) >>> 0 : i);
  });
  return { small, bright };
}

/** The Galaxy uniform as bytes. */
export function packGalaxy(g: GalaxyScalars): ArrayBuffer {
  const buf = new ArrayBuffer(GALAXY_LAYOUT.size);
  const u = new Uint32Array(buf);
  const fl = new Float32Array(buf);
  for (const field of GALAXY_LAYOUT.fields) {
    const v = g[field.name as GalaxyField];
    if (field.type === 'u32') u[field.offset / 4] = v;
    else fl[field.offset / 4] = v;
  }
  return buf;
}
