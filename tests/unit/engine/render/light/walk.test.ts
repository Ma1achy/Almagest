import { expect, it } from 'vitest';
import { escaped, walk, type Walk } from '../../../../../src/core/physics/light/within/walk';
import { turn } from '../../../../../src/core/physics/light/within/turn';
import { len } from '../../../../../src/core/math/vec';

const water = { index: 1.33, lossPerM: 130, scatterPerM: 800, asymmetryG: 0.75, thicknessM: 0.004 };
const request: Walk = { layers: [water], packets: 4096, seed: 287, cosine: 0.5 };

function measured(ask: Walk) {
  const result = walk(ask);
  if (!result.ok) throw Error(JSON.stringify(result.error));
  const { front, rear, absorbed } = result.value;
  expect(escaped(front) + escaped(rear) + absorbed).toBeCloseTo(1, 10);
  return result.value;
}

it('reproduces the isotropic DISORT problem 1 thin slab in both hemispheres', () => {
  // source: Stamnes et al. DISORT test problem 1, optical depth 1/32, cosine 0.1. Independent 128-angle, 2048-cell discrete ordinates integration.
  for (const [scatterPerM, reflection, diffuseThrough] of [[0.2, 0.025424, 0.025261], [1, 0.134604, 0.133780]] as const) {
    const layers = [{ index: 1, lossPerM: 1 - scatterPerM, scatterPerM, thicknessM: 1 / 32, asymmetryG: 0 }];
    const { front, rear } = measured({ ...request, layers, cosine: 0.1, packets: 160000 });
    expect(Math.abs(escaped(front) - reflection)).toBeLessThan(0.003);
    expect(Math.abs(rear.single + rear.multiple - diffuseThrough)).toBeLessThan(0.003);
    expect(Math.abs(rear.ballistic - Math.exp(-0.3125))).toBeLessThan(0.003);
  }
});

it('keeps the HG first moment including the isotropic limit and antipodal rays', () => {
  for (const g of [-0.94, -1e-10, 0, 0.6, 0.94]) {
    let mean = 0;
    for (let i = 0; i < 2048; i++) {
      const next = turn([0, 0, -1], g, (i + 0.5) / 2048, i / 2048);
      mean -= next[2] / 2048;
      expect(len(next)).toBeCloseTo(1, 12);
    }
    expect(mean).toBeCloseTo(g, 4);
  }
});

it('distinguishes a rear boundary, an open half space, a chord, a wedge and a coating', () => {
  const slab = measured(request);
  const sphere = measured({ ...request, radiusM: water.thicknessM / 2 });
  const wedge = measured({ ...request, slope: -1 });
  const deep = measured({ ...request, layers: [{ ...water, thicknessM: Infinity }] });
  const leaf = measured({ ...request, layers: [{ ...water, thicknessM: 0.0002 }] });
  const coat = { ...water, index: 1.5, lossPerM: 5000, thicknessM: 0.0003 };
  const coated = measured({ ...request, layers: [coat, water] });
  expect(measured(request)).toEqual(slab);
  expect(escaped(deep.rear)).toBe(0);
  expect(deep.absorbed).toBeGreaterThan(slab.absorbed);
  expect(leaf.rear.ballistic).toBeGreaterThan(slab.rear.ballistic);
  expect(coated.absorbed).toBeGreaterThan(slab.absorbed);
  expect(sphere.absorbed).toBeLessThan(slab.absorbed);
  expect(wedge.absorbed).toBeLessThan(slab.absorbed);
  expect(slab.front.multiple * slab.front.radialMomentM * slab.rear.single).toBeGreaterThan(0);
});

it('refracts a clear sheet and sums internal reflections without scattering', () => {
  const layers = [{ ...water, index: 1.5, scatterPerM: 0, lossPerM: 0 }];
  const { front, rear } = measured({ ...request, layers, cosine: 1, packets: 40000 });
  expect(front.ballistic).toBeCloseTo(1 / 13, 2);
  expect(rear.ballistic).toBeCloseTo(12 / 13, 2);
  expect(front.multiple + rear.single).toBe(0);
});

it('rejects invalid inputs and reports unfinished histories without claiming absorption', () => {
  expect(walk({ ...request, layers: [] })).toMatchObject({ ok: false, error: { kind: 'invalid-walk' } });
  expect(walk({ ...request, radiusM: 1 })).toMatchObject({ ok: false, error: { kind: 'invalid-walk' } });
  expect(walk({ ...request, maxEvents: 1 })).toMatchObject({ ok: false, error: { kind: 'unfinished-walk' } });
});
