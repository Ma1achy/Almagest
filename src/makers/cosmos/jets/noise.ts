import { latticeGas } from '../../../core/random/lattice.twin';
import type { Vec3 } from '../../../core/physics/frames/coordinates';

export interface NoiseSample {
  readonly value: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
}

export interface NoiseTriple {
  readonly a: NoiseSample;
  readonly b: NoiseSample;
  readonly c: NoiseSample;
}

export interface DomainWarp {
  readonly point: Vec3;
  readonly jacobian: readonly [
    number, number, number,
    number, number, number,
    number, number, number,
  ];
}

// source: jets-nuclei/noise.py GR, 1024 sphere-normalised triples of gradient vectors with norm 1.6.
const GRAD_NORM = 1.6;
const INV_U32 = 1 / 4294967296;
const GRAD_TABLE = (() => {
  const table = new Float64Array(1024 * 9);
  for (let row = 0; row < 1024; row++) {
    for (let vec = 0; vec < 3; vec++) {
      const w0 = latticeGas(row, vec * 3, 2026, 1223);
      const w1 = latticeGas(row, vec * 3 + 1, 2026, 1223);
      const z = (w0 * INV_U32) * 2 - 1;
      const phi = (w1 * INV_U32) * 2 * Math.PI;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      const base = row * 9 + vec * 3;
      table[base] = r * Math.cos(phi) * GRAD_NORM;
      table[base + 1] = r * Math.sin(phi) * GRAD_NORM;
      table[base + 2] = z * GRAD_NORM;
    }
  }
  return table;
})();

function fade5(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function fade5Slope(t: number): number {
  const u = t - 1;
  return 30 * t * t * u * u;
}

export function hashUnit(i: number, j: number, k: number, seed: number): number {
  return latticeGas(i | 0, j | 0, k | 0, seed | 0) * INV_U32;
}

export function hashPixel(ix: number, iy: number, seed: number): number {
  return hashUnit(ix, iy, 77, seed);
}

// source: jets-nuclei/noise.py gnoise, C2 quintic gradient noise value only (zero heap allocations).
export function gradNoiseValue3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fade5(fx), uy = fade5(fy), uz = fade5(fz);
  let value = 0;
  for (let corner = 0; corner < 8; corner++) {
    const a = corner & 1, b = (corner >> 1) & 1, c = corner >> 2;
    const base = (latticeGas(ix + a, iy + b, iz + c, seed) & 1023) * 9;
    const wx = a ? ux : 1 - ux;
    const wy = b ? uy : 1 - uy;
    const wz = c ? uz : 1 - uz;
    const proj = GRAD_TABLE[base]! * (fx - a) + GRAD_TABLE[base + 1]! * (fy - b) + GRAD_TABLE[base + 2]! * (fz - c);
    value += wx * wy * wz * proj;
  }
  return value;
}

// source: jets-nuclei/noise.py gnoise, C2 quintic gradient noise with analytic partial derivatives.
export function gradNoise3(x: number, y: number, z: number, seed: number): NoiseSample {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fade5(fx), uy = fade5(fy), uz = fade5(fz);
  const dux = fade5Slope(fx), duy = fade5Slope(fy), duz = fade5Slope(fz);
  let value = 0, dx = 0, dy = 0, dz = 0;
  for (let corner = 0; corner < 8; corner++) {
    const a = corner & 1, b = (corner >> 1) & 1, c = corner >> 2;
    const base = (latticeGas(ix + a, iy + b, iz + c, seed) & 1023) * 9;
    const px = GRAD_TABLE[base]!, py = GRAD_TABLE[base + 1]!, pz = GRAD_TABLE[base + 2]!;
    const wx = a ? ux : 1 - ux, dwx = a ? dux : -dux;
    const wy = b ? uy : 1 - uy, dwy = b ? duy : -duy;
    const wz = c ? uz : 1 - uz, dwz = c ? duz : -duz;
    const proj = px * (fx - a) + py * (fy - b) + pz * (fz - c);
    const weight = wx * wy * wz;
    value += weight * proj;
    dx += weight * px + dwx * wy * wz * proj;
    dy += weight * py + wx * dwy * wz * proj;
    dz += weight * pz + wx * wy * dwz * proj;
  }
  return { value, dx, dy, dz };
}

// source: jets-nuclei/noise.py gnoise3, writes three shared-corner gradient noise values (no derivatives) into out[0..2].
export function gradNoiseValue3x3Into(x: number, y: number, z: number, seed: number, out: Float64Array): void {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fade5(fx), uy = fade5(fy), uz = fade5(fz);
  let a0 = 0, b0 = 0, c0 = 0;
  for (let corner = 0; corner < 8; corner++) {
    const ox = corner & 1, oy = (corner >> 1) & 1, oz = corner >> 2;
    const base = (latticeGas(ix + ox, iy + oy, iz + oz, seed) & 1023) * 9;
    const wx = ox ? ux : 1 - ux;
    const wy = oy ? uy : 1 - uy;
    const wz = oz ? uz : 1 - uz;
    const rx = fx - ox, ry = fy - oy, rz = fz - oz;
    const weight = wx * wy * wz;
    a0 += weight * (GRAD_TABLE[base]! * rx + GRAD_TABLE[base + 1]! * ry + GRAD_TABLE[base + 2]! * rz);
    b0 += weight * (GRAD_TABLE[base + 3]! * rx + GRAD_TABLE[base + 4]! * ry + GRAD_TABLE[base + 5]! * rz);
    c0 += weight * (GRAD_TABLE[base + 6]! * rx + GRAD_TABLE[base + 7]! * ry + GRAD_TABLE[base + 8]! * rz);
  }
  out[0] = a0; out[1] = b0; out[2] = c0;
}

// source: jets-nuclei/noise.py gnoise3, writes three shared-corner gradient noises with exact derivatives into out[0..11].
export function gradNoise3x3Into(x: number, y: number, z: number, seed: number, out: Float64Array): void {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fade5(fx), uy = fade5(fy), uz = fade5(fz);
  const dux = fade5Slope(fx), duy = fade5Slope(fy), duz = fade5Slope(fz);
  let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
  let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
  for (let corner = 0; corner < 8; corner++) {
    const ox = corner & 1, oy = (corner >> 1) & 1, oz = corner >> 2;
    const base = (latticeGas(ix + ox, iy + oy, iz + oz, seed) & 1023) * 9;
    const ax = GRAD_TABLE[base]!, ay = GRAD_TABLE[base + 1]!, az = GRAD_TABLE[base + 2]!;
    const bx = GRAD_TABLE[base + 3]!, by = GRAD_TABLE[base + 4]!, bz = GRAD_TABLE[base + 5]!;
    const gx = GRAD_TABLE[base + 6]!, gy = GRAD_TABLE[base + 7]!, gz = GRAD_TABLE[base + 8]!;
    const wx = ox ? ux : 1 - ux, dwx = ox ? dux : -dux;
    const wy = oy ? uy : 1 - uy, dwy = oy ? duy : -duy;
    const wz = oz ? uz : 1 - uz, dwz = oz ? duz : -duz;
    const rx = fx - ox, ry = fy - oy, rz = fz - oz;
    const weight = wx * wy * wz;
    const wxGrad = dwx * wy * wz, wyGrad = wx * dwy * wz, wzGrad = wx * wy * dwz;
    const qa = ax * rx + ay * ry + az * rz;
    a0 += weight * qa; a1 += weight * ax + wxGrad * qa; a2 += weight * ay + wyGrad * qa; a3 += weight * az + wzGrad * qa;
    const qb = bx * rx + by * ry + bz * rz;
    b0 += weight * qb; b1 += weight * bx + wxGrad * qb; b2 += weight * by + wyGrad * qb; b3 += weight * bz + wzGrad * qb;
    const qc = gx * rx + gy * ry + gz * rz;
    c0 += weight * qc; c1 += weight * gx + wxGrad * qc; c2 += weight * gy + wyGrad * qc; c3 += weight * gz + wzGrad * qc;
  }
  out[0] = a0; out[1] = a1; out[2] = a2; out[3] = a3;
  out[4] = b0; out[5] = b1; out[6] = b2; out[7] = b3;
  out[8] = c0; out[9] = c1; out[10] = c2; out[11] = c3;
}

const SCRATCH_TRIPLE = new Float64Array(12);

// source: jets-nuclei/noise.py gnoise3, three shared-corner gradient noises with exact derivatives.
export function gradNoise3x3(x: number, y: number, z: number, seed: number): NoiseTriple {
  gradNoise3x3Into(x, y, z, seed, SCRATCH_TRIPLE);
  return {
    a: { value: SCRATCH_TRIPLE[0]!, dx: SCRATCH_TRIPLE[1]!, dy: SCRATCH_TRIPLE[2]!, dz: SCRATCH_TRIPLE[3]! },
    b: { value: SCRATCH_TRIPLE[4]!, dx: SCRATCH_TRIPLE[5]!, dy: SCRATCH_TRIPLE[6]!, dz: SCRATCH_TRIPLE[7]! },
    c: { value: SCRATCH_TRIPLE[8]!, dx: SCRATCH_TRIPLE[9]!, dy: SCRATCH_TRIPLE[10]!, dz: SCRATCH_TRIPLE[11]! },
  };
}

// source: jets-nuclei/noise.py fbm, rotated octave stack normalised to unit variance.
export function fbmNoise3(x: number, y: number, z: number, seed: number, octaves: number, gain: number): number {
  let sum = 0, amp = 1, norm = 0;
  let px = x, py = y, pz = z;
  for (let octave = 0; octave < octaves; octave++) {
    sum += amp * gradNoiseValue3(px, py, pz, seed + octave * 17);
    norm += amp * amp;
    amp *= gain;
    const nx = 1.21 * px + 1.67 * py + 0.31 * pz + 3.7;
    const ny = -1.55 * px + 1.33 * py + 0.52 * pz + 1.9;
    const nz = 0.31 * px - 0.72 * py + 1.96 * pz + 7.1;
    px = nx; py = ny; pz = nz;
  }
  return norm > 0 ? sum / Math.sqrt(norm) : 0;
}

// source: jets-nuclei/noise.py warp, writes warped point [0..2] and row-major Jacobian [3..11] into out.
export function domainWarp3Into(u0: number, u1: number, u2: number, seed: number, amplitude: number, out: Float64Array): void {
  gradNoise3x3Into(u0, u1, u2, seed, SCRATCH_TRIPLE);
  out[0] = u0 + amplitude * SCRATCH_TRIPLE[0]!;
  out[1] = u1 + amplitude * SCRATCH_TRIPLE[4]!;
  out[2] = u2 + amplitude * SCRATCH_TRIPLE[8]!;
  out[3] = 1 + amplitude * SCRATCH_TRIPLE[1]!;
  out[4] = amplitude * SCRATCH_TRIPLE[2]!;
  out[5] = amplitude * SCRATCH_TRIPLE[3]!;
  out[6] = amplitude * SCRATCH_TRIPLE[5]!;
  out[7] = 1 + amplitude * SCRATCH_TRIPLE[6]!;
  out[8] = amplitude * SCRATCH_TRIPLE[7]!;
  out[9] = amplitude * SCRATCH_TRIPLE[9]!;
  out[10] = amplitude * SCRATCH_TRIPLE[10]!;
  out[11] = 1 + amplitude * SCRATCH_TRIPLE[11]!;
}

// source: jets-nuclei/noise.py warp, domain displacement with exact 3x3 Jacobian.
export function domainWarp3(u0: number, u1: number, u2: number, seed: number, amplitude: number): DomainWarp {
  const g = gradNoise3x3(u0, u1, u2, seed);
  return {
    point: [u0 + amplitude * g.a.value, u1 + amplitude * g.b.value, u2 + amplitude * g.c.value],
    jacobian: [
      1 + amplitude * g.a.dx, amplitude * g.a.dy, amplitude * g.a.dz,
      amplitude * g.b.dx, 1 + amplitude * g.b.dy, amplitude * g.b.dz,
      amplitude * g.c.dx, amplitude * g.c.dy, 1 + amplitude * g.c.dz,
    ],
  };
}

// source: jets-nuclei/field.py pull, exact cofactor-transpose pullback cof(J)^T B preserving div B = 0.
export function cofactorPullback(jacobian: DomainWarp['jacobian'], field: Vec3): Vec3 {
  const [a, b, c, d, e, f, g, h, i] = jacobian;
  const [b0, b1, b2] = field;
  return [
    b0 * (e * i - f * h) + b1 * (h * c - i * b) + b2 * (b * f - c * e),
    b0 * (f * g - d * i) + b1 * (i * a - g * c) + b2 * (c * d - a * f),
    b0 * (d * h - e * g) + b1 * (g * b - h * a) + b2 * (a * e - b * d),
  ];
}

// source: jets-nuclei/field.py pull, in-place cof(J)^T B for warp buffer W[3..11] and field buf[0..2].
export function cofactorPullbackInPlace(warpBuf: Float64Array, fieldBuf: Float64Array): void {
  const a = warpBuf[3]!, b = warpBuf[4]!, c = warpBuf[5]!;
  const d = warpBuf[6]!, e = warpBuf[7]!, f = warpBuf[8]!;
  const g = warpBuf[9]!, h = warpBuf[10]!, i = warpBuf[11]!;
  const b0 = fieldBuf[0]!, b1 = fieldBuf[1]!, b2 = fieldBuf[2]!;
  fieldBuf[0] = b0 * (e * i - f * h) + b1 * (h * c - i * b) + b2 * (b * f - c * e);
  fieldBuf[1] = b0 * (f * g - d * i) + b1 * (i * a - g * c) + b2 * (c * d - a * f);
  fieldBuf[2] = b0 * (d * h - e * g) + b1 * (g * b - h * a) + b2 * (a * e - b * d);
}

// source: jets-nuclei/noise.py tubes, writes divergence-free flux-tube B into out[0..2] and returns true if nonzero.
export function fluxTubeFieldInto(
  u0: number, u1: number, u2: number,
  seed: number, level: number, width: number, spread: number,
  out: Float64Array,
): boolean {
  gradNoise3x3Into(u0, u1, u2, seed, SCRATCH_TRIPLE);
  const pRaw = SCRATCH_TRIPLE[0]! / level;
  const qRaw = SCRATCH_TRIPLE[4]! / level;
  const ci = Math.floor(pRaw);
  const cj = Math.floor(qRaw);
  const p = pRaw - ci - 0.5 - 0.30 * (hashUnit(ci, cj, 77, seed + 1) - 0.5);
  const q = qRaw - cj - 0.5 - 0.30 * (hashUnit(ci, cj, 77, seed + 2) - 0.5);
  const edge = 1 - 3.6 * (p * p + q * q);
  if (edge <= 0) {
    out[0] = 0; out[1] = 0; out[2] = 0;
    return false;
  }
  const r2 = (p * p + q * q) / (width * width);
  const strength = Math.exp(-0.5 * r2) * edge * edge * Math.exp(
    spread * 2.2 * (
      hashUnit(ci, cj, 77, seed + 3) +
      hashUnit(ci, cj, 77, seed + 4) +
      hashUnit(ci, cj, 77, seed + 6) - 1.5
    ),
  );
  const a1 = SCRATCH_TRIPLE[1]!, a2 = SCRATCH_TRIPLE[2]!, a3 = SCRATCH_TRIPLE[3]!;
  const b1 = SCRATCH_TRIPLE[5]!, b2 = SCRATCH_TRIPLE[6]!, b3 = SCRATCH_TRIPLE[7]!;
  out[0] = strength * (a2 * b3 - a3 * b2);
  out[1] = strength * (a3 * b1 - a1 * b3);
  out[2] = strength * (a1 * b2 - a2 * b1);
  return true;
}

// source: jets-nuclei/noise.py tubes, divergence-free magnetic flux tubes B = f(psi1, psi2) (grad psi1 x grad psi2).
export function fluxTubeField(
  u0: number, u1: number, u2: number,
  seed: number, level: number, width: number, spread: number,
): Vec3 {
  const buf = new Float64Array(3);
  fluxTubeFieldInto(u0, u1, u2, seed, level, width, spread, buf);
  return [buf[0]!, buf[1]!, buf[2]!];
}
