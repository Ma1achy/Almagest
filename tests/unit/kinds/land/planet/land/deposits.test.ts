import { groundOfCell } from '../../../../../../src/engine/run/fields/near';
import { world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { waterCode } from '../../../../../../src/makers/land/planet-sites/made/placed';
import { CELLS, STORE, direction } from '../../../../../../src/core/math/geometry/cube';
import { makePage } from '../../../../../../src/kinds/land/planet/land/page';
import { samplePatch } from '../../../../../../src/kinds/land/planet/land/ground/patch';
import { expect, it } from 'vitest';
import { add, unit } from '../../../../../../src/core/math/vec';
import { bare, set } from '../../../../../../src/makers/land/terrain/history/state';
import { STONES } from '../../../../../../src/makers/land/terrain/history/stone';
import { deposits, type District } from '../../../../../../src/makers/land/terrain/landforms/erosion/deposits';
import { reliefAt } from '../../../../../../src/makers/land/terrain/landforms/erosion/profiles';
import type { HeightForm } from '../../../../../../src/makers/land/terrain/landforms/gives';

function district(seed: number): District {
  const state = bare();
  set(state, 'cover', 4);
  set(state, 'open', 0.05);
  return { seed, centre: [1, 0, 0], gradient: [0, -0.1, 0], heightM: 1, hollow: 0.1, ageYr: 1e7, incisionM: 5,
    exposure: { state, rock: STONES.sandstone, rate: { sum: 1e-4, frost: 1e-5, rot: 1e-5 },
      weather: { runoff: 0.1, damp: 1, flux: 1, blow: 0.1, evap: 0.2 } },
    material: { minerals: { quartz: 0.6, calcite: 0.4 }, matter: { coatShare: 1 }, formation: { nearVent: false }, soil: { salinity: 0.1 } },
    water: { present: true, surfacePresent: false, waterTableM: -5, bodyKind: 'ground-water' },
    air: { annualRunoffMYr: 1, glacierIce: 1, windMS: [0, 0, 1] } } as unknown as District;
}

it('builds relief from material and transport, with an exact signed account at each footprint', () => {
  const kinds = new Set<string>();
  for (let seed = 1; seed <= 32; seed++) {
    const plain = district(seed);
    const bank: District = { ...plain, gradient: [0, -2, 0] };
    const sea: District = { ...bank, water: { ...bank.water, bodyKind: 'sea', depthM: 1, surfacePresent: true } };
    const lava: District = { ...plain, material: { ...plain.material, formation: { ...plain.material.formation, nearVent: true, meltFraction: 0.5 } },
      exposure: { ...plain.exposure, rock: STONES.basalt } };
    for (const sample of [plain, bank, sea, lava]) {
      const site = deposits(sample);
      for (const part of site.parts) {
        for (const x of [0, 0.1, 0.25, -0.4]) {
          const d = unit(add(site.centre, part.along, part.lengthM * x / 1e6));
          const trace: HeightForm[] = [];
          const changeM = reliefAt([site], d, 1e6, 0.1, trace);
          expect(trace.reduce((sum, form) => sum + form.parts[0].heightChangeM, 0)).toBe(changeM);
          for (const form of trace) kinds.add(form.id);
        }
      }
      expect(reliefAt([site], site.centre, 1e6, 512)).toBe(0);
    }
  }
  expect([...kinds]).toEqual(expect.arrayContaining(['dunes', 'mesa', 'fjord', 'drumlin', 'lava field', 'river terrace',
    'alluvial fan', 'badlands', 'sea stack', 'karst', 'joints', 'bedded cliff', 'rockfall scar', 'talus', 'salt pan', 'frost wedges']));
});

it('counts only changes that reach the sheet and converts wind flux from seconds to years', () => {
  const sample = { ...district(4), ageYr: 100 };
  const site = deposits(sample);
  const dune = site.parts.find(part => part.id === 'dunes')!;
  expect(dune.reliefM).toBeCloseTo(dune.widthM * 0.6);
  const trace: HeightForm[] = [];
  const tiny = { ...dune, profile: 'bowl' as const, reliefM: Number.EPSILON };
  expect(reliefAt([{ ...site, parts: [tiny] }], site.centre, 1e6, 0.1, trace, 100)).toBe(100);
  expect(trace).toHaveLength(0);
});

it('keeps the crack aperture set by weathering when the viewer moves closer', () => {
  const bank = district(4);
  bank.gradient = [0, -2, 0];
  const site = deposits(bank);
  const joints = site.parts.find(part => part.id === 'joints')!;
  const across = unit([1, 0, joints.openingM / 2e6]);
  const cut = (cellM: number) => reliefAt([{ ...site, parts: [joints] }], across, 1e6, cellM);
  expect(cut(0.01)).toBeLessThan(0);
  expect(cut(0.005)).toBe(cut(0.01));
});

it('retains a carbonate tower at the water table and splits ice across a convex break', () => {
  const plain = district(4);
  const shapes = (sample: District) => deposits(sample).parts.map(p => p.profile);
  expect(shapes(plain)).toContain('tower');
  expect(shapes({ ...plain, ageYr: 1 })).not.toContain('tower');
  expect(shapes(plain)).not.toContain('crevasses');
  const site = deposits({ ...plain, hollow: -0.1 });
  const parts = site.parts.filter(p => p.profile === 'crevasses');
  const cuts = Array.from({ length: 100 }, (_, i) => reliefAt([{ ...site, parts }], unit([1, i / 1e6, 0]), 1e6, 0.1));
  expect(Math.min(...cuts)).toBeLessThan(0);
  expect(Math.max(...cuts)).toBe(0);
});

it('forms wet basins and dry lips only with a supply of dissolved salt and runoff', () => {
  const sample = district(4);
  const site = deposits(sample);
  const parts = site.parts.filter(p => p.profile === 'pools');
  const depths = Array.from({ length: 100 }, (_, i) => {
    let water = 0;
    reliefAt([{ ...site, parts }], unit([1, i / 1e7, 0]), 1e6, 0.01, undefined, 0, depth => { water = depth; });
    return water;
  });
  expect(Math.max(...depths)).toBeGreaterThan(0);
  expect(Math.min(...depths)).toBe(0);
  sample.exposure.weather.runoff = 0;
  expect(deposits(sample).parts.some(p => p.profile === 'pools')).toBe(false);
});

it('carries pond water to packed pages and never carries it across a dry lip', () => {
  const site = deposits(district(4));
  const parts = site.parts.filter(p => p.profile === 'pools');
  const land = { seed: 42, gravity: 9, oldestGyr: 0.8, reliefSites: [{ ...site, parts }] };
  const terrain = world(land, 1e6);
  const level = 17, i = 2 ** (level - 1);
  const page = makePage(terrain, 0, level, i, i);
  const local = groundOfCell(land, 1e6, { frame: 'land', at: [0, i, i], level });
  const side = 8;
  const patch = samplePatch(terrain, { face: 0, level, i, j: i }, side);
  expect(Math.max(...patch.waterDepthM!)).toBeGreaterThan(0);
  expect(Math.min(...patch.waterDepthM!)).toBe(0);
  for (let y = 0, n = 0; y <= side; y++) for (let x = 0; x <= side; x++, n++) {
    const k = (1 + y * CELLS / side) * STORE + 1 + x * CELLS / side;
    const code = waterCode(patch.waterDepthM![n]!);
    const at = direction(0, x / (side * i), y / (side * i));
    const depthM = patch.waterDepthM![n]!;
    expect(local.depth!(at)).toBeCloseTo(depthM, 6);
    if (depthM > 0) expect(local.water!(at)).toBeCloseTo(patch.heightM[n]! + depthM, 6);
    else expect(local.water!(at)).toBeNull();
    expect(patch.waters[n]).toBeCloseTo(code, 6);
    expect(page.state[4 * k + 2]).toBe(Math.round(255 * code));
  }
});
