import { atan2, cos, exp, hypot, log, log2, pow, sin, two } from '../../../core/math/det';
import { dot, hash4, len, mix, noise, sat, shown, smooth } from './noise';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { REACH, density, shape, type Crater, type CraterLaw } from './craters-law';

const REACH_INV3 = 1 / (REACH * REACH * REACH);

const bite = (n: number) => {
  const q = Math.sqrt(n * n + 0.03);
  return 0.45 - 0.9 * q / (0.45 + 0.5 * q) * 0.95;
};

export interface CraterGround {
  h: number;
  n1: number;
  fresh: number;
  rubble?: number;
  cover: number[];
}

const RIM_DETAIL_TO = 2.4;

export function stampDetailed(
  k: Crater,
  d: number,
  along: Vector3,
  texel: number,
  g: CraterGround,
  base: number,
  radiusOf = len,
): void {
  let r = d / k.R;
  if (r >= REACH) return;
  let w = shown(k.R * 2, texel) * (1 - smooth(0.92, 1.08, k.n1 / base));
  for (let i = 0; i < g.cover.length && w > 0; i += 2) if (g.cover[i + 1]! < k.n1) w *= 1 - g.cover[i]!;
  if (w <= 0) return;
  const f = k.left, D = k.depth, H = k.rim, cx = k.complex, I = k.id | 0;
  const det = shown(k.R * 0.12, texel) * (1 - k.fill), r0 = r;
  const big = smooth(130, 230, k.size), basin = smooth(300, 500, k.size);
  const told = r < RIM_DETAIL_TO || g.rubble !== undefined || k.sheets || basin > 0 || k.fill > 0 || k.fresh > 0.02;
  const a = told ? craterAngle(k, along, radiusOf) : 0, ca = told ? cos(a) : 1, sa = told ? sin(a) : 0;
  const bends = (1 - smooth(1.15, 1.7, r)) * smooth(0.25, 0.7, r), bitten = cx * det * (1 - 0.75 * big);
  if (bends > 0) {
    let bend = 0.03 * noise(ca * 1.1, sa * 1.1, k.ph, I) + 0.02 * noise(ca * 2.6, sa * 2.6, k.ph, I + 1);
    if (bitten > 0) bend += bitten * (0.05 * bite(noise(ca * 5, sa * 5, k.ph, I + 2)) + 0.022 * bite(noise(ca * 12, sa * 12, k.ph, I + 3)));
    r /= 1 + bend * bends;
  }
  let z: number;
  if (r < 1) {
    const floor = 0.6 * cx + 0.12 * big, t = r <= floor ? 0 : (r - floor) / (1 - floor);
    let wall = cx > 0 ? mix(t * t, 0.72 * t + 0.28 * t * t * t, cx) : t * t;
    if (cx > 0.02 && t > 0 && det > 0) {
      const u = t + 0.1 * noise(ca * 3.2, sa * 3.2, t * 1.6 + k.ph, I + 5)
        + 0.045 * noise(ca * 9, sa * 9, t * 3 + k.ph, I + 6);
      const n = 4, v = Math.max(u, 0) * n, i = Math.floor(v), frac = v - i;
      const step = (i + (frac < 0.6 ? -0.1 * frac / 0.6 : -0.1 + 1.1 * smooth(0.6, 1, frac))) / n;
      const there = sat(0.75 + 0.5 * noise(ca * 2.5, sa * 2.5, i * 3.7 + k.ph, I + 7));
      wall = mix(wall, Math.min(step, 1), cx * there * 0.85 * (1 - big) * det * smooth(0, 0.12, t) * smooth(1, 0.9, t));
    }
    z = H - D + D * wall;
    if (big > 0 && det > 0 && t > 0) {
      z += D * 0.1 * big * det * smooth(0, 0.2, t) * smooth(1.02, 0.85, t)
        * (noise(r * ca * 7, r * sa * 7, k.ph, I + 21) + 0.5 * noise(r * ca * 17, r * sa * 17, k.ph, I + 22));
    }
    if (cx > 0.02) {
      const X = r * ca, Y = r * sa, on = cx * shown(k.R * 0.3, texel) * (1 - k.fill);
      const rough = 0.5 + 0.5 * noise(X * 9, Y * 9, k.ph, I + 8) * det;
      const ringArg = (r - 0.5 - 0.05 * noise(ca * 2, sa * 2, k.ph, I + 9)) / 0.075;
      const ring = exp(-(ringArg * ringArg))
        * sat(0.6 + 0.7 * noise(ca * 6, sa * 6, k.ph, I + 10));
      let pk = 0;
      for (let q = 0; q < 5; q++) {
        const h = hash4(q, 1, 2, I);
        const px = ((h & 255) / 255 - 0.5) * 0.26;
        const py = (((h >>> 8) & 255) / 255 - 0.5) * 0.26;
        const w2 = 0.055 + 0.05 * ((h >>> 16) & 255) / 255;
        const dxp = X - px, dyp = Y - py;
        const dist = Math.sqrt(dxp * dxp + dyp * dyp) / w2;
        if (dist < 2.4) pk = Math.max(pk, pow(1 - dist / 2.4, 1.25) * (q ? 0.45 + 0.4 * (h >>> 24) / 255 : 1));
      }
      z += D * on * (0.42 * (1 - big) * pk * (0.7 + 0.45 * rough) + 0.26 * big * ring * (0.6 + 0.6 * rough));
      const hum = smooth(0.18, 0.6, r + 0.25 * noise(X * 2.2, Y * 2.2, k.ph, I + 11)) * smooth(0.9, 0.7, r);
      if (det > 0) {
        z += D * det * cx * hum
          * (0.011 * noise(X * 16, Y * 16, k.ph, I + 12) + 0.007 * noise(X * 37, Y * 37, k.ph, I + 13));
      }
    } else if (det > 0) {
      z += D * det * 0.02 * noise(ca * 7, sa * 7, r * 1.5, I + 14) * smooth(0.2, 0.7, r) * smooth(1, 0.9, r);
    }
  } else {
    z = H * (1 / (r * r * r) - REACH_INV3) / (1 - REACH_INV3);
    if (det > 0 && r < RIM_DETAIL_TO) {
      const l = log2(r);
      z += H * det * (1 - smooth(1.6, RIM_DETAIL_TO, r)) * smooth(1, 1.12, r)
        * (0.12 * noise(ca * 9, sa * 9, l * 5 + k.ph, I + 15) + 0.08 * noise(ca * 21, sa * 21, l * 7, I + 16)) / r;
    }
    if (k.sheets && det > 0) {
      // source: Mouginis-Mark & Baloga 2006 (SEARCH), fluidized ejecta ramparts 20-180 m
      const cusp = (n: number, q: number) => {
        const v = noise(ca * n, sa * n, k.ph + q, I + 30);
        return Math.sqrt(v * v + 0.02);
      };
      let y = 0;
      for (let q = 0; q < k.sheets; q++) {
        const far = (q ? 1.55 : 2.15)
          + 0.26 * noise(ca * 1.3, sa * 1.3, k.ph + q, I + 31)
          - 0.3 * (cusp(2.6, q) - 0.8) * (q ? 0.6 : 1)
          - 0.1 * (cusp(7, q) - 0.8);
        const Hr = Math.min(180, Math.max(20, 0.2 * H)) * (q ? 1.25 : 1)
          * sat(0.75 + 0.35 * noise(ca * 4, sa * 4, k.ph + q, I + 32));
        const aOff = far - r;
        const sheet = 0.3 * Hr * smooth(-0.012, 0.03, aOff);
        const ridgeArg = aOff / 0.13;
        const ridge = Hr * (aOff > 0 ? exp(-(ridgeArg * ridgeArg)) * smooth(-0.035, 0.03, aOff) : smooth(-0.035, 0.03, aOff));
        y = Math.max(y, 0) + sheet + ridge * 0.85;
      }
      z = z * (1 - 0.35 * smooth(1.05, 1.4, r)) + y * smooth(1.02, 1.3, r)
        + 0.05 * Math.min(H, 400) * smooth(1.1, 1.3, r) * smooth(2.2, 1.5, r)
        * noise(ca * 24, sa * 24, r * 0.8 + k.ph, I + 33) * shown(k.R * 0.2, texel);
    }
    if (basin > 0) {
      const basinArg = (r - 1.42 - 0.05 * noise(ca * 2, sa * 2, k.ph, I + 17)) / 0.07;
      z += basin * H * 0.55
        * exp(-(basinArg * basinArg))
        * sat(0.6 + 0.5 * noise(ca * 5, sa * 5, k.ph, I + 18));
    }
  }
  if (k.fill > 0) {
    const level = H - D * (1 - k.fill), q = 0.06 * D, dz = z - level;
    z = 0.5 * (z + level + Math.sqrt(dz * dz + q * q)) - 0.5 * q;
    if (z > 0) {
      z *= 1 - k.fill * sat(
        0.8 + 0.6 * noise(ca * 2.2, sa * 2.2, k.ph, I + 23) + 0.35 * noise(ca * 6, sa * 6, k.ph, I + 24),
      );
    }
  }
  const worn = sat((1 - f) * 1.25);
  const sr = r / 0.8, s = sr * sr;
  const old = worn > 0 ? -(1 - s) * exp(-s) * D * (1 - 0.35 * k.complex) : 0;
  g.h += w * f * (z * (1 - worn) + old * worn);
  if (r > 0.8 && g.rubble !== undefined) {
    g.rubble = Math.max(
      g.rubble,
      w * f * (1 - k.fill) * smooth(0.8, 0.97, r)
        * smooth(2, 1.05, r + 0.25 * noise(ca * 5, sa * 5, k.ph, I + 25) * (r - 0.8)),
    );
  }
  if (r < 1.6) {
    const c = (1 - smooth(1.0, 1.6, r)) * w;
    g.cover.push(c, k.n1);
    g.n1 = g.n1 + (Math.min(g.n1, k.n1) - g.n1) * c;
  }
  if (k.fresh > 0.02) {
    r = r0;
    const ray = r < 1.1 ? 1
      : 0.5 + 0.5 * noise(ca * 6, sa * 6, k.ph + r * 0.25, I) + 0.2 * noise(ca * 17, sa * 17, k.ph + r * 0.6, I + 20);
    g.fresh += w * k.fresh
      * (r < 1 ? 1 : (r < 1.1 ? 1 : mix(0.25, 1, smooth(0.35, 0.8, ray))) * pow(r, -2.2) * (1 - smooth(2.2, REACH, r)));
  }
}

let ax: Vector3 = [0, 0, 0], lastA = 0, lastK: Crater | null = null, lx = 0, ly = 0, lz = 0;

let lastRadiusOf = len;
export function craterAngle(k: Crater, v: Vector3, radiusOf = len): number {
  if (radiusOf === lastRadiusOf && k === lastK && v[0] === lx && v[1] === ly && v[2] === lz) return lastA;
  lastRadiusOf = radiusOf;
  lastK = k; lx = v[0]; ly = v[1]; lz = v[2];
  const n = k.c, rl = radiusOf(n);
  const e = hypot(n[0], n[1]) || 1;
  ax = [-n[1] / e, n[0] / e, 0];
  const ny: Vector3 = [-n[2] * n[0] / (e * rl), -n[2] * n[1] / (e * rl), e / rl];
  lastA = atan2(dot(v, ny), dot(v, ax));
  return lastA;
}

const slopeMemo = new Map<CraterLaw, Map<number, Map<number, number>>>();

export function lostCraterSlope(texel: number, n1: number, l: CraterLaw): number {
  if (n1 <= 1e-9) return 0;
  let memo = slopeMemo.get(l);
  if (!memo) slopeMemo.set(l, memo = new Map());
  let row = memo.get(texel);
  if (!row) memo.set(texel, row = new Map());
  const x = log(n1) / 0.03, i = Math.floor(x);
  const at = (k: number) => {
    let v = row!.get(k);
    if (v === undefined) row!.set(k, v = lostSlope(texel, exp(k * 0.03), l));
    return v;
  };
  return mix(at(i), at(i + 1), x - i);
}

function lostSlope(texel: number, n1: number, l: CraterLaw): number {
  let s = 0;
  for (let D = two(Math.floor(log2(texel * 4))); D >= Math.max(l.dmin, 0.02); D /= 2) {
    const w = shown(1.35 * D, texel), n = density(D, n1, l);
    const sh = shape(1.35 * D, l), rd = 0.68 * D, sl = sh.depth / rd;
    s += (1 - w * w) * Math.min(1, n * Math.PI * rd * rd) * 0.35 * sl * sl;
  }
  return s;
}

export function stampPatchCraters<T extends CraterGround>(
  craters: Crater[],
  p: Vector3,
  texel: number,
  g: T,
  base: number,
  stampFn: (k: Crater, d: number, along: Vector3, texel: number, g: T, base: number) => void,
  from = -1,
  to = 1e30,
): void {
  for (const k of craters) {
    if (k.n1 <= from || k.n1 > to) continue;
    const dx = p[0] - k.c[0], dy = p[1] - k.c[1], dz = p[2] - k.c[2];
    const q = dx * dx + dy * dy + dz * dz;
    if (q < REACH * REACH * k.R * k.R) stampFn(k, Math.sqrt(q), [dx, dy, dz], texel, g, base);
  }
}
