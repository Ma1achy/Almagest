import { expect, it } from 'vitest';
import { findScenario, withGenerator } from '../../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { MILKY_WAY_SCENARIO_ID } from '../../../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { openGalaxyLaws } from '../../../../../../../../src/makers/cosmos/galaxy/laws/face';
import { recordFromProceduralParams } from '../../../../../../../../src/makers/cosmos/galaxy/laws/records';
import { marchedParts } from '../../../../../../../../src/engine/render/volume/galaxies/matter';
import { feathersAt, gasGathers, gasStability } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/feathers';

const MOST = 40;
const disc = (gasFraction?: number) => {
  const p = withGenerator(findScenario(MILKY_WAY_SCENARIO_ID)!.params, 'measured');
  const params = gasFraction === undefined ? p : { ...p, gasFraction };
  return marchedParts(openGalaxyLaws(recordFromProceduralParams(params, 'test/' + gasFraction)).structure)[0]!;
};
const strength = (ctx: ReturnType<typeof disc>) => {
  const m = ctx.gas!.model;
  let sum = 0;
  for (let i = 0; i < MOST; i++) for (const { gain } of feathersAt(ctx, m, 4 + 8 * i / MOST, 1)) sum += gain;
  return sum;
};

it('sheds feathers by the weight of the gas: fewer with less of it, none from a disc almost without', () => {
  const usual = strength(disc()), poor = strength(disc(.03)), none = strength(disc(.004));
  expect(usual).toBeGreaterThan(5);
  expect(poor).toBeLessThan(.7 * usual);
  expect(none).toBe(0);
});

it('gives the number of Toomre for the gas at the Sun, between one and four', () => {
  const m = disc().gas!.model, q = gasStability(m, 8.2);
  expect(q).toBeGreaterThan(1);
  expect(q).toBeLessThan(4);
  expect(gasGathers(m, 8.2)).toBeGreaterThan(.9);
});
