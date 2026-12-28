// The infrared deep field (scenes.py _deep, lightcone.py of cloud/early-universe): the engine's own galaxies in the old camera.
import { describe, expect, test } from 'vitest';
import { beamOf, discsOf } from '../../../../../src/kinds/cosmos/early-universe/background/beam';
import { DEEP, DEEP_CAMERA, deepView, neutralAt } from '../../../../../src/kinds/cosmos/early-universe/deep';
import { defaultCosmology } from '../../../../../src/core/physics/cosmology';
import type { Seen } from '../../../../../src/universe/sky/index';

const cosmos = defaultCosmology();

const one = (o: Partial<Seen>): Seen => ({ key: '', row: 0, name: [7, 9], at: [3300, .2, .1], axis: [0, .6, .8], turn: 0, z: 1, kind: 0, satellite: false, light: new Float32Array(8).fill(1e10), ball: new Float32Array(8), ballKpc: 1, discKpc: 6, flat: .15, round: .8, dustPower: 0, dustK: 30, radio: 0, xray: 0, fade: 1, ...o });
describe('the deep field', () => {
  test('discs stand as the old picture has them: to the right is y, up is z, the long side across the axis', () => {
    const [d, ...k] = discsOf(one({})); expect(d![0]).toBeCloseTo(.5 + .2 / 3300 * 206264.8 / 130, 5); expect(d![1]).toBeCloseTo(.5 - .1 / 3300 * 206264.8 / 130 * 16 / 9, 5);
    // 6 kpc at redshift 1 are .75 seconds of arc, 9.2 points of the old picture
    expect(d![2]).toBeCloseTo(9.2, 0); expect(d![3]).toBeCloseTo(.15, 3); const roll = d![4]!; expect(Math.abs(Math.cos(roll) * .6 - Math.sin(roll) * .8)).toBeLessThan(1e-9); expect(k).toHaveLength(26);
    const all = (l: number[][], b: number) => l.reduce((s, q) => s + q[b]!, 0), far = discsOf(one({ discKpc: 1 })); expect(far).toHaveLength(1); expect(all([d!, ...k], 6)).toBeCloseTo(far[0]![6]!, 6); expect(cosmos.ageGyr(1)).toBeGreaterThan(5); expect(cosmos.ageGyr(1)).toBeLessThan(7);
  });
  test('light under the line of hydrogen does not come through from far', () => { const [d] = discsOf(one({ at: [9600, 0, 0], z: 9.5, discKpc: .5 })); expect(d![7]!).toBeGreaterThan(0); expect(d![5]).toBeGreaterThan(0); const near = discsOf(one({ at: [8400, 0, 0], z: 6, discKpc: .5 }))[0]!; expect(d![7]! / d![6]!).toBeLessThan(.6 * near[7]! / near[6]!); expect(neutralAt(4)).toBe(0); expect(neutralAt(20)).toBeGreaterThan(.99); });
  test('a piece of the beam is the engine\'s own light cone', () => {
    const v = deepView(1), p = v.beam!.find(b => b.from <= 3400 && b.to > 3400)!, { rows } = beamOf(p), n = rows.length / 12; expect(v.beam!.length).toBeGreaterThan(90); expect(v.beam!.at(-1)!.to).toBeGreaterThan(10000); expect(rows.every(Number.isFinite)).toBe(true); console.log(n, 'discs'); expect(n).toBeGreaterThan(15);
    for (let i = 0; i < n; i++) { const r = rows.subarray(12 * i, 12 * i + 12), z = r[0]!, x = -r[1]! / z / DEEP_CAMERA.tan, y = r[2]! / z / DEEP_CAMERA.tan; expect(z).toBeCloseTo(40, 3); expect(Math.abs(x)).toBeLessThan(1.3); expect(Math.abs(y)).toBeLessThan(.8); expect(r[3]! * 800 / DEEP_CAMERA.tan / z).toBeGreaterThan(.44); }
    expect(DEEP.wide).toBe(1600);
  }, 300000);
});
