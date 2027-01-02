import { BoundedMap } from '../../core/memory/cache';
import { failed, succeeded, type Result } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { type ConditionsFault, type LifeChange } from '../../makers/life/biospheres';
import { lineageHistory } from './lineages';
import { fuelsAt, type Fuels } from '../../makers/life/biospheres/habitat/fuels';
import { fuelRecoveryGap, surveyFuel, surveyGrowingLand, type FuelSurvey } from '../../makers/life/biospheres/habitat/fuel-survey';
import { complexLifeAgeGyr, lifeStageAt } from '../../makers/life/biospheres/habitat/world';
import type { Life, PeopleLifeHistory } from '../../makers/life/biospheres/gives';
import type { PlaceWeb } from '../../makers/life/biospheres/web';
import type { MindsSummary } from '../../makers/life/biospheres/minds';
import type { Answer, AnswerFault, Face, Spot, Take, UniverseAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { SECOND, type Moment } from '../../universe/time/clock';
import { elapsedGyr, momentFromDeltaGyr } from '../../universe/time/now';
import { datedHabitat, lifeFromHabitat, lifeChronology, lifeFault } from './chronology';
import { lifeEdits } from './edits';

// source: ESTIMATE, a world's living cover is surveyed once a day; an edit counts from its own moment
const SURVEY = 86400n * SECOND;
// source: ESTIMATE, every animal of a herd asks for the web of the same spot
const WEBS = 16;
const surveyedAt = (moment: Moment, edits: readonly LifeChange[]): Moment => edits.reduce((from, { sinceMoment }) =>
  sinceMoment <= moment && sinceMoment > from ? sinceMoment : from, moment - ((moment % SURVEY) + SURVEY) % SURVEY);

export function openLife(take: Take, { how }: UniverseAsked): Face<Life> {
  // source: globeOf keeps two world maps in makers/land/planet-sites/living/ground/relief.ts
  const lineages = lineageHistory(take, how);
  const worlds = new BoundedMap<string, Promise<Result<Life, AnswerFault>>>(2);
  return {
    async of(place): Promise<Result<Life, AnswerFault>> {
      const parts = placeParts(place.address);
      if (!parts.ok || !parts.value.star || !parts.value.body) {
        return failed({ kind: 'nothing-there', address: place.address, what: 'a world for the life web' });
      }
      const { galaxy, star, body: id } = parts.value;
      const address = placeKey({ galaxy, star, body: id });
      const ages = await take('ages');
      if (!ages.ok) return ages;
      const kept = await atPlace(take, 'changes', { ...place, address });
      if (!kept.ok) return kept;
      const edits = lifeEdits(kept.value);
      if (!edits.ok) return edits;
      const asked = { ...place, moment: surveyedAt(place.moment, edits.value) }, on = { ...asked, address };
      const key = `${address}@${asked.moment}/${kept.value.version}`;
      const open = async (): Promise<Result<Life, AnswerFault>> => {
        const feeds = await datedHabitat(take, on, how, edits.value, ages.value);
        if (!feeds.ok) return feeds;
        const opened = await lifeFromHabitat(feeds.value);
        if (!opened.ok) return opened;
        const life = opened.value;
        const at = <T>(spot: Spot, sample: (spot: Spot) => Result<T, ConditionsFault>): Answer<T> => {
          const length = Math.hypot(...spot.direction);
          if (!(Number.isFinite(length) && Math.abs(length - 1) <= 1e-6 && Number.isFinite(spot.cellM) && spot.cellM > 0)) {
            return failed({ kind: 'outside-law', law: 'life sample', says: 'Give a unit direction and a positive cell size in metres' });
          }
          const answer = sample(spot);
          if (answer.ok) return answer;
          return failed(lifeFault(answer.error, address));
        };
        const webs = new BoundedMap<string, Answer<PlaceWeb>>(WEBS);
        const web = (spot: Spot) => webs.getOrMake([...spot.direction, spot.cellM].join(' '), () => at(spot, ({ direction, cellM }) => life.webAt(direction, asked.moment, cellM)));
        const numbers = new BoundedMap<string, Answer<MindsSummary>>(WEBS);
        const cover = (spot: Spot) => at(spot, ({ direction, cellM }) => life.coverAt(direction, asked.moment, cellM));
        let datedFuels: Promise<(spot: Spot) => Answer<Fuels>> | undefined;
        const openFuels = () => datedFuels ??= lifeChronology(take, on, how, life, edits.value).then(chronology =>
          (spot: Spot) => at(spot, ({ direction, cellM }) => fuelsAt((dir, date) => {
            const earlier = chronology.at(date);
            return earlier.ok ? earlier.value.webAt(dir, date, cellM) : earlier;
          }, direction, asked.moment, chronology.windows)));
        const fuels: Life['fuels'] = async spot => (await openFuels())(spot);
        let surveyed: Promise<Answer<FuelSurvey>> | undefined;
        const fuelSurvey = () => surveyed ??= openFuels().then(fuelAt =>
          surveyFuel(on, { galaxy, star, body: id }, life.world.radiusM, web, fuelAt, feeds.value.burialReach));
        const ageGyr = life.world.ageGyr + elapsedGyr(asked.moment);
        const began = complexLifeAgeGyr(life.world, ageGyr);
        const complexLifeSince = began === null ? null : momentFromDeltaGyr(began - life.world.ageGyr);
        const { stage, why } = lifeStageAt(life.world, ageGyr);
        const toolUsers = how.peoples <= 0 ? failed({ kind: 'off', face: 'native-peoples', giver: 'settlements' } as const)
          : complexLifeSince === null ? succeeded([])
          // source: OURS, the life of a day holds whoever took up tools on that day; who asks for an hour of it compares the dates
          : await lineages({ ...on, moment: on.moment + SURVEY - 1n }, life.world, complexLifeSince, edits.value, kept.value.version);
        const history = async (): Promise<Answer<PeopleLifeHistory>> => {
          if (!feeds.value.burialReach) {
            const fields = surveyGrowingLand(life.world.radiusM, web);
            return fields.ok ? succeeded({ complexLifeSince, ...fields.value, fossilFuelJ: fuelRecoveryGap }) : fields;
          }
          const available = await fuelSurvey();
          if (!available.ok) return available;
          const { rainMYr, woodShare, fuelForPeopleJ } = available.value;
          const climate = { complexLifeSince, rainMYr, woodShare };
          if (fuelForPeopleJ.ok) return succeeded({ ...climate, fossilFuelJ: fuelForPeopleJ.value });
          const fault = fuelForPeopleJ.error;
          return fault.kind === 'part-not-in-yet' ? succeeded({ ...climate, fossilFuelJ: fault }) : fuelForPeopleJ;
        };
        let surveyedHistory: Promise<Answer<PeopleLifeHistory>> | undefined;
        const answer: Life = {
          web,
          cover,
          fuels,
          fuelSurvey,
          evolution: { stage, why, complexLifeSince, toolUsers },
          history: () => surveyedHistory ??= history(),
          numbers: (spot, areaM2) => numbers.getOrMake([...spot.direction, spot.cellM, areaM2].join(' '), () => at(spot, ({ direction, cellM }) => life.mindsAt(direction, areaM2, direction.join('/'), asked.moment, cellM))),
          inspect: {
            populations: spot => at(spot, ({ direction, cellM }) => life.numbersAt(direction, asked.moment, cellM)),
            why: (spot, id) => at(spot, ({ direction, cellM }) => life.factSheet(id, direction, asked.moment, cellM)),
            gone: (spot, id) => at(spot, ({ direction, cellM }) => life.whatIfGone(direction, asked.moment, [id], cellM)),
          },
        };
        return succeeded(answer);
      };
      // source: OURS, the minds, the bodies, the ways and the happenings of one herd ask for the life of its world at once, and each opened one of its own
      const known = worlds.get(key);
      if (known) return known;
      const opening = open();
      worlds.set(key, opening);
      const opened = await opening;
      if (!opened.ok && worlds.get(key) === opening) worlds.delete(key);
      return opened;
    },
  };
}
