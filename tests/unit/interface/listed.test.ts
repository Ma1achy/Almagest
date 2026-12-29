/** The one list of what can be opened: every record with a maker is in it or named here with its reason; every id opens; names are for visitors. */
import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ALIENS, UNLISTED } from '../../../src/alien/places';
import { LIVING_ALONE } from '../../../src/flora/sites/all';
import { MAKERS as STONY } from '../../../src/ground/core';
import { LAND_VIEWS } from '../../../src/photometric/body/land/views';
import { SYSTEMS, systemOf } from '../../../src/photometric/body/living/scenes';
import { PICTURES } from '../../../src/made/pictures';
import { WORKS } from '../../../src/made/works/index';
import { ALL_SCENARIOS } from '../../../src/photometric/presets';
import accepted from '../../../src/ui/accepted.json';
import waits from '../../../src/ui/waits.json';
import { LIST, listed } from '../../../src/ui/listed';
import { NAMED, namedPlace } from '../../../src/ui/by-name';
import { JETS, PLACES } from '../../../src/ui/places';
import { NEBULAE, REGIONS } from '../../../src/photometric/study/scenes';
import { GALAXY_TO_ATOM, SMALL_SCENES } from '../../../src/small/scenes';

/** Nebulae, and things of the small world with the flight to them. */
const MORE = [...NEBULAE, ...REGIONS, ...SMALL_SCENES, { id: GALAXY_TO_ATOM }].map(x => x.id);

/** Kinds of things (src/kinds) that have no scene of their own to open: which places show them, or why none does. A kind that is new must be put here or get a place. */
const KINDS: Readonly<Record<string, string>> = {
  'alien-animal': 'places alien-…', 'alien-things': 'places alien-…', 'alien-wild': 'land-wild-…', 'beech-wood': 'ground-beech-wood', 'far-wood': 'living places', 'floating-isle': 'alien-belt-…', 'ground-pieces': 'ground-…', 'hanging-rock': 'kind-…, rock-…, fault-…, crag-…', 'laid-things': 'crag-lake, crag-valley', 'thrown-melt': 'lava-lake-…, lava-fissure-dusk, lava-ash-…', herb: 'living places', 'loose-stones': 'dry worlds', 'rock-wall': 'ground-valley',
  'standing-mist': 'living places with mist', fungi: 'fungi-…, green-…', 'rock-roof': 'place-n-cave', 'place-things': 'living places: what their makers laid by hand between the plants', tree: 'living places',
  animal: 'age-…', 'made-thing': 'made …', 'old-works': 'work …', 'old-town': 'age-ossar-town, age-ossar-hall', 'rock-place': 'alien-dark-…', 'sea-isle': 'alien-isle-…', 'sea-life': 'alien-sea-…',
  'small-life': 'small-…', 'sea-wild': 'land-wild-reefs, land-wild-stalks, land-wild-red-reefs, land-wild-mats', fern: 'NOT TO BE OPENED YET: the first fern, only in tests', 'space-station': 'NOT TO BE OPENED YET: no world has one on an orbit of its own', 'space-ship': 'NOT TO BE OPENED YET: as the station', 'laid-building': 'NOT TO BE OPENED YET: no place has it', 'red-deer': 'NOT TO BE OPENED YET: parked with the birds', template: 'a grey ball to copy',
};
it('holds every scene, system, landform and place there is a record of', () => {
  const ids = LIST.map(x => x.id); expect(ids.filter((id, i) => ids.indexOf(id) !== i), 'twice').toEqual([]);
  const all = [...ALL_SCENARIOS, ...SYSTEMS, ...PLACES, JETS, ...LAND_VIEWS, ...NAMED].map(x => x.id).concat(MORE, LIST.filter(x => /^(made|work) |^(land|world)-/.test(x.id)).map(x => x.id)); for (const id of all) expect(listed(id), id).toBeDefined(); const known = new Set(all); expect(ids.filter(id => !known.has(id)), 'without a record').toEqual([]);
  // Each maker, asked by its own name and not by the list of what opens.
  for (const m of LIVING_ALONE) expect(listed('place-' + m.replaceAll(' ', '-')), m).toBeDefined(); for (const m of STONY) expect(listed('ground-' + m.replaceAll(' ', '-')), m).toBeDefined();
  for (const w of WORKS) expect(listed(`work ${w}`), w).toBeDefined(); for (const [n, line] of PICTURES) if (!line.startsWith('finds ')) expect(listed(`made ${n}`), n).toBeDefined();
  for (const id of UNLISTED) { expect(namedPlace(`alien-${id}`), id).toBeDefined(); expect(listed(`alien-${id}`), id).toBeUndefined(); }
  for (const m of ALIENS) if (!UNLISTED.includes(m)) expect(ids.some(id => id === `alien-${m}` || id.startsWith(`alien-${m}-`)), m).toBe(true);
});
it('names every kind of thing, with the places that show it or the reason why none does', () => { expect(Object.keys(KINDS).sort()).toEqual(readdirSync('src/kinds', { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()); });
it('has only ids that open', () => { const galaxies = new Set(ALL_SCENARIOS.map(s => s.id)), stars = new Set<string>([...PLACES.map(p => p.id), JETS.id, ...MORE]); for (const { id } of LIST) expect(galaxies.has(id) || stars.has(id) || !!systemOf(id)?.frame || !!namedPlace(id), id).toBe(true); });
it('says of every yes what it rests on, and has no other', () => { for (const x of LIST) expect(x.accepted, x.id).toBe(x.id in accepted); for (const [id, why] of Object.entries(accepted)) expect(why, id).toMatch(/^on the live page [0-9a-f]{9}|^beside OLD, .+, [0-9a-f]{9}/); });
it('takes a yes only for what is there, with the picture it was given for', () => { for (const [id, why] of Object.entries(accepted)) { expect(listed(id)?.accepted, id).toBe(true); expect(why.length, id).toBeGreaterThan(10); } for (const x of LIST) if (/^(place|ground|alien)-/.test(x.id) && !(x.id in accepted)) expect(x.accepted, x.id).toBe(false); });
it('says of the slow places how long their ground takes', () => { for (const [id, s] of Object.entries(waits)) { expect(listed(id)?.groundS, id).toBe(s); expect(s, id).toBeGreaterThan(2); } expect(LIST.filter(x => x.slow).length).toBe(Object.keys(waits).length); expect(LIST.filter(x => x.unmeasured).every(x => !x.slow && /^(made|work) |^(land|world)-/.test(x.id))).toBe(true); });
it('speaks to a visitor', () => {
  const seen = new Set<string>();
  for (const { id, name, tab, kind } of LIST) {
    expect(name, id).toMatch(/^[\p{Lu}\d]/u); expect(name, id).not.toMatch(/_|\b[0-9a-f]{7,}\b|^[PSCL] [a-z]|^At /); expect(name.length, id).toBeLessThan(60); expect(kind.split(' ').length, id).toBeLessThan(3);
    if (id.includes('-')) expect(name.toLowerCase(), id).not.toBe(id); expect(seen.has(`${tab}/${name}`), `${tab}/${name}`).toBe(false); seen.add(`${tab}/${name}`);
  }
});
it.runIf(process.env.NAMES)('prints', () => { for (const x of LIST) console.log(`NAME ${x.tab} | ${x.kind} | ${x.name} | ${x.id}${x.accepted ? ' | yes' : ''}${x.slow ? ' | slow' : ''}`); });
