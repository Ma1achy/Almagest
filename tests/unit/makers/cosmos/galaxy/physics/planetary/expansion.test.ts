import { expect, it } from 'vitest';
import { openGalaxyLaws } from '../../../../../../../src/makers/cosmos/galaxy/laws/face';
import { USUAL_SPIRAL_RECORD } from '../../../../../../../src/makers/cosmos/galaxy/laws/records';
import { planetaryNebulae } from '../../../../../../../src/makers/cosmos/galaxy/physics/planetary/population';
import { mix, nebulaClass, PN_MAX_PC, PN_MIN_PC } from '../../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { shellAt } from '../../../../../../../src/makers/cosmos/galaxy/physics/planetary/expansion';

it('keeps the reference shell, grows it and gives each later shell its own identity', () => {
  const id = mix(19);
  expect(shellAt(19, 0)).toEqual({ id, ...nebulaClass(id) });
  for (const moment of [-1, 1]) {
    const shell = shellAt(19, moment);
    expect(shell.id).not.toBe(id);
    expect(shell.radiusPc).toBeGreaterThanOrEqual(PN_MIN_PC);
    expect(shell.radiusPc).toBeLessThan(PN_MAX_PC);
  }
  const ctx = openGalaxyLaws(USUAL_SPIRAL_RECORD).structure;
  const first = planetaryNebulae(ctx);
  const after = planetaryNebulae({ ...ctx, params: { ...ctx.params, stellarTimeMyr: 0.001 } });
  expect(new Set(after.ids).size).toBe(after.count);
  const index = first.ids.findIndex((id, i) => id === after.ids[i]);
  expect(index).toBeGreaterThanOrEqual(0);
  expect(after.data[8 * index + 3]).toBeGreaterThan(first.data[8 * index + 3]!);
  expect(after.data[8 * index + 5]).toBeLessThan(first.data[8 * index + 5]!);
  expect(after.ids).not.toEqual(first.ids);
});
