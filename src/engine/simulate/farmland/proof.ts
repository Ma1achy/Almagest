import { failed, succeeded } from '../../../core/result';
import type { FieldSeason } from '../../../makers/built/farmland/gives';
import type { MilestoneId } from '../../../makers/built/settlements/people';
import { momentAtElapsedYears } from '../../../makers/built/settlements/units';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { steps, YEAR_STEPS, type Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';
import { foodIn, type FoodAccount } from './food';

const ages: readonly MilestoneId[] = ['farming', 'masonry-cities', 'electricity-radio'];
const afterYears = [1, 100, 1000] as const;

interface ValleyReading {
  readonly planMoment: string;
  readonly abandonedYears: number | null;
  readonly fields: number;
  readonly arableM2: number;
  readonly pastureM2: number;
  readonly warmthK: number;
  readonly rainMmDay: number;
  readonly crop: { readonly field: string; readonly reading: Answer<FieldSeason> } | null;
  readonly food: Answer<FoodAccount>;
  readonly missing: readonly AnswerFault[];
}

async function inValley(take: Take, asked: PlaceAsked, valley: string): Promise<Answer<ValleyReading>> {
  const farms = await atPlace(take, 'farmland', asked);
  if (!farms.ok) return farms;
  const region = farms.value.regions.find(region => region.address === valley);
  if (!region) return failed({ kind: 'nothing-there', address: valley, what: 'the same farm region at this date' });
  const climate = await atPlace(take, 'climate', asked);
  if (!climate.ok) return climate;
  const season = climate.value.at({ direction: [...region.centre], cellM: region.cellM });
  if (!season.ok) return season;
  let fields = 0, arableM2 = 0, pastureM2 = 0, cropField: string | undefined;
  for (const cell of region.cells) for (const field of cell.fields) {
    fields++;
    if (field.pattern === 'pasture') pastureM2 += field.planAreaM2;
    else {
      arableM2 += field.planAreaM2;
      cropField ??= field.address;
    }
  }
  const crop = cropField ? { field: cropField, reading: await farms.value.crop(cropField) } : null;
  const food = await foodIn(take, asked, region);
  return succeeded({ planMoment: String(farms.value.planMoment), abandonedYears: farms.value.abandonedYears,
    fields, arableM2, pastureM2, warmthK: season.value.monthKelvin, rainMmDay: season.value.rainMmDay, crop, food, missing: farms.value.missing });
}

export async function farmlandProof(take: Take, asked: PlaceAsked, valley: string): Promise<Answer<unknown>> {
  const place = placeParts(valley);
  const body = place.ok && place.value.body && placeKey({ galaxy: place.value.galaxy, star: place.value.star, body: place.value.body });
  if (!body || body !== asked.address || !place.ok || !place.value.thing) {
    return failed({ kind: 'outside-law', law: 'farmland proof', says: 'Use a farm region from the chosen world.' });
  }
  const people = await atPlace(take, 'peoples', asked);
  if (!people.ok) return people;
  const climate = await atPlace(take, 'climate', asked);
  if (!climate.ok) return climate;
  const { yearS } = climate.value.sky;
  if (!Number.isFinite(yearS) || yearS <= 0) return failed({ kind: 'nothing-there', address: body, what: 'an orbital year' });
  const year = steps(yearS);
  if (year < 4n) return failed({ kind: 'outside-law', law: 'farmland proof', says: 'The orbital year must fit four distinct dates on the universe clock.' });
  const { fall, milestones, originMoment } = people.value.people;
  const end = momentAtElapsedYears(originMoment, fall.years);
  const dates: { label: string; moment: Moment }[] = [];
  const missingAges: MilestoneId[] = [];
  for (const age of ages) {
    const start = milestones.find(step => step.id === age)?.reachedMoment;
    if (start === undefined || start + 3n * year / 4n >= end) { missingAges.push(age); continue; }
    for (let quarter = 0n; quarter < 4n; quarter++) dates.push({ label: `${age} ${quarter + 1n}`, moment: start + quarter * year / 4n });
  }
  for (const years of afterYears) dates.push({ label: `${years} years after abandonment`, moment: end + BigInt(years) * YEAR_STEPS });
  const readings = [];
  for (const { label, moment } of dates) {
    readings.push({ label, moment: String(moment), reading: await inValley(take, { address: body, moment }, valley) });
  }
  return succeeded({ valley, missingAges, readings });
}
