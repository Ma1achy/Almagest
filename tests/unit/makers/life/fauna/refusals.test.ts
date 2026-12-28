import * as worlds from '../../../../../src/engine/simulate/worlds/scene';
import { ageWorld, AGE_CASTS } from '../../../../../src/ui/search/cast-worlds';
import { expect, it, vi } from 'vitest';
import { checkAnimal } from '../../../../../src/makers/life/fauna/request';
import { placedAnimal } from '../../../../../src/engine/simulate/life/fauna/placement';
import { grown } from '../../../../../src/makers/life/fauna/cast';
import { DESIGNS } from '../../../../../src/makers/life/fauna/plans/bodies';
import { filmOf } from '../../../../../src/makers/life/fauna/plans/words';
import { KINDS } from '../../../../../src/makers/life/fauna/aloft/kinds';
import { speciesOf } from '../../../../../src/engine/simulate/life/tree/form';
import { workerFaults } from '../../../../../src/core/workers/spawn';

it('refuses unknown designs, poses and movement before growing the animal', () => {
  const design = Object.keys(DESIGNS).find(id => !filmOf(id))!;
  expect(checkAnimal({ design: 'absent', pose: 'rest' })).toMatchObject({ error: { kind: 'design', id: 'absent' } });
  expect(checkAnimal({ design, pose: 'absent' })).toMatchObject({ error: { kind: 'pose', id: design, pose: 'absent' } });
  expect(checkAnimal({ design, pose: 'clip' })).toMatchObject({ error: { kind: 'movement', id: design } });
  const place: Parameters<typeof placedAnimal>[1] = { frame: 'test', offset: [0, 0, 0], turn: [0, 0, 0, 1] };
  for (let i = 0; i < 2; i++) expect(placedAnimal(0, place, { design, pose: 'absent' })).toEqual([]);
  expect(workerFaults.filter(s => s.includes("No pose 'absent'"))).toHaveLength(1);
});

it('returns the absent cast, size, graft, air kind and tree species', () => {
  const b = { design: 'absent', pose: '' }, cast = { file: 'absent', name: 'x' };
  expect(grown(cast, { px: 1 })).toMatchObject({ error: { kind: 'cast', file: 'absent' } });
  expect(checkAnimal({ ...b, cast })).toMatchObject({ error: { kind: 'size', key: 'absent x' } });
  expect(checkAnimal({ ...b, bred: { world: 'absent', seed: 1 } })).toMatchObject({ error: { kind: 'size' } });
  expect(checkAnimal({ ...b, aloft: { kind: 'absent' } })).toMatchObject({ error: { kind: 'air-kind', design: 'absent' } });
  const kind = Object.keys(KINDS)[0]!;
  expect(checkAnimal({ ...b, aloft: { kind, graft: [kind, 'absent', 'x', 1, 1] } })).toMatchObject({ error: { kind: 'part', part: 'absent' } });
  expect(speciesOf('absent')).toMatchObject({ error: { kind: 'tree', id: 'absent' } });
});

it('refuses an age cast on a world without land', () => {
  const make = worlds.livingSphere;
  const sphere = vi.spyOn(worlds, 'livingSphere').mockImplementationOnce((...args) => {
    const world = make(...args);
    delete world.land;
    return world;
  });
  try {
    const cast = AGE_CASTS[0]!;
    expect(ageWorld(cast)).toEqual({ ok: false, error: { kind: 'land', cast } });
  } finally { sphere.mockRestore(); }
});
