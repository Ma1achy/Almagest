// source: cloud/architecture 3d05d7467 buildings/open.ts
import { type Face, type Hands, type Hole, type Vector3, add, half, headCurve, mix, scale, spring, sub, tint, unit } from '../solid.ts';
import { MATTER } from '../matter.ts';
export type Fill =
  | 'casement' | 'leaded' | 'sash' | 'shutter' | 'slit' | 'tracery'
  | 'door' | 'panel' | 'cart' | 'loading' | 'screen' | 'void' | 'iron';
export interface Opening extends Hole {
  fill: Fill; grid?: [number, number]; frame?: string; leaf?: string; dress?: string;
  glass?: string; ajar?: number; curtain?: number; back?: number; broken?: number; room?: boolean; entrance?: true;
}
const bar = (H: Hands, f: Face, a: [number, number], b: [number, number], w: number, dp: number, d: number, m: string, k?: { soft?: number }): void => {
  const p = f.at(a[0], a[1], d - dp / 2), q = f.at(b[0], b[1], d - dp / 2);
  const n = unit(sub(f.at(a[0], a[1], 1), f.at(a[0], a[1], 0)));
  H.beam(p, q, w, dp, m, { up: n, cap: false, ...k });
};
function panes(H: Hands, f: Face, o: Opening, d: number, nx: number, ny: number, name: string, tilt: number): void {
  const mat = H.mat(name), r = H.r, w = o.w, x0 = o.u - w / 2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (o.broken && r.u() < o.broken) continue;
    const v0 = o.v + o.h * j / ny, v1 = o.v + o.h * (j + 1) / ny;
    const c = (u: number, v: number): [number, number] => {
      const q = Math.max(0, half(o, Math.min(v, o.v + o.h - 1e-3)));
      return [Math.max(o.u - q, Math.min(o.u + q, u)), v];
    };
    const ks = o.head !== 'flat' && v1 > spring(o) ? 4 : 1, tx = (r.u() - 0.5) * tilt, ty = (r.u() - 0.5) * tilt;
    for (let k = 0; k < ks; k++) {
      const a = mix(v0, v1, k / ks), b = mix(v0, v1, (k + 1) / ks);
      const P = [c(x0 + w * i / nx, a), c(x0 + w * (i + 1) / nx, a), c(x0 + w * (i + 1) / nx, b), c(x0 + w * i / nx, b)] as const;
      const q = P.map(p => f.at(p[0], p[1], d + tx * (p[0] - o.u) + ty * (p[1] - v0))) as [Vector3, Vector3, Vector3, Vector3];
      if (Math.hypot(...sub(q[1], q[0])) + Math.hypot(...sub(q[2], q[3])) < 1e-3) continue;
      H.quad(q[0], q[1], q[2], q[3], mat, tint(MATTER[name]!.tone, r));
    }
  }
}
function outline(H: Hands, f: Face, o: Opening, w: number, dp: number, d: number, m: string): void {
  const s = spring(o), q = o.w / 2 - w / 2;
  bar(H, f, [o.u - q, o.v], [o.u - q, s], w, dp, d, m);
  bar(H, f, [o.u + q, s], [o.u + q, o.v], w, dp, d, m);
  bar(H, f, [o.u - o.w / 2, o.v + w / 2], [o.u + o.w / 2, o.v + w / 2], w, dp, d, m);
  const c = headCurve(o, o.head === 'flat' ? 1 : 12);
  for (let i = 0; i + 1 < c.length; i++) {
    const a = c[i]!, b = c[i + 1]!;
    bar(H, f, [a.p[0] - a.d[0] * w / 2, a.p[1] - a.d[1] * w / 2], [b.p[0] - b.d[0] * w / 2, b.p[1] - b.d[1] * w / 2], w, dp, d, m);
  }
}
export function fill(H: Hands, f: Face, o: Opening, thick: number): void {
  const r = H.r, back = o.back ?? Math.min(0.14, thick * 0.4), fr = o.frame ?? 'oak';
  const near = H.px(f.at(o.u, o.v, 0)) < 0.045, gone = (o.broken ?? 0) > 0.97;
  if (o.fill === 'void') return;
  if (o.fill === 'casement' || o.fill === 'sash' || o.fill === 'leaded' || o.fill === 'iron') {
    if (gone) return;
    const w = o.fill === 'iron' ? 0.035 : 0.065, [nx, ny] = o.grid ?? [2, 3];
    if (near) outline(H, f, o, w, 0.07, -back, fr);
    const lights = o.fill === 'casement' && o.w > 0.8 ? Math.max(1, Math.round(o.w / 0.55)) : 1;
    for (let i = 1; i < lights; i++) bar(H, f, [o.u - o.w / 2 + o.w * i / lights, o.v], [o.u - o.w / 2 + o.w * i / lights, o.v + o.h], 0.055, 0.06, -back, fr);
    const b = o.fill === 'leaded' ? 0.007 : 0.02, bm = o.fill === 'leaded' ? 'lead' : fr;
    if (near) {
      for (let i = 1; i < nx; i++) {
        const u = o.u - o.w / 2 + o.w * i / nx;
        const top = o.head === 'flat' ? o.v + o.h : (() => {
          let a = o.v, c = o.v + o.h;
          for (let k = 0; k < 16; k++) { const m = (a + c) / 2; if (half(o, m) > Math.abs(u - o.u)) a = m; else c = m; }
          return a;
        })();
        bar(H, f, [u, o.v], [u, top], b, 0.03, -back - 0.02, bm);
      }
      for (let j = 1; j < ny; j++) {
        const v = o.v + o.h * j / ny, q = half(o, v);
        if (o.fill === 'sash' && j === Math.round(ny / 2)) { bar(H, f, [o.u - q, v], [o.u + q, v], 0.045, 0.06, -back, fr); continue; }
        bar(H, f, [o.u - q, v], [o.u + q, v], b, 0.03, -back - 0.02, bm);
      }
    }
    panes(H, f, o, -back - 0.035, near ? nx : 1, near ? ny : 1, o.glass ?? (o.fill === 'leaded' ? 'leadglass' : 'glass'), o.fill === 'leaded' ? 0.05 : 0.012);
    if (o.curtain && near) {
      const rc = H.style.localStreams ? H.chance(o.u, o.v, 9) : r;
      for (const s of [-1, 1]) {
        const cw = o.w * (0.18 + 0.3 * o.curtain * rc.u()), n = 14, m = H.mat('canvas');
        const tone: Vector3 = [0.8 + 0.5 * rc.u(), 0.8 + 0.4 * rc.u(), 0.75 + 0.4 * rc.u()];
        let b0 = -1;
        for (let i = 0; i <= n; i++) {
          const u = o.u + s * (o.w / 2 + 0.05 - cw * i / n), d = -thick * 0.9 - 0.05 + 0.025 * Math.sin(i * 2.1 + s);
          const e = 0.05 * Math.cos(i * 2.1 + s) * s, X = unit(sub(f.at(u, o.v, 0), f.at(u - 1, o.v, 0)));
          const N = unit(add(sub(f.at(u, o.v, 1), f.at(u, o.v, 0)), scale(X, e * 8)));
          const p = H.vert(f.at(u, o.v - 0.1, d), N, i * 0.05, 0, tone);
          H.vert(f.at(u, o.v + o.h + 0.05, d), N, i * 0.05, 1, tone);
          if (b0 >= 0) { H.M.tri(b0, p, p + 1, m); H.M.tri(b0, p + 1, b0 + 1, m); }
          b0 = p;
        }
      }
    }
    return;
  }
  if (H.style.flatShutters && o.fill === 'shutter' && o.head !== 'flat') o = { ...o, h: Math.max(0.3, spring(o) - o.v), head: 'flat' };
  if (o.fill === 'tracery') {
    const n = o.grid?.[0] ?? 2, st = o.frame ?? 'ashlar', s = spring(o), lw = o.w / n, bw = 0.11;
    if (near || H.px(f.at(o.u, o.v, 0)) < 0.06) {
      outline(H, f, o, bw, 0.16, -back, st);
      for (let i = 1; i < n; i++) { const u = o.u - o.w / 2 + lw * i; bar(H, f, [u, o.v], [u, s], bw, 0.16, -back, st); }
      for (let i = 0; i < n; i++) {
        const c = headCurve({ u: o.u - o.w / 2 + lw * (i + 0.5), v: s - 1, w: lw * 0.94, h: 1 + lw * 0.85, head: 'point' }, 10);
        for (let k = 0; k + 1 < c.length; k++) {
          const a = c[k]!.p, b = c[k + 1]!.p;
          if (half(o, a[1]) < Math.abs(a[0] - o.u) - 0.05 || half(o, b[1]) < Math.abs(b[0] - o.u) - 0.05) continue;
          bar(H, f, a, b, bw * 0.8, 0.13, -back - 0.01, st);
        }
      }
      if (n > 1) {
        const R = lw * (n > 2 ? 0.50 : 0.34), cy = s + o.w * (n > 2 ? 0.52 : 0.52);
        for (let k = 0; k < 4; k++) {
          const cx = o.u + R * 0.42 * Math.cos(Math.PI / 4 + k * Math.PI / 2), cz = cy + R * 0.42 * Math.sin(Math.PI / 4 + k * Math.PI / 2);
          let q: [number, number] | null = null;
          for (let i = 0; i <= 8; i++) {
            const a = Math.PI / 4 + k * Math.PI / 2 - 2.0 + 4.0 * i / 8, p: [number, number] = [cx + R * 0.52 * Math.cos(a), cz + R * 0.52 * Math.sin(a)];
            if (q && half(o, p[1]) > Math.abs(p[0] - o.u)) bar(H, f, q, p, bw * 0.55, 0.1, -back - 0.02, st);
            q = p;
          }
        }
      }
    }
    if (!gone) {
      const nn = Math.max(4, Math.round(o.w / 0.16)), mm = Math.max(6, Math.round(o.h / 0.2));
      panes(H, f, o, -back - 0.09, near ? nn : n, near ? mm : 4, 'leadglass', 0.09);
    }
    return;
  }
  if (o.fill === 'slit') return;
  const leaf = o.leaf ?? 'oak', two = o.w > 1.5 || o.fill === 'shutter', wd = o.w / (two ? 2 : 1), s = spring(o);
  if (gone && o.fill !== 'shutter') return;
  if (o.fill !== 'shutter' && near) outline(H, f, { ...o, v: o.v - 0.03, h: o.h + 0.03 }, 0.09, 0.10, -back + 0.03, fr);
  for (let q = 0; q < (two ? 2 : 1); q++) {
    const side = two ? (q ? 1 : -1) : -1, hinge = o.u + side * o.w / 2;
    const open = o.fill === 'shutter' ? (o.ajar ?? 1) * (0.93 + 0.1 * r.u()) : (o.ajar ?? 0);
    const a = open * Math.PI * (o.fill === 'shutter' ? 0.96 : 0.55);
    const dir = o.fill === 'shutter' || o.fill === 'loading' || o.fill === 'cart' ? 1 : -1, sag = 0.01 * r.u();
    const dd = o.fill === 'shutter' ? 0.03 : -back;
    const P = (x: number, v: number, d: number): Vector3 => {
      const c = Math.cos(a), sn = Math.sin(a);
      return f.at(hinge - side * (x * c) + side * d * sn * dir, v - sag * x, dd + dir * x * sn + d * c);
    };
    const n = Math.max(2, Math.round(wd / 0.17));
    if (o.fill === 'panel') {
      H.quad(P(0, o.v, 0), P(wd, o.v, 0), P(wd, o.v + o.h, 0), P(0, o.v + o.h, 0), H.mat(leaf));
      if (near) {
        const rects = [
          [0.12, 0.46, 0.06, 0.30], [0.54, 0.88, 0.06, 0.30], [0.12, 0.46, 0.36, 0.66],
          [0.54, 0.88, 0.36, 0.66], [0.12, 0.46, 0.72, 0.94], [0.54, 0.88, 0.72, 0.94],
        ] as const;
        for (const [x0, x1, y0, y1] of rects) {
          const e = (x: number, y: number, d: number) => P(x * wd, o.v + o.h * y, d), b = 0.035;
          for (const [p, t] of [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]] as const) {
            H.beam(e(p[0]!, p[1]!, 0.004), e(t[0]!, t[1]!, 0.004), b, 0.022, leaf, { cap: false });
          }
        }
        H.block(P(wd * 0.9, o.v + o.h * 0.48, 0.05), [0.03, 0.03, 0.03], 'steel');
      }
    } else {
      for (let i = 0; i < n; i++) {
        const x = wd * (i + 0.5) / n;
        const hh = (() => {
          if (o.head === 'flat') return o.v + o.h;
          let lo = s, hi = o.v + o.h; const u = Math.abs(o.w / 2 - x);
          for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (half(o, m) > u) lo = m; else hi = m; }
          return lo;
        })();
        const nrm = unit(sub(P(x, o.v, 1), P(x, o.v, 0)));
        H.beam(P(x, o.v + 0.012 * r.u(), 0.015), P(x, hh - 0.01, 0.015), wd / n - 0.004, 0.028, leaf, { up: nrm, soft: 0.16 });
      }
      if (near) for (const y of [0.16, 0.82]) {
        H.beam(P(0.02, o.v + (s - o.v) * y, 0.04), P(wd * 0.86, o.v + (s - o.v) * y, 0.04), 0.05, 0.012, 'iron', { taper: 0.5, up: unit(sub(P(0, o.v, 1), P(0, o.v, 0))) });
      }
    }
  }
}
