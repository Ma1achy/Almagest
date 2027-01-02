import { expect, it } from 'vitest';
import { StructureJoin, structurePieces } from '../../../../../src/engine/render/frame/structure-pieces';
import { buildGalaxyStructureContext } from '../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { defaultParams } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';

it('cuts the structure of a galaxy into small parts and joins them to the same again', () => {
  const whole = structuredClone(buildGalaxyStructureContext(defaultParams(), false, true)), pieces = structurePieces('home', whole), join = new StructureJoin();
  let made: typeof whole | undefined;
  for (const piece of pieces) { expect(made).toBeUndefined(); made = join.add(structuredClone(piece)); }
  expect(made).toEqual(whole);
});
