import { it, expect } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { quatToMat3 } from '../../src/photometric/scene/deformation';
import {
  metaArchetype,
  Word,
  RADIATIVE_SPLAT_3D_FLOATS,
  SplatArchetype,
} from '../../src/photometric/types';

// Read the actual packed scene, including half-precision optical depths.
const scene = generateProceduralSplats({ ...PRESETS.spiral, seed: 628 });
const buf = scene.splats;
const words = new Uint32Array(buf.buffer, buf.byteOffset, buf.length);
type Cloud = {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  tauV0: number;
  lum: number;
};
const clouds: Cloud[] = [];
for (let o = 0; o < buf.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
  if (metaArchetype(words[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
  const h = words[o + Word.spec23]! & 65535;
  const exponent = (h >> 10) & 31;
  const tauV0 =
    exponent === 0 ? (h & 1023) * 2 ** -24 : (1 + (h & 1023) / 1024) * 2 ** (exponent - 15);
  const logAmp = buf[o + Word.log_amp]!;
  clouds.push({
    x: buf[o]!,
    y: buf[o + 1]!,
    z: buf[o + 2]!,
    sx: buf[o + Word.scale]!,
    sy: buf[o + Word.scale + 1]!,
    sz: buf[o + Word.scale + 2]!,
    qx: buf[o + Word.quat]!,
    qy: buf[o + Word.quat + 1]!,
    qz: buf[o + Word.quat + 2]!,
    qw: buf[o + Word.quat + 3]!,
    tauV0,
    lum: logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp)),
  });
}

// Standard normal CDF (Abramowitz & Stegun 26.2.17).
function cdf(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail =
    (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x < 0 ? tail : 1 - tail;
}

// Integrate the Gaussian envelopes along the finite S5 foreground segment.
// The camera sits above the plane, so the central ray slopes down to the origin.
function av(degrees: number) {
  const vertical = Math.abs(degrees) === 90;
  // The half-disc reference starts at the midplane without camera clipping.
  const eyeZ = vertical ? 0 : 0.018;
  const near = vertical ? 0 : 0.012;
  const radius = Math.hypot(1.88, -0.36);
  const b = vertical
    ? (Math.sign(degrees) * Math.PI) / 2
    : (degrees * Math.PI) / 180 - Math.atan2(0.018, radius);
  const end = vertical ? Infinity : radius / Math.cos(b);
  const R = new Float64Array(9);
  let tau = 0;
  for (const { x, y, z, qx, qy, qz, qw, sx, sy, sz, tauV0 } of clouds) {
    quatToMat3(qx, qy, qz, qw, R);
    let oo = 0,
      dd = 0,
      od = 0;
    for (const [i, s] of [sx, sy, sz].entries()) {
      const radial = (-1.88 * R[i]! + 0.36 * R[i + 3]!) / radius;
      const o = ((1.88 - x) * R[i]! + (-0.36 - y) * R[i + 3]! + (eyeZ - z) * R[i + 6]!) / s;
      const d = (Math.cos(b) * radial + Math.sin(b) * R[i + 6]!) / s;
      oo += o * o;
      dd += d * d;
      od += o * d;
    }
    // Completing the square gives the closest approach and chord variance.
    const sigma = 1 / Math.sqrt(dd);
    const fraction = cdf(end / sigma + od * sigma) - cdf(near / sigma + od * sigma);
    tau +=
      ((tauV0 * sigma) / Math.min(sx, sy, sz)) * Math.exp(-0.5 * (oo - (od * od) / dd)) * fraction;
  }
  return (tau * 2.5) / Math.LN10;
}

it('keeps the S5 centre, low-latitude windows and local half-disc in physical ranges', () => {
  expect(av(0)).toBeGreaterThan(25);
  expect(av(0)).toBeLessThan(35);
  // Compare the two-sided mean with the low-extinction window benchmark.
  // The observer's positive z offset makes the two hemispheres unequal.
  const window = (av(4) + av(-4)) / 2;
  expect(window).toBeGreaterThan(1.5);
  expect(window).toBeLessThan(2);
  for (const sign of [-1, 1]) {
    const columns = [2, 5, 10, 20, 90].map((b) => av(sign * b));
    expect(columns).toEqual([...columns].sort((a, b) => b - a));
    expect(columns[0]).toBeLessThan(8);
    expect(columns[3]).toBeLessThan(0.6);
    expect(columns[4]).toBeGreaterThan(0.1);
    expect(columns[4]).toBeLessThan(0.15);
  }
});

it('conserves absorbed IR luminosity per unit dust mass without concentrating it in a few clouds', () => {
  const mass = clouds.reduce(
    (sum, c) => sum + (c.tauV0 * c.sx * c.sy * c.sz) / Math.min(c.sx, c.sy, c.sz),
    0,
  );
  const ir = clouds.map((c) => c.lum).sort((a, b) => b - a);
  const total = ir.reduce((a, b) => a + b, 0);
  // 268ed1a spiral, seed 628. Allow for half precision in the packed mass.
  expect(total / scene.absorbedBol1e6Lsun).toBeCloseTo(1, 6);
  expect(total / mass / 19672.517875).toBeCloseTo(1, 3);
  // The brightest percentile carried 7.15% before D1 and 20.14% in D1.
  const bright = ir.slice(0, Math.ceil(ir.length * 0.01)).reduce((a, b) => a + b, 0);
  expect(bright / total).toBeLessThan(0.09);
});
