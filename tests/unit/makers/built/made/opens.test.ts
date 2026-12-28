import { valueOf } from '../../../names/value';
import { expect, it } from 'vitest';
import { livingSphere } from '../../../../../src/engine/simulate/worlds/scene';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { PICTURES, TOO_LARGE } from '../../../../../src/makers/built/made/pictures';
import { LISTED, PICTURED, madeStage } from '../../../../../src/session/worlds/made-stage';

const openMade = (n: string) => PICTURED(n) ? valueOf(madeStage(n, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM))) : null;

it('opens by its name, and all that the list names', () => {
  expect(PICTURES.map(p => p[0]).filter(n => !PICTURED(n) && !TOO_LARGE.includes(n))).toEqual([]);
  for (const n of TOO_LARGE) expect(openMade(n), n).toBeNull();
  for (const [n] of [...PICTURES.filter(p => !TOO_LARGE.includes(p[0])), ...LISTED]) expect(openMade(n)?.laid?.length, n).toBe(1);
});
