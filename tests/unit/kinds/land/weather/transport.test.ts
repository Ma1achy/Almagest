import { expect, it } from 'vitest';
import { WATER_VAPOUR, METHANE_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { succeeded } from '../../../../../src/core/result';
import type { Incident } from '../../../../../src/makers/shared/light/gives';
import { extinctionPerKm } from '../../../../../src/core/physics/light/dust/extinction';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import type { CloudColumn } from '../../../../../src/engine/render/volume/clouds/gives';
import { illuminate } from '../../../../../src/engine/render/volume/clouds/illumination';
import { dropMoment } from '../../../../../src/engine/render/volume/clouds/scattering';
import { through } from '../../../../../src/engine/render/volume/clouds/transport';

const water = { waterKgM3: 3e-4, iceShare: 0, dustOpticalDepth: 0, radiusUm: 10, cover: 1,
  refractiveIndex: WATER_VAPOUR.refractiveIndex, extinctionPerKm: extinctionPerKm(3e-4, 10, 1000), rainPerKm: 0 };
const beam: Incident = { sun: [0, 0, 1], skyNmgy: [0, 0, 0], directNmgy: [1, 1, 1], shadow: 0, angularRadiusRad: 0 };
const column: CloudColumn = { up: [0, 0, 1], cellM: 1, topM: 1000, surfaceM: 1e6,
  boundariesM: [0, 1000], sample: () => water, incident: () => succeeded(beam) };

it('attenuates a kilometre by 45 optical depths and returns multiple scattering to the ground', () => {
  const { opticalDepth, direct, down } = through(water, 1000);
  expect(opticalDepth).toBe(45);
  expect(direct / Math.exp(-45)).toBeCloseTo(1, 10);
  expect(down).toBeGreaterThan(direct);
  expect(down).toBeLessThan(1);
  const half = through(water, 500);
  expect(half.direct ** 2 / direct).toBeCloseTo(1, 10);
  expect(half.down / (2 - half.down)).toBeCloseTo(down, 10);
  const patch = through({ ...water, cover: 0.1, extinctionPerKm: 4.5 }, 1000);
  expect(patch.direct).toBeCloseTo(0.9 + 0.1 * direct);
  expect(patch.down).toBeCloseTo(0.9 + 0.1 * down);
});

it('uses the drop size and index, casts a slant shadow and admits secondary beams and ground returns', () => {
  const g = dropMoment(water.refractiveIndex, 10);
  expect(g).toBeGreaterThan(0);
  expect(g).toBeLessThan(1);
  expect(dropMoment(METHANE_VAPOUR.refractiveIndex, 10)).toBeGreaterThan(g);
  expect(dropMoment(water.refractiveIndex, 8)).toBeLessThan(g);
  function lit(heightM: number, vertical: number, incident: Incident = beam) {
    const answer = illuminate({ ...column, incident: () => succeeded(incident) }, water, heightM, [0, 0, vertical], visibleBands);
    if (!answer.ok) return expect.fail(answer.error.kind);
    return answer.value;
  }
  const high = lit(999, 1);
  expect(high.firstNmgySr[0]).toBeGreaterThan(lit(999, -1).firstNmgySr[0]);
  expect(high.diffuseNmgySr).toEqual(lit(999, -1).diffuseNmgySr);
  expect(high.sourceNmgySr[0]).toBeCloseTo(high.firstNmgySr[0] + high.diffuseNmgySr[0], 12);
  expect(high.sourceNmgySr[0]).toBeGreaterThan(lit(999, -1).sourceNmgySr[0]);
  expect(high.sourceNmgySr[0]).toBeGreaterThan(lit(0, 1).sourceNmgySr[0]);
  const low = lit(0, 1, { ...beam, sun: [Math.sqrt(0.75), 0, 0.5] });
  expect(low.shadows[0]!.opticalDepth).toBeGreaterThan(89);
  const night = { ...beam, shadow: 1 };
  expect(lit(0, 1, night).sourceNmgySr).toEqual([0, 0, 0]);
  expect(lit(0, 1, { ...night, others: [beam] }).sourceNmgySr).toEqual(lit(0, 1).sourceNmgySr);
  const bounce = { ...night, surroundings: { groundNmgy: [0, 1, 0] } };
  expect(lit(0, 1, bounce).firstNmgySr).toEqual([0, 0, 0]);
  expect(lit(0, 1, bounce).diffuseNmgySr[1]).toBeGreaterThan(0);
  expect(lit(0, 1, bounce).sourceNmgySr[1]).toBeGreaterThan(0);
  const flash = { ...night, internalNmgySr: [1, 2, 3] };
  expect(lit(0, 1, flash).sourceNmgySr).toEqual([1, 2, 3]);
});

it('returns water light into the base and keeps an eclipsed moon dark', async () => {
  const { diffuseReflection } = await import('../../../../../src/engine/render/volume/clouds/scattering');
  const surfaceReflection = diffuseReflection(water.refractiveIndex);
  expect(surfaceReflection).toBeGreaterThan(0);
  expect(diffuseReflection(1)).toBe(0);
  const base = (share: number) => {
    const answer = illuminate({ ...column, surfaceReflection: share }, water, 0, [0, 0, 1], visibleBands);
    if (!answer.ok) return expect.fail(answer.error.kind);
    return answer.value.sourceNmgySr[0];
  };
  expect(base(surfaceReflection)).toBeGreaterThan(base(0));
  const { reflectedBeams } = await import('../../../../../src/kinds/land/weather/columns/echoes');
  const { W_M2_HZ_PER_NMGY } = await import('../../../../../src/core/physics/light/planck');
  const source = { direction: [0, 0, 1], spectralFluxWm2Hz: W_M2_HZ_PER_NMGY, angularHalfWidthRad: 0.01 };
  const light = { sources: () => succeeded({ strong: [{ ...source, id: 'star' }, { ...source, id: 'moon', isEcho: true }],
    hidden: [{ ...source, id: 'eclipsed', isEcho: true }] }) } as unknown as import('../../../../../src/makers/shared/light/gives').LightOf;
  const reflected = reflectedBeams(light, { direction: column.up, cellM: 1 }, visibleBands);
  expect(reflected).toEqual(succeeded([{ directNmgy: [1, 1, 1], sun: [0, 0, 1], angularRadiusRad: 0.01, shadow: 0 }]));
});

it('traces the shadow in the neighbouring weather and never counts a chord through the planet', () => {
  const night = { ...beam, shadow: 1, sun: [0, 0, -1] as [number, number, number] };
  const daylight = { ...beam, sun: [Math.sqrt(0.75), 0, 0.5] as [number, number, number] };
  const clear = { ...water, extinctionPerKm: 0 };
  const cell: CloudColumn = { ...column, sample: () => clear, incident: () => succeeded({ ...night, others: [daylight] }),
    nearby: ({ direction, cellM }) => {
      expect(direction[0]).toBeGreaterThan(0);
      expect(cellM).toBeGreaterThan(1000);
      return succeeded(column);
    } };
  const answer = illuminate(cell, clear, 0, [0, 0, 1], visibleBands);
  if (!answer.ok) return expect.fail(answer.error.kind);
  expect(answer.value.shadows[0]).toMatchObject({ samples: 0, opticalDepth: 0 });
  expect(answer.value.shadows[1]!.opticalDepth).toBeGreaterThan(89);
  expect(answer.value.directNmgy[0]).toBeLessThan(1e-35);
});
