import { broken } from '../../../../../core/result';
import { BAR_TIP_R, barHook, barLenOf, ringROf, type Params } from '../params';
import { NoiseSalt, vnoise, type NoiseField } from '../noise';
import { Draws } from '../rng';
import { Stream } from './streams';
import { lineParam, longestLine, type VectorSheet } from '../vector';
import { incE } from '../camera';
import { armPhaseCpu, frac, type Vec3 } from '../curves';
import type { Variation } from '../variation';

export interface Hatch {
  a: Vec3;
  b: Vec3;
  offN: number;
  offY: number;
  offF: number;
  dAng: number;
  len: number;
  tile: number;
  screen?: boolean;
}

export interface DustLanes {
  hatches: Hatch[];
  pts: Vec3[];
  laneR: number;
  lines: Vec3[][];
  screenPts: boolean;
  screenLines: boolean;
}

export const DustIndex = {
  edge: 0,
  ring: 3000,
  arms: 4000,
  lines: 900,
  tiles: 100000,
  barLane: 7000,
} as const;

export interface DustPicks {
  lane: number[];
  tiles: number[];
  lines: number[];
}

interface StepDraws {
  f32(): number;
  gauss(): number;
}

class Sequence implements StepDraws {
  private i = 0;
  constructor(private readonly xs: readonly number[]) {}
  private next(): number {
    const x = this.xs[this.i++];
    if (x === undefined) broken('dust picks: the lane sequence ran out');
    return x;
  }
  f32(): number {
    return this.next();
  }
  gauss(): number {
    return this.next();
  }
}

export const HATCH_PEN = 0.38;
export const HATCH_FLAT = 0.28;

export function dustLanes(
  P: Params,
  V: Variation,
  penlines: VectorSheet | undefined,
  incl: number,
  field?: NoiseField | null,
  key: number = P.seed,
  picks?: DustPicks,
): DustLanes {
  const hatches: Hatch[] = [];
  const pts: Vec3[] = [];
  const e = incE(incl);
  const seq = picks ? new Sequence(picks.lane) : null;
  const step = (index: number): StepDraws => seq ?? new Draws(key >>> 0, Stream.dust, index);
  const nPen = penlines?.n ?? 0;
  let made = 0;
  const pen = (r: StepDraws): number => {
    if (!nPen) return 0;
    if (picks) {
      const t = picks.tiles[made++];
      if (t === undefined) broken('dust picks: fewer pen lines than hatches');
      return Math.min(nPen - 1, t);
    }
    return Math.min(nPen - 1, Math.floor(r.f32() * nPen));
  };
  if ((P.dustScribble > 0.02 || P.ring > 0.1) && P.bulge < 0.9 && !P.merger && !P.irr) {
    const keep = 0.3 + 0.55 * Math.max(P.dustScribble, P.ring > 0.1 ? 0.5 : 0);
    if (e > 74) {
      for (let row = 0; row < 3; row++) {
        const zo = (row - 1) * 0.022;
        let s = 0;
        for (let x = -2.8; x <= 2.8; x += 0.055, s++) {
          const dens = Math.exp(-Math.abs(x) / 1.5);
          const n = vnoise(
            x * 1.9 + frac(P.seed * 0.1),
            row * 3.1,
            P.seed,
            NoiseSalt.laneEdge,
            field,
          );
          const a: Vec3 = [x, -zo, 0];
          if (row === 1) pts.push(a);
          if (n > keep * (0.4 + 0.8 * dens)) continue;
          const r = step(DustIndex.edge + 1000 * row + s);
          if (r.f32() > 0.85) continue;
          const offY = r.gauss() * 1.2;
          const dAng = r.gauss() * 0.08;
          const len = (10 + 9 * r.f32()) * (0.6 + 0.6 * dens);
          hatches.push({
            a,
            b: [x + 0.1, -zo, 0],
            offN: 0,
            offY,
            offF: 0,
            dAng,
            len,
            tile: pen(r),
            screen: true,
          });
        }
      }
    }
    if (P.barEnds > 0 && P.bar > 0.05 && e <= 74) {
      const bl = barLenOf(P);
      const lx = V.lop * Math.cos(V.lopA) * 0.35;
      const ly = V.lop * Math.sin(V.lopA) * 0.35;
      const side = P.discAuto > 0 ? -1 : 1;
      const armLaneTh = (R: number, k: number) =>
        armPhaseCpu(P, V, R, k) +
        (2 * Math.PI * k) / P.arms -
        side * (0.12 + 0.04 * Math.sin(R * 3 + k));
      const yAt = (u: number, sg: number) =>
        -sg * bl * (0.07 + 0.08 * u * u) + sg * barHook(u) * bl;
      let s = 0;
      for (const sg of [1, -1]) {
        for (let t = 0.1; t <= 1.0; t += 0.015, s++) {
          const nz = vnoise(
            t * 3 + (sg > 0 ? 0 : 9),
            31 + frac(P.seed * 0.01),
            P.seed,
            NoiseSalt.laneArm,
            field,
          );
          if (nz > keep * 1.1 && t < 0.85) continue;
          const a: Vec3 = [sg * t * bl, yAt(t, sg), 0];
          pts.push(a);
          const r = step(DustIndex.barLane + s);
          const dAng = r.gauss() * 0.05;
          const len = 11 + 9 * r.f32();
          if (s % 2) continue;
          const out = -sg * 0.1 * bl;
          hatches.push({
            a: [a[0], a[1] + out, 0],
            b: [sg * (t + 0.03) * bl, yAt(t + 0.03, sg) + out, 0],
            offN: r.gauss() * 1.4,
            offY: 0,
            offF: 0,
            dAng,
            len,
            tile: pen(r),
          });
        }
        if (P.arms >= 1) {
          const k = sg > 0 ? 0 : Math.round(P.arms / 2) % P.arms;
          const Ra = Math.max(0.2, bl) * BAR_TIP_R + 0.02;
          const tha = armLaneTh(Ra, k);
          const end: Vec3 = [Ra * Math.cos(tha) + lx * Ra, Ra * Math.sin(tha) + ly * Ra, 0];
          const start: Vec3 = [sg * bl, yAt(1, sg), 0];
          for (let j = 1, n = 8; j <= n; j++) {
            const q = j / n;
            const a: Vec3 = [
              start[0] + (end[0] - start[0]) * q,
              start[1] + (end[1] - start[1]) * q,
              0,
            ];
            pts.push(a);
            if (j % 2) continue;
            const r = step(DustIndex.barLane + 600 + (sg > 0 ? 0 : 50) + j);
            const dAng = r.gauss() * 0.05;
            const len = 11 + 9 * r.f32();
            const q2 = Math.min(1, q + 0.12);
            hatches.push({
              a,
              b: [start[0] + (end[0] - start[0]) * q2, start[1] + (end[1] - start[1]) * q2, 0],
              offN: r.gauss() * 1.4,
              offY: 0,
              offF: 0,
              dAng,
              len,
              tile: pen(r),
            });
          }
        }
      }
    }
    if (P.ring > 0.1 && e <= 74) {
      let s = 0;
      for (let tr0 = 0; tr0 < 6.2832; tr0 += 0.07, s++) {
        const Rr = ringROf(P) * 0.9;
        const nr = vnoise(
          Math.cos(tr0) * 2.6 + 11,
          Math.sin(tr0) * 2.6 + frac(P.seed * 0.01),
          P.seed,
          NoiseSalt.laneRing,
          field,
        );
        if (nr > keep * 1.05) continue;
        const a: Vec3 = [Rr * Math.cos(tr0), Rr * Math.sin(tr0), 0];
        pts.push(a);
        const r = step(DustIndex.ring + s);
        const dAng = r.gauss() * 0.08;
        const len = 9 + 8 * r.f32();
        hatches.push({
          a,
          b: [Rr * Math.cos(tr0 + 0.05), Rr * Math.sin(tr0 + 0.05), 0],
          offN: 0,
          offY: 0,
          offF: 0,
          dAng,
          len,
          tile: pen(r),
        });
      }
    }
    if (e <= 74 && P.arms >= 1) {
      const lx = V.lop * Math.cos(V.lopA) * 0.35;
      const ly = V.lop * Math.sin(V.lopA) * 0.35;
      const side = P.discAuto > 0 ? -1 : 1;
      for (let k = 0; k < P.arms; k++) {
        const va = V.arms[k % V.arms.length];
        const Rend = (va ? va.rmax : 2.1) * 0.95;
        const off = (2 * Math.PI * k) / P.arms;
        let s = 0;
        const R0 =
          P.barEnds > 0 && P.bar > 0.05 ? Math.max(0.2, barLenOf(P)) * BAR_TIP_R + 0.02 : 0.45;
        const root = R0 > 0.45;
        const dRAt = (R: number) => {
          const d = 0.035 + 0.02 * R;
          if (!root || R >= R0 + 0.3) return d;
          const g = (armPhaseCpu(P, V, R + 0.01, k) - armPhaseCpu(P, V, R, k)) / 0.01;
          return d / Math.sqrt(1 + R * g * (R * g));
        };
        for (let R = R0; R <= Rend; R += dRAt(R), s++) {
          const th = armPhaseCpu(P, V, R, k) + off - side * (0.12 + 0.04 * Math.sin(R * 3 + k));
          const a: Vec3 = [R * Math.cos(th) + lx * R, R * Math.sin(th) + ly * R, 0];
          const R2 = R + Math.min(0.05, dRAt(R) * 1.4);
          const th2 = armPhaseCpu(P, V, R2, k) + off - side * (0.12 + 0.04 * Math.sin(R2 * 3 + k));
          const b: Vec3 = [R2 * Math.cos(th2) + lx * R, R2 * Math.sin(th2) + ly * R, 0];
          const n = vnoise(
            R * 2.1 + k * 5.3,
            7 + frac(P.seed * 0.01),
            P.seed,
            NoiseSalt.laneArm,
            field,
          );
          if (n > keep && !(root && R < R0 + 0.3)) continue;
          pts.push(a);
          const r = step(DustIndex.arms + 1000 * k + s);
          const offN = r.gauss() * 2.2;
          const dAng = r.gauss() * 0.07;
          const len = 9 + 9 * r.f32();
          hatches.push({ a, b, offN, offY: 0, offF: 0, dAng, len, tile: pen(r) });
          if (r.f32() < 0.14 * P.dustScribble) {
            const fa = (r.f32() < 0.5 ? 1 : -1) * (1.0 + 0.4 * r.f32());
            const fl = 8 + 8 * r.f32();
            const tile = pen(r);
            hatches.push({ a, b, offN: 0, offY: 0, offF: fl * 0.45, dAng: fa, len: fl, tile });
          }
        }
      }
    }
  }
  if (!nPen) hatches.length = 0;
  return {
    hatches,
    pts,
    laneR: 3.5 + 3 * P.dustScribble,
    screenPts: e > 74,
    screenLines: e > 72,
    lines: dustLines(P, V, penlines, incl, key, picks?.lines),
  };
}

export function dustLines(
  P: Params,
  V: Variation,
  penlines: VectorSheet | undefined,
  incl: number,
  key: number = P.seed,
  picks?: readonly number[],
): Vec3[][] {
  const out: Vec3[][] = [];
  if (!(P.dustLines > 0.02 && P.bulge < 0.95) || !penlines?.n) return out;
  const edge = incE(incl) > 72;
  const lanes = edge ? 1 : Math.min(3, P.arms);
  for (let li = 0; li < lanes; li++) {
    const pi = Math.min(
      penlines.n - 1,
      picks?.[li] ??
        Math.floor(new Draws(key >>> 0, Stream.dust, DustIndex.lines + li).f32() * penlines.n),
    );
    const rec = penlines.vec[pi];
    const fl = rec ? longestLine(rec) : null;
    if (!fl) continue;
    out.push(
      lineParam(fl).map(([s, d]): Vec3 => {
        if (edge) return [-3 + 6 * s, -d * 0.28, 0];
        const Rr = 0.5 + 2.0 * s;
        const th =
          armPhaseCpu(P, V, Rr, li) +
          (2 * Math.PI * li) / Math.max(1, P.arms) -
          (P.discAuto > 0 ? -0.16 : 0.16) +
          (d * 0.5) / Rr;
        return [Rr * Math.cos(th), Rr * Math.sin(th), 0];
      }),
    );
  }
  return out;
}
