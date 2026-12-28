import { expect, it } from 'vitest';
import { twoSuns, type BodyScene } from '../../../../../src/engine/simulate/worlds/scene';
import { LAND_VIEWS, landScene } from '../../../../../src/kinds/land/planet/land/views';
import { WORLD_NAMES, livingScene } from '../../../../../src/kinds/land/planet/living/example';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { ANIMAL_PLACES, hasAnimals } from '../../../../../src/makers/life/alien/site-catalogue';
import accepted from '../../../../../src/ui/universe/accepted.json';
import { namedPlace } from '../../../../../src/ui/search/by-name';
import { LIST, listed } from '../../../../../src/ui/search/listed';

const UNPROVEN = ['animal', 'rock-place', 'sea-life'];
const worldSystems = [{ id: 'two-suns', make: twoSuns }, ...WORLD_NAMES.map(w => ({ id: `${w}-world`, make: () => livingScene(w) }))];
const worldOf = (id: string): BodyScene | null => worldSystems.find(s => s.id === id)?.make() ?? (v => v ? landScene(v) : null)(LAND_VIEWS.find(v => v.id === id));

it('does not put unproven animals into a world by themselves', () => {
  const plain = { spheres: [{ id: 'world', land: {} }] } as unknown as BodyScene;
  for (const id of UNPROVEN) { const k = WORLD_KINDS.find(k => k.id === id)!; expect(k, id).toBeDefined(); expect(k.wanted?.(plain) ?? null, id).toBeNull(); }
  const alien = { spheres: [{ id: 'world', land: { place: { maker: 'valley' } } }] } as unknown as BodyScene;
  for (const k of WORLD_KINDS) if ([...UNPROVEN, 'alien-animal'].includes(k.id)) expect(k.wanted?.(alien) ?? null, k.id).toBeNull();
});
const heldIn = async (id: string): Promise<string[]> => {
  const known = worldOf(id);
  const named = known ? undefined : namedPlace(id); await named?.soon();
  const scene = known ?? named?.make(0n); if (!scene) return [];
  const bare = id.startsWith('alien-') && scene.spheres.every(x => !x.land?.place?.alien || !hasAnimals(x.land.place.alien.id));
  return WORLD_KINDS.filter(k => (UNPROVEN.includes(k.id) || k.id === 'alien-animal' && !bare) && !!k.wanted?.(scene)).map(k => k.id);
};
it('lets nobody meet them who does not have the full link of their place', async () => {
  const held = new Map<string, string[]>(); for (const { id } of LIST) { const k = await heldIn(id); if (k.length) held.set(id, k); }
  expect(new Set([...held.values()].flat())).toEqual(new Set(['animal', 'rock-place', 'alien-animal', 'sea-life']));
  expect(ANIMAL_PLACES.length).toBeGreaterThan(0);
  for (const { id } of LIST) if (/^(age-|alien-dark-|alien-sea-)/.test(id) || ANIMAL_PLACES.some(a => id === `alien-${a}` || id.startsWith(`alien-${a}-`))) expect(held.has(id), id).toBe(true);
  for (const [id, kinds] of held) expect({ id, kinds, accepted: listed(id)!.accepted || id in accepted }).toEqual({ id, kinds, accepted: false });
}, 300_000);
