import { expect, it } from 'vitest';
import { all, lend } from '../../../../../src/makers/life/alien/body-plans/record';
import { all as peoples } from '../../../../../src/makers/life/alien/cultures/people';
import { lend as lendThing } from '../../../../../src/makers/life/alien/cultures/remix';
import { view } from '../../../../../src/makers/life/alien/planetary-habitats/views';
import { wild } from '../../../../../src/makers/life/alien/planetary-habitats/record';
import { placedScene } from '../../../../../src/makers/life/alien/site-catalogue/placement';
import { workerFaults } from '../../../../../src/core/workers/spawn';
import { LOOK, Scene } from '../../../../../src/makers/life/alien/living-ground/kit';
import { water } from '../../../../../src/makers/life/alien/living-ground/place';

it('reports the missing donor or recipient and preserves both original designs', () => {
  const first = all()[0]!, second = all()[1]!, part = first.parts[0]!.name;
  const before = structuredClone([first, second]);
  expect(lend(second, first, 'absent', part)).toMatchObject({ error: { kind: 'part', design: first.id, part: 'absent' } });
  expect(lend(second, first, part, 'absent')).toMatchObject({ error: { kind: 'part', design: second.id, part: 'absent' } });
  expect([first, second]).toEqual(before);
  const town = peoples().find(p => p.look)!;
  expect(lendThing(town, 'absent', town, 'door')).toMatchObject({ error: { kind: 'thing', design: town.id, thing: 'absent' } });
});

it('omits a refused camera and tells once', () => {
  expect(wild('absent')).toMatchObject({ error: { kind: 'world', name: 'absent' } });
  expect(view('absent')).toMatchObject({ error: { kind: 'place', name: 'absent' } });
  expect(view('limn-absent')).toMatchObject({ error: { kind: 'camera', place: 'limn', camera: 'absent' } });
  for (let i = 0; i < 2; i++) expect(placedScene({ id: 'limn', cam: 'absent' })).toBeNull();
  expect(workerFaults.filter(s => s.includes("camera 'absent' at limn"))).toHaveLength(1);
});

it('returns the first water level without throwing out of a ground enquiry', () => {
  const scene = new Scene();
  LOOK.last = 'water';
  try {
    water(scene, 2, 10, [0, 0, 0]);
    water(scene, 4, 10, [0, 0, 0]);
    expect(scene.waters.map(w => w.z)).toEqual([2]);
  } finally { LOOK.last = undefined; }
});
