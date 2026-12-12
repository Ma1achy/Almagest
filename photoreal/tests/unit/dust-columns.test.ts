import { sampleDust } from './dust-wgsl';
import { cameraRotationMatrix, defaultCamera } from '../../src/rosse-core/camera';
import { CameraStarfieldRefiner } from '../../src/photometric/subsystems/camera-starfield';
import { tierBudgets } from '../../src/photometric/subsystems/galaxy-field';
import { it, expect } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { quatToMat3 } from '../../src/photometric/scene/deformation';
import {
  metaArchetype,
  metaProvenance,
  metaFlags,
  SplatFlags,
  Word,
  RADIATIVE_SPLAT_3D_FLOATS,
  SplatArchetype,
} from '../../src/photometric/types';

// Read the actual packed scene, including half-precision optical depths.
const seed = 628;
const scene = generateProceduralSplats({ ...PRESETS.spiral, seed });
const camera = defaultCamera(512, 512);
camera.mode = 'fly';
camera.flyPos = [1.88, -0.36, 0.018];
camera.flyQuat = [-0.5424252, -0.4484119, -0.4526484, 0.54755];
camera.fovYDeg = 68;
camera.nearClip = 0.012;
const pixelScale = (2 * Math.tan((camera.fovYDeg * Math.PI) / 360)) / camera.height;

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
  phase: number;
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
    // Match the stable phase key in tile-cull-count, even for moving octree slots.
    const seedId = words[o + Word.seed_id]!;
    const id = metaProvenance(meta) >= 2 ? seedId : index;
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
      phase: (seedId ^ (Math.imul(id, 747796405) + seed)) >>> 0,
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
function av(degrees: number, records = clouds, resolved = false) {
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
  return integrate(
    records,
    resolved,
    eyeZ,
    near,
    end,
    pixelScale,
    (-eyeX * Math.cos(b)) / radius,
    (-eyeY * Math.cos(b)) / radius,
    Math.sin(b),
  );
}

function integrate(
  records: Cloud[],
  resolved: boolean,
  eyeZ: number,
  near: number,
  end: number,
  angularPixel: number,
  dx: number,
  dy: number,
  dz: number,
) {
  const [eyeX, eyeY] = camera.flyPos!;
  const R = new Float64Array(9);
  const origin = new Float64Array(3);
  const direction = new Float64Array(3);
  let tau = 0;
  const samples: number[] = [];
  for (const { x, y, z, qx, qy, qz, qw, sx, sy, sz, tauV0, phase, detail } of records) {
    quatToMat3(qx, qy, qz, qw, R);
    let oo = 0,
      dd = 0,
      od = 0;
    for (const [i, s] of [sx, sy, sz].entries()) {
      const o = ((eyeX - x) * R[i]! + (eyeY - y) * R[i + 3]! + (eyeZ - z) * R[i + 6]!) / s;
      const d = (dx * R[i]! + dy * R[i + 3]! + dz * R[i + 6]!) / s;
      origin[i] = o;
      direction[i] = d;
      oo += o * o;
      dd += d * d;
      od += o * d;
    }
    // Completing the square gives the closest approach and chord variance.
    const sigma = 1 / Math.sqrt(dd);
    const fraction = cdf(end / sigma + od * sigma) - cdf(near / sigma + od * sigma);
    const contribution =
      ((tauV0 * sigma) / Math.min(sx, sy, sz)) * Math.exp(-0.5 * (oo - (od * od) / dd)) * fraction;
    if (!resolved || contribution < 1e-5 || !detail) {
      tau += contribution;
      continue;
    }
    const t = -od / dd;
    // Send the same whitened closest point and unit direction as the
    // pinhole raster. Split the phase key to preserve all 32 bits in f32.
    for (let i = 0; i < 3; i++) samples.push(origin[i]! + t * direction[i]!);
    for (const d of direction) samples.push(d * sigma);
    samples.push(
      sx,
      sy,
      sz,
      phase >>> 16,
      phase & 65535,
      detail,
      t,
      contribution,
      Math.hypot(eyeX - x, eyeY - y, eyeZ - z),
    );
  }
  if (samples.length) {
    const count = samples.length / 15;
    const values = sampleDust(
      `
      for (var i = 0u; i < ${count}u; i++) {
        let o = i * 15u;
        let key = (u32(samples[o+9u]) << 16u) | u32(samples[o+10u]);
        result[i] = samples[o+13u] * dust_foreground(
          vec3f(samples[o], samples[o+1u], samples[o+2u]),
          vec3f(samples[o+3u], samples[o+4u], samples[o+5u]),
          vec3f(samples[o+6u], samples[o+7u], samples[o+8u]),
          phase_from_seed_u32(key), samples[o+11u], samples[o+14u], samples[o+12u], ${near}, ${angularPixel});
      }`,
      count,
      new Float32Array(samples),
    );
    tau += values.reduce((a, b) => a + b, 0);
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

it('resolves sparse S5 cores without adding a camera-dependent dust column', () => {
  const dynamic = cameraClouds();
  // Zero added extinction makes the result independent of every LOD weight.
  // The cores themselves are exercised below through the production shader.
  expect(dynamic).toHaveLength(0);
  const all = clouds.concat(dynamic);
  const resolved = (b: number) => av(b, all, true);
  const tau = (resolved(0) * Math.LN10) / 2.5;
  expect(tau).toBeGreaterThan(30);
  expect(tau).toBeLessThan(36);
  const half = (resolved(-90) + resolved(90)) / 2;
  expect(half).toBeGreaterThan(0.1);
  expect(half).toBeLessThan(0.15);
  const band = [20, 22, 24, 26, 28, 30].flatMap((b) => [resolved(b), resolved(-b)]);
  const mean = band.reduce((a, b) => a + b, 0) / band.length;
  expect(mean).toBeGreaterThan(0.3);
  expect(mean).toBeLessThan(0.5);
  expect(Math.min(...band)).toBeLessThan(0.1);
  expect(Math.max(...band)).toBeGreaterThan(1);
}, 60000);

it('leaves transmitting windows on both sides of the S5 dust lane', () => {
  // Average intensities after extinction. Exponentiating the mean column
  // would hide the bright gaps between optically thick filaments.
  const angles = [3.6, 3.8, 4, 4.2, 4.4].flatMap((b) => [b, -b]);
  const columns = angles.map((b) => av(b, clouds, true));
  const transmission = columns.reduce((sum, a) => sum + 10 ** (-0.4 * a), 0) / columns.length;
  // Round 4 transmitted 10.2% across these ten rays.
  expect(transmission).toBeGreaterThan(0.15);
  expect(columns.reduce((sum, a) => sum + a, 0) / columns.length).toBeGreaterThan(1.4);
}, 60000);

it('limits individual clouds to 4:1 while concentrating the inner arm shock', () => {
  const aspect = clouds.map(({ sx, sy, sz }) => Math.max(sx, sy, sz) / Math.min(sx, sy, sz));
  expect(Math.max(...aspect)).toBeLessThanOrEqual(4.00001);
  // The highest-detail population outside the nucleus traces the shock spine.
  // Its median face-on peak tau was 0.37 in round 3.
  const peaks = clouds
    .filter((c) => c.detail === 1.5 && Math.hypot(c.x, c.y) > 0.6)
    .map((c) => (c.tauV0 * c.sz) / Math.min(c.sx, c.sy, c.sz))
    .sort((a, b) => a - b);
  expect(peaks[Math.floor(peaks.length / 2)]).toBeGreaterThan(0.7);
});

it('keeps projected S5 sky structure nearly isotropic', () => {
  const rotation = cameraRotationMatrix(camera);
  // Compare adjacent rays in the same 512 px sky crop as the image check.
  // A_V differs from tau by a constant which cancels in the gradient ratio.
  const at = (x: number, y: number) => {
    const u = (x - camera.width / 2) * pixelScale;
    const v = (y - camera.height / 2) * pixelScale;
    const length = Math.hypot(u, v, 1);
    const axis = (i: number) =>
      (u * rotation[i]! + v * rotation[i + 3]! - rotation[i + 6]!) / length;
    return integrate(
      clouds,
      true,
      camera.flyPos![2],
      camera.nearClip! * length,
      Infinity,
      pixelScale / length,
      axis(0),
      axis(1),
      axis(2),
    );
  };
  let dx = 0,
    dy = 0;
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 12; i++) {
      const x = 50 + ((i + 0.5) * 410) / 12,
        y = 40 + ((j + 0.5) * 160) / 8;
      const value = at(x, y);
      dx += Math.abs(at(x + 1, y) - value);
      dy += Math.abs(at(x, y + 1) - value);
    }
  // Round 3 gave 1.53 on these same 96 triplets.
  expect(dy / dx).toBeGreaterThan(0.8);
  expect(dy / dx).toBeLessThan(1.25);
}, 60000);
