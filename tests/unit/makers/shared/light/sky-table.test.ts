import { expect, it } from 'vitest';
import { Air } from '../../../../../src/core/physics/light/ball-air';
import { skyJobs } from '../../../../../src/engine/render/matter/surface/sky-jobs';
import { skyTable, type SkyAsk } from '../../../../../src/core/physics/light/sky-table';

const EARTH: SkyAsk = { radiusM: 6.371e6, scaleM: 8000, g: 0.1, lossPerM: [3e-5, 1.2e-5, 6e-6], spreads: [1, 0.98, 0.95] };

it('gives the page the same light of a sky from a job as it would work out itself', () => {
  const own = skyTable(EARTH), away = skyJobs[0]!.jobs.table.run(structuredClone(EARTH));
  expect([...away]).toEqual([...own]);
  const air = new Air({ top: 80_000, ray: 0, hr: 8000, mie: 0, hm: 8000, mieSlope: 0, ssa: () => 1, g: 0.1, ozone: 0, ground: 0.2 }, EARTH.radiusM, [1, 1, 1],
    { br: new Float64Array(3), bm: Float64Array.from(EARTH.lossPerM), am: Float64Array.from(EARTH.spreads), bo: new Float64Array(3) });
  expect([...own]).toEqual([...air.E]);
});
