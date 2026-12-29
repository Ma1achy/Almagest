import { readMaterial } from './read';
import { expect, it, vi } from 'vitest';
import * as halves from '../../../../../src/engine/render/drawn/sheets/marks/f16';
import { packMaterial } from '../../../../../src/engine/render/matter/row';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';

it('uses the renderer’s binary16 pair writer even for subnormal slopes', () => {
  const writer = vi.spyOn(halves, 'packHalf2');
  try {
    const row = { ...KINDS.granite(), rough: .5, reliefM: 2 ** -24 };
    const words = packMaterial(row);
    expect(writer).toHaveBeenCalledWith(row.rough, row.reliefM);
    expect(halves.unpackHalf2(words[6]!)).toEqual([row.rough, row.reliefM]);
  } finally {
    writer.mockRestore();
  }
});

it('retains the optical path through ice from thin films to the widest sheet', () => {
  for (const thickM of [1e-6, .0002, .004, .1, .6, 2, 10, 100]) {
    const row = { ...KINDS.ice(), thickM };
    const actual = readMaterial(packMaterial(row));
    expect(actual.family).toBe(row.family);
    expect(packMaterial(actual)).toEqual(packMaterial(row));
    // source: half a logarithmic step over five decades in 254 intervals
    expect(Math.abs(Math.log(actual.thickM / thickM)), String(thickM)).toBeLessThan(.023);
  }
});
