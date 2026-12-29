import { POINT_PRECISE, POINT_WORDS, PointWord } from '../../src/generated/abi';
import { expect, it } from 'vitest';
import { defaultSessionState } from '../../src/session/renderer-session';
import { erf } from '../../src/engine/camera/observe/psf';
import { StellarField } from '../../src/makers/galaxy/scene/stellar-footprint';
import { generateGalaxyScene } from '../../src/makers/galaxy/procedural';
import { fieldLF, stellarBins, stellarSample, SOLAR_R } from '../../src/makers/galaxy/scene/stellar-luminosity';
import { hash, SIDE, splitCounts, StellarTree } from '../../src/makers/galaxy/scene/stellar-tree';
import { resolvedStarFracOf } from '../../src/makers/galaxy/scene/populations';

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
  const data = generateGalaxyScene(params);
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
          (x, y, _z, index) => {
            sum +=
              stellarSample(i, bin.n, index, 981 + i).weight *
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

it('retains star positions, luminosities and colours when the viewing cone skips siblings', () => {
  const tree = new StellarTree();
  const points = (cull: boolean) => {
    const p: number[] = [];
    tree.visit(
      50000,
      253,
      (x, y, _z, r) => !cull || Math.abs(x - y) < 0.12 + 2 * r,
      (x, y, z, index) => {
        if (Math.abs(x - y) < 0.12) {
          const { weight, hot } = stellarSample(5, 50000, index, 253);
          p.push(x, y, z, index, weight, hot);
        }
      },
      { seed: 485, radiusPc: 180, strength: 0.62 },
    );
    return p;
  };
  const full = points(false);
  expect(full.length).toBeGreaterThan(1000);
  expect(points(true)).toEqual(full);
});

it('reuses the worker cones without changing the lens-selected star records', () => {
  const { camera, params } = defaultSessionState(384, 320, 'spiral');
  const data = generateGalaxyScene(params);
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

it('filters one wider list over a moving orbit with the records of a fresh traversal', () => {
  const { camera, params } = defaultSessionState(384, 320, 'spiral');
  const data = generateGalaxyScene(params);
  Object.assign(camera, {
    orbitDistance: 20912.27087115975,
    panGal: [0.95, 0.42, 0],
    inclDeg: 22,
    azDeg: 18,
    paDeg: 0,
    sensorShortMm: 6.4,
    framingCrop: 1,
    focalLength_mm: 12798.3 * 30,
  });
  const reserved = resolvedStarFracOf(params, data.structureCtx);
  const snapshot = (field: StellarField) => {
    const n = field.project(data, camera, reserved);
    const records = (field as unknown as {records: Float32Array}).records;
    return {n, bytes: new Uint8Array(records.buffer.slice(0, n * 64)), fades: [...field.fades], residual: field.residual};
  };
  const moving = new StellarField();
  let filtered = 0;
  for (let i = 0; i < 12; i++) {
    // Small steps, as a 60 fps orbit takes them.
    camera.azDeg = 18 + 0.002 * i;
    camera.inclDeg = 22 + 0.001 * i;
    camera.focalLength_mm = 12798.3 * 30 * (1 + 0.002 * i);
    const cones = (moving as unknown as {cones: unknown[]}).cones.slice();
    const actual = snapshot(moving);
    // The same cached list object means this pose filtered it.
    if ((moving as unknown as {cones: unknown[]}).cones.some((c, b) => c && c === cones[b])) filtered++;
    // A traversal of this frustum alone, never widened.
    const direct = new StellarField();
    (direct as unknown as {crowded: Int32Array}).crowded.fill(1000);
    const expected = snapshot(direct);
    expect(actual.n).toBeGreaterThan(0);
    expect(actual.n).toBe(expected.n);
    expect(actual.fades).toEqual(expected.fades);
    expect(actual.residual).toBe(expected.residual);
    expect(actual.bytes.every((b, j) => expected.bytes[j] === b)).toBe(true);
  }
  expect(filtered).toBeGreaterThan(6);
});

it('preserves integrated SSP light in every band including partial LF blocks', () => {
  for (const phase of fieldLF(0).keys()) {
    for (const n of [1, 17, 127, 128, 4099]) {
      let light = 0,
        colour = 0;
      for (let index = 0; index < n; index++) {
        const { weight, hot } = stellarSample(phase, n, index, 357);
        light += weight;
        colour += weight * hot;
        if (Math.abs(hot) > 1 || weight <= 0) throw Error('Unphysical stellar spectrum');
      }
      expect(light / n).toBeCloseTo(1, 11);
      expect(colour / n).toBeCloseTo(0, 11);
    }
  }
});

it('retains an excess of close pairs in a young association at fixed count', () => {
  const tree = new StellarTree();
  const pairs = (strength: number) => {
    const cells = new Uint32Array(64 * 64);
    let count = 0;
    tree.visit(
      50000,
      1234,
      () => true,
      (x, y) => {
        cells[Math.floor(8 * (x + 4)) + 64 * Math.floor(8 * (y + 4))]!++;
        count++;
      },
      { seed: 37, radiusPc: 200, strength },
    );
    expect(count).toBe(50000);
    return cells.reduce((sum, n) => sum + n * (n - 1), 0);
  };
  expect(pairs(0.7)).toBeGreaterThan(1.5 * pairs(0));
});

it('resolves an old helium clump and a rising lower main sequence below the giant tip', () => {
  const bins = stellarBins(100, 10, 0, fieldLF(0));
  const histogram = new Float64Array(20);
  for (const [phase, bin] of bins.entries()) {
    for (let i = 0; i < 128; i++) {
      const { weight } = stellarSample(phase, bin.n, i, 89);
      const magnitude = SOLAR_R - 2.5 * Math.log10(bin.lum * weight * 1e6);
      histogram[5 + Math.floor(magnitude)]! += bin.n / 128;
    }
  }
  // The clump lies near M_R = 0. Average over two adjacent bins
  // because its peak straddles the bin boundary.
  expect(histogram[4]! + histogram[5]!).toBeGreaterThan(2 * histogram[3]!);
  expect(histogram[3]!).toBeGreaterThan(histogram[1]!);
  const dwarfs = histogram.slice(12).reduce((a, b) => a + b, 0);
  expect(dwarfs).toBeGreaterThan(0.6 * bins.reduce((sum, bin) => sum + bin.n, 0));
});

it('keeps light, spectrum and seed of every single star in their words, as its packet has them', () => {
  // A star's system is made from these: they may not move by a bit (session/star-system.ts, seedOf).
  const { camera, params } = defaultSessionState(384, 320, 'spiral'), data = generateGalaxyScene(params), words = new Uint32Array(data.sources.buffer, data.sources.byteOffset, data.sources.length);
  Object.assign(camera, { orbitDistance: 20912.27087115975, panGal: [0.95, 0.42, 0], inclDeg: 22, azDeg: 18, paDeg: 0, sensorShortMm: 6.4, framingCrop: 1, focalLength_mm: 1.28e7 });
  const reserved = resolvedStarFracOf(params, data.structureCtx);
  let bytes = new ArrayBuffer(0);
  const device = { queue: { writeBuffer: (_b: unknown, _o: number, raw: ArrayBuffer, from: number, length: number) => { bytes = raw.slice(from, from + length); } } } as unknown as GPUDevice;
  const field = new StellarField();
  const n = field.upload(device, {} as GPUBuffer, 0, new Float32Array(65536), data, camera, reserved), f = new Float32Array(bytes), u = new Uint32Array(bytes);
  expect(n).toBeGreaterThan(100);
  // The packets by the seed their stars get.
  const packets = new Map<number, number>();
  for (let i = 0; i < data.count; i++) packets.set(hash(params.seed ^ words[16 * i + 15]! ^ Math.imul(i, 0x9e3779b9)) >>> 0, words[16 * i + 13]!);
  for (let i = 0; i < n; i++) {
    const o = POINT_WORDS * i, x = [0, 1, 2].map(c => f[o + c]!);
    expect(packets.has(u[o + PointWord.seed_id]!)).toBe(true);                   // seed_id
    expect(u[o + PointWord.spec01]).toBe(packets.get(u[o + PointWord.seed_id]!));              // spec01: log age and log Z of that packet
    // log_amp: the softplus' inverse of its light at .62 um, 1e6 Lsun, as every packet has it.
    const light = Math.log1p(Math.exp(f[o + PointWord.log_amp]!)); expect(light).toBeGreaterThan(0); expect(light).toBeLessThan(1);
    const raw = 16 * i;
    expect([field.list[raw + 11], field.list[raw + 5], field.list[raw + 6]]).toEqual([2, Math.fround(0.0001), Math.fround(0.0001)]);
    expect(u[o + PointWord.meta]! & POINT_PRECISE).toBe(POINT_PRECISE);
    for (let c = 0; c < 3; c++) expect(Math.abs(f[o + PointWord.reference + c]!)).toBeLessThanOrEqual(Math.max(Math.abs(x[c]!), 1e-6) * 2 ** -23);
  }
});
