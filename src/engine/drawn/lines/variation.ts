import { Draws } from './rng';
import { Stream } from './galaxy/streams';
import type { Params } from './params';
import type { StreamOrbit } from './galaxy/stream-orbits';
import type { StrokesMeta } from './strokes';
import type { VectorLibrary, VectorSheet } from './vector';

const f = Math.fround;

export const VariationIndex = {
  spurs: 1,
  clumps: 2,
  dust: 3,
  hand: 4,
  knotPool: 5,
  misc: 6,
  arms: 100,
} as const;

export interface DrawingsMeta {
  dots: { src: readonly string[]; size: readonly number[] };
  knots: { count: number; src?: readonly string[] };
  stars: { count: number; src?: readonly string[] };
  fgstars?: { count: number; src?: readonly string[] };
  cores: { kind: readonly string[]; style: readonly string[]; src?: readonly string[] };
  strokes?: StrokesMeta;
  penlines?: VectorSheet;
  vectors?: Partial<VectorLibrary>;
}

export interface ArmVariation {
  pitch: number;
  amp: number;
  phase: number;
  rmax: number;
  wig: number;
  wf: number;
  wp: number;
}

export interface Spur {
  k: number;
  R0: number;
  len: number;
  pk: number;
}

export interface Clump {
  R: number;
  t: number;
  s: number;
  n: number;
}

export interface DustPatch {
  R: number;
  th: number;
  s: number;
}

export interface Variation {
  own?: { arm?: (k: number, R: number) => number; turn?: (k: number) => number; jet?: { ang: number; tilt: number; long: number }; streams?: StreamOrbit[]; tail?: { a1: number; from: number; reach: number; sweep: number; up: number; lift: number } };
  arms: ArmVariation[];
  spurs: Spur[];
  clumps: Clump[];
  dust: DustPatch[];
  lop: number;
  lopA: number;
  warp: number;
  warpA: number;
  dotPool: number[];
  hand: string[];
  knotPool: number[];
  spike: number;
  strokeSeed: number;
}

export function readableSources(dots: DrawingsMeta['dots']): string[] {
  const bySrc = new Map<string, number[]>();
  dots.src.forEach((s, i) => {
    let a = bySrc.get(s);
    if (!a) bySrc.set(s, (a = []));
    a.push(dots.size[i] ?? 0);
  });
  const ok = [...bySrc].filter(([, a]) => {
    const sorted = a.slice().sort((p, q) => p - q);
    return (sorted[Math.floor(sorted.length / 2)] ?? 0) >= 7 && sorted.length >= 8;
  });
  return (ok.length ? ok : [...bySrc]).map(([s]) => s);
}

const ARM_PITCH_SPREAD = 0.04;

export function makeVariation(P: Params, meta: DrawingsMeta): Variation {
  const v = P.vary;
  const at = (index: number) => new Draws(P.seed, Stream.variation, index);
  const nArms = Math.max(1, P.arms);

  const arms: ArmVariation[] = [];
  const shared = P.armsAuto > 0;
  for (let k = 0; k < nArms; k++) {
    const r = at(VariationIndex.arms + k);
    const g = r.gauss();
    const own = f(1 + 0.28 * v * g);
    arms.push({
      pitch:
        shared && k > 0
          ? f((arms[0] as ArmVariation).pitch * f(1 + ARM_PITCH_SPREAD * v * g))
          : own,
      amp: f(1 - 0.55 * v * r.f32()),
      phase: f((shared ? 0.18 : 0.35) * v * r.gauss()),
      rmax: f((P.discAuto > 0 ? 3 : 2.1) + (P.discAuto > 0 ? 0.8 : 0.6) * r.f32()),
      wig: f(0.3 * v * r.f32()),
      wf: f(1.5 + 3 * r.f32()),
      wp: f(r.f32() * 6.28),
    });
  }

  const rs = at(VariationIndex.spurs);
  const spurs: Spur[] = [];
  const ns = Math.round(v * (2 + rs.f32() * 4) * Math.min(1, P.arms));
  for (let i = 0; i < ns; i++)
    spurs.push({
      k: Math.floor(rs.f32() * Math.max(1, P.arms)),
      R0: f(0.8 + 1.6 * rs.f32()),
      len: f(0.5 + 0.9 * rs.f32()),
      pk: f(1.7 + 0.8 * rs.f32()),
    });

  const rc = at(VariationIndex.clumps);
  const clumps: Clump[] = [];
  const nc = Math.round(v * (4 + rc.f32() * 10) * (1 + 2 * P.patchy));
  for (let j = 0; j < nc; j++)
    clumps.push({
      R: f(0.7 + 2.2 * rc.f32()),
      t: f(rc.f32()),
      s: f(0.05 + 0.08 * rc.f32()),
      n: 20 + Math.floor(60 * rc.f32()),
    });

  const rd = at(VariationIndex.dust);
  const dust: DustPatch[] = [];
  const nd = Math.round(v * rd.f32() * 5);
  for (let d = 0; d < nd; d++)
    dust.push({ R: f(0.8 + 2 * rd.f32()), th: f(rd.f32() * 6.28), s: f(0.18 + 0.3 * rd.f32()) });

  const rh = at(VariationIndex.hand);
  const srcs = readableSources(meta.dots);
  const pickN = 1 + Math.floor(rh.f32() * 3);
  const chosen = new Set<string>();
  for (let c = 0; c < pickN; c++) {
    const s = srcs[Math.floor(rh.f32() * srcs.length)];
    if (s !== undefined) chosen.add(s);
  }
  let dotPool: number[] = [];
  meta.dots.src.forEach((s, i) => {
    if (chosen.has(s) || v < 0.15) dotPool.push(i);
  });
  if (dotPool.length < 12) dotPool = meta.dots.src.map((_, i) => i);

  const rk = at(VariationIndex.knotPool);
  const knotPool: number[] = [];
  for (let q = 0; q < 24; q++) knotPool.push(Math.floor(rk.f32() * meta.knots.count));

  const rm = at(VariationIndex.misc);
  const spike = f((rm.f32() - 0.5) * 0.5);
  const lop = f(v * (0.22 + 0.7 * P.patchy) * (0.5 + 0.5 * rm.f32()));
  const lopA = f(rm.f32() * 6.28);
  const warp = f(v * 0.35 * rm.f32());
  const warpA = f(rm.f32() * 6.28);
  const strokeSeed = Math.floor(rm.f32() * 1e6);

  return {
    arms,
    spurs,
    clumps,
    dust,
    lop,
    lopA,
    warp,
    warpA,
    dotPool,
    hand: [...chosen],
    knotPool,
    spike,
    strokeSeed,
  };
}

export function dotSprite(size: number, penDot: number, k = 1): number {
  const ds = Math.max(4, size);
  const want = Math.min(3.4, Math.max(1.9, 1.9 + 0.045 * ds)) * penDot * k;
  return (want * 40) / ds;
}

export function penWeights(pen: number): { line: number; dot: number } {
  return { line: pen, dot: 0.75 + 0.1 * pen };
}
