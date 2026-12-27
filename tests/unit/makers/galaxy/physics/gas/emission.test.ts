import { KAPPA_D } from '../../../../../../src/makers/galaxy/physics/gas/light/metallicity';
import { emitFractalDustSubsystem } from '../../../../../../src/makers/galaxy/subsystems/fractal-dust';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { SplatBufferWriter } from '../../../../../../src/makers/galaxy/subsystems/writer';
import { MIN_VOLUME_SIGMA } from '../../../../../../src/core/math/dynamics-units';
import { afterEach, expect, it, vi } from 'vitest';
import { generateProceduralSplats, PRESETS, f16BitsToF32 } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { catalogueMetrics } from '../../../../../../tools/dust/dust-metrics';
import { columnArea } from '../../../../../../src/makers/galaxy/physics/dust-budget';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word, SplatArchetype, metaArchetype } from '../../../../../../src/makers/galaxy/types';

vi.mock('../../../../../../src/makers/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../src/makers/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: true,
}));

// Isolate cascade 0 with the local camera volume outside the galaxy.
// Reproduce the voxel convolution, stencil, q² cutoff and fixed-point
// saturation in splat-ext-volume.wgsl. G2 rotations are about z only.
function cascade(f: Float32Array, extent: number) {
  const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
  const dx = 2 * extent / 96, dz = 3.3 / 30;
  let outside = 0, deposited = 0, mass = 0;
  for (let o = 0; o < f.length; o += stride) {
    if (metaArchetype(u[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
    const x = f[o]!, y = f[o + 1]!, z = f[o + 2]!;
    const k = o + Word.scale, a = f[k]!, b = f[k + 1]!, c = f[k + 2]!;
    if (Math.min(a, b, c) < Math.fround(MIN_VOLUME_SIGMA))
      throw new Error('GPU would broaden the cloud after mass assignment');
    const tau = f16BitsToF32(u[o + Word.spec23]! & 65535);
    const area = tau * columnArea(a, b, c);
    mass += area * 2 * Math.PI;
    if (Math.max(Math.abs(x), Math.abs(y)) > extent || Math.abs(z) > 1.65) outside += area * 2 * Math.PI;
    const h = Math.hypot(a, .55 * dx), l = Math.hypot(b, .55 * dx), v = Math.hypot(c, .55 * dz);
    const peak = .39894228 * area / (h * l * v);
    if (tau <= 1e-4 || peak <= 2e-4 || Math.max(Math.abs(x), Math.abs(y)) > extent * 1.12 || Math.abs(z) > 1.65 * 1.18) continue;
    const q = o + Word.quat, co = 1 - 2 * f[q + 2]! ** 2, si = 2 * f[q + 2]! * f[q + 3]!;
    const ix = Math.floor(x / dx + 48), iy = Math.floor(y / dx + 48), iz = Math.floor(z / dz + 15);
    const hx = Math.min(5, Math.ceil(2.25 * Math.hypot(co * h, si * l) / dx));
    const hy = Math.min(5, Math.ceil(2.25 * Math.hypot(si * h, co * l) / dx));
    const hz = Math.min(3, Math.ceil(2.25 * v / dz));
    const kernel: number[] = [];
    for (let i = Math.max(0, ix - hx); i <= Math.min(95, ix + hx); i++)
      for (let j = Math.max(0, iy - hy); j <= Math.min(95, iy + hy); j++)
        for (let m = Math.max(0, iz - hz); m <= Math.min(29, iz + hz); m++) {
          const X = (i - 47.5) * dx - x, Y = (j - 47.5) * dx - y;
          const q2 = ((X * co + Y * si) / h) ** 2 + ((Y * co - X * si) / l) ** 2 + (((m - 14.5) * dz - z) / v) ** 2;
          if (q2 < 5.5) kernel.push(Math.exp(-q2 / 2));
        }
    const sum = kernel.reduce((s, w) => s + w, 0);
    let carry = 0;
    for (const w of kernel) {
      const exact = carry + 4096 * w * 2 * Math.PI * area / (sum * dx * dx * dz);
      deposited += Math.round(exact) / 4096;
      carry = exact - Math.round(exact);
    }
  }
  return { outside: outside / mass, recovered: deposited * dx * dx * dz / mass };
}

it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('checks M26 and cascade support for $seed', p => {
  const scene = generateProceduralSplats(p);
  const field = scene.structureCtx.gas!, cat = field.catalogue!;
  const t = field.tables;
  expect(Math.abs(cat.mDust / t.dustMass - 1)).toBeLessThan(.01);
  expect(Math.abs(cat.mHI / t.profiles.masses.mHI - 1)).toBeLessThan(.01);
  expect(Math.abs(cat.mH2 / t.mH2 - 1)).toBeLessThan(.01);
  expect(catalogueMetrics(scene).closureError).toBeLessThan(.001);
  const { outside, recovered } = cascade(scene.splats,
    Math.max(4.6, (t.profiles.rHI + 4 * t.profiles.hOut) / t.kpcPerUnit));
  console.log({ outside, recovered, pass: outside < .01 && Math.abs(recovered - 1) < .02, clamps: cat.clamps });
  expect(outside).toBeLessThan(.01);
  expect(Math.abs(recovered - 1)).toBeLessThan(.02);
});

// These tests calculate for most of a minute without a pause. The runner waits 60 s for an answer from this thread: let it answer between them.
afterEach(() => new Promise<void>(done => { setTimeout(done, 20); }));

it('replays every packed dust and stellar byte', () => {
  const draw = () => Buffer.from(generateProceduralSplats(PRESETS.spiral).splats.buffer);
  expect(draw().equals(draw())).toBe(true);
});

it('distributes the sandwich absorption into packed IR luminosities', () => {
  const scene = generateProceduralSplats(PRESETS.spiral);
  const f = scene.splats, u = new Uint32Array(f.buffer);
  let ir = 0;
  for (let o = 0; o < f.length; o += stride) {
    if (metaArchetype(u[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
    const a = f[o + Word.log_amp]!;
    ir += a > 20 ? a : Math.log1p(Math.exp(a));
  }
  expect(Math.abs(ir / scene.absorbedBol1e6Lsun - 1)).toBeLessThan(1e-6);
});

it('leaves both progenitors on the G1 path and keeps cloud positions fixed on a dust scrub', () => {
  const merger = generateProceduralSplats({ ...PRESETS.antennae_merger, nStellar: 1200, nDustEmit: 250 });
  expect(merger.structureCtx.gas).toBeNull();
  const p = PRESETS.spiral;
  const draw = (dust: number) => generateProceduralSplats({ ...p, dust }).structureCtx.gas!.catalogue!.clouds;
  expect(draw(.1)).toEqual(draw(.11));
});

// The old D1 fixtures pin empirical integrals at these pool boundaries.
// With a physical catalogue the expected area follows from the mass,
// independently of the number of resolved ranks.
it.each([[128, .1], [1600, .6], [4600, .6], [7200, .6]] as const)(
  'conserves the physical column and heating with %i dust slots', (count, dust) => {
    const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, dust });
    const writer = new SplatBufferWriter(count);
    let integral = 0, light = 0;
    writer.emit = ({ tauV0, sx, sy, sz, lum1e6Lsun }) => {
      integral += 2 * Math.PI * tauV0 * columnArea(sx, sy, sz);
      light += lum1e6Lsun;
      return writer.count++;
    };
    emitFractalDustSubsystem(writer, ctx, count, 20);
    const expected = KAPPA_D * ctx.gas!.tables.dustMass / (1000 * ctx.units.kpcPerUnit) ** 2;
    expect(integral / expected).toBeCloseTo(1, 6);
    expect(light).toBeCloseTo(20, 5);
  },
);

it.each([PRESETS.cartwheel_ring, PRESETS.polar_ring, PRESETS.jellyfish_rps])(
  'gives ring, polar ring and jellyfish the one gas model, on discs a map takes away ($seed)', p => {
    const scene = buildGalaxyScene(p), carried = scene.galaxies.filter(g => g.map?.kind === 'tidal');
    expect(carried).toHaveLength(1);
    for (const { spec } of scene.galaxies) {
      expect(spec.params.collisionalRing || spec.params.polarRing || spec.params.ramPressure).toBeFalsy();
    }
    const gas = buildGalaxyStructureContext(carried[0]!.spec.params).gas!;
    expect(gas.tables.profiles.masses.mHI).toBeGreaterThan(1e8);
    expect(gas.tables.dustMass).toBeGreaterThan(1e5);
    expect(scene.galaxies.reduce((t, g) => t + g.spec.params.intrinsicLum1e6LsunR, 0)).toBeCloseTo(p.intrinsicLum1e6LsunR, 6);
  });

import { galaxyScale } from '../../../../../../src/makers/galaxy/scene/units';
import { buildGalaxyScene } from '../../../../../../src/makers/galaxy/scene/galaxy-spec';

it('shares the S0 grid with both generated and saved physical gas discs', () => {
  for (const p of [PRESETS.spiral, PRESETS.edge_on, PRESETS.barred]) {
    for (const params of [p, { ...p, kpcPerUnit: 6.125 }]) {
      const ctx = buildGalaxyStructureContext(params);
      expect(ctx.gas!.kpcPerUnit).toBeCloseTo(galaxyScale(params), 12);
    }
  }
});
