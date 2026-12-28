import { expect, it } from 'vitest';
import kept from '../../../../../src/makers/life/alien-seas/places.json';
import { ALL_SEA_PLACES, SEA_PLACES, seaCamera, seaOf, seaSeen, type SeaId } from '../../../../../src/makers/life/alien-seas/places';
import { oldView } from '../../../../../src/makers/life/alien/site-catalogue/index';
import { factsOf } from '../../../../../tools/build/alien/seas-places';
import { differs } from '../alien/site-catalogue/check';

const all = [...SEA_PLACES.map(n => [n, n, false] as const), ...ALL_SEA_PLACES.map(n => [`all-sea-${n}`, n, true] as const)];
it.each(all)('keeps %s as its maker has it', (id, name, whole) => { expect(id in kept).toBe(true); expect(differs(factsOf(name, whole), (kept as Record<string, unknown>)[id])).toEqual([]); });
it('opens each at that camera and under that light', () => {
  for (const [id, name, whole] of all) { const at = (whole ? id : `sea-${name}`) as SeaId, v = oldView({ id: at }), c = seaCamera(seaOf(at)), s = seaSeen(seaOf(at)); expect([v.eye, v.look, v.fov], id).toEqual([c.eye, c.look, c.fov]); expect([...v.sun as number[]], id).toEqual([...s.sun]); }
});
