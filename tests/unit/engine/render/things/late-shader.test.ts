import { expect, it } from 'vitest';
import { INSTANCE_WORDS } from '../../../../../src/engine/render/crowds/types';
import { formsThatPass, stepThings } from '../../../../../src/engine/render/things/parts';
import type { SolidItem } from '../../../../../src/engine/render/things/scene';
import { Comings } from '../../../../../src/engine/run/level/comings';
import { ARRIVES_S, Passing } from '../../../../../src/engine/run/level/passing';

const FRAME_S = 1 / 60;
const thing = (key: string, form: number): SolidItem => {
  const placed = new Float32Array(INSTANCE_WORDS);
  new Uint32Array(placed.buffer)[16] = form;
  return { key, frame: 'earth', at: [0, 0, 0], radiusM: 1, words: new Uint32Array(1), placed };
};

it.each([0, .3, 7])('holds a thing back for the %s seconds that its shader takes, and then gives it its whole fade', shaderS => {
  const comings = new Comings<SolidItem>(), oak = thing('oak', 0), lily = thing('lily', 1), forms = [{ program: 0 }, { program: 1 }], here = { lods: [{ resident: true }] };
  const look = (items: readonly SolidItem[], nowS: number, isHere: boolean) => {
    const drawn = comings.drawn(new Map(items.map(item => [item.key, item])));
    stepThings(comings, [...drawn.values()], formsThatPass(forms, [here, here], [true, isHere || 'coming']), true, new Passing(nowS));
    const [begins, ends] = comings.shows('lily');
    return ends - begins;
  };
  look([oak], 0, true);
  const shares: number[] = [];
  for (let frame = 1; frame <= Math.ceil((shaderS + 1) / FRAME_S); frame++) {
    const nowS = frame * FRAME_S, share = look([oak, lily], nowS, nowS >= shaderS);
    if (nowS < shaderS) expect(share).toBe(0); else shares.push(share);
    expect(comings.shows('oak')).toEqual([0, 1]);
  }
  expect(shares[0]).toBeLessThanOrEqual(FRAME_S / ARRIVES_S + 1e-9);
  expect(shares.at(-1)).toBe(1);
  expect(shares.filter(share => share < 1).length * FRAME_S).toBeGreaterThan(ARRIVES_S - 2 * FRAME_S);
  for (let i = 1; i < shares.length; i++) expect(shares[i]! - shares[i - 1]!).toBeLessThanOrEqual(FRAME_S / ARRIVES_S + 1e-9);
});
