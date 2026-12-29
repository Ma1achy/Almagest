import { acos, atan2, log } from '../../../core/math/det';
import { direction, faceOf, onFace } from '../../../core/math/geometry/cube';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { add, cross, dot, len, scale, unit } from '../../land/terrain/noise';
import { formOf, reach, type Form, type SmallBody } from './form';

const SHAPE = 12;
const KEPT = 16;

export interface PullField {
  at(d: Vector3): Vector3;
  atPoint(p: Vector3): Vector3;
  density: number;
  middle: Vector3;
  volumeM3: number;
}

export interface SlopeInfo {
  up: Vector3;
  normal: Vector3;
  pullMs2: number;
  slopeRad: number;
  tangent: number;
  tiltRad: number;
  downhill: Vector3;
}

export function pullOf(far: (d: Vector3) => number, massKg: number, periodS = Infinity): PullField {
  const names = new Map<string, number>();
  const points: Vector3[] = [];
  const corner = (f: number, i: number, j: number) => {
    const p = onFace(f, 2 * i / SHAPE - 1, 2 * j / SHAPE - 1);
    const key = p.map(x => Math.round(x * SHAPE)).join();
    let n = names.get(key);
    if (n === undefined) {
      const d = unit(p);
      names.set(key, n = points.push(scale(d, far(d))) - 1);
    }
    return n;
  };

  const faces: [number, number, number][] = [];
  for (let f = 0; f < 6; f++) {
    for (let j = 0; j < SHAPE; j++) {
      for (let i = 0; i < SHAPE; i++) {
        const a = corner(f, i, j);
        const b = corner(f, i + 1, j);
        const c = corner(f, i + 1, j + 1);
        const d = corner(f, i, j + 1);
        for (const t of (i + j) % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
          const [p, q, r] = t.map(n => points[n]!) as [Vector3, Vector3, Vector3];
          const outward = dot(cross(add(q, scale(p, -1)), add(r, scale(p, -1))), p) > 0;
          faces.push((outward ? t : [t[0], t[2], t[1]]) as [number, number, number]);
        }
      }
    }
  }

  let six = 0;
  let middle: Vector3 = [0, 0, 0];
  const normals = faces.map(([a, b, c]) => {
    const p = points[a]!, q = points[b]!, r = points[c]!;
    const v = dot(p, cross(q, r));
    six += v;
    middle = add(middle, scale(add(add(p, q), r), v / 4));
    return unit(cross(add(q, scale(p, -1)), add(r, scale(p, -1))));
  });
  middle = scale(middle, 1 / six);
  const volumeM3 = six / 6;
  const density = massKg / volumeM3;

  const edges = new Map<string, { a: number; b: number; of: number[] }>();
  faces.forEach((t, f) => t.forEach((a, k) => {
    const b = t[(k + 1) % 3]!;
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    const e = edges.get(key);
    if (e) e.of.push(f);
    else edges.set(key, { a, b, of: [f] });
  }));

  const pairs = [...edges.values()].map(({ a, b, of }) => {
    const e = add(points[b]!, scale(points[a]!, -1));
    const l = len(e);
    const way = scale(e, 1 / l);
    const side = of.map((f, k) => scale(cross(way, normals[f]!), k ? -1 : 1));
    return { a, b, l, n: of.map(f => normals[f]!), side };
  });

  // source: Werner & Scheeres (1997), Celestial Mechanics and Dynamical Astronomy 65, 313-344, eq. 20
  const gravAt = (p: Vector3): Vector3 => {
    const r = points.map(q => add(q, scale(p, -1)));
    const l = r.map(len);
    const g: Vector3 = [0, 0, 0];
    for (const { a, b, l: e, n, side } of pairs) {
      const L = log((l[a]! + l[b]! + e) / Math.max(l[a]! + l[b]! - e, 1e-12 * e));
      for (let k = 0; k < 2; k++) {
        const s = L * dot(side[k]!, r[a]!);
        const m = n[k]!;
        g[0] -= s * m[0];
        g[1] -= s * m[1];
        g[2] -= s * m[2];
      }
    }
    faces.forEach(([a, b, c], f) => {
      const A = r[a]!, B = r[b]!, C = r[c]!;
      const up = dot(A, cross(B, C));
      const w = 2 * atan2(
        up,
        l[a]! * l[b]! * l[c]! + l[a]! * dot(B, C) + l[b]! * dot(C, A) + l[c]! * dot(A, B),
      );
      const s = w * dot(normals[f]!, A);
      const m = normals[f]!;
      g[0] += s * m[0];
      g[1] += s * m[1];
      g[2] += s * m[2];
    });
    return scale(g, G * density);
  };

  const omega = 2 * Math.PI / periodS;
  const turn = Number.isFinite(periodS) && periodS !== 0 ? omega * omega : 0;
  const atPoint = (p: Vector3): Vector3 => {
    const g = gravAt(p);
    return [g[0] + turn * (p[0] - middle[0]), g[1] + turn * (p[1] - middle[1]), g[2]];
  };

  const keptSide = KEPT + 1;
  const kept = new Float64Array(6 * keptSide * keptSide * 3);
  for (let f = 0, o = 0; f < 6; f++) {
    for (let j = 0; j <= KEPT; j++) {
      for (let i = 0; i <= KEPT; i++, o += 3) {
        const d = direction(f, 2 * i / KEPT - 1, 2 * j / KEPT - 1);
        const p = scale(d, far(d) * 1.001);
        kept.set(atPoint(p), o);
      }
    }
  }

  return {
    density,
    middle,
    volumeM3,
    atPoint,
    at: d => {
      const { face, u, v } = faceOf(d);
      const x = (u + 1) / 2 * KEPT;
      const y = (v + 1) / 2 * KEPT;
      const i = Math.min(Math.floor(x), KEPT - 1);
      const j = Math.min(Math.floor(y), KEPT - 1);
      const s = x - i;
      const t = y - j;
      const W = KEPT + 1;
      const o = 3 * (face * W * W + j * W + i);
      return [0, 1, 2].map(k =>
        (kept[o + k]! * (1 - s) + kept[o + 3 + k]! * s) * (1 - t)
        + (kept[o + 3 * W + k]! * (1 - s) + kept[o + 3 * W + 3 + k]! * s) * t,
      ) as Vector3;
    },
  };
}

export function surfaceNormal(far: (d: Vector3) => number, d: Vector3, stepRad = 0.01): Vector3 {
  const e1 = unit(cross(Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], d));
  const e2 = cross(d, e1);
  const on = (axis: Vector3, s: number): Vector3 => {
    const q = unit([d[0] + s * axis[0], d[1] + s * axis[1], d[2] + s * axis[2]]);
    return scale(q, far(q));
  };
  const dp1 = add(on(e1, stepRad), scale(on(e1, -stepRad), -1));
  const dp2 = add(on(e2, stepRad), scale(on(e2, -stepRad), -1));
  const n = unit(cross(dp1, dp2));
  return dot(n, d) < 0 ? scale(n, -1) : n;
}

export function slopeAgainstPull(far: (d: Vector3) => number, pull: PullField, d: Vector3): SlopeInfo {
  const g = pull.at(d);
  const pullMs2 = len(g);
  const up: Vector3 = pullMs2 > 0 ? scale(g, -1 / pullMs2) : d;
  const normal = surfaceNormal(far, d);
  const cosSlope = Math.min(1, Math.max(-1, dot(normal, up)));
  const slopeRad = acos(cosSlope);
  const sinSlope = Math.sqrt(Math.max(0, 1 - cosSlope * cosSlope));
  const tangent = cosSlope > 1e-6 ? sinSlope / cosSlope : Infinity;
  const tiltRad = acos(Math.min(1, Math.max(-1, dot(up, d))));
  const proj = add(g, scale(normal, -dot(g, normal)));
  const pl = len(proj);
  const downhill: Vector3 = pl > 1e-12 ? scale(proj, 1 / pl) : [0, 0, 0];
  return { up, normal, pullMs2, slopeRad, tangent, tiltRad, downhill };
}

const pulls = new WeakMap<Form, PullField>();
export function pullForSmall(body: SmallBody, form: Form = formOf(body)): PullField {
  let field = pulls.get(form);
  if (!field) pulls.set(form, field = pullOf(d => body.radiusM * reach(form, d), body.massKg, body.dayS));
  return field;
}
