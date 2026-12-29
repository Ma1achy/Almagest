import { expect, it } from 'vitest';
import type { BodyScene } from '../../../src/photometric/body/scene';
import { KINDS } from '../../../src/kinds/index';
import { ANIMAL_PLACES, hasAnimals } from '../../../src/alien/places';
import { systemOf } from '../../../src/photometric/body/living/scenes';
import accepted from '../../../src/ui/accepted.json';
import { namedPlace } from '../../../src/ui/by-name';
import { LIST, listed } from '../../../src/ui/listed';
import { SearchPage } from '../../../src/ui/search-page';
import { rig } from '../interface/rig';

/**
 * What came over from the old branches and was not yet held to the old program's numbers: dinosaurs, horses, wolves and reef swimmers (`animal`), the dark world of dense air (`rock-place`), the life of the alien
 * seas (`sea-life`), and of `alien-animal` the animals of the old places, the casts, the generator's sheets and the life of the air. A visitor must not meet them. When a group is proven, take it out here.
 */
const UNPROVEN = ['animal', 'rock-place', 'sea-life'];

it('does not put unproven animals into a world by themselves', () => {
  const plain = { spheres: [{ id: 'world', land: {} }] } as unknown as BodyScene;
  for (const id of UNPROVEN) { const k = KINDS.find(k => k.id === id)!; expect(k, id).toBeDefined(); expect(k.wanted?.(plain) ?? null, id).toBeNull(); }
  const alien = { spheres: [{ id: 'world', land: { place: { maker: 'valley' } } }] } as unknown as BodyScene;
  for (const k of KINDS) if ([...UNPROVEN, 'alien-animal'].includes(k.id)) expect(k.wanted?.(alien) ?? null, k.id).toBeNull();
});
/** The unproven kinds a listed place holds: asked of its own scene, by the wish of the kind itself. */
const heldIn = async (id: string): Promise<string[]> => {
  const named = systemOf(id) ? undefined : namedPlace(id); await named?.soon();
  const scene = systemOf(id) ?? named?.make(0n); if (!scene) return [];
  const bare = id.startsWith('alien-') && scene.spheres.every(x => !x.land?.place?.alien || !hasAnimals(x.land.place.alien.id));
  return KINDS.filter(k => (UNPROVEN.includes(k.id) || k.id === 'alien-animal' && !bare) && !!k.wanted?.(scene)).map(k => k.id);
};
it('lets nobody meet them who does not have the full link of their place', async () => {
  const held = new Map<string, string[]>(); for (const { id } of LIST) { const k = await heldIn(id); if (k.length) held.set(id, k); }
  // The list knows such places of each kind that has one: else this test would hold nothing. Every place of the old makers of animals, of the old ages and of the dark world is among them.
  expect(new Set([...held.values()].flat())).toEqual(new Set(['animal', 'rock-place', 'alien-animal', 'sea-life']));
  expect(ANIMAL_PLACES.length).toBeGreaterThan(0);
  for (const { id } of LIST) if (/^(age-|alien-dark-|alien-sea-)/.test(id) || ANIMAL_PLACES.some(a => id === `alien-${a}` || id.startsWith(`alien-${a}-`))) expect(held.has(id), id).toBe(true);
  // None has a yes, by the list or by the file it comes from: take the group out above, with its numbers, before its first picture is accepted.
  for (const [id, kinds] of held) expect({ id, kinds, accepted: listed(id)!.accepted || id in accepted }).toEqual({ id, kinds, accepted: false });
  // Nor does the page lead to one: not the lines that open scenes, nor Find in any tab, nor its name or its id typed there.
  const r = rig(720, 450); r.m.attach(r.engine); expect(r.engine.all).toBeFalsy(); r.m.search = new SearchPage(r.m, () => null);
  const offered = (where: string) => { for (const x of r.m.rows()) expect(held.has(x.id.replace(/^scene-/, '')), `${where}: ${x.id}`).toBe(false); };
  for (const x of r.m.sceneRows()) expect(held.has(x.id.replace(/^scene-/, '')), x.id).toBe(false);
  r.m.wake(); r.m.act('find'); expect(r.m.tabs()).toContain('Near');
  r.m.tabs().forEach((tab, i) => { r.m.page!.tab = i; offered(tab); });
  for (const id of held.keys()) for (const said of [id, listed(id)!.name]) { r.m.typed(said); offered(`typed ${said}`); }
  // A random visit is a galaxy, never a place of the list.
  for (let i = 0; i < 20; i++) { r.engine.surprise(); expect(r.engine.system).toBeNull(); expect(held.has(r.engine.session.activeScenario.id)).toBe(false); }
}, 300_000);
