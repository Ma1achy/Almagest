// source: cloud/compact-look-4 compact-look/web.py (crab 3-scale Voronoi filament web and inward Rayleigh-Taylor fingers)
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { noise, SIX, walls } from './shell-points';
import { dice } from './threads/lines';

export const WEB_ALONG = 16;

export interface PulsarWebThreadAsk {
  readonly seed: number;
  readonly stretch: number;
  readonly density?: number;
}

export interface PulsarWebThreadsMade {
  readonly threads: Float32Array<ArrayBuffer>;
}

const dot = (a: Vector3, b: Vector3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vector3): Vector3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vector3, b: Vector3): Vector3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const go = (a: Vector3, k: number, b: Vector3): Vector3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const clamp = (x: number, lo: number, hi: number): number => Math.min(Math.max(x, lo), hi);
const three = (p: Vector3, f: number, seed: number, oct = 3): Vector3 => [
  noise(p, f, seed, oct),
  noise([p[0] + 13.7, p[1] + 13.7, p[2] + 13.7], f, seed + 40, oct),
  noise([p[0] + 41.3, p[1] + 41.3, p[2] + 41.3], f, seed + 80, oct),
];

class CurveRoom {
  data: Float32Array<ArrayBuffer>;
  n = 0;
  constructor(start: number) {
    this.data = new Float32Array(start);
  }
  add(p: Vector3, w: number, red: number, green: number): void {
    if (this.n + SIX > this.data.length) {
      const next = new Float32Array(2 * this.data.length);
      next.set(this.data);
      this.data = next;
    }
    this.data.set([p[0], p[1], p[2], w, red, green, 0, 0], this.n);
    this.n += SIX;
  }
}

interface NetSpec {
  readonly cells: number;
  readonly wide: number;
  readonly strands: number;
  readonly width: number;
  readonly keep: number;
  readonly bright: number;
  readonly deep: number;
  readonly fingers: number;
  readonly fingerStrands: number;
  readonly fingerLen: number;
  readonly fingerSpread: number;
  readonly fingerBright: number;
}

const NETS: readonly NetSpec[] = [
  { cells: 62, wide: 0.020, strands: 5, width: 0.0028, keep: 1.00, bright: 1.00, deep: 0.075, fingers: 180, fingerStrands: 4, fingerLen: 0.125, fingerSpread: 0.034, fingerBright: 1.00 },
  { cells: 320, wide: 0.010, strands: 3, width: 0.0020, keep: 0.55, bright: 0.30, deep: 0.035, fingers: 240, fingerStrands: 2, fingerLen: 0.055, fingerSpread: 0.016, fingerBright: 0.32 },
  { cells: 1300, wide: 0.005, strands: 2, width: 0.0014, keep: 0.35, bright: 0.08, deep: 0.015, fingers: 0, fingerStrands: 0, fingerLen: 0, fingerSpread: 0, fingerBright: 0 },
];

export const makePulsarWebThreads = (ask: PulsarWebThreadAsk): PulsarWebThreadsMade => atOnce(pulsarWebSteps(ask));
export function* pulsarWebSteps(ask: PulsarWebThreadAsk): Generator<void, PulsarWebThreadsMade> {
  const density = Math.min(1, Math.max(0.2, ask.density ?? 1));
  const seed = (ask.seed >>> 0) % 4096;
  const stretch = Math.max(0.5, ask.stretch);
  const d = dice((ask.seed ^ 0x63726162) >>> 0);
  const room = new CurveRoom(1 << 20);
  let totalFlux = 0;

  const outline = (e: Vector3): number => 1.0 + 0.050 * noise(e, 2.2, 811 + seed, 3);
  const place = (dir: Vector3, q: number): Vector3 => {
    const w0 = three(dir, 2.6, 801 + seed, 3);
    const w1 = three(dir, 8.5, 821 + seed, 2);
    const e = unit([
      dir[0] + 0.070 * w0[0] + 0.018 * w1[0],
      dir[1] + 0.070 * w0[1] + 0.018 * w1[1],
      dir[2] + 0.070 * w0[2] + 0.018 * w1[2],
    ]);
    const r = q * outline(e);
    return [e[0] * r, e[1] * r, e[2] * r * stretch];
  };

  const emitCurve = (
    pts: readonly { x: Vector3; w: number; red: number; green: number }[],
    length: number,
  ): void => {
    let meanFlux = 0;
    for (const p of pts) {
      const w = p.w * Math.SQRT2;
      const area = Math.PI * w * w;
      room.add(p.x, w, p.red / area, p.green / area);
      meanFlux += p.red + p.green;
    }
    totalFlux += (meanFlux / pts.length) * length;
  };

  for (const [netIdx, spec] of NETS.entries()) {
    const edges = yield* walls(Math.max(16, Math.round(spec.cells * density)), d);
    const vertDepths = new Map<string, number>();
    const uniqueVerts: { dir: Vector3; depth: number }[] = [];
    const depthOf = (v: Vector3): number => {
      const key = `${Math.round(v[0] * 1e4)},${Math.round(v[1] * 1e4)},${Math.round(v[2] * 1e4)}`;
      const prev = vertDepths.get(key);
      if (prev !== undefined) return prev;
      const dep = 0.975 - spec.deep * (0.6 + d.u()) + 0.010 * netIdx;
      vertDepths.set(key, dep);
      uniqueVerts.push({ dir: v, depth: dep });
      return dep;
    };

    const wallSamples: { dir: Vector3; depth: number }[] = [];
    for (const edge of edges) {
      const A = edge.a;
      const B = edge.b;
      const mid = unit(go(A, 1, B));
      if (spec.keep < 1) {
        const m = noise(mid, 1.9, 831 + netIdx + seed, 3);
        if (d.u() >= spec.keep * Math.max(0.1, 1 + 0.55 * m)) continue;
      }
      const angle = Math.acos(clamp(dot(A, B), -1, 1));
      if (angle < 1e-3) continue;
      const side = unit(cross(A, B));
      const dA = depthOf(A);
      const dB = depthOf(B);
      const ownWide = spec.wide * Math.exp(0.4 * d.n());
      const eb = spec.bright * Math.exp(0.65 * d.n());
      const bow = 0.10 * angle * d.n();
      const key = 7.13 * d.u() * 40;

      for (let k = 0; k < spec.strands; k++) {
        yield;
        const corePts: { x: Vector3; w: number; red: number; green: number }[] = [];
        const sheathPts: { x: Vector3; w: number; red: number; green: number }[] = [];
        const wantSheath = netIdx < 2 && k < 2;
        let length = 0;
        const sinAngle = Math.sin(angle);
        for (let j = 0; j < WEB_ALONG; j++) {
          const s = (j + 0.5) / WEB_ALONG;
          const sa = Math.sin((1 - s) * angle) / sinAngle;
          const sb = Math.sin(s * angle) / sinAngle;
          const q0: Vector3 = [sa * A[0] + sb * B[0], sa * A[1] + sb * B[1], sa * A[2] + sb * B[2]];
          const hump = Math.sin(Math.PI * s);
          const wEnv = ownWide * Math.sqrt(hump);
          const nKey: Vector3 = [q0[0] + key + 5.31 * k, q0[1] + 0.52 * key + 5.31 * k, q0[2] + 0.27 * key + 5.31 * k];
          const o1 = noise(nKey, 4.5, 840 + 20 * netIdx + k, 3, 0.6) * wEnv;
          const o2 = noise([nKey[0] + 9.1, nKey[1] + 9.1, nKey[2] + 9.1], 4.5, 900 + 20 * netIdx + k, 3, 0.6) * wEnv;
          const dir = unit(go(q0, o1 + bow * hump, side));
          const q = dA * (1 - s) + dB * s + 0.8 * o2 + (0.5 - Math.abs(s - 0.5)) * spec.deep * 0.5;
          const x = place(dir, q);
          if (j > 0) {
            const prev = corePts[j - 1]!.x;
            length += Math.hypot(x[0] - prev[0], x[1] - prev[1], x[2] - prev[2]);
          }
          if (k === 0 && j % 3 === 1 && spec.fingers > 0) {
            wallSamples.push({ dir, depth: q });
          }
          const cl = Math.exp(0.42 * noise(x, 11, 851 + netIdx, 4, 0.62) + 0.85 * noise(x, 2.1, 861, 2) - 0.5) * (k === 0 ? 2.2 : 0.35 + 0.45 * (k % 2));
          const w = spec.width * Math.exp(0.30 * noise(x, 23, 871, 2));
          const l = eb * cl * (w / 0.0024);
          const io = noise(x, 1.7, 881, 3) + 0.5 * (netIdx - 1);
          const hi = 1 / (1 + Math.exp(-2.2 * (io + 0.05)));
          corePts.push({ x, w, red: l * (1 - 0.62 * hi), green: l * (0.10 + 0.16 * hi) });
          if (wantSheath) {
            sheathPts.push({ x, w: w * 2.5, red: l * 0.10, green: l * (0.16 + 0.52 * hi) });
          }
        }
        emitCurve(corePts, Math.max(length, 1e-4));
        if (wantSheath) emitCurve(sheathPts, Math.max(length, 1e-4));
      }
    }

    if (spec.fingers > 0 && wallSamples.length > 0) {
      yield;
      const roots: { dir: Vector3; depth: number; corner: boolean }[] = [];
      if (netIdx === 0) {
        for (const v of uniqueVerts) {
          roots.push({ dir: v.dir, depth: v.depth, corner: true });
          roots.push({ dir: v.dir, depth: v.depth, corner: true });
        }
      }
      const wallCount = Math.round(spec.fingers * density);
      for (let f = 0; f < wallCount; f++) {
        const pick = wallSamples[Math.floor(d.u() * wallSamples.length)]!;
        roots.push({ dir: pick.dir, depth: pick.depth, corner: false });
      }
      for (let fi = 0; fi < roots.length; fi++) {
        const root = roots[fi]!;
        let lf = clamp(spec.fingerLen * Math.exp(0.55 * d.n()), 0.02, 0.36);
        if (root.corner) lf = clamp(lf * 1.35, 0.025, 0.38);
        const e1 = unit(cross(root.dir, Math.abs(root.dir[2]) < 0.9 ? [0.31, 0.2, 0.93] : [0.93, 0.2, 0.31]));
        const e2 = cross(root.dir, e1);
        const leanDir = unit(cross(root.dir, [d.n(), d.n(), d.n()]));
        const leanAmp = 0.065 * d.n();
        const fb = spec.fingerBright * Math.exp(0.55 * d.n());

        for (let j = 0; j < spec.fingerStrands; j++) {
          yield;
          const corePts: { x: Vector3; w: number; red: number; green: number }[] = [];
          const sheathPts: { x: Vector3; w: number; red: number; green: number }[] = [];
          const wantSheath = j === 0;
          let length = 0;
          for (let sIdx = 0; sIdx < WEB_ALONG; sIdx++) {
            const u = (sIdx + 0.5) / WEB_ALONG;
            const spread = spec.fingerSpread * (Math.exp(-u * 4.5) * 1.3 + 0.10) * Math.sqrt(lf / 0.1);
            const ang = 2.4 * j + 1.7 * fi + 2.2 * u;
            const wigPos: Vector3 = [fi * 1.71, u * lf * 9, j * 0.35];
            const wig = three(wigPos, 1.0, 891, 2);
            const wigAmp = 0.0065 * Math.min(u * 3, 1) * Math.sqrt(lf / 0.1);
            const leanStep = leanAmp * (u ** 1.4) * (lf / 0.15);
            const dd = unit([
              root.dir[0] + e1[0] * Math.cos(ang) * spread + e2[0] * Math.sin(ang) * spread + leanDir[0] * leanStep + wig[0] * wigAmp,
              root.dir[1] + e1[1] * Math.cos(ang) * spread + e2[1] * Math.sin(ang) * spread + leanDir[1] * leanStep + wig[1] * wigAmp,
              root.dir[2] + e1[2] * Math.cos(ang) * spread + e2[2] * Math.sin(ang) * spread + leanDir[2] * leanStep + wig[2] * wigAmp,
            ]);
            const qq = root.depth - lf * u * (1 - (j > 1 ? 0.10 : 0)) + 0.010 * noise([fi * 1.3, u * 6, j], 1.0, 895, 2);
            const x = place(dd, qq);
            if (sIdx > 0) {
              const prev = corePts[sIdx - 1]!.x;
              length += Math.hypot(x[0] - prev[0], x[1] - prev[1], x[2] - prev[2]);
            }
            const head = Math.exp(-(((u - 0.93) / 0.065) ** 2));
            const wd = spec.width * (0.95 - 0.30 * u + 1.25 * head) * Math.exp(0.25 * noise(x, 25, 896, 2));
            const l = fb * Math.exp(0.42 * noise(x, 16, 897, 3, 0.6) - 0.1) * (0.75 + 0.5 * u + 1.7 * head) * (j === 0 ? 1.5 : 0.6) * (wd / 0.0024);
            const io = noise(x, 1.7, 881, 3) - 0.75 * u;
            const hi = 1 / (1 + Math.exp(-2.2 * (io + 0.05)));
            corePts.push({ x, w: wd, red: l * (1 - 0.62 * hi), green: l * (0.10 + 0.16 * hi) });
            if (wantSheath) {
              sheathPts.push({ x, w: wd * 2.5, red: l * 0.10, green: l * (0.16 + 0.52 * hi) });
            }
          }
          emitCurve(corePts, Math.max(length, 1e-4));
          if (wantSheath) emitCurve(sheathPts, Math.max(length, 1e-4));
        }
      }
    }
  }

  yield;
  const norm = Math.max(totalFlux, 1e-30);
  const out = room.data.slice(0, room.n);
  for (let i = 0; i < out.length; i += SIX) {
    if ((i & 0x3ffff) === 0) yield;
    out[i + 4] = out[i + 4]! / norm;
    out[i + 5] = out[i + 5]! / norm;
  }
  return { threads: out };
}
