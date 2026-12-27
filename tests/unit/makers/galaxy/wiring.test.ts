import { galaxyScale } from '../../../../src/makers/galaxy/scene/units';
import { expect, it, vi } from 'vitest';
import { scenarioState } from '../../engine/config/scenario-state';
import { decodeStateFromHash, encodeStateToHash } from '../../../../src/engine/frame/export';
import { flightLabel } from '../../../../src/engine/views/debug/overlay';
import { galaxyInput, lightOfMass, MASS_NORMALIZATION } from '../../../../src/makers/galaxy/physics/galaxy-model';
import { abundanceMatch, spiralHaloMass } from '../../../../src/makers/galaxy/physics/halo';
import { swingTanPitch } from '../../../../src/makers/galaxy/physics/potential';
import { MYR_PER_KPC_PER_KMS, SCENE_RD } from '../../../../src/core/math/dynamics-units';
import { ALL_SCENARIOS } from '../../../../src/makers/galaxy/presets/index';
import { defaultParams, generateProceduralSplats, PRESETS as ACCEPTED } from '../../../../src/makers/galaxy/presets/procedural/index';
import { buildGalaxyScene } from '../../../../src/makers/galaxy/scene/galaxy-spec';
import { evalLocalGalaxyDensity3D } from '../../../../src/makers/galaxy/subsystems/stars/camera-starfield';
import {
  buildGalaxyStructureContext as build, evalSpiralKinematics,
} from '../../../../src/makers/galaxy/subsystems/galaxy-field';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../../../src/makers/galaxy/types';

// These tests hold the measured laws (makers/galaxy/generator/index.ts), not the accepted look's.
const PRESETS = Object.fromEntries(Object.entries(ACCEPTED).map(([k, p]) => [k, { ...p, generator: 'measured' as const }])) as unknown as typeof ACCEPTED;

// Exercise the candidate even while the registered catalogue stays on G0.
vi.mock('../../../../src/makers/galaxy/physics/galaxy-model', async importOriginal => ({
  ...await importOriginal<typeof import('../../../../src/makers/galaxy/physics/galaxy-model')>(),
  USE_GALAXY_POTENTIAL: true,
}));

it('anchors mass in baked r-band light and selects the seeded population prior', () => {
  for (const p of [PRESETS.barred, PRESETS.elliptical]) {
    const { stellarMass } = galaxyInput(p);
    const m = build(p).potential!;
    const match = p === PRESETS.barred ? spiralHaloMass : abundanceMatch;
    expect(m.halo.m200).toBe(match(stellarMass, p.seed));
    expect(m.stars.mass + m.bulge.mass).toBeCloseTo(stellarMass, 3);
    expect(m.bulge.mass / stellarMass).toBeCloseTo(p.bulge);
    expect(build({ ...p, seed: p.seed + 1 }).units.m200Solar).not.toBe(m.halo.m200);
    expect(lightOfMass(p, stellarMass).light / p.intrinsicLum1e6LsunR / 1e6).toBeCloseTo(1, 9);
  }
  // FSPS solar-metallicity SSP at 10 Gyr, M/L_r = 5.57111 before IMF normalization.
  expect(galaxyInput({ ...PRESETS.elliptical, bulge: 1, gasFraction: 0, intrinsicLum1e6LsunR: 1 }).stellarMass)
    .toBeCloseTo(5571110 * MASS_NORMALIZATION, 1);
});

it('uses one disc length in the camera density, catalogue, potential and HUD', () => {
  const c = build({ ...PRESETS.barred, bar: 0, bulge: 0, arms: 0, armStrength: 0 });
  const density = (r: number) => evalLocalGalaxyDensity3D(c, r, 0, 0).totalDens;
  expect(density(2 * SCENE_RD) / density(SCENE_RD)).toBeCloseTo(Math.exp(-1), 9);
  const { units, potential } = build(PRESETS.barred);
  expect(potential!.stars.rd / units.kpcPerUnit).toBeCloseTo(0.55, 10);
  // G2 conditions the spin radius on HI size after stellarBudget sets M*.
  expect(units.kpcPerUnit).toBeCloseTo(4.315914, 5);
  expect(units.kpcPerUnit).toBeCloseTo(galaxyScale(PRESETS.barred), 12);
  const camera = scenarioState(512, 512, 'spiral').camera;
  expect(flightLabel({ ...camera, flyPos: [1, 0, 0], flySpeed: 2 }, units.kpcPerUnit))
    .toContain('4.32, 0.00, 0.00) kpc · 8.63 kpc/s');
});

it('retains the G2 size prior or measured ruler when the last gas is removed', () => {
  for (const kpcPerUnit of [undefined, 6]) {
    const p = { ...PRESETS.barred, gasFraction: 0, kpcPerUnit };
    expect(build(p).units.kpcPerUnit).toBeCloseTo(galaxyScale(p), 12);
  }
});

it('uses the same frequency tables after transfer to the LOD worker', () => {
  const c = build(PRESETS.spiral);
  const m = c.potential!;
  const r = 1.25 * SCENE_RD;
  const kin = evalSpiralKinematics(c, r);
  expect(evalSpiralKinematics(structuredClone(c), r)).toEqual(kin);
  expect(kin.omega).toBeCloseTo(m.sample('omega', 1.25 * m.rd), 10);
  expect(kin.kappa).toBeCloseTo(m.sample('kappa', 1.25 * m.rd), 10);
  expect(kin.driftPerUnitTime).toBeCloseTo(-c.winding * (kin.omega - m.omegaSpiral) * 20 / MYR_PER_KPC_PER_KMS);
  expect(evalSpiralKinematics(c, c.rCorotation).shockGate).toBeCloseTo(0, 12);
  expect(kin.deltaOmega).toBeGreaterThan(0);
  expect(evalSpiralKinematics(c, 1.1 * c.rCorotation).deltaOmega).toBeLessThan(0);
});

it.each([1300, 1301])('places the x2, inner and R1/R2 rings at bar resonances for seed %i', seed => {
  const scene = generateProceduralSplats({ ...PRESETS.barred, seed, nRings: 2, ringR: 3.5 });
  const c = scene.structureCtx;
  const m = c.potential!;
  const { inner, outer, x2 } = c.rings!;
  expect(x2 * m.kpcPerUnit).toBeCloseTo(m.resonances.ilr.at(-1)!, 10);
  expect(scene.ringREff).toBe(inner);
  expect(inner * m.kpcPerUnit).toBeCloseTo(m.resonances.cr[0]!, 10);
  expect(outer * m.kpcPerUnit).toBeCloseTo(m.resonances.olr[0]!, 10);

  // Undo the ellipticity of the emitted annuli and average over radial jitter.
  const f = scene.splats, words = new Uint32Array(f.buffer, f.byteOffset, f.length);
  const co = Math.cos(c.barAngleRad), si = Math.sin(c.barAngleRad);
  const radii: number[][] = [[], []];
  for (let o = 0; o < f.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
    const id = words[o + Word.seed_id]!;
    if (id < 300000 || id >= 400000) continue;
    const a = co * f[o]! + si * f[o + 1]!, b = co * f[o + 1]! - si * f[o]!;
    const olr = id % 3 === 2;
    const q = olr ? 0.82 : 0.88;
    radii[Number(olr)]!.push(olr && seed % 2 === 0 ? Math.hypot(a / q, b) : Math.hypot(a, b / q));
  }
  radii.forEach((rs, i) => {
    expect(rs.length).toBeGreaterThan(10);
    expect(rs.reduce((a, b) => a + b, 0) / rs.length / (i ? outer : inner)).toBeCloseTo(1, 1);
  });
});

it('starts at swing pitch and migrates an absolute permalink exactly once', () => {
  const c = build(PRESETS.spiral);
  const m = c.potential!;
  expect(c.tanPitch).toBeCloseTo(swingTanPitch(m.sample('gamma', 2 * m.rd)), 10);
  const absolute = defaultParams({ pitchDeg: 14.5 });
  expect(Math.atan(build(absolute).tanPitch) * 180 / Math.PI).toBeCloseTo(14.5, 10);
  const old = {
    ...scenarioState(512, 512, 'spiral'), version: 'galaxy-jepa-s0-v4' as const,
    params: { ...PRESETS.spiral, pitchDeg: 14.5 },
  };
  const migrated = decodeStateFromHash(encodeStateToHash(old))!;
  const offset = migrated.params.pitchOffsetDeg!;
  expect(offset).toBeCloseTo(14.5 - m.pitchRad * 180 / Math.PI, 10);
  expect(Math.atan(build(migrated.params).tanPitch) * 180 / Math.PI).toBeCloseTo(14.5, 10);
  migrated.params.pitchOffsetDeg = offset + 3;
  const next = decodeStateFromHash(encodeStateToHash(migrated))!;
  expect(Math.atan(build(next.params).tanPitch) * 180 / Math.PI).toBeCloseTo(17.5, 10);
});

it('derives each progenitor from its share of light and retains the primary frame', () => {
  const p = { ...PRESETS.antennae_merger, nStellar: 1200, nDustEmit: 250, mergerMassRatio: 0.4 };
  const { galaxies } = buildGalaxyScene(p);
  const models = galaxies.map(g => build(g.spec.params, false));
  expect(models).toHaveLength(2);
  expect(models[0]!.units).not.toEqual(models[1]!.units);
  expect(generateProceduralSplats(p).structureCtx.units).toEqual(models[0]!.units);
});

it('keeps every preset finite and preserves the GZ2 winding constraint', () => {
  for (const { id, params } of ALL_SCENARIOS) {
    const c = build(params);
    expect(Number.isFinite(c.rCorotation + c.units.kpcPerUnit + c.tanPitch), id).toBe(true);
    if (params.bar > 0) expect(c.rings, id).not.toBeNull();
    if (id === 'gz2_spiral') expect(Math.atan(c.tanPitch) * 180 / Math.PI).toBeCloseTo(params.pitchDeg);
  }
});
