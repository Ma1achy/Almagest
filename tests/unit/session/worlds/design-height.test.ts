import { expect, it } from 'vitest';
import { held } from '../../../../src/makers/land/planet-sites/living/ground/relief';
import { designNamed } from '../../../../src/session/worlds/design';
import { designSurface } from '../../../../src/session/worlds/design/surface';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

it('has the globe of a design before its height is asked, so that no asking makes it in one piece', async () => {
  const design = designNamed('place-l-meadow')!, sphere = design.scene.spheres.find(({ land }) => land?.planet)!, planet = sphere.land!.planet!;
  const take = facesFor(plugs, { seed: 11, how: NONE })({ id: 'test', name: 'test', ticket: 'test', reads: ['ground', 'facts', 'changes'] });
  expect(held(planet, sphere.radiusM)).toBeUndefined();
  const surface = valueOf(await designSurface({ address: `place-l-meadow>0/3/0/0/11>${sphere.id}`, moment: 0n }, design, sphere.id, take));
  expect(held(planet, sphere.radiusM)).toBeDefined();
  expect(valueOf(surface.reliefAt!({ direction: [1, 0, 0], cellM: 1 }))).toBeTypeOf('number');
}, 120_000);
