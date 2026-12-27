import { expect, it } from 'vitest';
import { KINDS } from '../../../src/kinds/index';
import { hasAnimals } from '../../../src/makers/alien/places';
import { systemOf } from '../../../src/kinds/planet/living/scenes';
import { namedPlace } from '../../../src/ui/by-name';
import { LIST, listed } from '../../../src/ui/listed';
import { SearchPage } from '../../../src/ui/search-page';
import { rig } from '../interface/rig';

const UNPROVEN = ['animal', 'rock-place', 'sea-life'];

const heldIn = async (id: string): Promise<string[]> => {
  const named = systemOf(id) ? undefined : namedPlace(id); await named?.soon();
  const scene = systemOf(id) ?? named?.make(0n); if (!scene) return [];
  const bare = id.startsWith('alien-') && scene.spheres.every(x => !x.land?.place?.alien || !hasAnimals(x.land.place.alien.id));
  return KINDS.filter(k => (UNPROVEN.includes(k.id) || k.id === 'alien-animal' && !bare) && !!k.wanted?.(scene)).map(k => k.id);
};
it('lets nobody meet them who does not have the full link of their place', async () => {
  const held = new Map<string, string[]>(); for (const { id } of LIST) { const k = await heldIn(id); if (k.length) held.set(id, k); }
  const r = rig(720, 450); r.m.attach(r.engine); expect(r.engine.all).toBeFalsy(); r.m.search = new SearchPage(r.m, () => null);
  const offered = (where: string) => { for (const x of r.m.rows()) expect(held.has(x.id.replace(/^scene-/, '')), `${where}: ${x.id}`).toBe(false); };
  for (const x of r.m.sceneRows()) expect(held.has(x.id.replace(/^scene-/, '')), x.id).toBe(false);
  r.m.wake(); r.m.act('find'); expect(r.m.tabs()).toContain('Near');
  r.m.tabs().forEach((tab, i) => { r.m.page!.tab = i; offered(tab); });
  for (const id of held.keys()) for (const said of [id, listed(id)!.name]) { r.m.typed(said); offered(`typed ${said}`); }
  for (let i = 0; i < 20; i++) { r.engine.surprise(); expect(r.engine.system).toBeNull(); expect(held.has(r.engine.session.activeScenario.id)).toBe(false); }
}, 300_000);
