import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../universe/address/place-key';
import { bodyOf } from '../../../universe/systems/record';
import { steps, YEAR_S } from '../../../universe/time/clock';
import type { Works } from '../space-works/gives';
import { habitatBases, variant } from './bases';
import type { Colony, HabitatBase } from './design';
import type { HabitatPlan } from './habitat';
import { expeditionAt, offWorld } from './space';
import { missing, refuse } from './support';
import { onWorld } from './surface';
import { runM } from './survey';

export const habitatAddress = (host: PlaceParts, base: HabitatBase) => placeKey({ ...host, thing: 'habitat-' + base.id });

export async function commission(take: Take, asked: PlaceAsked, home: PlaceParts, works: Works, original: HabitatBase): Promise<Answer<HabitatPlan>> {
  const { address, moment } = asked;
  const sponsor = works.stations.find(work => work.record.crewCapacity > 0 && work.record.medium === 'air');
  if (!sponsor) return failed({ kind: 'nothing-there', address, what: 'a settlement expedition from an inhabited work' });
  const { record } = sponsor;
  const completed = record.foundedMoment + steps(record.buildDurationYears * YEAR_S);
  const began = expeditionAt(works, home.body!, original, completed);
  if (moment < began) return failed({ kind: 'nothing-there', address, what: 'a completed expedition base at this date' });
  const host = placeKey(home);
  const launch = { address: host, moment: began };
  const source = await take('works');
  if (!source.ok) return source;
  const made = await source.value.of(launch);
  if (!made.ok) return made;
  const founders = made.value.peoples.find(people => people.id === record.peopleId);
  if (!founders) return missing('founding population at the commissioning date');
  const body = bodyOf(made.value.system, home.body!);
  if (!body) return failed({ kind: 'nothing-there', address: host, what: 'the host at commissioning' });
  if (original.imagined && !founders.imagined) return missing('a people with this living building tradition');
  const seed = byName(founders.seed, 'community', address);
  const design = variant(original, seed);
  const { base } = design;
  const { deck } = base;
  const { bodyMassKg, roomPerPersonM3, comfortTempRangeK, breathPressurePa, homeGravityMs2, collapseMoment } = founders;
  const roomM2 = roomPerPersonM3 / Math.max(founders.doorHeightM, founders.bodyHeightM);
  const slots = habitatBases.length * made.value.system.bodies.length;
  // source: workshop allocation rule. A plan receives at most its equal share of the uncommitted stock, power and population.
  const people = Math.min(Math.floor(founders.population / slots), Math.floor(runM(deck) * deck.widthM * deck.copies / roomM2));
  if (!(people > 0)) return refuse('population', 'Assign enough settlers for a first household.');
  const availableKg = (made.value.availableSystemMassKg - made.value.totalBuiltMassKg) / slots;
  const availableW = founders.totalPowerW / slots;
  const first = Math.min(people, record.crewCapacity);
  const ready = began + steps(record.buildDurationYears * YEAR_S);
  if (collapseMoment !== undefined && ready >= collapseMoment)
    return failed({ kind: 'nothing-there', address, what: 'a founding population when the deck opens' });
  const joins = [{ moment: ready, people: first }];
  if (first < people) joins.push({ moment: ready + steps(record.buildDurationYears * YEAR_S), people: people - first });
  const inspection = ready + steps(base.serviceYears * YEAR_S);
  const colony: Colony = {
    address, seed, began, left: collapseMoment, joins, repairs: collapseMoment === undefined || inspection < collapseMoment ? [inspection] : [],
    airPa: breathPressurePa, warmthK: (comfortTempRangeK[0] + comfortTempRangeK[1]) / 2, spinMS2: homeGravityMs2,
    roomM2, personKg: bodyMassKg, demandW: founders.powerPerPersonW, availableKg, availableW,
  };
  const environment = base.site === 'land' || base.site === 'sea' || base.site === 'sky'
    ? await onWorld(take, launch, body, base, colony)
    : await offWorld(take, launch, body, made.value, base, colony);
  if (!environment.ok) return environment;
  return succeeded({ ...design, colony, outside: environment.value });
}
