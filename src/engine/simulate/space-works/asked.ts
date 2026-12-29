import { bandByName, FULL_SPECTRUM_BAND } from '../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../core/result';
import { describeSpaceWorkFault } from '../../../makers/built/space-works/faults';
import { observeSwarm } from '../../../makers/built/space-works/light';
import type { Answer, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import type { BuiltVerbAsk } from '../settlements/asked';
import { answerWords } from '../settlements/face-fault';
import { runSpaceWorksVerb, type SpaceWorksVerbAction } from './verb';

const actions: readonly (SpaceWorksVerbAction | 'light' | 'shade' | 'flight')[] = ['summary', 'stations', 'apart', 'timeline', 'swarm', 'ground', 'light', 'shade', 'flight', 'bases', 'audit'];

export async function worksAsked(ask: BuiltVerbAsk): Promise<Answer<unknown>> {
  const [word = 'summary', target] = ask.args;
  const action = actions.find(candidate => candidate === word);
  if (!action) return failed({ kind: 'outside-law', law: 'space works', says: 'Choose a space-works action.' });
  const options = { target, allowImagined: ask.how.imagined > 0 };
  const address = ask.flags.address ?? ask.address;
  if (action === 'bases' || action === 'audit') {
    const answer = runSpaceWorksVerb({ action, ...options }, null, null);
    return answer.ok ? succeeded(answer) : failed({ kind: 'nothing-there', address: target ?? '', what: answer.why.join('. ') });
  }
  if (!address) return failed({ kind: 'outside-law', law: 'space works', says: 'Give a star or body address with --address.' });
  const found = await atPlace(ask.take, 'works', { address, moment: ask.moment });
  if (!found.ok) return found;
  if (action === 'flight') {
    const payloadKg = Number(ask.flags.payload), crew = Number(ask.flags.crew);
    if (!target || !(payloadKg > 0 && Number.isFinite(payloadKg)) || !(Number.isSafeInteger(crew) && crew >= 0)) {
      return failed({ kind: 'outside-law', law: 'ship flight', says: 'Give a destination, a positive --payload in kilograms and a nonnegative --crew count.' });
    }
    return found.value.ship({ from: address, to: target, payloadKg, crew });
  }
  if (action === 'shade') {
    return succeeded({ moment: found.value.moment, worlds: found.value.light.worlds.filter(world => !target || world.bodyId === target) });
  }
  if (action === 'light') {
    const star = found.value.light.stars.find(source => source.starId === target);
    if (!star) return failed({ kind: 'nothing-there', address, what: 'star ' + target });
    const band = ask.flags.band ? bandByName(ask.flags.band) : succeeded(FULL_SPECTRUM_BAND);
    if (!band.ok) return failed({ kind: 'outside-law', law: 'spectral bands', says: 'Choose a named spectral band.' });
    const distanceM = Number(ask.flags.distance);
    const light = observeSwarm(star, distanceM, band.value);
    if (!light.ok) return failed({ kind: 'outside-law', law: 'swarm light', says: describeSpaceWorkFault(light.error) });
    return succeeded({ starId: star.starId, emittedMoment: found.value.moment, distanceM, band: band.value.id, ...light.value });
  }
  const answer = runSpaceWorksVerb({ action, ...options }, found.value.system, found.value);
  return answer.ok ? succeeded(answer) : failed({ kind: 'nothing-there', address, what: answer.why.join('. ') });
}

export async function worksDoctor({ address, moment }: Pick<BuiltVerbAsk, 'address' | 'moment'>, take?: Take) {
  const of = 'space-works', next = 'space-works summary';
  if (!address || !take) return { of, state: 'late' as const, says: 'Choose a star for space works.', next };
  const found = await atPlace(take, 'works', { address, moment });
  return found.ok ? { of, state: 'healthy' as const, says: 'Dated space works are ready.', next }
    : { of, state: 'late' as const, says: answerWords(found.error), next };
}
