import { failed, succeeded } from '../../../core/result';
import type { Farmland, FarmRegion } from '../../../makers/built/farmland/gives';
import type { Peoples } from '../../../makers/built/settlements/gives';
import { elapsedYearsBetween, momentAtElapsedYears } from '../../../makers/built/settlements/units';
import type { WorldCivilisation } from '../../../makers/built/settlements/world';
import type { Answer, Face, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { window, YEAR_STEPS } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';
import { farmCoverage } from './coverage';
import { fieldSeason } from './crop';
import { layFarmRegion } from './region';

async function planOf(peoples: Peoples): Promise<Answer<WorldCivilisation>> {
  return peoples.world ? peoples.world() : failed({ kind: 'part-not-in-yet', what: 'dated settlement plans for fields' });
}

export async function openFarmland(take: Take): Promise<Face<Farmland>> {
  return { async of(asked): Promise<Answer<Farmland>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body || !parts.value.star) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for fields' });
    }
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body }), { moment } = asked;
    const now = await atPlace(take, 'peoples', { address, moment });
    if (!now.ok) return now;
    const { originMoment, fall, milestones } = now.value.people;
    const farmStart = milestones.find(step => step.id === 'farming')?.reachedMoment;
    if (farmStart === undefined || moment < farmStart || fall.years <= elapsedYearsBetween(farmStart, originMoment)) {
      return failed({ kind: 'nothing-there', address, what: 'farming at this date' });
    }
    const elapsedYears = elapsedYearsBetween(moment, originMoment);
    const abandonedYears = elapsedYears >= fall.years ? elapsedYears - fall.years : null;
    const censusEnd = abandonedYears === null ? moment : momentAtElapsedYears(originMoment, fall.years) - 1n;
    const census = originMoment + window(censusEnd, YEAR_STEPS, originMoment).number * YEAR_STEPS;
    const planMoment = census < farmStart ? farmStart : census;
    const held = planMoment === moment ? now : await atPlace(take, 'peoples', { address, moment: planMoment });
    if (!held.ok) return held;
    const made = await planOf(held.value);
    if (!made.ok) return made;
    const waters = await atPlace(take, 'waters', { address, moment: planMoment });
    if (!waters.ok) return waters;
    const regions: FarmRegion[] = [];
    for (const region of made.value.regions) {
      const madeRegion = layFarmRegion(made.value, region, waters.value);
      if (!madeRegion.ok) return madeRegion;
      regions.push(madeRegion.value);
    }
    const { radiusM } = made.value.causes;
    return succeeded({ address, moment, planMoment, radiusM, abandonedYears, regions,
      missing: [
        { kind: 'part-not-in-yet', what: 'field harvest weights and food accounts' },
        { kind: 'part-not-in-yet', what: 'field gates, works and irrigation' },
        { kind: 'part-not-in-yet', what: 'soil loss and regrowth at abandoned fields' },
      ],
      at: spot => farmCoverage(regions, radiusM, spot),
      crop: field => abandonedYears === null ? fieldSeason(take, { address, moment }, regions, field, radiusM)
        : Promise.resolve(failed({ kind: 'nothing-there', address: field, what: 'a tended crop after abandonment' })),
    });
  } };
}
