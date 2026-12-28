import { expect, it } from 'vitest';
import { GAS_PARAM_VEC4 } from '../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { VT_FILL_COMP_FLOATS, VT_FILL_ROWS, vtFillData } from '../../../../../src/engine/render/volume/fill-tables';
import { MAX_SYSTEMS } from '../../../../../src/engine/render/volume/scene/index';

it('leaves the fill rows of a galaxy in place, too', () => {
  const one = (x: number) => ({ rows: new Float32Array(4 * VT_FILL_ROWS).fill(x), comps: new Float32Array(VT_FILL_COMP_FLOATS).fill(x) }), gas = (x: number) => new Float32Array(4 * GAS_PARAM_VEC4).fill(x);
  const a = vtFillData([one(1)], [gas(3)], MAX_SYSTEMS), b = vtFillData([one(1), one(2)], [gas(3), gas(4)], MAX_SYSTEMS), bits = (f: Float32Array) => new Uint32Array(f.buffer);
  expect(b.length).toBe(a.length);
  expect(vtFillData([], [], MAX_SYSTEMS).length).toBe(a.length);
  const mine = [...bits(a)].flatMap((x, i) => x ? [i] : []);
  expect(mine.length).toBeGreaterThan(4 * GAS_PARAM_VEC4); expect(mine.map(i => bits(b)[i])).toEqual(mine.map(i => bits(a)[i]));
});
