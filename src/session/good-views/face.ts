import { failed, succeeded } from '../../core/result';
import type { Answer, Face, FaceName, Faces, PlaceAsked, Take, UniverseAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { isUnavailableFault } from './faults';
import type { GoodViews, ViewHourReading, ViewMark, ViewOfferQuery, ViewSpotQuery, ViewUnavailable } from './gives';
import { ageObservationFrom, evaluateHoursAt, scoreSpotNow, searchWorldOffers, type WorldFaces } from './sample';

type FaceValue<F extends FaceName> = Faces[F] extends Face<infer T> ? T : never;

async function openOptionalFace<F extends FaceName>(
  take: Take,
  faceName: F,
  asked: PlaceAsked,
  unavailable: ViewUnavailable[],
): Promise<Answer<{ readonly face: Faces[F] | null; readonly value: FaceValue<F> | null }>> {
  const taken = await take(faceName);
  if (!taken.ok) {
    if (isUnavailableFault(taken.error)) {
      unavailable.push({ face: faceName, fault: taken.error });
      return succeeded({ face: null, value: null });
    }
    return taken;
  }
  const opened = await taken.value.of(asked);
  if (!opened.ok) {
    if (opened.error.kind === 'nothing-there') {
      return succeeded({ face: taken.value, value: null });
    }
    if (isUnavailableFault(opened.error)) {
      unavailable.push({ face: faceName, fault: opened.error });
      return succeeded({ face: null, value: null });
    }
    return opened;
  }
  return succeeded({ face: taken.value, value: opened.value as FaceValue<F> });
}

export function goodViewsFace(take: Take, universe: UniverseAsked): Face<GoodViews> {
  return {
    async of(asked: PlaceAsked): Promise<Answer<GoodViews>> {
      const parsed = placeParts(asked.address);
      if (!parsed.ok || !parsed.value.body) {
        return failed({ kind: 'nothing-there', address: asked.address, what: 'a world with views' });
      }
      const { galaxy, star, body } = parsed.value;
      const worldAddress = placeKey({ galaxy, star, body });
      const worldAsked: PlaceAsked = { address: worldAddress, moment: asked.moment };

      const groundFace = await take('ground');
      if (!groundFace.ok) return groundFace;
      const groundOpened = await groundFace.value.of(worldAsked);
      if (!groundOpened.ok) return groundOpened;

      const unavailable: ViewUnavailable[] = [];
      const [lightRead, watersRead, weatherRead, thingsRead, agesRead] = await Promise.all([
        openOptionalFace(take, 'light', worldAsked, unavailable),
        openOptionalFace(take, 'waters', worldAsked, unavailable),
        openOptionalFace(take, 'weather', worldAsked, unavailable),
        openOptionalFace(take, 'things', worldAsked, unavailable),
        openOptionalFace(take, 'ages', worldAsked, unavailable),
      ]);
      if (!lightRead.ok) return lightRead;
      if (!watersRead.ok) return watersRead;
      if (!weatherRead.ok) return weatherRead;
      if (!thingsRead.ok) return thingsRead;
      if (!agesRead.ok) return agesRead;

      const { age, dayS } = ageObservationFrom(agesRead.value.value);
      const world: WorldFaces = {
        seed: universe.seed,
        parts: parsed.value,
        worldAddress,
        baseMoment: asked.moment,
        radiusM: groundOpened.value.radiusM,
        dayS,
        ground: groundOpened.value,
        waters: watersRead.value.value,
        weather: weatherRead.value.value,
        things: thingsRead.value.value,
        age,
        lightFace: lightRead.value.face,
        weatherFace: weatherRead.value.face,
        baseLight: lightRead.value.value,
      };

      return succeeded({
        address: worldAddress,
        radiusM: world.radiusM,
        dayS: world.dayS,
        unavailable,
        offers: (query?: ViewOfferQuery): Promise<Answer<readonly ViewMark[]>> => searchWorldOffers(world, query),
        async at(spot: ViewSpotQuery): Promise<Answer<ViewMark>> {
          const evaluated = await evaluateHoursAt(world, spot);
          return evaluated.ok ? succeeded(evaluated.value.bestMark) : evaluated;
        },
        scoreNow: (spot): Answer<number> => scoreSpotNow(world, spot),
        async hoursAt(spot: ViewSpotQuery): Promise<Answer<readonly ViewHourReading[]>> {
          const evaluated = await evaluateHoursAt(world, spot);
          return evaluated.ok ? succeeded(evaluated.value.readings) : evaluated;
        },
      });
    },
  };
}
