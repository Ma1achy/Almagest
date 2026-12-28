// Writes the gas field's constants for remnant.cpp: GAS_OUT=/path/gas.bin npx vitest run tools/studies/remnants/dump.test.ts
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { gamerLut, GAMER_DEFAULTS, GAMER_ROTATIONS, GAMER_LACUNARITY, GAMER_OFFSETS } from '../../../src/makers/cosmos/galaxy/physics/dust/gamer';
import { defaultDustFieldParams, dustFieldUniform } from '../../../src/makers/cosmos/galaxy/physics/dust/field';
it('dumps the gas field', () => {
  const lut = gamerLut(GAMER_DEFAULTS).filter((_, i) => i % 4 === 0);
  if (process.env.GAS_OUT) writeFileSync(process.env.GAS_OUT, Float32Array.from([...dustFieldUniform(defaultDustFieldParams(1)), ...GAMER_ROTATIONS.flat(), ...GAMER_LACUNARITY, ...GAMER_OFFSETS.flat(), ...lut]));
});
