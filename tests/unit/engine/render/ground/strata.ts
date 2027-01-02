// source: photo-real/src/{noise,rock,valley}.rs

export interface StrataUnit {
  readonly z: number;
  readonly thick: number;
  readonly slope: number;
  readonly bed: number;
  readonly vary: number;
  readonly hard: number;
  readonly kind: number;
}

export interface StrataBed {
  readonly z: number;
  readonly thick: number;
  readonly unit: number;
  readonly id: number;
}

export interface CarbonateStrata {
  readonly units: readonly StrataUnit[];
  readonly beds: readonly StrataBed[];
  readonly dip: number;
  readonly seed: number;
}

export function prHash(a: number, b: number, c: number, seed: number): number {
  let h = (
    Math.imul(a | 0, 0x8da6b343 | 0) ^
    Math.imul(b | 0, 0xd8163841 | 0) ^
    Math.imul(c | 0, 0xcb1ab31f | 0) ^
    Math.imul(seed >>> 0, 0x9e3779b9 | 0)
  ) >>> 0;
  h = Math.imul((h ^ (h >>> 15)) >>> 0, 0x2c1b3c6d) >>> 0;
  h = Math.imul((h ^ (h >>> 12)) >>> 0, 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

export function prBit(h: number, k: number): number {
  let x = ((h >>> 0) ^ ((Math.imul(k >>> 0, 0x9e3779b9 | 0) + 0x7f4a7c15) >>> 0)) >>> 0;
  x = Math.imul((x ^ (x >>> 16)) >>> 0, 0x45d9f3b) >>> 0;
  x = Math.imul((x ^ (x >>> 16)) >>> 0, 0x45d9f3b) >>> 0;
  return Math.fround((((x ^ (x >>> 16)) >>> 8) >>> 0) / 16777216);
}

export function prBell(h: number, k: number): number {
  return Math.fround((prBit(h, k) + prBit(h, k + 101) + prBit(h, k + 202) + prBit(h, k + 303) - 2) * 1.732);
}

function prGrad(h: number, x: number, y: number, z: number): number {
  switch (h & 15) {
    case 0: case 12: return x + y;
    case 1: case 13: return y - x;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x + z;
    case 5: return z - x;
    case 6: return x - z;
    case 7: return -x - z;
    case 8: return y + z;
    case 9: case 14: return z - y;
    case 10: return y - z;
    default: return -y - z;
  }
}

export function prGradNoise(px: number, py: number, pz: number, seed: number): number {
  const i = Math.floor(px), j = Math.floor(py), k = Math.floor(pz);
  const x = px - i, y = py - j, z = pz - k;
  const q = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = q(x), v = q(y), w = q(z);
  const g = (a: number, b: number, c: number) => prGrad(prHash(i + a, j + b, k + c, seed) >>> 7, x - a, y - b, z - c);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return lerp(
    lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v),
    lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v),
    w,
  );
}

export function prFbm(px: number, py: number, pz: number, h: number, fp: number, seed: number): number {
  let x = px, y = py, z = pz;
  let a = 1, l = 1, o = 0;
  for (let k = 0; k < 14; k++) {
    if (l < 2 * fp) break;
    const w = Math.max(0, Math.min(1, l / (2 * fp) - 1));
    o += a * w * prGradNoise(x, y, z, seed + k);
    a *= h;
    l *= 0.5;
    const nx = x * 1.62 + y * 1.17 + 3.71;
    const ny = y * 1.62 - x * 1.17 + 1.37;
    const nz = z * 2.0 + 5.13;
    x = nx; y = ny; z = nz;
  }
  return o;
}

export function prRidge(px: number, py: number, pz: number, h: number, n: number, seed: number): number {
  let x = px, y = py, z = pz;
  let a = 1, o = 0, t = 0, w = 1;
  for (let k = 0; k < n; k++) {
    const g = prGradNoise(x, y, z, seed + k);
    const r0 = Math.max(0, 1 - Math.sqrt(g * g + 0.006) * 1.6);
    const r = r0 * r0;
    o += a * r * w;
    t += a;
    w = Math.max(0, Math.min(1, r * 1.6));
    a *= h;
    const nx = x * 1.62 + y * 1.17 + 3.71;
    const ny = y * 1.62 - x * 1.17 + 1.37;
    const nz = z * 2.0 + 5.13;
    x = nx; y = ny; z = nz;
  }
  return o / t;
}

export function prCrest2(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  let b = 9;
  for (let q = -2; q <= 2; q++) {
    for (let a = -2; a <= 2; a++) {
      const h = prHash(i + a, j + q, 3, seed);
      const dx = i + a + prBit(h, 1) - x;
      const dy = j + q + prBit(h, 2) - y;
      const v = dx * dx + dy * dy + 0.45 * prBit(h, 3);
      if (v < b) b = v;
    }
  }
  return Math.max(0, Math.min(1.2, b - 0.2));
}

export function prSmooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function buildCarbonateStrata(
  seed: number,
  dip: number,
  loM: number,
  hiM: number,
  big: number,
  lean = 0,
): CarbonateStrata {
  const units: StrataUnit[] = [];
  const beds: StrataBed[] = [];
  let z = Math.fround(loM);
  let last = 9;
  let i = 0;
  const fBig = Math.fround(big);
  const fHi = Math.fround(hiM);

  while (z < fHi) {
    const h = prHash(i, 71, 0, seed);
    const r = prBit(h, 1);
    let kind: number;
    if (last === 2) kind = r < 0.55 ? 0 : 1;
    else if (last === 0) kind = r < 0.45 ? 2 : 1;
    else if (r < 0.42) kind = 0;
    else if (r < 0.7) kind = 2;
    else kind = 1;

    const q = Math.fround(Math.exp(Math.fround(0.65 * prBell(h, 2))));
    let thick: number, slope: number, bed: number, vary: number, hard: number;
    if (kind === 0) {
      thick = Math.fround(Math.fround(62 * q) * fBig);
      slope = 1.52;
      bed = Math.fround(4.6 * fBig);
      vary = 0.8;
      hard = 1.0;
    } else if (kind === 1) {
      thick = Math.fround(Math.fround(24 * q) * fBig);
      slope = 1.12;
      bed = Math.fround(0.9 * fBig);
      vary = 0.7;
      hard = 0.6;
    } else {
      thick = Math.fround(Math.fround(13 * q) * fBig);
      slope = 0.70;
      bed = Math.fround(0.22 * fBig);
      vary = 0.6;
      hard = 0.15;
    }
    const unitSlope = Math.fround(slope + Math.fround(0.05 * prBell(h, 3)) - lean);
    const unitIdx = units.length;
    units.push({ z, thick, slope: unitSlope, bed, vary, hard, kind });

    let y = z;
    let k = 0;
    const zTop = Math.fround(z + thick);
    while (y < zTop) {
      const g = prHash(i, k, 5, seed);
      const raw = Math.fround(bed * Math.fround(Math.exp(Math.fround(vary * prBell(g, 1)))));
      const t = Math.max(0.02, Math.min(raw, Math.fround(zTop - y)));
      beds.push({ z: y, thick: t, unit: unitIdx, id: g });
      y = Math.fround(y + t);
      k++;
    }
    z = zTop;
    last = kind;
    i++;
  }
  return { units, beds, dip, seed };
}
