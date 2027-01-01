// source: cloud/architecture 3d05d7467 buildings/boat/hull.ts
import { hypot, pow } from '../../../../../core/math/det';
import { type Hands, Rand, type Vector3, add, cross, lerp, mix, noise, sat, scale, smooth, sub, tint, unit } from './solid.ts';
import { MATTER } from './matter.ts';
import type { Body, Mass } from '../../buildings/boat/float.ts';
export interface Lines {
  L: number; B: number; D: number; sheer: [number, number]; rocker: [number, number];
  full: [number, number]; transom: number; sect: [number, number]; rake: [number, number];
  mid?: number; flat?: number; flare?: number;
}
export const railZ = (h: Lines, s: number): number => h.D + (s > 0 ? h.sheer[0] * s * s : h.sheer[1] * s * s);
const keelZ = (h: Lines, s: number): number => {
  const m = h.mid ?? 0, q = sat((Math.abs(s) - m) / (1 - m));
  return s > 0 ? h.rocker[0] * pow(q, 2.6) : h.rocker[1] * pow(q, 2.6);
};
const beamAt = (h: Lines, s: number): number => {
  const m = h.mid ?? 0, q = sat((Math.abs(s) - m) / (1 - m));
  if (s > 0) return h.B / 2 * pow(1 - pow(q, 1.3 + h.full[0]), 0.75);
  const e = pow(1 - pow(q, 1.3 + h.full[1]), 0.75);
  return h.B / 2 * mix(e, 1 - (1 - h.transom) * pow(q, 2.2), h.transom > 0 ? 1 : 0);
};
export function skin(h: Lines, s: number, q: number, side: number, off = 0): Vector3 {
  const zk = keelZ(h, s), zr = railZ(h, s), b = beamAt(h, s), end = pow(Math.abs(s), 3);
  const e = mix(h.sect[0], h.sect[1], end), fl = (h.flat ?? 0) * b * (1 - end * 0.7), z = zk + (zr - zk) * q;
  const fr = s > 0 ? (h.flare ?? 0) * smooth(0.35, 1, s) : 0;
  const y = fl * Math.min(1, q * 60) + (b - fl) * (pow(q, e) * (1 - fr) + fr * q * q);
  const x = s * h.L / 2 + (s > 0 ? h.rake[0] : -h.rake[1]) * end * (q - 0.8) * 1.0;
  if (!off) return [x, side * y, z];
  const d = 0.01, a = skin(h, Math.min(1, s + d), q, side), a2 = skin(h, Math.max(-1, s - d), q, side);
  const c = skin(h, s, Math.min(1, q + d), side), c2 = skin(h, s, Math.max(0, q - d), side);
  const n = unit(cross(sub(a, a2), sub(c, c2))), nn = n[1] * side > 0 ? n : scale(n, -1);
  return [x - nn[0] * off, side * y - nn[1] * off * (y > off ? 1 : 0), z - nn[2] * off];
}
export const body = (h: Lines, n = 40): Body => ({
  stations: Array.from({ length: n + 1 }, (_, i) => {
    const s = 1 - 2 * i / n, p: [number, number][] = [], m = 22, x = skin(h, s, 0.5, 1)[0];
    for (let j = m; j >= 0; j--) { const v = skin(h, s, pow(j / m, 1.6), -1); p.push([v[1], v[2]]); }
    for (let j = 0; j <= m; j++) { const v = skin(h, s, pow(j / m, 1.6), 1); p.push([v[1], v[2]]); }
    return { x, p };
  }),
});
export function shell(h: Lines, t: number, name: string, frames = 1.5): Mass {
  let A = 0, X = 0, Z = 0; const n = 40, m = 12;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = skin(h, -1 + 2 * i / n, j / m, 1), b = skin(h, -1 + 2 * (i + 1) / n, j / m, 1);
    const c = skin(h, -1 + 2 * i / n, (j + 1) / m, 1), q = hypot(...cross(sub(b, a), sub(c, a)));
    A += q; X += q * a[0]; Z += q * a[2];
  }
  return { m: 2 * A * t * MATTER[name]!.weight * 1000 / 9.81 * frames, at: [X / A, 0, Z / A], name: 'skin' };
}
export interface Skin {
  how: 'lap' | 'butt' | 'plate'; strakes: number; t: number; top: string; low: string; line: number;
  band?: string; inside: string; rib: number; ribw: number; lost?: number; ribsLost?: number;
  rail?: string; open?: boolean; dents?: number;
}
export function planked(H: Hands, h: Lines, k: Skin): void {
  const r = new Rand(H.seed ^ 0x3131), lost = k.lost ?? 0, px = H.px(skin(h, 0, 0.8, 1));
  const n = Math.max(10, Math.min(90, Math.round(h.L / Math.max(0.09, px * 14)))), S = k.strakes, sd = H.seed & 255;
  const girth = (i: number) => pow(i / S, 1.45);
  const qAt = (s: number, i: number): number => { const g0 = girth(i), e = mix(h.sect[0], h.sect[1], pow(Math.abs(s), 3)); void e; return g0; };
  const S1 = (i: number) => -1 + 2 * i / n;
  const qz = (s: number, z: number) => sat((z - keelZ(h, s)) / (railZ(h, s) - keelZ(h, s)));
  const wreckage = H.style.wreckage;
  const ribTop = (s: number, side: number): number =>
    lost ? Math.min(1, 1.12 - (k.ribsLost ?? 0) * (1.1 + 1.6 * noise(s * h.L * 0.3, side * 3.3, 7, sd))) : 1.01;
  for (const side of [-1, 1]) for (let j = 0; j < S; j++) {
    let run = -1, tone = tint(MATTER[k.top]!.tone, r), butt = Math.round(3 * r.u() * n / h.L);
    const im = H.mat(k.inside), bare = wreckage && lost > 0.3 && r.u() < 0.7;
    const zone = bare ? [H.mat('boards'), H.mat('boards'), H.mat('boards')] : [H.mat(k.low), H.mat(k.band ?? k.low), H.mat(k.top)];
    const row = (i: number, tn: Vector3, join: boolean): void => {
      const s = S1(i), q0 = qAt(s, j), q1 = Math.min(1, qAt(s, j + 1) + (k.how === 'lap' ? 0.012 : 0));
      const lap = k.how === 'lap' ? k.t : 0;
      const dent = k.dents ? k.dents * (Math.abs(Math.sin(s * h.L / 2 / 0.7 * Math.PI)) - 0.6) * smooth(0.02, 0.2, q0) : 0;
      const O = (q: number): Vector3 => {
        const f = (q - q0) / Math.max(1e-6, q1 - q0);
        return skin(h, s, q, side, -k.t * 0.5 - lap * (1 - f) + dent * (1 - 0.1 * f));
      };
      const A = O(q0), B = O(q1), C = skin(h, s, q0, side, k.t * 0.5), D = skin(h, s, q1, side, k.t * 0.5), e = 0.02;
      const tA = unit(sub(skin(h, Math.min(1, s + e), (q0 + q1) / 2, side), skin(h, Math.max(-1, s - e), (q0 + q1) / 2, side)));
      const nn0 = unit(cross(tA, sub(B, A))), nn = nn0[1] * side > 0 ? nn0 : scale(nn0, -1);
      const u = s * h.L / 2, w = Math.hypot(...sub(B, A));
      const nA = k.how === 'plate' ? unit(add(nn, scale(tA, k.dents ? k.dents * 1.5 * Math.cos(s * h.L / 2 / 0.7 * Math.PI) : 0))) : nn;
      const ql = Math.max(q0, Math.min(q1, qz(s, k.line)));
      const qb = k.band ? Math.max(ql, Math.min(q1, qz(s, k.line + h.D * 0.05))) : ql;
      const cuts = [q0, ql, ql, qb, qb, q1], v0 = H.M.nv;
      for (const q of cuts) H.vert(O(q), nA, j * 0.3 + w * (q - q0) / Math.max(1e-6, q1 - q0), u, tn);
      H.vert(skin(h, s, q0, side, -k.t * 0.35), unit(add([0, 0, -1], scale(nn, 0.3))), j * 0.3, u, scale(tn, 0.8));
      H.vert(C, scale(nn, -1), j * 0.3, u, tn); H.vert(D, scale(nn, -1), j * 0.3 + w, u, tn);
      H.vert(B, [0, 0, 1], 0, u, tn); H.vert(D, [0, 0, 1], 0.02, u, tn);
      if (join && run >= 0) {
        const a = run, b = v0;
        for (let c = 0; c < 3; c++) { H.M.tri(a + 2 * c, b + 2 * c, b + 2 * c + 1, zone[c]!); H.M.tri(a + 2 * c, b + 2 * c + 1, a + 2 * c + 1, zone[c]!); }
        if (lap) { const m = zone[ql > q0 ? 0 : 2]!; H.M.tri(a, a + 6, b + 6, m); H.M.tri(a, b + 6, b, m); }
        H.M.tri(a + 7, a + 8, b + 8, im); H.M.tri(a + 7, b + 8, b + 7, im);
        if (j === S - 1 || lost) { H.M.tri(a + 9, b + 9, b + 10, zone[2]!); H.M.tri(a + 9, b + 10, a + 10, zone[2]!); }
      }
      run = v0;
    };
    if (wreckage) {
      const gone: boolean[] = [];
      if (lost > 0) {
        for (let i = 0; i <= n; i++) {
          const s = S1(i);
          gone.push(qAt(s, j + 1) > ribTop(s, side) - 0.02
            || lost > 0 && noise(s * h.L * 0.35, j * 0.55, side, sd) * 0.5 + 0.5 + 0.22 * noise(s * h.L * 1.1, j * 1.3, side, sd + 1) < lost * (0.45 + 0.95 * j / S));
        }
        const need = Math.ceil(2.2 * k.rib / (h.L / n));
        for (let i = 0; i <= n;) {
          if (gone[i]) { i++; continue; }
          let e = i; while (e <= n && !gone[e]) e++;
          if (e - i < need) for (let q = i; q < e; q++) gone[q] = true;
          i = e;
        }
      }
      for (let i = 0; i <= n; i++) {
        if (gone[i]) { run = -1; continue; }
        row(i, tone, true);
        if (i >= butt && i < n) {
          tone = tint(MATTER[k.top]!.tone, r);
          butt = i + Math.max(2, Math.round((k.how === 'plate' ? 6 : 3.2) * n / h.L * (0.7 + 0.6 * r.u())));
          row(i, tone, false);
        }
      }
    } else {
      for (let i = 0; i <= n; i++) {
        const s = S1(i);
        const dead = lost > 0 && noise(s * h.L * 0.35, j * 0.55, side, sd) * 0.5 + 0.5 + 0.22 * noise(s * h.L * 1.1, j * 1.3, side, sd + 1) < lost * (0.45 + 0.95 * j / S);
        if (dead) { run = -1; continue; }
        row(i, tone, true);
        if (i >= butt && i < n) {
          tone = tint(MATTER[k.top]!.tone, r);
          butt = i + Math.max(2, Math.round((k.how === 'plate' ? 6 : 3.2) * n / h.L * (0.7 + 0.6 * r.u())));
          row(i, tone, false);
        }
      }
    }
  }
  const line = (f: (t: number) => Vector3, m: number, w: number, d: number, name: string, up?: Vector3) => {
    let p = f(0); const T = tint(MATTER[name]!.tone, r);
    for (let i = 1; i <= m; i++) { const q = f(i / m); H.beam(p, q, w, d, name, { cap: i === 1 || i === m, tone: T, up }); p = q; }
  };
  if (k.how !== 'plate') {
    const nr = Math.round(h.L / k.rib), fine = px < 0.02;
    if (k.open || lost > 0) for (let i = 1; i < nr; i++) {
      const s = -0.97 + 1.94 * i / nr;
      if (wreckage) {
        for (const side of [-1, 1]) {
          const top = lost ? Math.max(0.12, ribTop(s, side) - 0.12 * r.u() * (k.ribsLost ?? 0)) : 0.985, m = fine ? 9 : 5;
          let p = skin(h, s, 0.0, side, k.t + k.ribw * 0.5);
          for (let j = 1; j <= m; j++) {
            const q = skin(h, s, top * pow(j / m, 1.5), side, k.t + k.ribw * 0.5);
            H.beam(p, q, k.ribw, k.ribw * 0.8, k.inside, { cap: j === m, up: [1, 0, 0] }); p = q;
          }
        }
      } else {
        const gone = (k.ribsLost ?? 0) > 0 && r.u() < k.ribsLost! * 0.8; if (gone) continue;
        const top = lost ? 1 - (k.ribsLost ?? 0) * r.u() * 0.9 : 0.985;
        for (const side of [-1, 1]) {
          const m = fine ? 9 : 5; let p = skin(h, s, 0.0, side, k.t + k.ribw * 0.5);
          for (let j = 1; j <= m; j++) {
            const q = skin(h, s, top * pow(j / m, 1.5), side, k.t + k.ribw * 0.5);
            H.beam(p, q, k.ribw, k.ribw * 0.8, k.inside, { cap: j === m, up: [1, 0, 0] }); p = q;
          }
        }
      }
    }
  }
  if (lost < 0.9) {
    if (h.full[0] < 5) {
      line(
        t => lerp(skin(h, 1, 0.0, 1), skin(h, 1, 1, 1), t).map((v, i) => i === 0 ? skin(h, 1, t, 1)[0] + 0.02 : i === 1 ? 0 : v + 0.04 * t) as Vector3,
        8, k.how === 'plate' ? 0.06 : k.t * 3.2, k.how === 'plate' ? 0.1 : k.t * 6, k.how === 'plate' ? k.top : k.top === 'oak' ? 'oak' : k.top, [1, 0, 0],
      );
    }
    if (k.how !== 'plate') line(t => { const s = -1 + 2 * t, p = skin(h, s, 0, 1); return [p[0], 0, p[2] - k.t]; }, 16, k.t * 3, k.t * 4, 'oak');
  }
  if (h.transom > 0 || h.full[1] >= 5) {
    const m = 10;
    for (let j = 0; j < m; j++) {
      const a = skin(h, -1, girth(j / m * S), 1), b = skin(h, -1, girth((j + 1) / m * S), 1);
      if (lost && r.u() < lost) continue;
      const low = a[2] < k.line;
      H.quad([a[0], a[1], a[2]], [a[0], -a[1], a[2]], [b[0], -b[1], b[2]], [b[0], b[1], b[2]], H.mat(low ? k.low : k.top), tint(MATTER[k.top]!.tone, r), undefined, [-1, 0, -0.1]);
      H.quad([a[0] + k.t, a[1], a[2]], [a[0] + k.t, -a[1], a[2]], [b[0] + k.t, -b[1], b[2]], [b[0] + k.t, b[1], b[2]], H.mat(k.inside), undefined, undefined, [1, 0, 0]);
    }
  }
  if (k.rail && lost < 0.4) {
    for (const side of [-1, 1]) line(t => { const s = -1 + 2 * t, p = skin(h, s, 1, side, k.t * 0.3); return [p[0], p[1], p[2] + 0.01]; }, 26, k.t * 3.4, k.t * 2.2, k.rail);
  }
}
export function deck(
  H: Hands, h: Lines, z: (s: number) => number, s0: number, s1: number,
  name: string, wide: number, holes: [number, number, number][] = [], crown = 0.03,
): void {
  const r = H.r, n = Math.max(6, Math.round((s1 - s0) * h.L / 2 / 0.6)), ys = Math.ceil(h.B / wide);
  const qz = (s: number, zz: number) => sat((zz - keelZ(h, s)) / (railZ(h, s) - keelZ(h, s)));
  const at = (s: number, y: number): Vector3 => {
    const zz = z(s), e = skin(h, s, qz(s, zz), 1, 0.02), yy = Math.max(-e[1], Math.min(e[1], y));
    return [skin(h, s, qz(s, zz), 1)[0], yy, zz + crown * h.B * (0.25 - (yy / h.B) ** 2)];
  };
  const mat = H.mat(name);
  for (let j = 0; j < ys; j++) {
    const y0 = -h.B / 2 + j * h.B / ys, y1 = y0 + h.B / ys - 0.004;
    let T = tint(MATTER[name]!.tone, r);
    for (let i = 0; i < n; i++) {
      const a = mix(s0, s1, i / n), b = mix(s0, s1, (i + 1) / n), m = (a + b) / 2;
      if (r.u() < 0.12) T = tint(MATTER[name]!.tone, r);
      if (holes.some(([p, q, w]) => m > p && m < q && Math.abs((y0 + y1) / 2) < w)) continue;
      const A = at(a, y0), B = at(b, y0), C = at(b, y1), D = at(a, y1);
      if (Math.abs(C[1] - B[1]) + Math.abs(D[1] - A[1]) < 0.01) continue;
      const i0 = H.vert(A, [0, 0, 1], y0, A[0], T);
      H.vert(B, [0, 0, 1], y0, B[0], T); H.vert(C, [0, 0, 1], y1, C[0], T); H.vert(D, [0, 0, 1], y1, D[0], T);
      H.M.tri(i0, i0 + 1, i0 + 2, mat); H.M.tri(i0, i0 + 2, i0 + 3, mat);
    }
  }
}
export function halfAt(h: Lines, x: number, z: number): number {
  let s = x / (h.L / 2);
  for (let i = 0; i < 4; i++) {
    const c = Math.max(-1, Math.min(1, s)), q = sat((z - keelZ(h, c)) / (railZ(h, c) - keelZ(h, c)));
    s += (x - skin(h, c, q, 1)[0] - (s - c) * h.L / 2) / (h.L / 2);
  }
  if (Math.abs(s) > 1 || z < keelZ(h, s) || z > railZ(h, s)) return -1;
  return skin(h, s, sat((z - keelZ(h, s)) / (railZ(h, s) - keelZ(h, s))), 1)[1];
}
export function waterline(h: Lines, z: number, n = 60): [number, number][] {
  const o: [number, number][] = [], q = (s: number) => sat((z - keelZ(h, s)) / (railZ(h, s) - keelZ(h, s)));
  for (let i = 0; i <= n; i++) { const s = -1 + 2 * i / n; if (z > keelZ(h, s)) { const p = skin(h, s, q(s), 1); o.push([p[0], p[1]]); } }
  const back = o.map(([x, y]) => [x, -y] as [number, number]).reverse();
  return [...back.reverse().map(p => p), ...o.reverse()].length
    ? [...o.slice().reverse().map(([x, y]) => [x, -y] as [number, number]), ...o] : [];
}
