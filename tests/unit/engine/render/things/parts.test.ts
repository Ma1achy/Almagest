import { expect, it } from 'vitest';
import { INSTANCE_WORDS } from '../../../../../src/engine/render/crowds/types';
import { copiesOf, drawParts, formsThatPass, hasForm } from '../../../../../src/engine/render/things/parts';
import { HALF_M, innerM, TEXELS } from '../../../../../src/engine/render/things/shade';
import type { SolidForm } from '../../../../../src/engine/render/things/scene';

const form = (program: number): SolidForm => ({ program, slot: 0, levels: [] });
const placed = (copies: readonly number[]) => {
  const count = copies.reduce((a, b) => a + b, 0), data = new Float32Array(count * INSTANCE_WORDS), words = new Uint32Array(data.buffer);
  let i = 0;
  copies.forEach((n, at) => { for (let k = 0; k < n; k++) words[i++ * INSTANCE_WORDS + 16] = at; });
  return { data, count };
};

it('cuts the things of a picture into passes of a counted size, each drawn once', () => {
  const buckets = [30, 300].flatMap((corners, at) => { const one = form(at); return [3, corners].map((c, level) => ({ form: one, level, made: 0, corners: c })); });
  const third = form(2);
  buckets.push({ form: third, level: 0, made: 0, corners: 0 }, { form: third, level: 1, made: 0, corners: 600 });
  expect(drawParts(buckets, copiesOf(placed([10, 5, 1])), undefined, 600)).toEqual([[0, 1, 2], [3], [5]]);
  expect(drawParts(buckets, copiesOf(placed([10, 5, 1])), undefined, 1e9)).toEqual([[0, 1, 2, 3, 5]]);
  expect(drawParts(buckets, copiesOf(placed([0, 0, 1])), undefined, 600)).toEqual([[5]]);
  expect(drawParts(buckets, copiesOf(placed([10, 5, 1])), { of: (form, level) => form === 1 && level === 1 ? 0 : undefined }, 600)).toEqual([[0, 1, 2, 3, 5]]);
});

it('holds back a thing that has come until the shaders are there by which it can ease, and no longer if they are refused', () => {
  const forms = [form(0), form(1), form(2), form(3)], here = { lods: [{ resident: true }] }, late = { lods: [{ resident: false }] };
  const standing = formsThatPass(forms, [here, here, here, late], [true, 'coming', false, true]);
  expect(standing).toEqual([true, false, true, false]);
  expect(hasForm({ placed: placed([0, 2]).data }, standing)).toBe(false);
  expect(hasForm({ placed: placed([1, 2]).data }, standing)).toBe(true);
});

it('leaves out of a wide square of shade only what the square within it answers for', () => {
  expect(innerM(0)).toBe(0);
  for (let i = 1; i < HALF_M.length; i++) {
    const texelM = 2 * HALF_M[i]! / TEXELS;
    expect(innerM(i)).toBeLessThan(0.96 * HALF_M[i - 1]! - 4 * texelM);
    expect(innerM(i)).toBeGreaterThan(0.8 * HALF_M[i - 1]!);
  }
});
