import { describe, expect, test } from 'vitest';
import { GasParams } from '../../../../../src/makers/cosmos/galaxy/physics/dust/gas/rows';
import { VtFrameRow, VtGasBlock, VtSysRow } from '../../../../../src/engine/render/volume/layout';

describe('VolumeSampler v1 layout', () => {
  test('what the shaders take for granted beside the names', () => {
    expect(VtSysRow.cellRest).toBe(VtSysRow.cell + 1);
    expect(GasParams.at.clouds).toBe(VtGasBlock.at.hydrogen - 1);
    expect([VtSysRow.fieldShape, VtSysRow.fieldPhase, VtSysRow.fieldAmp, VtSysRow.fieldGamer, VtSysRow.shear].map(r => r - VtSysRow.fieldScale)).toEqual([1, 2, 3, 7, 8]);
    expect(VtFrameRow.shells - VtFrameRow.places).toBe(8);
  });
});
