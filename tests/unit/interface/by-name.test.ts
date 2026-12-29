/** The names of the places that stand in no list. That each of them opens: by-name-1 to 4. */
import { expect, it } from 'vitest';
import { LAND_VIEWS } from '../../../src/photometric/body/land/views';
import accepted from '../../../src/ui/accepted.json';
import { SYSTEMS, systemOf } from '../../../src/photometric/body/living/scenes';
import { NAMED, namedPlace } from '../../../src/ui/by-name';
import { rig } from './rig';

it('has one name for each, and none that is taken', () => {
  const all = [...NAMED.map(n => n.id), ...LAND_VIEWS.map(v => v.id), ...SYSTEMS.map(s => s.id).filter(id => !LAND_VIEWS.some(v => v.id === id))];
  expect(new Set(all).size).toBe(all.length); expect(NAMED.every(n => /^[a-z0-9-]+$/.test(n.id))).toBe(true);
  for (const id of ['place-meadow', 'place-autumn-wood', 'place-bog', 'ground-valley', 'alien-tethra']) expect(namedPlace(id), id).toBeDefined();
});
it('opens every listed scene and every old landform by its id', () => { for (const id of [...SYSTEMS.map(s => s.id), ...LAND_VIEWS.map(v => v.id)]) expect(systemOf(id)?.frame, id).toBeDefined(); });
it('has no air over the Moon\'s ground, and thin air over that of Mars', () => { const air = (id: string) => namedPlace(id)!.make(0n).spheres.find(s => s.id === 'world')!.air; expect(air('ground-moon')).toBeUndefined(); expect(air('ground-mars')).toBeDefined(); });
it('shows those in the list whose picture was accepted', () => { const { m, engine } = rig(720, 450); m.attach(engine); const rows = m.sceneRows().map(r => r.id); for (const n of NAMED) expect(rows.includes('scene-' + n.id), n.id).toBe(n.id in accepted); });
it('leaves a place that is still coming when another scene is asked for', async () => { const { m, engine } = rig(720, 450); m.attach(engine); const slow = engine.openNamed({ ...namedPlace('place-meadow')!, soon: () => new Promise(r => setTimeout(r, 50)) }); engine.loadScene('two-suns'); expect(await slow).toBe(false); expect(engine.system!.frame.id).toBe('two-suns'); });
it('asks for the look of an eye where no old film is recorded', () => { for (const id of ['small-bee', 'small-meadow', 'eclipse-wood']) expect(namedPlace(id)!.make(0n).seenIn, id).toBe('eye'); });
