/**
 * Curves: the control polylines of the stroke ribbons, in the galaxy frame (the reference's
 * `curves()`, app23.js:L768–800). Part of the scene description (ADR 0003): a few hundred points
 * built on the CPU in the model tier, rounded to f32 once (src/model/ribbons.ts), then projected,
 * measured and expanded into ribbons or re-spaced pieces on the GPU (compute/ribbons.wgsl) or by
 * its CPU twin (src/fallback/kernels/ribbons.ts).
 *
 * The rules are v21's. The random numbers are the counter-based ones (ADR 0004): v21 draws every
 * stroke choice from one sequential stream (`mulberry32(VAR.strokeSeed)`), so turning a spur off
 * changes the strokes of the ring, the bar and the tail. Here each curve has its own index on the
 * `curves` stream (CurveIndex), so a curve's choices depend on that curve only.
 */
import {
  BAR_TIP_PHASE,
  BAR_TIP_R,
  barHook,
  barLenOf,
  OUTER_RING_Q,
  outerRingOf,
  pitchOf,
  ringROf,
  type Params,
} from './params';
import { NoiseSalt, vnoise, type NoiseField } from './noise';
import { Draws } from './rng';
import { Stream } from './galaxy/streams';
import { strokeIndex, strokePools, type StrokesMeta } from './strokes';
import { incE } from './camera';
import { effectiveDust } from './galaxy/dust';
import { litWidth, streamCount, streamOrbit, streamPoint, streamWidth, type StreamOrbit } from './galaxy/stream-orbits';
import type { Variation } from './variation';

export type Vec3 = [number, number, number];

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const CurveIndex = {
  ring: 1,
  bar: 2,
  edgeOn: 3,
  outline: 4,
  tail: 5,
  laneRing: 300,
  armFibre: 400,
  dustWisp: 700,
  jet: 800,
  stream: 840,
  tailStrand: 920,
  arms: 100,
  spurs: 200,
} as const;

export interface CurvePicks {
  strokes: number[];
  spurs: boolean[];
  /** the outline arcs' start angle and length, radians (ADR 0018); absent: drawn */
  outline?: { st: number; len: number }[];
  /** the tidal tail's start angle, radians (ADR 0018); absent: drawn */
  tail?: number;
}

export interface Curve {
  pts: Vec3[];
  w: number;
  k: number;
  a: number;
  taper: boolean;
  stretch: boolean;
  edgeAlpha: boolean;
  screen?: boolean;
  role:
    | 'arm'
    | 'arm-piece'
    | 'arm-fibre'
    | 'spur'
    | 'ring'
    | 'bar'
    | 'edge-on'
    | 'lane-ring'
    | 'dust-wisp'
    | 'jet'
    | 'stream'
    | 'outline'
    | 'tail'
    | 'shell';
}

export function barWindingCpu(p: number, u: number): number {
  const p0 = 0.5 * p;
  const b = (p * 0.5) / 0.5;
  const uc = Math.min(u, 0.5);
  return (Math.log(Math.sin(p0 + b * uc)) - Math.log(Math.sin(p0))) / b + (u - uc) / Math.tan(p);
}

export function armPhaseCpu(P: Params, V: Variation, R: number, k?: number): number {
  if (k !== undefined && V.own?.arm) return V.own.arm(k, R);
  const barEnds = P.barEnds > 0 && P.bar > 0.05;
  const r0 = P.bar > 0.05 ? Math.max(0.2, barLenOf(P)) * (barEnds ? BAR_TIP_R : 1) : 0.25;
  const a = k === undefined ? undefined : V.arms[k % V.arms.length];
  const pitch = pitchOf(P) * (a ? a.pitch : 1);
  let ph = Math.log(Math.max(R, r0) / r0) / Math.tan(clamp(pitch, 4, 60) * DEG);
  if (P.barEnds > 0 && P.bar > 0.05) {
    ph = barWindingCpu(clamp(pitch, 4, 60) * DEG, Math.log(Math.max(R, r0) / r0)) + BAR_TIP_PHASE;
  }
  if (a) {
    const ramp = barEnds ? smoothstep(r0, r0 + 0.6, R) : 1;
    ph += (a.phase + a.wig * Math.sin(R * a.wf + a.wp)) * ramp;
  }
  return ph;
}

export const frac = (x: number) => x - Math.floor(x);

export function curves(
  P: Params,
  V: Variation,
  strokes: StrokesMeta | undefined,
  incl: number,
  picks?: CurvePicks,
  field?: NoiseField | null,
): Curve[] {
  const C: Curve[] = [];
  const jetOnly = P.lines <= 0 && P.lineWorld > 0 && P.jet > 0.02;
  if ((P.lines <= 0 && !jetOnly) || !strokes) return C;
  const pools = strokePools(strokes.kind);
  const pick = (kind: string, r: Draws) => {
    const u = r.f32();
    const given = picks?.strokes[C.length];
    return given ?? strokeIndex(kind, pools, u);
  };
  const at = (i: number) => new Draws(P.seed, Stream.curves, i);
  if (jetOnly) return jetStrands(P, at, pick, V.own?.jet);
  const w = 1;
  const A = 1;
  const lx = V.lop * Math.cos(V.lopA) * 0.35;
  const ly = V.lop * Math.sin(V.lopA) * 0.35;

  if (P.arms >= 1 && P.bulge < 0.95 && P.armStyle === 'ribbons' && !P.ringOnlyLines) {
    const r0 = P.bar > 0.05 ? barLenOf(P) * (P.barEnds > 0 ? BAR_TIP_R : 1) : 0.25;
    const fibres: Curve[] = [];
    for (let k = 0; k < P.arms; k++) {
      const r = at(CurveIndex.arms + k);
      const pts: Vec3[] = [];
      const off = (2 * Math.PI * k) / P.arms;
      const va = V.arms[k % V.arms.length];
      const rmax =
        P.discAuto > 0
          ? va
            ? va.rmax
            : 3
          : Math.min(va ? va.rmax : 2.1, 2.1 + 0.5 * (1 - P.bulge));
      for (let j = 0; j <= 160; j++) {
        const R = r0 + ((rmax - r0) * j) / 160;
        const th = armPhaseCpu(P, V, R, k) + off;
        pts.push([R * Math.cos(th) + lx * R, R * Math.sin(th) + ly * R, 0]);
      }
      if (P.strokesAuto > 0) fibres.push(...armFibres(P, pts, k, at, pick));
      if (P.flocc > 0.3) {
        let seg: Vec3[] = [];
        const push = () => {
          if (seg.length > 6)
            C.push({
              pts: seg,
              w: w * 0.8,
              k: pick(P.stroke, r),
              a: A,
              taper: false,
              stretch: false,
              edgeAlpha: false,
              role: 'arm-piece',
            });
        };
        for (let j2 = 0; j2 < pts.length; j2++) {
          const n = vnoise(j2 * 0.08 + k * 7, 0, P.seed, NoiseSalt.floccArm, field);
          const p = pts[j2];
          if (n > 0.25 + 0.35 * P.flocc && p) seg.push(p);
          else {
            push();
            seg = [];
          }
        }
        push();
      } else
        C.push({
          pts,
          w,
          k: pick(P.stroke, r),
          a: A,
          taper: true,
          stretch: false,
          edgeAlpha: false,
          role: 'arm',
        });
    }
    C.push(...fibres);
    V.spurs.forEach((sp, i) => {
      const r = at(CurveIndex.spurs + i);
      const keep = r.f32() <= 0.6;
      if (!(picks?.spurs[i] ?? keep)) return;
      const pts: Vec3[] = [];
      const base = armPhaseCpu(P, V, sp.R0, sp.k) + (2 * Math.PI * sp.k) / P.arms;
      const ps = clamp(pitchOf(P) * sp.pk, 10, 70) * DEG;
      const t = Math.tan(ps);
      const rB = P.bar > 0.05 ? Math.max(0.2, barLenOf(P)) : 0.25;
      const uOf = (R: number) => Math.log(Math.max(R, rB) / rB);
      const barred = P.barEnds > 0 && P.bar > 0.05;
      for (let j3 = 0; j3 <= 30; j3++) {
        const R3 = sp.R0 + (sp.len * j3) / 30;
        const t3 =
          base +
          (barred
            ? barWindingCpu(ps, uOf(R3)) - barWindingCpu(ps, uOf(sp.R0))
            : Math.log(R3 / sp.R0) / t);
        pts.push([R3 * Math.cos(t3), R3 * Math.sin(t3), 0]);
      }
      C.push({
        pts,
        w: w * 0.7,
        k: pick(P.stroke === 'mixed' ? 'spurred' : P.stroke, r),
        a: A,
        taper: true,
        stretch: false,
        edgeAlpha: false,
        role: 'spur',
      });
    });
  }
  if (P.ring > 0.1 && P.ringStyle === 'ribbon') {
    const pts: Vec3[] = [];
    for (let a = 0; a <= 180; a++) {
      const t = (a / 180) * 2 * Math.PI;
      pts.push([ringROf(P) * Math.cos(t), ringROf(P) * Math.sin(t), 0]);
    }
    C.push({
      pts,
      w: w * 0.45,
      k: pick(P.stroke, at(CurveIndex.ring)),
      a: A * P.ring,
      taper: false,
      stretch: false,
      edgeAlpha: false,
      role: 'ring',
    });
    const Ro = outerRingOf(P);
    if (Ro > 0) {
      const across = (P.seed & 1) === 0;
      const po: Vec3[] = [];
      for (let a = 0; a <= 180; a++) {
        const t = (a / 180) * 2 * Math.PI;
        po.push([
          Ro * Math.cos(t) * (across ? OUTER_RING_Q : 1),
          Ro * Math.sin(t) * (across ? 1 : OUTER_RING_Q),
          0,
        ]);
      }
      C.push({
        pts: po,
        w: w * 0.35,
        k: pick(P.stroke, at(CurveIndex.ring)),
        a: A * P.ring * 0.6,
        taper: false,
        stretch: false,
        edgeAlpha: false,
        role: 'ring',
      });
    }
  }
  if (P.bar > 0.1 && P.barStyle === 'ribbon')
    C.push({
      pts:
        P.barEnds > 0
          ?
            [-1, -0.92, -0.84, -0.77, 0, 0.77, 0.84, 0.92, 1].map((x): Vec3 => {
              const bl = barLenOf(P);
              return [x * bl, Math.sign(x) * barHook(Math.abs(x)) * bl, 0];
            })
          : [
              [-barLenOf(P), 0, 0],
              [0, 0, 0],
              [barLenOf(P), 0, 0],
            ],
      w: w * (1.2 + 1.6 * P.bar),
      k: pick('plain', at(CurveIndex.bar)),
      a: Math.min(1, P.lines * 1.2) * P.bar,
      taper: false,
      stretch: true,
      edgeAlpha: false,
      role: 'bar',
    });
  if (P.lineWorld > 0 && P.kind !== 'merger' && P.bulge < 0.95) C.push(...laneRings(P, at, pick));
  if (P.strokesAuto > 0 && P.kind !== 'merger' && P.arms >= 1 && P.bulge < 0.95)
    C.push(...dustWisps(P, V, at, pick));
  if (incE(incl) > 80 && P.kind !== 'merger' && P.bulge < 0.95)
    C.push({
      pts: [
        [-3.2, 0, 0],
        [0, 0, 0],
        [3.2, 0, 0],
      ],
      w: w * 0.8,
      k: pick(effectiveDust(P) > 0.3 ? 'faint' : P.stroke, at(CurveIndex.edgeOn)),
      a: 1,
      taper: false,
      stretch: true,
      edgeAlpha: true,
      screen: true,
      role: 'edge-on',
    });
  if (P.outline > 0.05) {
    const r = at(CurveIndex.outline);
    const R = 2.6;
    const a0 = r.f32() * 6.28;
    for (let s = 0; s < 2; s++) {
      const drawnSt = a0 + s * (1.9 + r.f32() * 0.5);
      const drawnLen = 0.7 + r.f32() * 0.8;
      const given = picks?.outline?.[s];
      const st = given ? given.st : drawnSt;
      const len = given ? given.len : drawnLen;
      const pts: Vec3[] = [];
      for (let j = 0; j <= 40; j++) {
        const t = st + (len * j) / 40;
        pts.push([R * Math.cos(t), R * Math.sin(t), 0]);
      }
      C.push({
        pts,
        w: w * 0.55,
        k: pick('faint', r),
        a: 1,
        taper: false,
        stretch: false,
        edgeAlpha: false,
        role: 'outline',
      });
    }
  }
  if (P.lineWorld > 0 && P.jet > 0.02) C.push(...jetStrands(P, at, pick, V.own?.jet));
  if (P.lineWorld > 0 && P.streams > 0.02) C.push(...streamStrands(P, at, pick, V.own?.streams));
  if (P.tail > 0.05 && P.lineWorld > 0) {
    C.push(...tailStrands(P, at, pick, V.own?.tail));
  } else if (P.tail > 0.05) {
    const r = at(CurveIndex.tail);
    const pts: Vec3[] = [];
    const drawnA1 = r.f32() * 6.28;
    const a1 = picks?.tail ?? drawnA1;
    for (let j3 = 0; j3 <= 90; j3++) {
      const fj = j3 / 90;
      const R3 = 2.6 + 2.8 * fj;
      const t3 = a1 + 1.5 * fj;
      pts.push([R3 * Math.cos(t3), R3 * Math.sin(t3) + 0.6 * fj * fj, 0]);
    }
    C.push({
      pts,
      w: w * 0.9,
      k: pick(r.f32() < 0.5 ? 'faint' : 'broken', r),
      a: 1,
      taper: true,
      stretch: false,
      edgeAlpha: false,
      role: 'tail',
    });
  }
  return C;
}

export function edgeOnAlpha(lines: number, incl: number): number {
  return lines * clamp((incE(incl) - 72) / 18, 0, 1);
}

function laneRings(
  P: Params,
  at: (i: number) => Draws,
  pick: (kind: string, r: Draws) => number,
): Curve[] {
  const dust = effectiveDust(P);
  if (!(dust > 0.15)) return [];
  const out: Curve[] = [];
  const rings = dust > 0.5 ? 3 : 2;
  for (let i = 0; i < rings; i++) {
    const r0 = at(CurveIndex.laneRing + 10 * i);
    const R = 0.45 + 0.42 * i + 0.12 * r0.f32();
    const arcs = 2 + (r0.f32() < 0.5 ? 1 : 0);
    const a0 = r0.f32() * TAU;
    for (let a = 0; a < arcs; a++) {
      const r = at(CurveIndex.laneRing + 10 * i + 1 + a);
      const span = 1.1 + 1.2 * r.f32();
      const t0 = a0 + (a * TAU) / arcs + 0.3 * r.f32();
      const ph = r.f32() * TAU;
      const pts: Vec3[] = [];
      for (let j = 0; j <= 36; j++) {
        const t = t0 + (span * j) / 36;
        const Rr = R * (1 + 0.04 * Math.sin(3 * t + ph));
        pts.push([Rr * Math.cos(t), Rr * Math.sin(t), 0.012 * Math.sin(2 * t + ph)]);
      }
      out.push({
        pts,
        w: 0.55,
        k: pick(dust > 0.3 ? 'faint' : P.stroke, r),
        a: 1,
        taper: true,
        stretch: false,
        edgeAlpha: false,
        role: 'lane-ring',
      });
    }
  }
  return out;
}

function armFibres(
  P: Params,
  pts: Vec3[],
  k: number,
  at: (i: number) => Draws,
  pick: (kind: string, r: Draws) => number,
): Curve[] {
  const out: Curve[] = [];
  const n = pts.length - 1;
  const rr = at(CurveIndex.armFibre + 16 * k);
  const body = 0.6 + 0.9 * rr.f32();
  const count = 2 + Math.round(2 * clamp(P.lines, 0, 1)) + Math.floor(2 * rr.f32());
  const slice = (a: number, b: number, off: number, z: number, dz = 0): Vec3[] => {
    const q: Vec3[] = [];
    for (let j = Math.floor(a * n); j <= Math.ceil(b * n); j++) {
      const p = pts[clamp(j, 0, n)];
      const p0 = pts[clamp(j - 1, 0, n)];
      const p1 = pts[clamp(j + 1, 0, n)];
      if (!p || !p0 || !p1) continue;
      const tx = p1[0] - p0[0];
      const ty = p1[1] - p0[1];
      const l = Math.hypot(tx, ty) || 1;
      const R = Math.hypot(p[0], p[1]);
      q.push([p[0] - (ty / l) * off * R, p[1] + (tx / l) * off * R, z + dz * (j / n - a)]);
    }
    return q;
  };
  out.push({
    pts: slice(0, 0.34, 0, 0),
    w: 2.1 * body,
    k: pick(P.stroke, rr),
    a: 0.85,
    taper: true,
    stretch: false,
    edgeAlpha: false,
    role: 'arm-fibre',
  });
  for (let i = 1; i <= count; i++) {
    const r = at(CurveIndex.armFibre + 16 * k + i);
    const len = 0.22 + 0.4 * r.f32();
    const a = (1 - len) * r.f32() * 0.85;
    const mid = a + len / 2;
    const off = (r.f32() * 2 - 1) * (0.02 + 0.05 * (1 - mid));
    const z = (r.f32() * 2 - 1) * 0.05 * (1 - mid);
    const dz = (r.f32() * 2 - 1) * 0.12 * (1 - 0.6 * mid);
    out.push({
      pts: slice(a, a + len, off, z, dz),
      w: body * (0.45 + 1.5 * (1 - mid) ** 1.5),
      k: pick(P.stroke, r),
      a: 0.8,
      taper: true,
      stretch: false,
      edgeAlpha: false,
      role: 'arm-fibre',
    });
  }
  return out.filter((c) => c.pts.length > 3);
}

function dustWisps(
  P: Params,
  V: Variation,
  at: (i: number) => Draws,
  pick: (kind: string, r: Draws) => number,
): Curve[] {
  const dust = clamp(effectiveDust(P), 0, 1);
  const n = Math.round(P.arms * (3 + 5 * dust));
  const out: Curve[] = [];
  for (let i = 0; i < n; i++) {
    const r = at(CurveIndex.dustWisp + i);
    const k = i % P.arms;
    const R0 = 0.5 + 1.5 * r.f32();
    const span = 0.35 + 0.5 * r.f32();
    const off = (2 * Math.PI * k) / P.arms;
    const lead = -(0.1 + 0.16 * r.f32());
    const z0 = (r.f32() * 2 - 1) * 0.25 * Math.exp(-R0 / 2.2);
    const dz = (r.f32() * 2 - 1) * 0.12;
    const swirl = 0.05 + 0.07 * r.f32();
    const ph = r.f32() * TAU;
    const pts: Vec3[] = [];
    for (let j = 0; j <= 26; j++) {
      const s = j / 26;
      const R = (R0 + 0.55 * s) * (1 + swirl * Math.sin(TAU * 1.5 * s + ph));
      const th = armPhaseCpu(P, V, R, k) + off + lead + span * (s - 0.5) * 0.5;
      pts.push([R * Math.cos(th), R * Math.sin(th), z0 + dz * s + 0.04 * Math.sin(TAU * s + ph)]);
    }
    out.push({
      pts,
      w: 0.8 + 0.7 * r.f32(),
      k: pick(r.f32() < 0.5 ? P.stroke : 'broken', r),
      a: 0.9,
      taper: true,
      stretch: false,
      edgeAlpha: false,
      role: 'dust-wisp',
    });
  }
  return out;
}

type Pick = (kind: string, r: Draws) => number;

function jetStrands(P: Params, at: (i: number) => Draws, pick: Pick, own?: { ang: number; tilt: number; long: number }): Curve[] {
  const head = at(CurveIndex.jet + 15);
  const ang = own?.ang ?? head.f32() * TAU;
  const u = head.f32();
  const tilt = own?.tilt ?? 0.14;
  const d: Vec3 = [Math.sin(tilt) * Math.cos(ang), Math.sin(tilt) * Math.sin(ang), Math.cos(tilt)];
  const e1: Vec3 = [Math.cos(ang + Math.PI / 2), Math.sin(ang + Math.PI / 2), 0];
  const e2: Vec3 = [
    d[1] * e1[2] - d[2] * e1[1],
    d[2] * e1[0] - d[0] * e1[2],
    d[0] * e1[1] - d[1] * e1[0],
  ];
  const big = 0.25 + 1.5 * P.jet;
  const host = P.dynAuto > 0 ? (P.bulge >= 0.95 ? 0.7 : 0.3) : 1;
  const Lg = own?.long ?? (3 + u) * big * host;
  const out: Curve[] = [];
  for (let l = 0; l < 2; l++) {
    const sgn = l === 0 ? 1 : -1;
    const len = Lg * (l === 0 || P.dynAuto > 0 ? 1 : 0.85);
    const n = Math.max(5, Math.round((l === 0 ? 22 : 19) * (0.4 + 0.6 * P.jet)));
    for (let i = 0; i <= n; i++) {
      const r = at(CurveIndex.jet + 16 * l + i);
      const spine = i === 0;
      const short = !spine && i % 3 === 0;
      const reach = spine ? 1 : short ? 0.18 + 0.3 * r.f32() : 0.55 + 0.45 * r.f32();
      const phase = r.f32() * TAU;
      const rad = spine ? 0 : 0.35 + 0.65 * r.f32();
      const twist = 1.2 + 1.4 * r.f32();
      const pts: Vec3[] = [];
      for (let j = 0; j <= 28; j++) {
        const t = (j / 28) * reach;
        const rho = 0.03 + 0.1 * t + 0.16 * Math.pow(t, 6);
        const a = phase + twist * TAU * t * 0.35;
        const k = rad * rho * len * (1 + 0.12 * Math.sin(TAU * 2.3 * t + phase));
        const x = sgn * d[0] * t * len + (e1[0] * Math.cos(a) + e2[0] * Math.sin(a)) * k;
        const y = sgn * d[1] * t * len + (e1[1] * Math.cos(a) + e2[1] * Math.sin(a)) * k;
        const z = sgn * d[2] * t * len + (e1[2] * Math.cos(a) + e2[2] * Math.sin(a)) * k;
        pts.push([x, y, z]);
      }
      out.push({
        pts,
        w: (spine ? 2.4 : short ? 1.4 + 0.8 * r.f32() : 1 + 0.8 * r.f32()) * (0.6 + 0.6 * P.jet),
        k: pick(spine ? P.stroke : r.f32() < 0.5 ? 'faint' : P.stroke, r),
        a: (spine ? 1 : 0.8) * (P.dynAuto > 0 && l === 1 ? 0.45 : 1),
        taper: true,
        stretch: false,
        edgeAlpha: false,
        role: 'jet',
      });
    }
  }
  return out;
}

function streamStrands(P: Params, at: (i: number) => Draws, pick: Pick, own?: StreamOrbit[]): Curve[] {
  const count = own?.length ?? streamCount(P);
  const out: Curve[] = [];
  for (let q = 0; q < count; q++) {
    const orbit = own?.[q] ?? streamOrbit(P.seed, q);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const r = at(CurveIndex.stream + 32 * q + i);
      const lat = (r.f32() * 2 - 1) * (i === 0 ? 0 : 1);
      const lift = (r.f32() * 2 - 1) * 0.6;
      const reach = i === 0 ? 1 : 0.6 + 0.4 * r.f32();
      const t0 = i === 0 ? 0 : 0.12 * r.f32();
      const ph = r.f32() * TAU;
      const pts: Vec3[] = [];
      const auto = P.dynAuto > 0;
      const lit = P.mergerLit > 0;
      const lead = (auto || lit) && i % 2 === 1 ? -1 : 1;
      for (let j = 0; j <= 40; j++) {
        const t = lead * (t0 + ((reach - t0) * j) / 40);
        const width = lit ? litWidth(orbit) : streamWidth(t, auto);
        pts.push(
          streamPoint(
            orbit,
            t,
            lat + (0.05 * Math.sin(TAU * 2 * t + ph)) / width,
            lift + (0.04 * Math.sin(TAU * t + ph)) / width,
            auto,
            lit,
          ),
        );
      }
      out.push({
        pts,
        w: i === 0 ? 1.5 : 0.6 + 0.6 * r.f32(),
        k: pick(r.f32() < 0.4 ? P.stroke : 'faint', r),
        a: i === 0 ? 1 : 0.75,
        taper: true,
        stretch: false,
        edgeAlpha: false,
        role: 'stream',
      });
    }
  }
  return out;
}

function tailStrands(P: Params, at: (i: number) => Draws, pick: Pick, own?: NonNullable<Variation['own']>['tail']): Curve[] {
  const a1 = own?.a1 ?? at(CurveIndex.tail).f32() * 6.28;
  const out: Curve[] = [];
  const T = clamp(P.tail, 0, 1);
  const reachR = own?.reach ?? 2.8 + 6 * T;
  const sweep = own?.sweep ?? 1.5 + 1.8 * T;
  const count = 3 + Math.round(10 * T);
  for (let i = 0; i < count; i++) {
    const r = at(CurveIndex.tailStrand + i);
    const main = i === 0;
    const lat = main ? 0 : r.f32() * 2 - 1;
    const lift = main ? 0 : r.f32() * 2 - 1;
    const reach = main ? 1 : 0.55 + 0.45 * r.f32();
    const t0 = main ? 0 : 0.1 * r.f32();
    const ph = r.f32() * TAU;
    const pts: Vec3[] = [];
    for (let j = 0; j <= 60; j++) {
      const fj = t0 + ((reach - t0) * j) / 60;
      const width = (0.04 + 0.5 * fj * fj) * (0.5 + T) * (1 + 0.5 * T);
      const R3 = (own?.from ?? 2.6) + reachR * fj + lat * width * 0.6 + 0.05 * Math.sin(TAU * 1.7 * fj + ph);
      const t3 = a1 + sweep * fj;
      pts.push([
        R3 * Math.cos(t3),
        R3 * Math.sin(t3) + (own?.up ?? 0.6) * fj * fj,
        (own?.lift ?? 0.15 + 0.6 * T) * fj * fj + lift * width * 0.5,
      ]);
    }
    out.push({
      pts,
      w: (main ? 1.3 : 0.6 + 0.6 * r.f32()) * (0.6 + 0.8 * T),
      k: pick(r.f32() < 0.5 ? 'faint' : 'broken', r),
      a: main ? 1 : 0.75,
      taper: true,
      stretch: false,
      edgeAlpha: false,
      role: 'tail',
    });
  }
  return out;
}
