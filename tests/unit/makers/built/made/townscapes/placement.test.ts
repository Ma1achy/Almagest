import { expect, expectTypeOf, it } from 'vitest';
import type { traces } from '../../../../../../src/makers/life/flora/places/between';
import { stage, type Scenery } from '../../../../../../src/makers/built/made/buildings/scene';
import type { Vector3 } from '../../../../../../src/makers/built/made/living-ground/kit';
import type { Placed } from '../../../../../../src/makers/built/made/living-places/build';
import type { country } from '../../../../../../src/makers/life/flora/sites/causes/land';
import type { carpet } from '../../../../../../src/makers/built/made/living-places/carpet';
import type { life } from '../../../../../../src/makers/built/made/living-places/moving';

it('places plants and moving life on the same country', () => {
  expectTypeOf<typeof carpet>().parameter(1).toEqualTypeOf<ReturnType<typeof country>>();
  expectTypeOf<typeof life>().parameter(1).toEqualTypeOf<ReturnType<typeof country>>();
});

it('lets a place override just the trace settings it needs', () => {
  const options: Placed['traces'] = { ants: 1, webs: 2 };
  expectTypeOf<NonNullable<Placed['traces']>>().toEqualTypeOf<Partial<Parameters<typeof traces>[3]>>();
  expectTypeOf(options).toMatchTypeOf<Partial<Parameters<typeof traces>[3]>>();
});

it('uses the target for the camera and hands the grower an eye position without a leaf look', () => {
  const view: Scenery = {
    sites: [], herbs: [], eye: [0, 0], high: 2, look: [0, 4, 2],
    ground: { seed: 1, cause: { T: 12, swing: 9, wet: 0.5, soil: 0.5, age: 60 } },
  };
  const placed = stage(view, p => p);
  expectTypeOf(placed.at).toEqualTypeOf<Vector3>();
  expect(placed.at.slice(0, 2)).toEqual(view.eye);
  expect(placed.to).toEqual([90, 0]);
  expect(placed.look).toBeUndefined();
});
