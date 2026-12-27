// The one list of finished things: made from the records, shown when accepted, opened by its id.
import { expect, it } from 'vitest';
import { SYSTEMS, systemOf } from '../../../src/kinds/planet/living/scenes';
import { LAND_VIEWS } from '../../../src/kinds/planet/land/views';
import { placeHash, readHash, WORLD } from '../../../src/names/place';
import { NAMED } from '../../../src/ui/by-name';
import { LIST } from '../../../src/ui/listed';
import { rig } from './rig';

const begun = (all = false) => { const r = rig(720, 450); r.engine.all = all; r.m.attach(r.engine); r.run(1); r.m.settings.first = false; r.m.wake(); r.m.open('find'); const on = (tab: string) => { r.m.tab(0, r.m.tabs().indexOf(tab)); r.m.touch(); return r.m.rows(); }; return { r, on }; };
it('shows what is accepted and nothing else, in its tab and by name', () => {
  const { r, on } = begun(); for (const tab of ['Life', 'Places']) expect(r.m.tabs().includes(tab)).toBe(LIST.some(x => x.accepted && x.tab === tab)); for (const tab of ['Galaxies', 'Planets']) { const ids = new Set(on(tab).map(x => x.id)); for (const x of LIST) expect(ids.has('scene-' + x.id), x.id).toBe(x.accepted && x.tab === tab); }
const no = LIST.find(x => !x.accepted && x.tab === 'Places')!, yes = LIST.find(x => x.accepted && x.tab === 'Planets')!;
  r.m.typed(no.name.toLowerCase()); expect(r.m.rows().map(x => x.id)).not.toContain('scene-' + no.id); r.m.typed(yes.name.toLowerCase()); const row = r.m.rows().find(x => !x.head)!; expect(row.name).toBe(yes.name); row.run!(); expect(r.engine.system).toBeNull(); expect(r.engine.mapped).toBe(true); r.press('map-go'); r.press('journey-now'); expect(r.engine.system!.frame.id).toBe(yes.id); expect(r.m.page).toBeNull();
});
it('shows all of them to who judges them, and says which are not accepted', () => {
  const { r, on } = begun(true); expect(r.m.tabs()).toContain('Places'); const l = on('Places'); expect(l.length).toBe(LIST.filter(x => x.tab === 'Places').length); expect(l.filter(x => /not accepted$/.test(x.lead!)).length).toBe(LIST.filter(x => x.tab === 'Places' && !x.accepted).length); r.draw(); l.find(x => x.name === 'Hoodoos')!.run!(); expect(r.engine.system).toBeNull(); expect(r.engine.mapped).toBe(true); r.press('map-go'); r.press('journey-now'); expect(r.engine.system!.frame.id).toBe('dry-hoodoos');
});
it('can be sent as a short link, whatever is opened', () => {
  const ids = [...new Set([...SYSTEMS, ...LAND_VIEWS, ...NAMED, ...LIST.filter(x => systemOf(x.id))].map(x => x.id))]; expect(ids.some(id => id.startsWith('made '))).toBe(true);
  for (const id of ids) {
    const at = readHash(placeHash({ world: WORLD, scene: { id: 'milky_way', seed: 1 }, system: id, moment: 5n << 32n, camera: { frame: `${id}/world/ground`, offset: [1, 2, 3], turn: [0, 0, 0, 1], fov: 40, mode: 'fly' } })); expect(at?.record.system, id).toBe(id); expect(at?.record.camera.frame, id).toBe(`${id}/world/ground`);
  }
});
