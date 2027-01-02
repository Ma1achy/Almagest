import { bandByName, FULL_SPECTRUM_BAND } from '../../../core/physics/light/spectrum/bands';
import { parsecM } from '../../../core/physics/constants';
import { scale, sub, type Vector3 } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import { describeSpaceWorkFault } from '../../../makers/built/space-works/faults';
import { observeSwarm } from '../../../makers/built/space-works/light';
import { lightAnswer } from '../../../makers/shared/light/sources/answer';
import { solveRetardedDirect } from '../../../makers/shared/light/sources/travel';
import type { Answer, Take } from '../../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import { validMoment, type Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

interface LightPath {
  readonly distanceM: number;
  readonly emittedMoment: Moment;
  readonly observedMoment?: Moment;
  readonly observer?: PlaceKey;
}

const offsetMetres = (emitterPc: Readonly<Vector3>, observerPc: Readonly<Vector3>): Vector3 =>
  scale(sub(emitterPc, observerPc), parsecM);

async function lightPath(take: Take, source: PlaceKey, moment: Moment, flags: Readonly<Record<string, string>>): Promise<Answer<LightPath>> {
  const observer = flags.observer;
  if (observer === undefined) return succeeded({ distanceM: Number(flags.distance), emittedMoment: moment });
  const from = placeParts(source), to = placeParts(observer);
  if (flags.distance !== undefined || !from.ok || !from.value.star || !to.ok || !to.value.star ||
      to.value.body || from.value.galaxy !== to.value.galaxy || placeKey(to.value) !== observer) {
    return failed({ kind: 'outside-law', law: 'swarm observation', says: 'Give a second star address in the same galaxy with --observer, or give --distance in metres.' });
  }
  const emitter = placeKey({ galaxy: from.value.galaxy, star: from.value.star });
  const [seen, eye] = await Promise.all([
    atPlace(take, 'ages', { address: emitter, moment }),
    atPlace(take, 'ages', { address: observer, moment }),
  ]);
  if (!seen.ok) return seen;
  if (!eye.ok) return eye;
  if (!seen.value.catalogue || !eye.value.catalogue) return failed({ kind: 'part-not-in-yet', what: 'catalogue coordinates for both stars' });
  const path = lightAnswer(solveRetardedDirect([0, 0, 0], moment, offsetMetres(seen.value.catalogue.atPc, eye.value.catalogue.atPc)));
  if (!path.ok) return path;
  const { distanceM, emittedMoment } = path.value;
  if (!(distanceM > 0 && Number.isFinite(distanceM))) {
    return failed({ kind: 'outside-law', law: 'swarm observation', says: 'Choose two distinct stars with finite separation.' });
  }
  if (!validMoment(String(emittedMoment))) return failed({ kind: 'outside-law', law: 'swarm observation', says: 'The light was emitted outside the universe clock.' });
  return succeeded({ observer, observedMoment: moment, emittedMoment, distanceM });
}

export async function observeWorks(take: Take, address: PlaceKey, moment: Moment, starId: string | undefined,
  flags: Readonly<Record<string, string>>): Promise<Answer<unknown>> {
  const band = flags.band ? bandByName(flags.band) : succeeded(FULL_SPECTRUM_BAND);
  if (!band.ok) return failed({ kind: 'outside-law', law: 'spectral bands', says: 'Choose a named spectral band.' });
  const path = await lightPath(take, address, moment, flags);
  if (!path.ok) return path;
  const found = await atPlace(take, 'works', { address, moment: path.value.emittedMoment });
  if (!found.ok) return found;
  const star = found.value.light.stars.find(source => source.starId === starId);
  if (!star) return failed({ kind: 'nothing-there', address, what: 'star ' + starId });
  const light = observeSwarm(star, path.value.distanceM, band.value);
  if (!light.ok) return failed({ kind: 'outside-law', law: 'swarm light', says: describeSpaceWorkFault(light.error) });
  return succeeded({ starId: star.starId, ...path.value, band: band.value.id, ...light.value });
}
