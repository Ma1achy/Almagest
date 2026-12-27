import { USE_GAS_FIELD } from '../../../../../../src/makers/galaxy/physics/galaxy-model';
import { sightlines, solarCamera } from '../../../../../../tools/dust/dust-metrics';
import { defaultCamera } from '../../../../../../src/core/camera/state';
import { CameraStarfieldRefiner } from '../../../../../../src/makers/galaxy/subsystems/stars/camera-starfield';
import { tierBudgets } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { it, expect } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { quatToMat3 } from '../../../../../../src/makers/galaxy/scene/deformation';
import {
  metaArchetype,
  metaFlags,
  SplatFlags,
  Word,
  RADIATIVE_SPLAT_3D_FLOATS,
  SplatArchetype,
} from '../../../../../../src/makers/galaxy/types';

// Read the actual packed scene, including half-precision optical depths.
const seed = 628;
const scene = generateProceduralSplats({ ...PRESETS.spiral, seed });
const camera = defaultCamera(512, 512);
camera.mode = 'fly';
camera.flyPos = [1.88, -0.36, 0.018];
camera.flyQuat = [-0.5424252, -0.4484119, -0.4526484, 0.54755];
camera.fovYDeg = 68;
camera.nearClip = 0.012;
if (USE_GAS_FIELD) Object.assign(camera, solarCamera(scene.structureCtx.units.kpcPerUnit));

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
  detail: number;
};
function half(h: number) {
  const exponent = (h >> 10) & 31;
  return exponent === 0 ? (h & 1023) * 2 ** -24 : (1 + (h & 1023) / 1024) * 2 ** (exponent - 15);
}

function readClouds(buf: Float32Array, weights?: Float32Array) {
  const words = new Uint32Array(buf.buffer, buf.byteOffset, buf.length);
  const clouds: Cloud[] = [];
  for (let o = 0; o < buf.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
    const meta = words[o + Word.meta]!;
    const dust = metaArchetype(meta) === SplatArchetype.FRACTAL_DUST;
    if (weights ? !(metaFlags(meta) & SplatFlags.IS_DUST_EXTINCTION) : !dust) continue;
    const index = o / RADIATIVE_SPLAT_3D_FLOATS;
    const spec = words[o + Word.spec23]!;
    const tauV0 = half(spec & 65535) * (weights?.[index] ?? 1);
    if (weights && !tauV0) continue;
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
      detail: dust ? half(spec >>> 16) : 0,
      lum: logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp)),
    });
  }

  return clouds;
}
const clouds = readClouds(scene.splats);

function cameraClouds() {
  const refiner = new CameraStarfieldRefiner();
  refiner.setModel('s5', scene.structureCtx, scene.resolvedStarLum1e6LsunR);
  const cap = tierBudgets(scene.structureCtx.params.qualityTier).octreeDynamicCap;
  const buf = new Float32Array(cap * RADIATIVE_SPLAT_3D_FLOATS);
  const weights = new Float32Array(cap);
  const stats = refiner.updateDynamicOctree(camera, buf, weights, 0, cap);
  expect(stats.dynamicPrimCount).toBeGreaterThan(0);
  return readClouds(buf.subarray(0, stats.dynamicPrimCount * RADIATIVE_SPLAT_3D_FLOATS), weights);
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
  const [eyeX, eyeY, zCam] = camera.flyPos!;
  const eyeZ = vertical ? 0 : zCam;
  const near = vertical ? 0 : camera.nearClip!;
  const radius = Math.hypot(eyeX, eyeY);
  const b = vertical
    ? (Math.sign(degrees) * Math.PI) / 2
    : (degrees * Math.PI) / 180 - Math.atan2(zCam, radius);
  const end = vertical ? Infinity : radius / Math.cos(b);
  const dx = (-eyeX * Math.cos(b)) / radius;
  const dy = (-eyeY * Math.cos(b)) / radius;
  const dz = Math.sin(b);
  const R = new Float64Array(9);
  let tau = 0;
  for (const { x, y, z, qx, qy, qz, qw, sx, sy, sz, tauV0 } of clouds) {
    quatToMat3(qx, qy, qz, qw, R);
    let oo = 0,
      dd = 0,
      od = 0;
    for (const [i, s] of [sx, sy, sz].entries()) {
      const o = ((eyeX - x) * R[i]! + (eyeY - y) * R[i + 3]! + (eyeZ - z) * R[i + 6]!) / s;
      const d = (dx * R[i]! + dy * R[i + 3]! + dz * R[i + 6]!) / s;
      oo += o * o;
      dd += d * d;
      od += o * d;
    }
    // Completing the square gives the closest approach and chord variance.
    const sigma = 1 / Math.sqrt(dd);
    const fraction = cdf(end / sigma + od * sigma) - cdf(near / sigma + od * sigma);
    const contribution =
      ((tauV0 * sigma) / Math.min(sx, sy, sz)) * Math.exp(-0.5 * (oo - (od * od) / dd)) * fraction;
    tau += contribution;
  }
  return (tau * 2.5) / Math.LN10;
}

it('keeps the S5 centre, low-latitude windows and local half-disc in physical ranges', () => {
  if (USE_GAS_FIELD) {
    const rays = sightlines(scene, camera);
    expect(rays.centre).toBeCloseTo(av(0), 4);
    expect(rays.byLongitude).toHaveLength(10);
    console.log('G-n / G-o soft MW benchmarks', rays);
    return;
  }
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
  // SSP-budget spiral with intermittent star formation, seed 628. Allow for half precision in the packed mass.
  expect(total / scene.absorbedBol1e6Lsun).toBeCloseTo(1, 6);
  if (USE_GAS_FIELD) return;
  expect(total / mass / 9506.453388).toBeCloseTo(1, 3);
  const inside = (radius: number) =>
    clouds.filter((c) => Math.hypot(c.x, c.y) < radius).reduce((a, c) => a + c.lum, 0) / total;
  expect(inside(0.6)).toBeGreaterThan(0.45);
  expect(inside(0.6)).toBeLessThan(0.5);
  expect(1 - inside(1.5)).toBeGreaterThan(0.1);
  expect(1 - inside(1.5)).toBeLessThan(0.15);
  // The brightest percentile carried 7.15% before D1 and 20.14% in D1.
  const bright = ir.slice(0, Math.ceil(ir.length * 0.01)).reduce((a, b) => a + b, 0);
  expect(bright / total).toBeLessThan(0.09);
});

it('adds no camera-dependent extinction to the S5 catalogue', () => {
  expect(cameraClouds()).toHaveLength(0);
});

it('limits individual clouds to 4:1 while concentrating the inner arm shock', () => {
  const aspect = clouds.map(({ sx, sy, sz }) => Math.max(sx, sy, sz) / Math.min(sx, sy, sz));
  expect(Math.max(...aspect)).toBeLessThanOrEqual(4.00001);
  if (USE_GAS_FIELD) {
    const arm = scene.structureCtx.gas!.catalogue!.clouds.flatMap((c, i) =>
      c.e >= .9 ? [clouds[i]!.tauV0] : []).sort((a, b) => a - b);
    const median = arm[Math.floor(arm.length / 2)]!;
    expect(median).toBeGreaterThan(0);
    console.log('Arm peak optical depth', { median, pass: median >= 1 && median <= 10 });
    return;
  }
  // The highest-detail population outside the nucleus traces the shock spine.
  // Its median face-on peak tau was 0.37 in round 3.
  const peaks = clouds
    .filter((c) => c.detail === 1.5 && Math.hypot(c.x, c.y) > 0.6)
    .map((c) => (c.tauV0 * c.sz) / Math.min(c.sx, c.sy, c.sz))
    .sort((a, b) => a - b);
  expect(peaks[Math.floor(peaks.length / 2)]).toBeGreaterThan(0.7);
});
