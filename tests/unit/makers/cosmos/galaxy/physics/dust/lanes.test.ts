import { expect, it } from 'vitest';
import lanesTable from '../../../../../../../src/makers/cosmos/galaxy/physics/data/gamer/lanes.json';
import { defaultDustFieldParams, dustField, logSpiralShear } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/field';
import { fastField } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/fast-field';
import { computeGamerLut, GAMER_BANDS, GAMER_LANES, gamerBandOf, gamerLut, gamerTable, LUT_N } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/gamer';
import { gamerFormula } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/gamer/lut';
import { hasLanes, vtDustField } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/gas/eddy';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets';
import { makeGalaxyPopulation } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural';

const shear = { ...defaultDustFieldParams(4.3), lanes: true, shear: 2.4, vertical: 1.087, drive: [.9, .5] as [number, number] };

it('gives every galaxy the lanes of cloud/galaxy-real, but the Milky Way', () => {
  for (const name of ['barred', 'spiral']) {
    const ctx = makeGalaxyPopulation(findScenario(name)!.params).structureCtx, row = vtDustField(ctx, {}, true);
    expect(hasLanes(ctx)).toBe(true);
    expect(row[31]).toBe(GAMER_LANES.sheets);
    expect(Math.abs(row[2]!)).toBeCloseTo(2.4, 6);
  }
  const home = makeGalaxyPopulation(findScenario('milky_way')!.params).structureCtx;
  expect(hasLanes(home)).toBe(false);
  expect(vtDustField(home, {}, true)[31]).toBe(0);
});

it('reads the lanes the same through the fast sampler as through the slow one', () => {
  const turn = logSpiralShear(shear), fast = fastField({ ...shear, turn, plane: () => 0 });
  let worst = 0, spread = 0;
  for (let i = 0; i < 300; i++) {
    const p = [2 * Math.cos(i), 1.6 * Math.sin(1.7 * i), .04 * Math.sin(2.3 * i)] as const, width = 10 ** (-4 + 2.4 * ((i * .618) % 1));
    const slow = dustField(shear, null, p, width, turn);
    worst = Math.max(worst, Math.abs(Math.log(fast(...p, width) / slow)));
    spread += Math.log(slow) ** 2 / 300;
  }
  expect(Math.sqrt(spread)).toBeGreaterThan(.3);
  expect(worst).toBeLessThan(.12);
});

it('keeps the mean dust at every footprint', () => {
  const turn = logSpiralShear(shear), fast = fastField({ ...shear, drive: [0, 0], turn, plane: () => 0 });
  for (const width of [1e-4, 1e-3, 1e-2]) {
    let sum = 0, square = 0;
    const n = 40_000;
    for (let i = 0; i < n; i++) {
      const v = fast(40 * ((i * .754877666) % 1) - 20, 40 * ((i * .569840291) % 1) - 20, .1 * ((i * .618033989) % 1), width);
      sum += v; square += v * v;
    }
    const mean = sum / n;
    expect(Math.abs(mean - 1)).toBeLessThan(3 * Math.sqrt((square / n - mean * mean) / n) + .02);
  }
});

it('holds the table and the means that cloud/galaxy-real baked', () => {
  const kept = gamerLut(GAMER_LANES), fresh = computeGamerLut(GAMER_LANES, 2, LUT_N, GAMER_BANDS);
  let worst = 0;
  for (let i = 0; i < kept.length; i += 28) worst = Math.max(worst, Math.abs(kept[i]! - fresh[i]!));
  expect(worst).toBeLessThan(.02);
  expect(lanesTable.formula).toBe(gamerFormula(GAMER_LANES));
  for (let b = 0; b < GAMER_BANDS; b++) {
    const table = gamerTable(gamerBandOf(GAMER_LANES, b), 2, b);
    table.measured().forEach((mean, j) => expect(table.lnMean[j]).toBeCloseTo(Math.log(mean), 9));
  }
});
