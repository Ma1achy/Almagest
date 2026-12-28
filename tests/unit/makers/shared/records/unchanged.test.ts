import { describe, expect, it } from 'vitest';
import { kinds } from '../../../../../src/makers/life/alien/island-ecology/sow';
import { climate, WORLDS } from '../../../../../src/makers/life/alien/island-ecology/world';
import { airAt, daylight, HOME, pull } from '../../../../../src/makers/life/alien/rock-world/globe';
import { bonesOf, cloths, limbs } from '../../../../../src/makers/life/fauna/plans/anatomy';
import { DESIGNS } from '../../../../../src/makers/life/fauna/plans/bodies';
import { build } from '../../../../../src/makers/built/towns/architecture/build';
import { fit, way, ways } from '../../../../../src/makers/built/towns/architecture/way';
import { untouched } from '../../../../../src/makers/shared/records/design/bases';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import type { DesignRecord, Tint } from '../../../../../src/makers/shared/records/form';
import { buildOf, grown } from '../../../../../src/makers/shared/records/design/grown';
import { settingOf } from '../../../../../src/makers/shared/records/places';
import { vary } from '../../../../../src/makers/shared/records/design/vary';
import { HUNTER_DESIGNS, placed } from '../../../../../src/makers/life/star-life/cell/hunter';
import { SHELL_DESIGNS, whole } from '../../../../../src/makers/life/star-life/cell/shell';
import { ANCESTOR_DESIGNS, growAncestorHelix } from '../../../../../src/makers/life/star-life/designs';
import { DRUM_ENGINE_DESIGN, evaluateDrumEngine } from '../../../../../src/makers/life/star-life/flight/drum';

const bases = designs(), HOUSE = { use: 'home', seed: 1, wealth: 0.5 } as const;
const got = (id: string): DesignRecord => { const r = bases.original(id); if (!r.ok) throw new Error(id); return r.value; };
const plain = (kind: object) => JSON.stringify(kind);
const ownSettings = (r: DesignRecord) => Object.fromEntries(Object.entries(r.numbers).map(([k, h]): [string, number | Tint] => [k, settingOf(r.body, h)]));
const setToItself = (r: DesignRecord) => grown({ ...untouched(r.id), numbers: ownSettings(r) }, bases);

describe('a design with nothing moved is what its own maker makes', () => {
  it('for every creature, before and after others have grown from it', () => {
    const was = structuredClone(Object.fromEntries(Object.entries(DESIGNS).map(([id, d]) => [id, d.plan])));
    for (const id of Object.keys(DESIGNS)) vary(got(`creature:${id}`), 3, 0.7, bases);
    for (const [id, plan] of Object.entries(was)) {
      const L = limbs(plan), own = { limbs: L, bones: bonesOf(L), cloths: cloths(plan, L) };
      expect(plain(buildOf(got(`creature:${id}`), bases) as object), id).toBe(plain(own));
    }
  });
  it('for every way of building', () => {
    for (const id of Object.keys(ways())) expect(plain(buildOf(got(`building:${id}`), bases) as object), id).toBe(plain(build(way(id), HOUSE)));
  });
  it('for the lands and the rock world', () => {
    for (const id of ['holm', 'sel', 'vesper', 'keel']) expect(buildOf(got(`world:${id}`), bases), id).toEqual({ climate: climate(WORLDS[id]!), plants: kinds(WORLDS[id]!, 3) });
    expect(buildOf(got('world:rock-world'), bases)).toEqual({ pullMs2: pull(HOME), daylight: daylight(HOME), deepest: airAt(HOME, HOME.basin) });
  });
  it('for star life, whose shells, hunters and engine are the owner\'s', () => {
    for (const [id, d] of Object.entries(SHELL_DESIGNS)) expect(buildOf(got(`creature:${id}`), bases), id).toEqual(whole(d, 3));
    for (const [id, d] of Object.entries(HUNTER_DESIGNS)) expect(buildOf(got(`creature:${id}`), bases), id).toEqual(placed(d, [0, 0, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], { n: 40, kinds: 0, stuffs: 0 }));
    for (const d of ANCESTOR_DESIGNS) expect(buildOf(got(`creature:${d.id}`), bases), d.id).toEqual(growAncestorHelix(d));
    expect(buildOf(got(`machine:${DRUM_ENGINE_DESIGN.id}`), bases)).toEqual(evaluateDrumEngine(DRUM_ENGINE_DESIGN));
  });
});

describe('a number set to what it is changes nothing', () => {
  it('in star life', () => {
    const all = bases.originals.filter(o => o.goesWith.includes('star life'));
    expect(all.length).toBeGreaterThan(8);
    for (const o of all) { const same = setToItself(o); expect(same.ok && plain(buildOf(same.value, bases) as object), o.id).toBe(plain(buildOf(o, bases) as object)); }
  });
  it('in a creature', () => {
    for (const id of ['threestep', 'weir', 'cortege', 'lanternbell']) {
      const same = setToItself(got(`creature:${id}`));
      expect(same.ok && plain(buildOf(same.value, bases) as object), id).toBe(plain(buildOf(got(`creature:${id}`), bases) as object));
    }
  });
  it('in a building that its laws leave alone', () => {
    const lawful = Object.values(ways()).filter(w => !fit(w).why.length);
    expect(lawful.length).toBeGreaterThan(60);
    for (const w of lawful) {
      const same = setToItself(got(`building:${w.id}`));
      expect(same.ok && plain({ ...buildOf(same.value, bases) as object, name: '' }), w.id).toBe(plain({ ...build(fit(w).way, HOUSE), name: '' }));
    }
  });
});
