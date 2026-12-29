import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { BodyScene } from '../../../src/photometric/body/scene';
import { KINDS } from '../../../src/kinds/index';
import { ANIMAL_PLACES } from '../../../src/alien/places';

/**
 * What came over from the old branches and was not yet held to the old program's numbers: dinosaurs, horses, wolves and reef swimmers (`animal`), the dark world of dense air (`rock-place`), the life of the alien
 * seas (`sea-life`), and of `alien-animal` the animals of the old places, the casts, the generator's sheets and the life of the air. A visitor must not meet them. When a group is proven, take it out here.
 */
const UNPROVEN = ['animal', 'rock-place', 'sea-life'];
const SRC = join(import.meta.dirname, '../../../src');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith('.ts') ? [join(dir, f.name)] : []);

it('does not put unproven animals into a world by themselves', () => {
  const plain = { spheres: [{ id: 'world', land: {} }] } as unknown as BodyScene;
  for (const id of UNPROVEN) { const k = KINDS.find(k => k.id === id)!; expect(k, id).toBeDefined(); expect(k.wanted?.(plain) ?? null, id).toBeNull(); }
  const alien = { spheres: [{ id: 'world', land: { place: { maker: 'valley' } } }] } as unknown as BodyScene;
  for (const k of KINDS) if ([...UNPROVEN, 'alien-animal'].includes(k.id)) expect(k.wanted?.(alien) ?? null, k.id).toBeNull();
});
it('names none of them, and no place that holds them, where the page is made', () => {
  expect(ANIMAL_PLACES.length).toBeGreaterThan(0);
  const told = files(join(SRC, 'ui')).filter(f => /from '[^']*\/(alien|alien-seas|fauna)\/|kinds\/(animal|rock-place|sea-life|alien-animal)\//.test(readFileSync(f, 'utf8')));
  expect(told.map(f => f.slice(SRC.length + 1))).toEqual([]);
});
