import { expect, it } from 'vitest';
import { ownerBytes } from '../../../../../../../src/engine/run/memory/owner-bytes';
import { region } from '../../../../../../../src/makers/land/terrain/landforms/water/region';
import { Drawer, earthLook, prepare } from '../../../../../../../src/makers/land/terrain/landforms/water/view';

it('holds only the average heights while sampling a river surface and opens the ray bounds once when queried', () => {
  const field = region('channel', 128, 5, 11);
  field.rock.forEach((_, i) => { field.rock[i] = i % field.n; });
  const look = earthLook({}), prep = prepare(field, look), drawer = new Drawer(field, prep, look);
  const bytes = () => ownerBytes({ field, prep }).prep;
  const values = [1, 5, 12, 20, 40, 80].map(fp => drawer.ground(203, 125, fp));
  expect(prep.av.at(-1)![0]).toBe((field.n - 1) / 2);
  expect(bytes()).toBe(prep.av.reduce((sum, level) => sum + level.byteLength, 0));
  const bounds = prep.bound;
  expect(bounds.length).toBe(field.n ** 2);
  expect(prep.hi.at(-1)![0]).toBe(Math.max(...prep.hi[0]!));
  expect(bytes()).toBeGreaterThan(bounds.byteLength * 2);
  expect(prep.bound).toBe(bounds);
  expect([1, 5, 12, 20, 40, 80].map(fp => drawer.ground(203, 125, fp))).toEqual(values);
});
