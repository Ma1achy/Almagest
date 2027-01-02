import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import bodyPlug from '../../../../../src/engine/simulate/creatures/plug';
import type { PlaceAsked, Spot } from '../../../../../src/universe/address/faces';
import { standIns } from '../../../names/stand-in';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { earthLandFaunaBases } from '../../../../../src/makers/life/biospheres/bases/land-fauna';

const asked = { address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' }), moment: 17n };
const spot: Spot = { direction: [1, 0, 0], cellM: 40 };
const record = earthLandFaunaBases(9, 9.81).find(species => species.name === 'steppe horse')!;
const missing = failed({ kind: 'part-not-in-yet', what: 'dated weather sample' });
const universe = { seed: 9, how: NONE };

it('uses dated local bodies and preserves missing and limiting conditions', async () => {
  let food = 250, oxygenShare = 0.21, hasWeather = true;
  const check = (where: PlaceAsked) => { expect(where).toEqual(asked); };
  const take = standIns({
    life: (where: PlaceAsked) => {
      check(where);
      return {
        web: () => succeeded({ address: asked.address, matter: { fixed: { C: food } }, species: [{
          record, variant: { massScale: 1.25, heightScale: 1.1 }, needs: { values: { depthM: 12, pressurePa: 1e5, oxygenShare } },
        }] }),
      };
    },
    planet: (where: PlaceAsked) => { check(where); return { gravityMS2: 13, airPa: 1e5, meanK: 280, airShares: { n2: 0.79, o2: 0.21 }, body: { locked: false } }; },
    climate: (where: PlaceAsked) => {
      check(where);
      return {
        sky: { yearS: 400 * 86400, suns: [{ teffK: 4500, fluxWm2: 1000 }] },
        at: () => succeeded({ sunlightWm2: 300, soilWetness: 0.4 }),
      };
    },
    weather: (where: PlaceAsked) => {
      check(where);
      return { at: () => hasWeather ? succeeded({ temperatureK: 280, wind: { eastMS: 2, northMS: 0, upMS: 0, speedMS: 2 } }) : missing };
    },
  }, face => ({ kind: 'not-in-yet', face, asker: bodyPlug.id }));
  const bodies = await bodyPlug.gives.bodies.open(take, universe);
  const opened = await bodies.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  const query = { species: record.id, individual: 17, ageShare: 0.55, spot };
  const healthy = opened.value.grown(query);
  expect(healthy).toMatchObject({ ok: true, value: { speciesId: record.id, speciesMassKg: 475 } });
  expect(opened.value.grown({ ...query, species: 'missing' })).toMatchObject({ error: { kind: 'nothing-there' } });
  expect(opened.value.grown(query)).toEqual(healthy);
  food = 0;
  expect(opened.value.grown(query)).toMatchObject({ error: { law: 'food-too-scarce' } });
  food = 250;
  oxygenShare = 0;
  expect(opened.value.grown(query)).toMatchObject({ error: { law: 'oxygen-too-low' } });
  oxygenShare = 0.21;
  hasWeather = false;
  expect(opened.value.grown(query)).toEqual(missing);
});

it('carries the seeded habitat answer through both addressed verbs', async () => {
  const { visitFaces } = await import('../../../../../src/session/plug/visit-faces');
  const { verbNamed } = await import('../../../../../src/session/plug/register');
  const { UniverseChanges } = await import('../../../../../src/names/change/updates');
  const { steps } = await import('../../../../../src/universe/time/clock');
  const seed = 11, address = '10/263/248/270/0>0/0/0/0/24222>C5';
  const moment = steps(43200), recipe = { seed, how: NONE };
  const { take } = visitFaces()(recipe, new UniverseChanges({ seed }));
  const life = await take({ id: 'visiting', name: 'Visiting', ticket: 'test', reads: ['life'] })('life');
  const habitat = life.ok ? await life.value.of({ address, moment }) : life;
  const species = habitat.ok ? habitat.value.web(spot) : habitat;
  const ask = (name: string, args: string[]) => {
    const { plug, card } = verbNamed(name)!;
    return card.answer({ ...recipe, address: null, moment, args, flags: { address }, take: take(plug) });
  };
  const resident = species.ok && species.value.species.find(({ record }) => record.role === 'eater');
  const grown = await ask('bodies', ['at', resident ? resident.record.id : record.id, '17', '0.55', '1', '0', '0', '40']);
  const minds = await ask('minds', ['numbers', '1', '0', '0', '40', '1000000']);
  if (!species.ok) {
    for (const answer of [grown, minds]) {
      if (!answer.ok && answer.error.kind === 'circle' && species.error.kind === 'circle') {
        expect(answer.error.path.slice(-species.error.path.length)).toEqual(species.error.path);
      } else expect(answer).toEqual(species);
    }
  } else {
    expect(minds).toMatchObject({ ok: true, value: { areaM2: 1e6 } });
    if (resident) expect(grown).toMatchObject({ ok: true, value: { speciesId: resident.record.id } });
    else expect(grown).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  }
}, 60000);
