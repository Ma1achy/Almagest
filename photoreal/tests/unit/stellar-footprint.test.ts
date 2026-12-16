import { expect, it } from 'vitest';
import { defaultSessionState } from '../../src/session/renderer-session';
import { erf } from '../../src/photometric/observe/psf';
import { StellarField } from '../../src/photometric/scene/stellar-footprint';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { fieldLF, stellarBins, SOLAR_R } from '../../src/photometric/scene/stellar-luminosity';
import { SIDE, splitCounts, StellarTree } from '../../src/photometric/scene/stellar-tree';
import { resolvedStarFracOf } from '../../src/photometric/scene/populations';

// Integrate the finite detector response including partial stars on both
// sides of the aperture. Interior stars have unit weight by partition of
// unity. Do not allocate the empty pixels of a trillion-pixel mosaic.
const radius = 11.5;
function enclosed(x: number, r: number) {
  if (Math.abs(x) < r - radius) return 1;
  if (Math.abs(x) > r + radius) return 0;
  let sum = 0;
  const k = Math.SQRT1_2 / 2;
  for (let p = Math.max(-r, Math.floor(x) - 12); p < Math.min(r, Math.floor(x) + 13); p++) {
    sum += 0.5 * (erf((p + 1 - x) * k) - erf((p - x) * k));
  }
  return sum;
}

it('conserves flux across a fixed off-axis sky aperture while the sensor pitch changes', () => {
  const { camera, params } = defaultSessionState(768, 640, 'spiral');
  Object.assign(camera, {
    orbitDistance: 20912.27087115975,
    panGal: [0.9499825198466845, 0.41990654392411064, 0],
    inclDeg: 22,
    azDeg: 18,
    paDeg: 0,
    sensorShortMm: 6.4,
    framingCrop: 1,
  });
  const data = generateProceduralSplats(params);
  const reserved = resolvedStarFracOf(params, data.structureCtx);
  const field = new StellarField();
  const bins = stellarBins(100, 10, 0, fieldLF(reserved));
  const tree = new StellarTree();
  // Independent fixed two-base-pixel aperture in an old Gaussian packet.
  // Include the PSF outside the aperture. Use the actual bin handoffs
  // from the full off-axis scene, without allocating a trillion pixels.
  const pitch = 0.45;
  let previous = 1;
  for (const zoom of [1, 100, 1000, 10000, 1000000]) {
    camera.focalLength_mm = 12798.309773149767 * zoom;
    const visible = field.project(data, camera, reserved);
    let flux = 0;
    for (const [i, bin] of bins.entries()) {
      let sum = 0;
      const fade = field.fades[i]!;
      const area = (erf(pitch * Math.SQRT1_2) / erf(4 * Math.SQRT1_2)) ** 2;
      if (fade)
        tree.visit(
          bin.n,
          981 + i,
          (x, y, _z, r, n) => {
            const extent = Math.max(Math.abs(x), Math.abs(y));
            if (extent - r > pitch * (1 + radius / zoom)) return false;
            if (extent + r < pitch * (1 - radius / zoom) && r <= pitch / 16) {
              // Interior nodes deposit all n stars. Midpoint quadrature
              // applies only to the extra smooth aperture gradient.
              sum += n * (1 + (0.03 * x - 0.02 * y) / pitch);
              return false;
            }
            return true;
          },
          (x, y) => {
            sum +=
              enclosed((x * zoom) / pitch, zoom) *
              enclosed((y * zoom) / pitch, zoom) *
              (1 + (0.03 * x - 0.02 * y) / pitch);
          },
        );
      flux += (bin.lum / 100) * ((1 - fade) * bin.n + (fade * sum) / area);
    }
    console.log({ zoom, unresolved: field.residual, visible, flux });
    expect(Math.abs(flux - 1)).toBeLessThan(0.01);
    expect(field.residual).toBeLessThanOrEqual(previous);
    previous = field.residual;
  }
  expect(previous).toBeLessThan(1e-7);
});

it('integrates a translated detector PSF even at integer pixel phase', () => {
  for (let t = 0; t < 1; t += 1 / 32) {
    expect(enclosed(t, 12) + enclosed(24 - t, 12)).toBeCloseTo(1, 8);
    expect(enclosed(t, 1)).toBeLessThan(0.5);
  }
});

it('conserves each LF bin and its light down all 15 levels', () => {
  const out = new Float64Array(8);
  for (const { n, lum } of stellarBins(1e5, 10, 0, fieldLF(0))) {
    let parent = n;
    for (let d = SIDE / 2; d >= 1; d /= 2) {
      const mid = d === SIDE / 2 ? d : SIDE / 2 + d;
      splitCounts(out, parent, mid, mid, mid, 17);
      expect(out.every((k) => Number.isSafeInteger(k) && k >= 0)).toBe(true);
      expect(out.reduce((a, b) => a + b, 0)).toBe(parent);
      expect(out.reduce((a, b) => a + b * lum, 0)).toBeCloseTo(parent * lum, 9);
      parent = out[d === SIDE / 2 ? 7 : 0]!;
    }
  }
});

it('measures the old solar bulge R fluctuation and inverse-area variance in a fixed projected patch', () => {
  // Blakeslee et al. 2001, Table 2. Integrate the central 4 sigma
  // square of a 10 Gyr solar packet through all eight sigma of depth.
  const bins = stellarBins(1000, 10, 0, fieldLF(0));
  const width = 128,
    step = SIDE / (2 * width);
  const image = new Float64Array(width * width);
  for (const [i, bin] of bins.entries()) {
    const stack = Array.from({ length: 15 }, () => new Float64Array(8));
    function recurse(n: number, x: number, y: number, z: number, size: number, depth: number) {
      if (!n || x + size <= SIDE / 4 || x >= (3 * SIDE) / 4 || y + size <= SIDE / 4 || y >= (3 * SIDE) / 4)
        return;
      if (size === step) {
        image[((y - SIDE / 4) / step) * width + (x - SIDE / 4) / step]! += n * bin.lum * 1e6;
        return;
      }
      const d = size / 2,
        c = stack[depth]!;
      splitCounts(c, n, x + d, y + d, z + d, 7291 + i);
      for (let j = 0; j < 8; j++)
        recurse(c[j]!, x + (j & 1) * d, y + ((j >> 1) & 1) * d, z + (j >> 2) * d, d, depth + 1);
    }
    recurse(bin.n, 0, 0, 0, SIDE, 0);
  }
  let first = 0;
  for (const side of [1, 2, 4]) {
    const mass = (p: number) =>
      (erf(((4 * (p + side)) / width - 2) * Math.SQRT1_2) - erf(((4 * p) / width - 2) * Math.SQRT1_2)) /
      (2 * erf(4 * Math.SQRT1_2));
    let variance = 0,
      mean = 0;
    for (let y = 0; y < width; y += side)
      for (let x = 0; x < width; x += side) {
        let flux = 0;
        for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) flux += image[(y + j) * width + x + i]!;
        variance += (flux - 1e9 * mass(x) * mass(y)) ** 2;
        mean += flux;
      }
    const magnitude = SOLAR_R - 2.5 * Math.log10(variance / mean);
    const surfaceVariance = variance / (side * width) ** 2;
    if (side === 1) first = surfaceVariance;
    console.log({ side, magnitude, surfaceVariance, ratio: surfaceVariance / first });
    expect(Math.abs(magnitude - 0.42)).toBeLessThan(0.2);
    expect(Math.abs((surfaceVariance * side ** 2) / first - 1)).toBeLessThan(0.12);
  }
});

it('returns identical star positions when branches are skipped by the viewing cone', () => {
  const tree = new StellarTree();
  const points = (cull: boolean) => {
    const p: number[] = [];
    tree.visit(
      50000,
      253,
      (x, y, _z, r) => !cull || Math.abs(x - y) < 0.12 + 2 * r,
      (x, y, z) => {
        if (Math.abs(x - y) < 0.12) p.push(x, y, z);
      },
    );
    return p;
  };
  const full = points(false);
  expect(full.length).toBeGreaterThan(1000);
  expect(points(true)).toEqual(full);
});

it('reuses the worker cones without changing the lens-selected star records', () => {
  const { camera, params } = defaultSessionState(384, 320, 'spiral');
  const data = generateProceduralSplats(params);
  Object.assign(camera, {
    orbitDistance: 20912.27087115975,
    panGal: [0.95, 0.42, 0],
    inclDeg: 22,
    azDeg: 18,
    paDeg: 0,
    sensorShortMm: 6.4,
    framingCrop: 1,
    focalLength_mm: 12798.3,
  });
  const reserved = resolvedStarFracOf(params, data.structureCtx);
  const warm = new StellarField();
  warm.project(data, camera, reserved);
  warm.ingest(new StellarField().prefetch(data, camera, reserved));
  const records = (field: StellarField) => {
    let bytes = new Uint8Array(0);
    const device = {
      queue: {
        writeTexture: () => {},
        writeBuffer: (
          _buffer: GPUBuffer,
          _offset: number,
          raw: ArrayBuffer,
          from: number,
          length: number,
        ) => {
          bytes = new Uint8Array(raw.slice(from, from + length));
        },
      },
    } as unknown as GPUDevice;
    field.upload(
      device,
      {} as GPUTexture,
      {} as GPUBuffer,
      0,
      new Float32Array(65536),
      data,
      camera,
      reserved,
    );
    return bytes;
  };
  for (const zoom of [1e3, 1e4, 1e5]) {
    camera.focalLength_mm = 12798.3 * zoom;
    const actual = records(warm);
    expect(actual.length).toBeGreaterThan(0);
    const expected = records(new StellarField());
    expect(actual.length).toBe(expected.length);
    expect(actual.every((b, i) => expected[i] === b)).toBe(true);
  }
});
