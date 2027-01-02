import { hypot } from '../../../core/math/det';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, PlaceAsked, Spot, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { habitatBases } from '../anywhere/bases';
import { commission, habitatAddress } from '../anywhere/commission';
import { accelerationMS2 } from '../anywhere/section';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { crossing, type Crossing } from '../anywhere/deck';
import { atWaterline } from '../anywhere/location';
import { habitatAt } from '../anywhere/habitat';
import { fromDrum } from './drum';
import type { Enclosure, EnclosureSite, WorksWithEnclosureSites } from './gives';
import { conditionsAt } from './landscape';
import { powerAt } from './power';

type Hosted = EnclosureSite & { readonly water?: { readonly host: PlaceAsked; readonly radiusM: number } };

async function siteAt(take: Take, asked: PlaceAsked, imagined: boolean): Promise<Answer<Hosted>> {
  const disabled = failed({ kind: 'off', face: 'enclosures', giver: 'imagined' });
  const parsed = placeParts(asked.address);
  if (!parsed.ok || !parsed.value.star || !parsed.value.body || !parsed.value.thing || parsed.value.ground) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'an enclosure at this address' });
  }
  const { galaxy, star, body } = parsed.value;
  const works = await take('works');
  if (!works.ok) return works;
  const found = await works.value.of({ ...asked, address: placeKey({ galaxy, star, body }) });
  if (!found.ok) return found;
  const all: WorksWithEnclosureSites = found.value;
  if (all.enclosurePlans) {
    const plans = all.enclosurePlans();
    if (!plans.ok) return plans;
    const plan = plans.value.find(candidate => candidate.colony.address === asked.address);
    if (plan?.base.imagined && !imagined) return disabled;
    if (plan) return habitatAt(plan, asked.moment);
  }
  if (all.enclosureSite) return all.enclosureSite(asked.address);
  const station = all.stations.find(({ record }) => record.address === asked.address);
  if (station) return fromDrum(station);
  if (all.greatWorks.some(({ record }) => record.address === asked.address)) {
    return failed({ kind: 'part-not-in-yet', what: 'closed landscape records for great works' });
  }
  const home = { galaxy, star, body };
  const base = habitatBases.find(candidate => habitatAddress(home, candidate) === asked.address);
  if (base) {
    if (base.imagined && !imagined) return disabled;
    const plan = await commission(take, asked, home, all, base);
    if (!plan.ok) return plan;
    const site = habitatAt(plan.value, asked.moment);
    if (!site.ok || base.carrier.kind !== 'float') return site;
    return succeeded({ ...site.value, water: { host: { ...asked, address: placeKey(home) }, radiusM: plan.value.outside.radiusM } });
  }
  return failed({ kind: 'nothing-there', address: asked.address, what: 'a work with an enclosure' });
}

function atSpot<T>(spot: Spot, sample: (spot: Spot) => Answer<T>): Answer<T> {
  const length = hypot(...spot.direction);
  if (!(Math.abs(length - 1) <= 1e-6 && Number.isFinite(spot.cellM) && spot.cellM > 0)) {
    return failed({ kind: 'outside-law', law: 'enclosure sample', says: 'Give a unit direction and a positive cell size in metres' });
  }
  return sample(spot);
}

export async function openEnclosures(take: Take, universe?: UniverseAsked): Promise<Face<Enclosure>> {
  return { async of(asked): Promise<Answer<Enclosure>> {
    const site = await siteAt(take, asked, universe !== undefined && universe.how.imagined > 0);
    if (!site.ok) return site;
    if (site.value.address !== asked.address) {
      return failed({ kind: 'outside-law', law: 'enclosure address', says: 'Send the enclosure record for the requested address' });
    }
    const changes = await take('changes');
    if (!changes.ok) return changes;
    const kept = await changes.value.of(asked);
    if (!kept.ok) return kept;
    const power = powerAt(site.value, kept.value, asked.moment);
    if (!power.ok) return power;
    const { water, ...built } = site.value;
    const powered = built.onPower ? built.onPower(power.value) : built;
    const local = water ? await atWaterline(take, water.host, powered, water.radiusM) : succeeded(powered);
    if (!local.ok) return local;
    const dated = local.value;
    const { landscape, powerW, onPower, lostAt, ...place } = dated;
    const { interior } = dated;
    return succeeded({
      ...place, moment: asked.moment, working: power.value.working, power: power.value,
      at: spot => atSpot(spot, here => dated.at(here)),
      downAt(pointM): Answer<Vec3> {
        if (!pointM.every(Number.isFinite)) return failed({ kind: 'outside-law', law: 'deck', says: 'Use finite coordinates in metres.' });
        if (dated.downAt) return dated.downAt(pointM);
        if (!interior) return failed({ kind: 'part-not-in-yet', what: 'the gravity field of this deck' });
        return succeeded(accelerationMS2(interior, pointM, dated.gravityMS2));
      },
      walk: (spot, copy = 0) => atSpot(spot, (here): Answer<readonly Crossing[]> => {
        if (dated.walk) return dated.walk(here, copy);
        if (!interior) return failed({ kind: 'part-not-in-yet', what: 'the interior layout of this enclosure' });
        if (!Number.isSafeInteger(copy) || copy < 0 || copy >= interior.deck.copies)
          return failed({ kind: 'outside-law', law: 'deck', says: 'Choose an installed deck by its zero-based index.' });
        const ground = dated.at(here);
        if (!ground.ok) return ground;
        return succeeded(crossing(interior, ground.value, dated.seed, here.cellM, dated.gravityMS2, copy));
      }),
      conditions: spot => atSpot(spot, here => {
        const ground = dated.at(here);
        return ground.ok ? conditionsAt(dated, here, power.value) : ground;
      }),
    });
  } };
}
